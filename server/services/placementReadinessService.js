import { GoogleGenerativeAI } from '@google/generative-ai';
import db from '../db.js';
import { evaluateHardEligibility } from './jobMatcher.js';

const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const isValidGeminiKey = GEMINI_KEY && (GEMINI_KEY.startsWith('AIza') || GEMINI_KEY.startsWith('AQ.'));
const genAI = isValidGeminiKey ? new GoogleGenerativeAI(GEMINI_KEY) : null;

export const DEFAULT_CONFIG = {
  weight_interview: 30,
  weight_coding: 25,
  weight_aptitude: 25,
  weight_communication: 20,
  min_dimensions_required: 2,
  threshold_ready: 75,
  threshold_nearly_ready: 55
};

export async function getScoringConfig(collegeId) {
  if (!collegeId) return { ...DEFAULT_CONFIG };
  const res = await db.query(
    'SELECT * FROM readiness_scoring_configs WHERE college_id = $1 LIMIT 1',
    [collegeId]
  );
  if (res.rows.length === 0) return { ...DEFAULT_CONFIG, college_id: collegeId };
  const row = res.rows[0];
  return {
    college_id: row.college_id,
    weight_interview: Number(row.weight_interview),
    weight_coding: Number(row.weight_coding),
    weight_aptitude: Number(row.weight_aptitude),
    weight_communication: Number(row.weight_communication),
    min_dimensions_required: Number(row.min_dimensions_required),
    threshold_ready: Number(row.threshold_ready),
    threshold_nearly_ready: Number(row.threshold_nearly_ready)
  };
}

/**
 * Normalize an interview overall score to 0-100 scale.
 * Note: InterviewIQ stores some sessions on 0-10 and some on 0-100.
 */
function normalizePercent(val) {
  if (val == null || isNaN(Number(val))) return null;
  const num = Number(val);
  if (num > 0 && num <= 10) return Math.round(num * 100) / 10;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
}

/**
 * Compute authoritative, evidence-backed Placement Readiness for a single student.
 * Strictly follows NO-FAKE-DATA and ASSESSMENT_PENDING rules:
 * - Missing dimensions are NOT counted as 0.
 * - If fewer than `min_dimensions_required` dimensions have real data, classification is ASSESSMENT_PENDING.
 */
export async function computeStudentReadiness(studentId, collegeId = null, options = {}) {
  const config = options.config || await getScoringConfig(collegeId);
  const targetRole = options.targetRole || null;

  // 1. Student profile & academic/campus context
  const uRes = await db.query(`
    SELECT u.id, u.full_name, u.email, u.target_role, u.target_level, u.preferred_coding_language,
           u.graduation_year, u.student_id_number, u.created_at,
           cu.college_id, cu.roll_number, cu.department_id, cu.status as campus_status,
           d.name as department_name, d.code as department_code,
           b.id as batch_id, b.name as batch_name, b.academic_year,
           COALESCE(se.section, b.section, 'A') as section
    FROM users u
    LEFT JOIN campus_users cu ON cu.user_id = u.id ${collegeId ? 'AND cu.college_id = $2' : ''} AND cu.system_role = 'STUDENT'
    LEFT JOIN departments d ON d.id = cu.department_id
    LEFT JOIN student_enrollments se ON se.student_user_id = u.id AND se.status = 'ACTIVE'
    LEFT JOIN batches b ON b.id = se.batch_id ${collegeId ? 'AND b.college_id = $2' : ''}
    WHERE u.id = $1
    LIMIT 1
  `, collegeId ? [studentId, collegeId] : [studentId]);

  if (uRes.rows.length === 0) return null;
  const student = uRes.rows[0];
  const effectiveCollegeId = collegeId || student.college_id;
  const resolvedRole = targetRole || student.target_role || null;

  // 2. Resume status
  const resumeRes = await db.query(
    'SELECT id, file_name, extracted_skills, created_at FROM resumes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
    [studentId]
  );
  const latestResume = resumeRes.rows[0] || null;
  const resumeSkills = Array.isArray(latestResume?.extracted_skills) ? latestResume.extracted_skills : [];

  // 3. Mock Interview records (overall, technical, HR, communication)
  const intRes = await db.query(`
    SELECT iss.id, iss.category, iss.role, iss.difficulty, iss.overall_score, iss.duration_minutes, iss.status, iss.created_at,
           (SELECT ROUND(AVG(s.communication_score)::numeric, 1)
            FROM questions q JOIN answers a ON a.question_id = q.id JOIN scores s ON s.answer_id = a.id
            WHERE q.session_id = iss.id) as comm_score,
           (SELECT ROUND(AVG(s.accuracy_score)::numeric, 1)
            FROM questions q JOIN answers a ON a.question_id = q.id JOIN scores s ON s.answer_id = a.id
            WHERE q.session_id = iss.id) as tech_score
    FROM interview_sessions iss
    WHERE iss.user_id = $1 AND (iss.status = 'COMPLETED' OR (iss.overall_score IS NOT NULL AND iss.status != 'ABANDONED'))
    ORDER BY iss.created_at DESC
  `, [studentId]);

  const interviews = intRes.rows;
  const interviewScores = interviews.map((i) => normalizePercent(i.overall_score)).filter((v) => v != null);
  const techInterviews = interviews.filter((i) => !(i.category || '').toLowerCase().includes('hr'));
  const hrInterviews = interviews.filter((i) => (i.category || '').toLowerCase().includes('hr'));
  const commScores = interviews.map((i) => normalizePercent(i.comm_score)).filter((v) => v != null);

  const avgInterviewScore = interviewScores.length > 0
    ? Math.round((interviewScores.reduce((a, b) => a + b, 0) / interviewScores.length) * 10) / 10
    : null;
  const avgTechInterviewScore = techInterviews.length > 0
    ? Math.round((techInterviews.map((i) => normalizePercent(i.overall_score)).filter((v) => v != null).reduce((a, b) => a + b, 0) / Math.max(1, techInterviews.filter((i) => i.overall_score != null).length)) * 10) / 10
    : null;
  const avgHrInterviewScore = hrInterviews.length > 0
    ? Math.round((hrInterviews.map((i) => normalizePercent(i.overall_score)).filter((v) => v != null).reduce((a, b) => a + b, 0) / Math.max(1, hrInterviews.filter((i) => i.overall_score != null).length)) * 10) / 10
    : null;
  const avgCommScore = commScores.length > 0
    ? Math.round((commScores.reduce((a, b) => a + b, 0) / commScores.length) * 10) / 10
    : null;

  // 4. Coding Practice records
  const codingRes = await db.query(`
    SELECT ca.problem_id, ca.language, ca.status, ca.created_at,
           cp.title, cp.topic, cp.difficulty
    FROM coding_attempts ca
    LEFT JOIN coding_problems cp ON cp.id = ca.problem_id
    WHERE ca.user_id = $1
    ORDER BY ca.created_at DESC
  `, [studentId]);

  const codingByProblem = new Map();
  const codingLanguages = new Set();
  for (const row of codingRes.rows) {
    if (row.language) codingLanguages.add(row.language);
    const prev = codingByProblem.get(row.problem_id);
    if (!prev || row.status === 'solved') codingByProblem.set(row.problem_id, row);
  }
  const codingAttempted = codingByProblem.size;
  const codingSolved = Array.from(codingByProblem.values()).filter((c) => c.status === 'solved').length;
  const codingSuccessRate = codingAttempted > 0
    ? Math.round((codingSolved / codingAttempted) * 1000) / 10
    : null;

  const codingByTopic = {};
  const codingByDifficulty = {};
  for (const c of codingByProblem.values()) {
    const t = c.topic || 'General';
    if (!codingByTopic[t]) codingByTopic[t] = { topic: t, attempted: 0, solved: 0 };
    codingByTopic[t].attempted += 1;
    if (c.status === 'solved') codingByTopic[t].solved += 1;

    const diff = c.difficulty || 'Unknown';
    if (!codingByDifficulty[diff]) codingByDifficulty[diff] = { difficulty: diff, attempted: 0, solved: 0 };
    codingByDifficulty[diff].attempted += 1;
    if (c.status === 'solved') codingByDifficulty[diff].solved += 1;
  }

  // 5. Aptitude & Assignment Question Attempts
  const aptRes = await db.query(`
    SELECT aa.is_correct, aq.category, aq.topic, aq.difficulty, aa.created_at
    FROM aptitude_attempts aa
    JOIN aptitude_sessions s ON s.id = aa.session_id
    JOIN aptitude_questions aq ON aq.id = aa.question_id
    WHERE s.user_id = $1
    ORDER BY aa.created_at DESC
  `, [studentId]);

  const qaRes = await db.query(`
    SELECT topic, difficulty, evaluation_status, score_percent, attempted_at
    FROM question_attempts
    WHERE student_user_id = $1
    ORDER BY attempted_at DESC
  `, [studentId]);

  const topicStats = new Map();
  const addTopic = (topicName, isCorrect, isPartial = false) => {
    const key = String(topicName || 'General').trim();
    if (!topicStats.has(key)) topicStats.set(key, { topic: key, attempted: 0, correct: 0, partial: 0 });
    const b = topicStats.get(key);
    b.attempted += 1;
    if (isCorrect) b.correct += 1;
    else if (isPartial) b.partial += 1;
  };

  for (const a of aptRes.rows) addTopic(a.category || a.topic, a.is_correct);
  for (const q of qaRes.rows) addTopic(q.topic, q.evaluation_status === 'CORRECT', q.evaluation_status === 'PARTIAL');

  const aptitudeAttempted = aptRes.rows.length + qaRes.rows.length;
  const aptitudeCorrect =
    aptRes.rows.filter((a) => a.is_correct).length +
    qaRes.rows.filter((q) => q.evaluation_status === 'CORRECT').length;
  const aptitudePartial = qaRes.rows.filter((q) => q.evaluation_status === 'PARTIAL').length;
  const avgAptitudeScore = aptitudeAttempted > 0
    ? Math.round(((aptitudeCorrect + aptitudePartial * 0.5) / aptitudeAttempted) * 1000) / 10
    : null;

  const topicBreakdown = Array.from(topicStats.values()).map((t) => ({
    topic: t.topic,
    attempted: t.attempted,
    correct: t.correct,
    accuracy: t.attempted > 0 ? Math.round(((t.correct + t.partial * 0.5) / t.attempted) * 1000) / 10 : 0
  })).sort((a, b) => a.accuracy - b.accuracy);

  // Merge coding topics into unified skill map for Skill Gap Analysis
  const skillMap = new Map();
  for (const t of topicBreakdown) {
    skillMap.set(t.topic.toLowerCase(), { name: t.topic, score: t.accuracy, attempted: t.attempted, source: 'aptitude_tasks' });
  }
  for (const ct of Object.values(codingByTopic)) {
    const rate = ct.attempted > 0 ? Math.round((ct.solved / ct.attempted) * 1000) / 10 : 0;
    const key = ct.topic.toLowerCase();
    if (!skillMap.has(key)) {
      skillMap.set(key, { name: ct.topic, score: rate, attempted: ct.attempted, source: 'coding' });
    }
  }

  // 6. Placement Applications (Actual Placement Status — kept strictly separate from readiness!)
  const appsRes = await db.query(`
    SELECT ha.id, ha.job_id, ha.status, ha.created_at, hj.title as job_title,
           COALESCE(cpc.company_name, hj.company_name, 'Partner Company') as company_name
    FROM hr_applications ha
    JOIN hr_jobs hj ON hj.id = ha.job_id
    LEFT JOIN college_partner_companies cpc ON cpc.id = hj.partner_company_id
    WHERE ha.candidate_id = $1
    ORDER BY ha.created_at DESC
  `, [studentId]);

  // 7. Training participation
  const trainingRes = await db.query(`
    SELECT tp.id, tp.title, tp.status as program_status, tpart.status as participant_status
    FROM training_participants tpart
    JOIN training_programs tp ON tp.id = tpart.training_program_id
    WHERE tpart.student_user_id = $1
  `, [studentId]);
  const inTraining = trainingRes.rows.some((t) => t.participant_status === 'ENROLLED' || t.participant_status === 'IN_PROGRESS');

  // 8. Last assessment date across real sources
  const timestamps = [
    interviews[0]?.created_at,
    codingRes.rows[0]?.created_at,
    aptRes.rows[0]?.created_at,
    qaRes.rows[0]?.attempted_at
  ].filter(Boolean).map((d) => new Date(d).getTime());
  const lastAssessmentDate = timestamps.length > 0 ? new Date(Math.max(...timestamps)).toISOString() : null;

  // 9. Transparent Weighted Readiness Classification
  const dimensions = [
    { key: 'interview', label: 'Interview Performance', score: avgInterviewScore, weight: config.weight_interview },
    { key: 'coding', label: 'Coding Ability', score: codingSuccessRate, weight: config.weight_coding },
    { key: 'aptitude', label: 'Aptitude & Core CS', score: avgAptitudeScore, weight: config.weight_aptitude },
    { key: 'communication', label: 'Communication', score: avgCommScore, weight: config.weight_communication }
  ];

  const assessedDimensions = dimensions.filter((d) => d.score != null);
  const missingDimensions = dimensions.filter((d) => d.score == null).map((d) => d.label);
  const dimensionsAssessed = assessedDimensions.length;
  const coveragePercent = Math.round((dimensionsAssessed / dimensions.length) * 100);

  let overallScore = null;
  let classification = 'ASSESSMENT_PENDING';
  let explanation = '';

  if (dimensionsAssessed < config.min_dimensions_required) {
    classification = 'ASSESSMENT_PENDING';
    explanation = `Insufficient assessment data: ${dimensionsAssessed} of ${dimensions.length} dimensions assessed (minimum ${config.min_dimensions_required} required). Missing: ${missingDimensions.join(', ')}.`;
  } else {
    const totalWeight = assessedDimensions.reduce((s, d) => s + d.weight, 0);
    const weightedSum = assessedDimensions.reduce((s, d) => s + d.score * d.weight, 0);
    overallScore = Math.round((weightedSum / totalWeight) * 10) / 10;

    if (overallScore >= config.threshold_ready) {
      classification = 'PLACEMENT_READY';
      explanation = `Weighted score ${overallScore}% meets the Placement Ready threshold (>= ${config.threshold_ready}%) across ${dimensionsAssessed}/${dimensions.length} assessed dimensions.`;
    } else if (overallScore >= config.threshold_nearly_ready) {
      classification = 'NEARLY_READY';
      explanation = `Weighted score ${overallScore}% is in the Nearly Ready band (${config.threshold_nearly_ready}%–${config.threshold_ready - 0.1}%) across ${dimensionsAssessed}/${dimensions.length} assessed dimensions.`;
    } else {
      classification = 'NEEDS_IMPROVEMENT';
      explanation = `Weighted score ${overallScore}% is below the Nearly Ready threshold (${config.threshold_nearly_ready}%) across ${dimensionsAssessed}/${dimensions.length} assessed dimensions.`;
    }
    if (missingDimensions.length > 0) {
      explanation += ` Note: ${missingDimensions.join(', ')} not yet assessed.`;
    }
  }

  const weakSkills = topicBreakdown.filter((t) => t.accuracy < 65).map((t) => ({ skill: t.topic, score: t.accuracy, attempted: t.attempted }));
  const strongSkills = topicBreakdown.filter((t) => t.accuracy >= 75).map((t) => ({ skill: t.topic, score: t.accuracy, attempted: t.attempted }));

  // Confidence / Evidence level
  const totalEvidenceItems = interviews.length + codingAttempted + aptitudeAttempted;
  const confidenceLevel =
    dimensionsAssessed >= 3 && totalEvidenceItems >= 10 ? 'HIGH' :
    dimensionsAssessed >= 2 && totalEvidenceItems >= 3 ? 'MEDIUM' : 'LOW';

  // 10. Check previous snapshot to detect improvement
  const prevSnapRes = await db.query(
    `SELECT overall_score, classification, calculated_at
     FROM readiness_snapshots
     WHERE student_user_id = $1
     ORDER BY calculated_at DESC
     LIMIT 2`,
    [studentId]
  );
  const improved =
    prevSnapRes.rows.length >= 2 &&
    overallScore != null &&
    prevSnapRes.rows[1].overall_score != null &&
    overallScore > Number(prevSnapRes.rows[1].overall_score);

  return {
    student: {
      id: student.id,
      name: student.full_name,
      email: student.email,
      rollNumber: student.roll_number || student.student_id_number || null,
      departmentId: student.department_id,
      departmentName: student.department_name || 'Unassigned',
      departmentCode: student.department_code || null,
      batchId: student.batch_id,
      batchName: student.batch_name || 'Unassigned',
      academicYear: student.academic_year || null,
      graduationYear: student.graduation_year || null,
      section: student.section || null,
      targetRole: resolvedRole,
      hasResume: Boolean(latestResume),
      resumeFileName: latestResume?.file_name || null,
      resumeSkills
    },
    readiness: {
      classification,
      overallScore,
      dimensionsAssessed,
      totalDimensions: dimensions.length,
      coveragePercent,
      confidenceLevel,
      explanation,
      lastAssessmentDate,
      improved,
      inTraining,
      dimensionScores: {
        interview: avgInterviewScore,
        technicalInterview: avgTechInterviewScore,
        hrInterview: avgHrInterviewScore,
        communication: avgCommScore,
        coding: codingSuccessRate,
        aptitude: avgAptitudeScore
      },
      missingDimensions
    },
    evidence: {
      interviews: {
        completedCount: interviews.length,
        avgScore: avgInterviewScore,
        technicalAvg: avgTechInterviewScore,
        hrAvg: avgHrInterviewScore,
        communicationAvg: avgCommScore,
        recent: interviews.slice(0, 6)
      },
      coding: {
        attempted: codingAttempted,
        solved: codingSolved,
        successRate: codingSuccessRate,
        languages: Array.from(codingLanguages),
        byTopic: Object.values(codingByTopic),
        byDifficulty: Object.values(codingByDifficulty)
      },
      aptitude: {
        attempted: aptitudeAttempted,
        correct: aptitudeCorrect,
        partial: aptitudePartial,
        avgScore: avgAptitudeScore,
        topicBreakdown
      }
    },
    weakSkills,
    strongSkills,
    applications: appsRes.rows,
    training: trainingRes.rows,
    effectiveCollegeId,
    scoringConfig: config
  };
}

/**
 * Compute Role-Based Skill Gap Analysis for a student against role_skill_profiles.
 */
export async function analyzeStudentSkillGap(studentId, collegeId = null, requestedRole = null) {
  const readinessData = await computeStudentReadiness(studentId, collegeId, { targetRole: requestedRole });
  if (!readinessData) return null;

  const targetRole = requestedRole || readinessData.student.targetRole;
  if (!targetRole) {
    return {
      hasTargetRole: false,
      targetRole: null,
      message: 'No target job role selected. Showing general placement readiness skills.',
      student: readinessData.student,
      readiness: readinessData.readiness,
      strongSkills: readinessData.strongSkills,
      weakSkills: readinessData.weakSkills,
      missingSkills: readinessData.readiness.missingDimensions,
      comparison: []
    };
  }

  const profRes = await db.query(
    `SELECT * FROM role_skill_profiles WHERE LOWER(role_name) = LOWER($1) LIMIT 1`,
    [targetRole]
  );
  const roleProfile = profRes.rows[0] || {
    role_name: targetRole,
    domain: 'general',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'OOPS', category: 'aptitude', minScore: 60, weight: 20 },
      { skill: 'DBMS', category: 'aptitude', minScore: 60, weight: 20 },
      { skill: 'Aptitude & Reasoning', category: 'aptitude', minScore: 55, weight: 15 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 20 }
    ]
  };

  const topicLookup = readinessData.evidence.aptitude.topicBreakdown || [];
  const codingTopics = readinessData.evidence.coding.byTopic || [];
  const resumeSkillsLower = new Set((readinessData.student.resumeSkills || []).map((s) => String(s).toLowerCase()));

  const comparison = (roleProfile.required_skills || []).map((req) => {
    const reqLower = req.skill.toLowerCase();
    let currentScore = null;
    let source = 'Not Yet Assessed';

    if (req.category === 'interview') {
      currentScore = reqLower.includes('comm')
        ? readinessData.readiness.dimensionScores.communication
        : readinessData.readiness.dimensionScores.technicalInterview ?? readinessData.readiness.dimensionScores.interview;
      if (currentScore != null) source = 'Mock Interviews';
    } else if (req.category === 'coding') {
      const match = codingTopics.find((c) => reqLower.includes(c.topic.toLowerCase()) || c.topic.toLowerCase().includes(reqLower.split(' ')[0]));
      if (match && match.attempted > 0) {
        currentScore = Math.round((match.solved / match.attempted) * 1000) / 10;
        source = 'Coding Practice';
      } else if (readinessData.evidence.coding.successRate != null) {
        currentScore = readinessData.evidence.coding.successRate;
        source = 'Overall Coding Practice';
      }
    } else if (req.category === 'resume') {
      const keyword = reqLower.split(/[ (/]/)[0];
      if (resumeSkillsLower.has(keyword) || Array.from(resumeSkillsLower).some((s) => reqLower.includes(s))) {
        currentScore = 70;
        source = 'Verified Resume Skill';
      }
    } else {
      const match = topicLookup.find((t) => reqLower.includes(t.topic.toLowerCase()) || t.topic.toLowerCase().includes(reqLower.split(' ')[0]));
      if (match && match.attempted > 0) {
        currentScore = match.accuracy;
        source = 'Aptitude / Daily Tasks';
      }
    }

    const gap = currentScore == null ? null : Math.max(0, Math.round((req.minScore - currentScore) * 10) / 10);
    const status =
      currentScore == null ? 'MISSING_ASSESSMENT' :
      currentScore >= req.minScore ? 'STRONG' :
      currentScore >= req.minScore - 15 ? 'NEARLY_MET' : 'WEAK';

    return {
      skill: req.skill,
      category: req.category,
      requiredScore: req.minScore,
      currentScore,
      gap,
      status,
      source,
      weight: req.weight
    };
  });

  return {
    hasTargetRole: true,
    targetRole: roleProfile.role_name,
    domain: roleProfile.domain,
    student: readinessData.student,
    readiness: readinessData.readiness,
    comparison,
    missingSkills: comparison.filter((c) => c.status === 'MISSING_ASSESSMENT').map((c) => c.skill),
    weakSkills: comparison.filter((c) => c.status === 'WEAK' || c.status === 'NEARLY_MET'),
    strongSkills: comparison.filter((c) => c.status === 'STRONG'),
    recommendedOrder: comparison
      .filter((c) => c.status !== 'STRONG')
      .sort((a, b) => (b.gap ?? 50) - (a.gap ?? 50))
      .map((c) => c.skill)
  };
}

/**
 * Generate an AI Personalized Improvement Plan draft strictly from real evidence.
 * Always saved as DRAFT / PENDING_REVIEW — requires teacher/admin approval!
 */
export async function generatePlacementImprovementPlan(studentId, collegeId, reviewerId, targetRole = null) {
  const analysis = await analyzeStudentSkillGap(studentId, collegeId, targetRole);
  if (!analysis) return null;

  const hasAnyEvidence =
    analysis.readiness.dimensionsAssessed > 0 ||
    analysis.weakSkills.length > 0 ||
    analysis.strongSkills.length > 0;

  if (!hasAnyEvidence) {
    return {
      hasData: false,
      message: 'Assessment Pending: Student has no recorded mock interviews, coding attempts, or aptitude results yet. Assign a baseline assessment first.',
      analysis
    };
  }

  let planTitle = `${analysis.targetRole || 'General'} Placement Readiness Plan`;
  let steps = [];

  if (genAI) {
    try {
      const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || 'gemini-flash-lite-latest' });
      const prompt = `You are a college placement advisor AI creating a 2-week DRAFT improvement plan strictly from REAL recorded student evidence.
Do NOT invent scores or facts.

Student: ${analysis.student.name}
Target Role: ${analysis.targetRole || 'General Software Role'}
Readiness Classification: ${analysis.readiness.classification} (${analysis.readiness.overallScore ?? 'Pending'}%)
Missing Assessments: ${analysis.readiness.missingDimensions.join(', ') || 'None'}
Weak Skills: ${JSON.stringify(analysis.weakSkills)}

Return ONLY valid JSON:
{
  "title": "...",
  "steps": [
    {
      "order": 1,
      "week": "Week 1",
      "topic": "...",
      "practiceCount": 5,
      "difficulty": "Medium",
      "reason": "Cite exact recorded evidence",
      "checkpoint": "Target measurable outcome"
    }
  ]
}`;
      const res = await model.generateContent(prompt);
      const parsed = JSON.parse(res.response.text().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim());
      if (parsed.title) planTitle = parsed.title;
      if (Array.isArray(parsed.steps) && parsed.steps.length > 0) steps = parsed.steps;
    } catch (err) {
      console.warn('[placementReadinessService] AI plan fallback:', err.message);
    }
  }

  if (steps.length === 0) {
    const focusItems = analysis.weakSkills.length > 0
      ? analysis.weakSkills.slice(0, 4)
      : analysis.missingSkills.slice(0, 3).map((m) => ({ skill: m, currentScore: null, requiredScore: 60 }));

    steps = focusItems.map((item, idx) => ({
      order: idx + 1,
      week: idx < 2 ? 'Week 1' : 'Week 2',
      topic: item.skill,
      practiceCount: item.currentScore != null && item.currentScore < 50 ? 10 : 5,
      difficulty: item.currentScore != null && item.currentScore < 50 ? 'Easy' : 'Medium',
      reason: item.currentScore != null
        ? `Current assessed score is ${item.currentScore}% (target >= ${item.requiredScore || 65}%).`
        : `${item.skill} has not been assessed yet.`,
      checkpoint: `Complete practice set and reach >= ${item.requiredScore || 65}% accuracy.`,
      completed: false
    }));
  }

  const ins = await db.query(
    `INSERT INTO learning_plans (student_user_id, teacher_user_id, plan_type, title, weak_topics, steps, status)
     VALUES ($1, $2, 'WEEKLY', $3, $4, $5, 'DRAFT')
     RETURNING *`,
    [
      studentId,
      reviewerId,
      planTitle,
      JSON.stringify(analysis.weakSkills),
      JSON.stringify(steps)
    ]
  );

  return {
    hasData: true,
    plan: ins.rows[0],
    analysis
  };
}

/**
 * Evaluate active placement drives against college students,
 * STRICTLY separating Skill Readiness from Official Company Eligibility!
 */
export async function evaluatePlacementDriveReadiness(collegeId, studentsReadiness) {
  const jobsRes = await db.query(`
    SELECT j.*, COALESCE(cpc.company_name, j.company_name, 'Campus Partner') as company_name
    FROM hr_jobs j
    LEFT JOIN college_partner_companies cpc ON cpc.id = j.partner_company_id
    WHERE j.college_id = $1 AND j.status = 'OPEN'
    ORDER BY j.created_at DESC
  `, [collegeId]);

  const drives = [];
  for (const job of jobsRes.rows) {
    let eligibleCount = 0;
    let notEligibleCount = 0;
    let pendingAssessmentCount = 0;
    const studentBreakdown = [];

    for (const s of studentsReadiness) {
      const candidateCtx = {
        candidateId: s.student.id,
        collegeId,
        targetRole: s.student.targetRole,
        skills: s.student.resumeSkills || [],
        codingSolved: s.evidence.coding.solved || 0,
        interviewScore: s.readiness.dimensionScores.interview,
        practicedDomains: (s.evidence.interviews.recent || []).map((i) => ({ domain: (i.category || '').toLowerCase() })),
        hasApplied: (s.applications || []).some((a) => a.job_id === job.id)
      };

      const elig = evaluateHardEligibility(job, candidateCtx);
      if (s.readiness.classification === 'ASSESSMENT_PENDING') pendingAssessmentCount += 1;
      if (elig.isEligible || elig.status === 'ALREADY_APPLIED') eligibleCount += 1;
      else notEligibleCount += 1;

      studentBreakdown.push({
        studentId: s.student.id,
        studentName: s.student.name,
        email: s.student.email,
        departmentName: s.student.departmentName,
        readinessClassification: s.readiness.classification,
        readinessScore: s.readiness.overallScore,
        eligibilityStatus: elig.status,
        eligibilityReasons: elig.reasons,
        missingRequirements: elig.missingRequirements
      });
    }

    drives.push({
      jobId: job.id,
      title: job.title,
      companyName: job.company_name,
      skills: job.skills,
      deadline: job.deadline,
      minInterviewScore: job.min_interview_score,
      minCodingSolved: job.min_coding_solved,
      eligibleCount,
      notEligibleCount,
      pendingAssessmentCount,
      totalStudents: studentsReadiness.length,
      studentBreakdown
    });
  }

  return drives;
}

export default {
  DEFAULT_CONFIG,
  getScoringConfig,
  computeStudentReadiness,
  analyzeStudentSkillGap,
  generatePlacementImprovementPlan,
  evaluatePlacementDriveReadiness
};
