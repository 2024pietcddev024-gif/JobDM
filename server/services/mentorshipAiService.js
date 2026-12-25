import { GoogleGenerativeAI } from '@google/generative-ai';
import crypto from 'crypto';
import db from '../db.js';
import { generateAptitudeQuestion, generateCodingProblem } from './aiEngine.js';

const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const isValidGeminiKey = GEMINI_KEY && (GEMINI_KEY.startsWith('AIza') || GEMINI_KEY.startsWith('AQ.'));
const genAI = isValidGeminiKey ? new GoogleGenerativeAI(GEMINI_KEY) : null;

function getModel(temperature = 0.4) {
  if (!genAI) return null;
  const modelName = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  return genAI.getGenerativeModel({ model: modelName, generationConfig: { temperature } });
}

function parseJsonResponse(text) {
  const cleaned = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(cleaned);
}

/**
 * Normalize topic labels across modules (aptitude, coding, assignments, interviews)
 */
function normalizeTopicName(raw = '') {
  const t = String(raw || '').trim();
  if (!t) return 'General';
  return t;
}

/**
 * Map a requested teacher topic to aptitude_questions category/topic search terms
 */
function mapTopicSearchTerms(topic = '') {
  const t = topic.toLowerCase();
  if (t.includes('dsa') || t.includes('data struct')) return ['Data Structures & Algorithms', 'Arrays', 'Strings', 'Trees', 'Graphs', 'Dynamic Programming'];
  if (t.includes('dbms') || t.includes('sql') || t.includes('database')) return ['DBMS', 'SQL', 'Normalization'];
  if (t.includes('operating')) return ['Operating Systems', 'OS'];
  if (t.includes('network') || t.includes('dcn')) return ['Computer Networks', 'DCN'];
  if (t.includes('oop')) return ['OOPS'];
  if (t.includes('c++') || t.includes('cpp')) return ['C++'];
  if (t.includes('logic')) return ['Logical Reasoning'];
  if (t.includes('quant')) return ['Quantitative Aptitude'];
  if (t.includes('verbal')) return ['Verbal Ability'];
  if (t.includes('basic') || t.includes('program') || t.includes('python') || t.includes('java')) return ['Basic Coding', 'Arrays', 'Strings', topic];
  return [topic];
}

/**
 * Compute authoritative student performance analytics strictly from real DB records.
 */
export async function computeStudentPerformanceMetrics(studentId) {
  // 1. Assignment question_attempts (latest attempt per question + all attempts for mistake patterns)
  const qaRes = await db.query(`
    SELECT qa.id, qa.assignment_id, qa.assignment_question_id, qa.topic, qa.difficulty,
           qa.question_type, qa.evaluation_status, qa.score_percent, qa.time_spent_seconds,
           qa.attempted_at, aq.subtopic, aq.question_text
    FROM question_attempts qa
    JOIN assignment_questions aq ON aq.id = qa.assignment_question_id
    WHERE qa.student_user_id = $1
    ORDER BY qa.attempted_at DESC
  `, [studentId]);

  // 2. Aptitude attempts
  const aptRes = await db.query(`
    SELECT aa.id, aa.is_correct, aa.time_taken_seconds, aa.created_at,
           aq.category, aq.topic, aq.difficulty
    FROM aptitude_attempts aa
    JOIN aptitude_sessions s ON s.id = aa.session_id
    JOIN aptitude_questions aq ON aq.id = aa.question_id
    WHERE s.user_id = $1
    ORDER BY aa.created_at DESC
  `, [studentId]);

  // 3. Coding attempts
  const codingRes = await db.query(`
    SELECT ca.id, ca.problem_id, ca.language, ca.status, ca.created_at,
           cp.title, cp.topic, cp.difficulty
    FROM coding_attempts ca
    LEFT JOIN coding_problems cp ON cp.id = ca.problem_id
    WHERE ca.user_id = $1
    ORDER BY ca.created_at DESC
  `, [studentId]);

  // 4. Interviews
  const intRes = await db.query(`
    SELECT id, category, role, difficulty, overall_score, status, duration_minutes, created_at
    FROM interview_sessions
    WHERE user_id = $1 AND (status = 'COMPLETED' OR overall_score IS NOT NULL)
    ORDER BY created_at DESC
  `, [studentId]);

  // 5. Assignment completion summary
  const asRes = await db.query(`
    SELECT ast.*, a.title, a.topic, a.difficulty, a.task_kind
    FROM assignment_students ast
    JOIN assignments a ON a.id = ast.assignment_id
    WHERE ast.student_user_id = $1
    ORDER BY ast.due_date DESC
  `, [studentId]);

  // Aggregate topic-wise metrics across genuine attempts
  const topicMap = new Map();
  const ensureTopic = (name) => {
    const key = normalizeTopicName(name);
    if (!topicMap.has(key)) {
      topicMap.set(key, {
        topic: key,
        attempted: 0,
        correct: 0,
        incorrect: 0,
        partial: 0,
        totalTimeSeconds: 0,
        difficulties: new Set(),
        subtopicsWrong: {}
      });
    }
    return topicMap.get(key);
  };

  for (const r of qaRes.rows) {
    const bucket = ensureTopic(r.topic);
    bucket.attempted += 1;
    if (r.evaluation_status === 'CORRECT') bucket.correct += 1;
    else if (r.evaluation_status === 'PARTIAL') bucket.partial += 1;
    else {
      bucket.incorrect += 1;
      const sub = r.subtopic || r.topic;
      bucket.subtopicsWrong[sub] = (bucket.subtopicsWrong[sub] || 0) + 1;
    }
    bucket.totalTimeSeconds += Number(r.time_spent_seconds || 0);
    if (r.difficulty) bucket.difficulties.add(r.difficulty);
  }

  for (const r of aptRes.rows) {
    const bucket = ensureTopic(r.category || r.topic);
    bucket.attempted += 1;
    if (r.is_correct) bucket.correct += 1;
    else {
      bucket.incorrect += 1;
      const sub = r.topic || r.category;
      bucket.subtopicsWrong[sub] = (bucket.subtopicsWrong[sub] || 0) + 1;
    }
    bucket.totalTimeSeconds += Number(r.time_taken_seconds || 0);
    if (r.difficulty) bucket.difficulties.add(r.difficulty);
  }

  // Deduplicate coding problems by problem_id to avoid skewing accuracy by repeated test runs,
  // while still counting failed-only problems as incorrect
  const codingByProblem = new Map();
  for (const r of codingRes.rows) {
    const prev = codingByProblem.get(r.problem_id);
    if (!prev || r.status === 'solved') {
      codingByProblem.set(r.problem_id, r);
    }
  }
  for (const r of codingByProblem.values()) {
    const bucket = ensureTopic(r.topic || 'Coding');
    bucket.attempted += 1;
    if (r.status === 'solved') bucket.correct += 1;
    else {
      bucket.incorrect += 1;
      const sub = r.title || r.topic || 'Coding';
      bucket.subtopicsWrong[sub] = (bucket.subtopicsWrong[sub] || 0) + 1;
    }
    if (r.difficulty) bucket.difficulties.add(r.difficulty);
  }

  const topicBreakdown = Array.from(topicMap.values()).map((b) => {
    const weightedCorrect = b.correct + b.partial * 0.5;
    const accuracy = b.attempted > 0 ? Math.round((weightedCorrect / b.attempted) * 1000) / 10 : 0;
    const repeatedMistakes = Object.entries(b.subtopicsWrong)
      .sort((a, c) => c[1] - a[1])
      .slice(0, 4)
      .map(([subtopic, count]) => ({ subtopic, count }));
    return {
      topic: b.topic,
      attempted: b.attempted,
      correct: b.correct,
      incorrect: b.incorrect,
      partial: b.partial,
      accuracy,
      totalTimeSeconds: b.totalTimeSeconds,
      difficulties: Array.from(b.difficulties),
      repeatedMistakes
    };
  }).sort((a, b) => a.accuracy - b.accuracy);

  const totalAttempted = topicBreakdown.reduce((s, t) => s + t.attempted, 0);
  const totalCorrect = topicBreakdown.reduce((s, t) => s + t.correct, 0);
  const totalIncorrect = topicBreakdown.reduce((s, t) => s + t.incorrect, 0);
  const totalPartial = topicBreakdown.reduce((s, t) => s + t.partial, 0);
  const overallAccuracy = totalAttempted > 0
    ? Math.round(((totalCorrect + totalPartial * 0.5) / totalAttempted) * 1000) / 10
    : 0;

  const weakTopics = topicBreakdown.filter((t) => t.attempted >= 1 && t.accuracy < 70);
  const strongTopics = topicBreakdown.filter((t) => t.attempted >= 1 && t.accuracy >= 75);

  // Daily questions attempted over last 14 days
  const dailyMap = new Map();
  const addDaily = (dt, isCorrect) => {
    if (!dt) return;
    const day = new Date(dt).toISOString().slice(0, 10);
    if (!dailyMap.has(day)) dailyMap.set(day, { date: day, attempted: 0, correct: 0, incorrect: 0 });
    const d = dailyMap.get(day);
    d.attempted += 1;
    if (isCorrect) d.correct += 1;
    else d.incorrect += 1;
  };

  for (const r of qaRes.rows) addDaily(r.attempted_at, r.evaluation_status === 'CORRECT');
  for (const r of aptRes.rows) addDaily(r.created_at, r.is_correct);

  const dailyHistory = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((d) => ({
      ...d,
      accuracy: d.attempted > 0 ? Math.round((d.correct / d.attempted) * 100) : 0
    }));

  // Task completion counts
  const assignments = asRes.rows;
  const completedTasks = assignments.filter((a) => a.status === 'COMPLETED').length;
  const inProgressTasks = assignments.filter((a) => a.status === 'IN_PROGRESS').length;
  const overdueTasks = assignments.filter((a) => a.status === 'OVERDUE' || (a.status !== 'COMPLETED' && new Date(a.due_date) < new Date())).length;
  const pendingTasks = assignments.filter((a) => a.status !== 'COMPLETED').length;

  return {
    summary: {
      totalAttempted,
      totalCorrect,
      totalIncorrect,
      totalPartial,
      overallAccuracy,
      totalAssignments: assignments.length,
      completedTasks,
      inProgressTasks,
      pendingTasks,
      overdueTasks,
      totalInterviews: intRes.rows.length,
      avgInterviewScore: intRes.rows.length > 0
        ? Math.round((intRes.rows.reduce((s, r) => s + Number(r.overall_score || 0), 0) / intRes.rows.length) * 10) / 10
        : null,
      codingSolvedCount: Array.from(codingByProblem.values()).filter((c) => c.status === 'solved').length
    },
    topicBreakdown,
    weakTopics,
    strongTopics,
    dailyHistory,
    recentAttempts: qaRes.rows.slice(0, 20),
    interviews: intRes.rows
  };
}

/**
 * Build questions for a teacher assignment by reusing existing question banks
 * (`aptitude_questions`, `coding_problems`) and generating any remaining questions via AI.
 */
export async function buildAssignmentQuestions({
  topic,
  subtopics = [],
  difficulty = 'Medium',
  questionType = 'MCQ',
  count = 5
}) {
  const targetCount = Math.min(Math.max(parseInt(count, 10) || 5, 1), 30);
  const searchTerms = mapTopicSearchTerms(topic);
  const collected = [];

  const wantCoding = questionType === 'CODING' || (questionType === 'MIXED' && targetCount >= 2);
  const codingTarget = questionType === 'CODING' ? targetCount : (wantCoding ? Math.max(1, Math.floor(targetCount / 3)) : 0);
  const mcqOrConceptTarget = targetCount - codingTarget;

  // 1. Reuse coding_problems if requested
  if (codingTarget > 0) {
    const diffCond = difficulty && difficulty !== 'Mixed' ? 'AND difficulty = $2' : '';
    const params = difficulty && difficulty !== 'Mixed'
      ? [searchTerms.map((s) => `%${s}%`), difficulty]
      : [searchTerms.map((s) => `%${s}%`)];

    const cpRes = await db.query(
      `SELECT cp.*,
        (SELECT COALESCE(json_agg(json_build_object('input', tc.input, 'expectedOutput', tc.expected_output, 'isHidden', tc.is_hidden, 'explanation', tc.explanation)), '[]'::json)
         FROM coding_test_cases tc WHERE tc.problem_id = cp.id) as test_cases
       FROM coding_problems cp
       WHERE (cp.topic ILIKE ANY($1) OR cp.title ILIKE ANY($1)) ${diffCond}
       ORDER BY RANDOM() LIMIT ${codingTarget}`,
      params
    );

    for (const row of cpRes.rows) {
      collected.push({
        question_type: 'CODING',
        topic: row.topic || topic,
        subtopic: subtopics[0] || row.topic || topic,
        difficulty: row.difficulty || difficulty,
        coding_problem_id: row.id,
        aptitude_question_id: null,
        question_text: `${row.title}\n\n${row.description}\n\nInput Format: ${row.input_format || 'Standard'}\nOutput Format: ${row.output_format || 'Standard'}`,
        options: null,
        correct_answer: null,
        explanation: Array.isArray(row.hints) ? row.hints.join(' ') : null,
        starter_code: row.starter_code || {},
        test_cases: row.test_cases || []
      });
    }

    // Generate remaining coding problems if DB had fewer
    while (collected.filter((q) => q.question_type === 'CODING').length < codingTarget) {
      try {
        const gen = await generateCodingProblem({
          topic: subtopics[0] || topic,
          difficulty: difficulty === 'Mixed' ? 'Medium' : difficulty,
          pastQA: collected.map((c) => c.question_text)
        });
        const newId = 'assign-' + crypto.randomUUID();
        await db.query(
          `INSERT INTO coding_problems (id, title, topic, difficulty, description, input_format, output_format, constraints, hints, starter_code, wrapper_metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            newId, gen.title, topic, difficulty === 'Mixed' ? 'Medium' : difficulty,
            gen.description, gen.inputFormat || '', gen.outputFormat || '',
            JSON.stringify(gen.constraints || []), JSON.stringify(gen.hints || []),
            JSON.stringify(gen.starterCode || {}), JSON.stringify({ sourceType: 'assignment_ai' })
          ]
        );
        for (let i = 0; i < (gen.testCases || []).length; i++) {
          const tc = gen.testCases[i];
          await db.query(
            `INSERT INTO coding_test_cases (id, problem_id, input, expected_output, is_hidden, explanation)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [crypto.randomUUID(), newId, String(tc.input ?? ''), String(tc.expectedOutput ?? ''), i >= 2, tc.explanation || null]
          );
        }
        collected.push({
          question_type: 'CODING',
          topic,
          subtopic: subtopics[0] || topic,
          difficulty: difficulty === 'Mixed' ? 'Medium' : difficulty,
          coding_problem_id: newId,
          aptitude_question_id: null,
          question_text: `${gen.title}\n\n${gen.description}`,
          options: null,
          correct_answer: null,
          explanation: (gen.hints || []).join(' '),
          starter_code: gen.starterCode || {},
          test_cases: gen.testCases || []
        });
      } catch (err) {
        console.warn('[mentorshipAiService] coding generation fallback:', err.message);
        break;
      }
    }
  }

  // 2. Conceptual / Interview short-answer questions
  if (questionType === 'CONCEPTUAL') {
    const model = getModel(0.6);
    if (model) {
      try {
        const prompt = `Generate ${mcqOrConceptTarget} technical/interview short-answer practice questions on topic "${topic}"${subtopics.length ? ` focusing on subtopics: ${subtopics.join(', ')}` : ''} at ${difficulty} difficulty.
Return ONLY a JSON array of objects:
[{"question":"...","subtopic":"...","difficulty":"${difficulty === 'Mixed' ? 'Medium' : difficulty}","idealAnswer":"2-4 sentence model answer","explanation":"Key evaluation rubric points"}]`;
        const res = await model.generateContent(prompt);
        const items = parseJsonResponse(res.response.text());
        for (const item of (Array.isArray(items) ? items : []).slice(0, mcqOrConceptTarget)) {
          collected.push({
            question_type: 'CONCEPTUAL',
            topic,
            subtopic: item.subtopic || subtopics[0] || topic,
            difficulty: item.difficulty || (difficulty === 'Mixed' ? 'Medium' : difficulty),
            aptitude_question_id: null,
            coding_problem_id: null,
            question_text: item.question,
            options: null,
            correct_answer: item.idealAnswer,
            explanation: item.explanation || item.idealAnswer,
            starter_code: null,
            test_cases: null
          });
        }
      } catch (err) {
        console.warn('[mentorshipAiService] conceptual AI gen error:', err.message);
      }
    }
    while (collected.length < targetCount) {
      const idx = collected.length + 1;
      const focus = subtopics[idx % Math.max(1, subtopics.length)] || topic;
      collected.push({
        question_type: 'CONCEPTUAL',
        topic,
        subtopic: focus,
        difficulty: difficulty === 'Mixed' ? 'Medium' : difficulty,
        aptitude_question_id: null,
        coding_problem_id: null,
        question_text: `Explain the core principles, trade-offs, and a real-world use case of ${focus} in ${topic} (Question ${idx}).`,
        options: null,
        correct_answer: `A strong answer defines ${focus}, explains its mechanics/complexity or architecture, discusses trade-offs, and gives a concrete example.`,
        explanation: `Evaluates clarity, technical depth, and practical trade-offs for ${focus}.`,
        starter_code: null,
        test_cases: null
      });
    }
    return collected;
  }

  // 3. Reuse aptitude_questions for MCQ / MIXED remainder
  if (mcqOrConceptTarget > 0) {
    const patterns = searchTerms.map((s) => `%${s}%`);
    const diffCond = difficulty && difficulty !== 'Mixed' ? 'AND difficulty = $2' : '';
    const params = difficulty && difficulty !== 'Mixed' ? [patterns, difficulty] : [patterns];

    const aqRes = await db.query(
      `SELECT id, category, topic, difficulty, question, options, correct_answer, explanation
       FROM aptitude_questions
       WHERE (category ILIKE ANY($1) OR topic ILIKE ANY($1)) ${diffCond}
       ORDER BY RANDOM() LIMIT ${mcqOrConceptTarget}`,
      params
    );

    for (const row of aqRes.rows) {
      const opts = typeof row.options === 'string' ? JSON.parse(row.options) : row.options;
      collected.push({
        question_type: 'MCQ',
        topic: row.category || topic,
        subtopic: row.topic || subtopics[0] || topic,
        difficulty: row.difficulty || difficulty,
        aptitude_question_id: row.id,
        coding_problem_id: null,
        question_text: row.question,
        options: opts,
        correct_answer: row.correct_answer,
        explanation: row.explanation,
        starter_code: null,
        test_cases: null
      });
    }

    // Generate remaining MCQs via AI Engine and persist into aptitude_questions for reuse
    const remaining = targetCount - collected.length;
    if (remaining > 0) {
      const model = getModel(0.7);
      if (model) {
        try {
          const prompt = `Generate ${remaining} unique multiple-choice practice questions on "${topic}"${subtopics.length ? ` (subtopics: ${subtopics.join(', ')})` : ''} at ${difficulty} difficulty.
Return ONLY a JSON array:
[{"question":"...","subtopic":"...","difficulty":"${difficulty === 'Mixed' ? 'Medium' : difficulty}","options":["opt A","opt B","opt C","opt D"],"correctIndex":0,"explanation":"..."}]`;
          const res = await model.generateContent(prompt);
          const items = parseJsonResponse(res.response.text());
          for (const item of (Array.isArray(items) ? items : []).slice(0, remaining)) {
            if (!Array.isArray(item.options) || item.options.length < 2) continue;
            const correctAns = item.options[item.correctIndex ?? 0] || item.options[0];
            const ins = await db.query(
              `INSERT INTO aptitude_questions (category, topic, difficulty, question, options, correct_answer, explanation)
               VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
              [
                topic,
                item.subtopic || subtopics[0] || topic,
                item.difficulty || (difficulty === 'Mixed' ? 'Medium' : difficulty),
                item.question,
                JSON.stringify(item.options),
                correctAns,
                item.explanation || ''
              ]
            );
            collected.push({
              question_type: 'MCQ',
              topic,
              subtopic: item.subtopic || subtopics[0] || topic,
              difficulty: item.difficulty || (difficulty === 'Mixed' ? 'Medium' : difficulty),
              aptitude_question_id: ins.rows[0].id,
              coding_problem_id: null,
              question_text: item.question,
              options: item.options,
              correct_answer: correctAns,
              explanation: item.explanation || '',
              starter_code: null,
              test_cases: null
            });
          }
        } catch (err) {
          console.warn('[mentorshipAiService] batch MCQ AI gen fallback:', err.message);
        }
      }

      // Single-question fallback via existing generateAptitudeQuestion
      while (collected.length < targetCount) {
        try {
          const gen = await generateAptitudeQuestion({
            category: topic,
            difficulty: difficulty === 'Mixed' ? 'Medium' : difficulty,
            pastQA: collected.map((c) => c.question_text)
          });
          const correctAns = gen.options[gen.correctAnswer] || gen.options[0];
          const ins = await db.query(
            `INSERT INTO aptitude_questions (category, topic, difficulty, question, options, correct_answer, explanation)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [topic, gen.concept || topic, gen.difficulty || 'Medium', gen.question, JSON.stringify(gen.options), correctAns, gen.explanation || '']
          );
          collected.push({
            question_type: 'MCQ',
            topic,
            subtopic: gen.concept || topic,
            difficulty: gen.difficulty || 'Medium',
            aptitude_question_id: ins.rows[0].id,
            coding_problem_id: null,
            question_text: gen.question,
            options: gen.options,
            correct_answer: correctAns,
            explanation: gen.explanation || '',
            starter_code: null,
            test_cases: null
          });
        } catch (err) {
          console.warn('[mentorshipAiService] generateAptitudeQuestion failed:', err.message);
          break;
        }
      }
    }
  }

  return collected;
}

/**
 * Evaluate a conceptual / short-answer submission
 */
export async function evaluateConceptualAnswer({ questionText, expectedAnswer, studentAnswer, topic, difficulty }) {
  const cleanAnswer = String(studentAnswer || '').trim();
  if (!cleanAnswer) {
    return { evaluationStatus: 'INCORRECT', scorePercent: 0, feedback: 'No answer provided.' };
  }

  const model = getModel(0.2);
  if (model) {
    try {
      const prompt = `Evaluate this student's ${difficulty} ${topic} answer.
Question: ${questionText}
Reference Answer: ${expectedAnswer || 'Standard technical explanation'}
Student Answer: ${cleanAnswer}

Return ONLY valid JSON:
{"evaluationStatus":"CORRECT" | "PARTIAL" | "INCORRECT","scorePercent":0-100,"feedback":"2 concise sentences explaining accuracy and what to improve"}`;
      const res = await model.generateContent(prompt);
      const parsed = parseJsonResponse(res.response.text());
      const status = ['CORRECT', 'PARTIAL', 'INCORRECT'].includes(parsed.evaluationStatus)
        ? parsed.evaluationStatus
        : (parsed.scorePercent >= 75 ? 'CORRECT' : parsed.scorePercent >= 40 ? 'PARTIAL' : 'INCORRECT');
      return {
        evaluationStatus: status,
        scorePercent: Math.min(100, Math.max(0, Number(parsed.scorePercent ?? 50))),
        feedback: parsed.feedback || 'Evaluated.'
      };
    } catch (err) {
      console.warn('[mentorshipAiService] conceptual evaluation fallback:', err.message);
    }
  }

  // Deterministic keyword-overlap fallback
  const refWords = new Set(String(expectedAnswer || topic).toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  const ansWords = new Set(cleanAnswer.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  let overlap = 0;
  for (const w of refWords) if (ansWords.has(w)) overlap++;
  const ratio = refWords.size > 0 ? overlap / Math.min(refWords.size, 8) : (cleanAnswer.length > 40 ? 0.7 : 0.3);
  const scorePercent = Math.min(100, Math.round(ratio * 100));
  const evaluationStatus = scorePercent >= 70 ? 'CORRECT' : scorePercent >= 35 ? 'PARTIAL' : 'INCORRECT';
  return {
    evaluationStatus,
    scorePercent,
    feedback: evaluationStatus === 'CORRECT'
      ? 'Good explanation covering key concepts.'
      : 'Partially addresses the concept; include clearer mechanics, trade-offs, and an example.'
  };
}

/**
 * Generate real-data-backed AI Recommendations & Learning Plan for a student.
 * Strictly refuses to fabricate performance metrics if the student has 0 attempts.
 */
export async function generateStudentWeakTopicAnalysis(studentId, teacherId = null) {
  const metrics = await computeStudentPerformanceMetrics(studentId);
  if (metrics.summary.totalAttempted === 0 && metrics.summary.totalInterviews === 0) {
    return {
      hasData: false,
      metrics,
      recommendations: [],
      learningPlan: null,
      message: 'No recorded question attempts or interviews found yet. Complete at least one practice task or assessment to unlock data-backed AI analysis.'
    };
  }

  const candidateWeak = metrics.weakTopics.length > 0
    ? metrics.weakTopics
    : metrics.topicBreakdown.slice(0, 2);

  let aiRecs = [];
  let aiPlan = null;

  const model = getModel(0.35);
  if (model && candidateWeak.length > 0) {
    try {
      const evidencePayload = candidateWeak.slice(0, 5).map((t) => ({
        topic: t.topic,
        attempted: t.attempted,
        correct: t.correct,
        incorrect: t.incorrect,
        accuracyPercent: t.accuracy,
        repeatedMistakes: t.repeatedMistakes
      }));

      const prompt = `You are an academic mentor AI analyzing REAL recorded performance for a student.
STRICT RULE: Only cite numbers present in the data below. Do NOT invent metrics.

Recorded Topic Performance:
${JSON.stringify(evidencePayload, null, 2)}

Overall Accuracy: ${metrics.summary.overallAccuracy}% across ${metrics.summary.totalAttempted} recorded attempts.

Return ONLY valid JSON:
{
  "recommendations": [
    {
      "title": "Practice 10 additional DBMS questions",
      "topic": "DBMS",
      "subtopics": ["Normalization", "SQL Joins"],
      "recommendedCount": 10,
      "difficulty": "Medium",
      "reason": "Student answered 8/20 correctly (40% accuracy) with repeated mistakes in Normalization."
    }
  ],
  "learningPlan": {
    "title": "Weekly Targeted Recovery Plan",
    "planType": "WEEKLY",
    "steps": [
      {
        "order": 1,
        "topic": "DBMS",
        "practiceCount": 10,
        "difficulty": "Medium",
        "learningObjectives": ["Master 3NF/BCNF normalization", "Practice multi-table SQL joins"],
        "checkpoint": "Achieve >= 75% accuracy on a 10-question DBMS set"
      }
    ]
  }
}`;
      const res = await model.generateContent(prompt);
      const parsed = parseJsonResponse(res.response.text());
      aiRecs = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
      aiPlan = parsed.learningPlan || null;
    } catch (err) {
      console.warn('[mentorshipAiService] AI analysis fallback to deterministic rules:', err.message);
    }
  }

  // Deterministic real-data fallback if Gemini was unavailable or returned empty
  if (aiRecs.length === 0) {
    aiRecs = candidateWeak.slice(0, 4).map((t) => {
      const subList = t.repeatedMistakes.map((m) => m.subtopic).filter(Boolean);
      const count = t.accuracy < 50 ? 10 : 5;
      const diff = t.accuracy < 50 ? 'Easy' : 'Medium';
      return {
        title: `Practice ${count} additional ${t.topic} questions`,
        topic: t.topic,
        subtopics: subList.length ? subList : [t.topic],
        recommendedCount: count,
        difficulty: diff,
        reason: `Recorded ${t.correct}/${t.attempted} correct (${t.accuracy}% accuracy)${subList.length ? ` with mistakes in ${subList.join(', ')}` : ''}.`
      };
    });
  }

  if (!aiPlan && aiRecs.length > 0) {
    aiPlan = {
      title: 'Personalized Weak-Topic Improvement Plan',
      planType: 'WEEKLY',
      steps: aiRecs.map((rec, idx) => ({
        order: idx + 1,
        topic: rec.topic,
        practiceCount: rec.recommendedCount,
        difficulty: rec.difficulty,
        learningObjectives: [
          `Revise core concepts in ${(rec.subtopics || [rec.topic]).join(', ')}`,
          `Complete ${rec.recommendedCount} ${rec.difficulty} practice questions`
        ],
        checkpoint: `Reach >= 75% accuracy in ${rec.topic}`,
        completed: false
      }))
    };
  }

  // Persist recommendations into ai_recommendations (dedupe/avoid flooding duplicates)
  const savedRecs = [];
  for (const rec of aiRecs.slice(0, 5)) {
    const matchedTopic = metrics.topicBreakdown.find((t) => t.topic.toLowerCase() === String(rec.topic).toLowerCase()) || candidateWeak[0];
    const evidence = matchedTopic
      ? {
          attempted: matchedTopic.attempted,
          correct: matchedTopic.correct,
          incorrect: matchedTopic.incorrect,
          accuracy: matchedTopic.accuracy,
          repeatedMistakes: matchedTopic.repeatedMistakes
        }
      : {};

    const ins = await db.query(
      `INSERT INTO ai_recommendations (
        student_user_id, teacher_user_id, title, topic, subtopics, recommended_count,
        difficulty, reason, evidence_metrics, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING_REVIEW')
      RETURNING *`,
      [
        studentId,
        teacherId,
        rec.title,
        rec.topic,
        JSON.stringify(rec.subtopics || []),
        Math.min(30, Math.max(1, parseInt(rec.recommendedCount, 10) || 5)),
        ['Easy', 'Medium', 'Hard', 'Mixed'].includes(rec.difficulty) ? rec.difficulty : 'Medium',
        rec.reason,
        JSON.stringify(evidence)
      ]
    );
    savedRecs.push(ins.rows[0]);
  }

  let savedPlan = null;
  if (aiPlan) {
    const planIns = await db.query(
      `INSERT INTO learning_plans (
        student_user_id, teacher_user_id, plan_type, title, weak_topics, steps, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'DRAFT')
      RETURNING *`,
      [
        studentId,
        teacherId,
        aiPlan.planType === 'DAILY' ? 'DAILY' : 'WEEKLY',
        aiPlan.title,
        JSON.stringify(candidateWeak.map((w) => ({ topic: w.topic, accuracy: w.accuracy, attempted: w.attempted }))),
        JSON.stringify(aiPlan.steps || [])
      ]
    );
    savedPlan = planIns.rows[0];
  }

  return {
    hasData: true,
    metrics,
    recommendations: savedRecs,
    learningPlan: savedPlan
  };
}

/**
 * AI Teacher Assistant — summarizes real student data, drafts assignments, weekly summaries, etc.
 */
export async function teacherAssistantRespond({ teacherId, studentId = null, prompt = '', action = 'SUMMARY' }) {
  let studentContext = null;
  if (studentId) {
    const uRes = await db.query('SELECT id, full_name, email, target_role FROM users WHERE id = $1', [studentId]);
    const metrics = await computeStudentPerformanceMetrics(studentId);
    studentContext = {
      student: uRes.rows[0] || { id: studentId },
      metrics
    };
  }

  const model = getModel(0.4);
  if (model) {
    try {
      const sysPrompt = `You are an AI Teaching Assistant in InterviewIQ helping a teacher mentor students.
Action requested: ${action}
Teacher prompt: ${prompt || 'Provide a helpful mentorship summary and next-step recommendation.'}
${studentContext ? `Real Recorded Student Performance:\n${JSON.stringify({
  studentName: studentContext.student.full_name,
  summary: studentContext.metrics.summary,
  weakTopics: studentContext.metrics.weakTopics,
  strongTopics: studentContext.metrics.strongTopics,
  dailyHistory: studentContext.metrics.dailyHistory.slice(-7)
}, null, 2)}` : 'No specific student selected; provide general pedagogical guidance.'}

RULES:
1. Only cite numbers actually present in the recorded performance JSON above. Never invent student scores or counts.
2. You are an assistant: you cannot change official grades or mark tasks complete.
3. Also suggest a structured draft assignment the teacher can review & publish if helpful.

Return ONLY valid JSON:
{
  "reply": "Clear, structured markdown response for the teacher",
  "draftAssignment": {
    "title": "...",
    "topic": "...",
    "subtopics": ["..."],
    "difficulty": "Medium",
    "questionType": "MCQ",
    "questionCount": 5,
    "instructions": "..."
  }
}`;
      const res = await model.generateContent(sysPrompt);
      return parseJsonResponse(res.response.text());
    } catch (err) {
      console.warn('[mentorshipAiService] teacherAssistant fallback:', err.message);
    }
  }

  if (!studentContext || studentContext.metrics.summary.totalAttempted === 0) {
    return {
      reply: studentContext
        ? `${studentContext.student.full_name || 'This student'} has 0 recorded question attempts so far. Assign an introductory diagnostic daily task (5–10 Easy/Medium questions) to gather baseline topic accuracy.`
        : 'Select a connected student to generate a data-backed performance summary, weak-topic breakdown, or draft practice assignment.',
      draftAssignment: {
        title: 'Diagnostic Foundation Check',
        topic: 'Data Structures & Algorithms',
        subtopics: ['Arrays', 'Time Complexity'],
        difficulty: 'Easy',
        questionType: 'MCQ',
        questionCount: 5,
        instructions: 'Complete all 5 questions without skipping to establish your topic baseline.'
      }
    };
  }

  const s = studentContext.metrics.summary;
  const weak = studentContext.metrics.weakTopics[0];
  return {
    reply: `**${studentContext.student.full_name} — Performance Summary**\n- Attempted: **${s.totalAttempted}** questions (**${s.totalCorrect}** correct, **${s.overallAccuracy}%** accuracy)\n- Tasks Completed: **${s.completedTasks}/${s.totalAssignments}** (${s.overdueTasks} overdue)\n- ${weak ? `Primary Weak Topic: **${weak.topic}** (${weak.accuracy}% accuracy across ${weak.attempted} attempts)` : 'No weak topics (<70%) detected yet.'}`,
    draftAssignment: weak ? {
      title: `${weak.topic} Targeted Practice`,
      topic: weak.topic,
      subtopics: weak.repeatedMistakes.map((m) => m.subtopic).slice(0, 3),
      difficulty: weak.accuracy < 50 ? 'Easy' : 'Medium',
      questionType: 'MCQ',
      questionCount: 5,
      instructions: `Focus on reviewing mistakes in ${weak.topic} before answering.`
    } : null
  };
}

/**
 * AI Student Study Assistant — explains concepts, explains incorrect attempts, hints, step-by-step solutions.
 */
export async function studentStudyAssistantRespond({ studentId, prompt = '', mode = 'EXPLAIN', questionAttemptId = null }) {
  let attemptContext = null;
  if (questionAttemptId) {
    const qRes = await db.query(`
      SELECT qa.*, aq.question_text, aq.options, aq.correct_answer, aq.explanation
      FROM question_attempts qa
      JOIN assignment_questions aq ON aq.id = qa.assignment_question_id
      WHERE qa.id = $1 AND qa.student_user_id = $2
    `, [questionAttemptId, studentId]);
    if (qRes.rows.length > 0) attemptContext = qRes.rows[0];
  }

  const metrics = await computeStudentPerformanceMetrics(studentId);
  const model = getModel(0.5);

  if (model) {
    try {
      const fullPrompt = `You are the InterviewIQ Student AI Study Assistant.
Mode: ${mode} (EXPLAIN | HINT | STEP_BY_STEP | WRONG_ANSWER | PRACTICE)
Student Question / Request: ${prompt || 'Help me understand what I should revise next.'}
${attemptContext ? `Specific Question Attempt Context:\nQuestion: ${attemptContext.question_text}\nStudent Answer: ${attemptContext.submitted_answer || attemptContext.submitted_code || 'N/A'}\nCorrect/Reference Answer: ${attemptContext.correct_answer || 'N/A'}\nEvaluation: ${attemptContext.evaluation_status}` : ''}
Student's Real Weak Topics: ${JSON.stringify(metrics.weakTopics.slice(0, 3).map((w) => ({ topic: w.topic, accuracy: w.accuracy, attempted: w.attempted })))}

Provide a clear, encouraging, step-by-step educational response. If mode is HINT, give a helpful hint WITHOUT revealing the direct final answer. Return plain markdown text.`;
      const res = await model.generateContent(fullPrompt);
      return {
        reply: res.response.text(),
        weakTopics: metrics.weakTopics.slice(0, 3)
      };
    } catch (err) {
      console.warn('[mentorshipAiService] studentAssistant fallback:', err.message);
    }
  }

  if (attemptContext) {
    return {
      reply: `### Review: ${attemptContext.topic}\n**Question:** ${attemptContext.question_text}\n\n- **Your Answer:** ${attemptContext.submitted_answer || 'N/A'}\n- **Status:** ${attemptContext.evaluation_status}\n${mode !== 'HINT' && attemptContext.correct_answer ? `- **Expected Answer:** ${attemptContext.correct_answer}\n` : ''}${attemptContext.explanation ? `\n**Explanation:** ${attemptContext.explanation}` : ''}`,
      weakTopics: metrics.weakTopics.slice(0, 3)
    };
  }

  const topWeak = metrics.weakTopics[0];
  return {
    reply: topWeak
      ? `Based on your recorded attempts, your lowest accuracy is in **${topWeak.topic}** (${topWeak.accuracy}% across ${topWeak.attempted} attempts). Focus on breaking problems down step by step and reviewing missed concepts before starting your next practice set.`
      : 'Ask me to explain any DSA, DBMS, OS, CN, OOPS, Aptitude, or Interview concept, or select one of your past attempts for a step-by-step breakdown.',
    weakTopics: metrics.weakTopics.slice(0, 3)
  };
}

export default {
  computeStudentPerformanceMetrics,
  buildAssignmentQuestions,
  evaluateConceptualAnswer,
  generateStudentWeakTopicAnalysis,
  teacherAssistantRespond,
  studentStudyAssistantRespond
};
