import express from 'express';
import db from '../db.js';
import { authenticateToken } from './auth.js';
import { loadCampusContext, requireCampusUser } from '../middleware/campusAuth.js';
import {
  getScoringConfig,
  computeStudentReadiness,
  analyzeStudentSkillGap,
  generatePlacementImprovementPlan,
  evaluatePlacementDriveReadiness
} from '../services/placementReadinessService.js';

const router = express.Router();

router.use(authenticateToken);
router.use(loadCampusContext);

const requireAdmin = (req, res, next) => {
  const role = req.campusContext?.system_role;
  if (role !== 'COLLEGE_ADMIN' && role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Forbidden: College Admin privileges required.' });
  }
  next();
};

const requireTeacherOrAdmin = (req, res, next) => {
  const role = req.campusContext?.system_role;
  if (role !== 'TUTOR' && role !== 'COLLEGE_ADMIN' && role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Forbidden: Teacher or Admin privileges required.' });
  }
  next();
};

async function getCollegeStudentsList(collegeId, { departmentId, batchId, academicYear, search } = {}) {
  let query = `
    SELECT DISTINCT ON (u.id) u.id, u.full_name, u.email, cu.department_id, se.batch_id, b.academic_year
    FROM campus_users cu
    JOIN users u ON u.id = cu.user_id
    LEFT JOIN student_enrollments se ON se.student_user_id = u.id AND se.status = 'ACTIVE'
    LEFT JOIN batches b ON b.id = se.batch_id AND b.college_id = $1
    WHERE cu.college_id = $1 AND cu.system_role = 'STUDENT' AND cu.status = 'ACTIVE'
  `;
  const params = [collegeId];
  let idx = 2;

  if (departmentId && departmentId !== 'ALL') {
    query += ` AND cu.department_id = $${idx++}`;
    params.push(departmentId);
  }
  if (batchId && batchId !== 'ALL') {
    query += ` AND se.batch_id = $${idx++}`;
    params.push(batchId);
  }
  if (academicYear && academicYear !== 'ALL') {
    query += ` AND b.academic_year = $${idx++}`;
    params.push(academicYear);
  }
  if (search && search.trim()) {
    query += ` AND (LOWER(u.full_name) LIKE $${idx} OR LOWER(u.email) LIKE $${idx} OR LOWER(COALESCE(cu.roll_number,'')) LIKE $${idx})`;
    params.push(`%${search.trim().toLowerCase()}%`);
    idx++;
  }
  query += ` ORDER BY u.id, se.enrolled_at DESC NULLS LAST`;

  const res = await db.query(query, params);
  return res.rows;
}

// ============================================================================
// 1. REFERENCE ROLE SKILL PROFILES
// ============================================================================
router.get('/roles', async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM role_skill_profiles ORDER BY role_name ASC');
    res.json({ roles: result.rows });
  } catch (err) {
    console.error('[GET /placement-readiness/roles]', err);
    res.status(500).json({ error: 'Failed to load role skill profiles' });
  }
});

// ============================================================================
// 2. ADMIN: SCORING CONFIG
// ============================================================================
router.get('/config', requireCampusUser, requireAdmin, async (req, res) => {
  try {
    const config = await getScoringConfig(req.campusContext.college_id);
    res.json({ config });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load scoring configuration' });
  }
});

router.put('/config', requireCampusUser, requireAdmin, async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const {
    weight_interview = 30,
    weight_coding = 25,
    weight_aptitude = 25,
    weight_communication = 20,
    min_dimensions_required = 2,
    threshold_ready = 75,
    threshold_nearly_ready = 55
  } = req.body;

  try {
    const upd = await db.query(
      `INSERT INTO readiness_scoring_configs (
        college_id, weight_interview, weight_coding, weight_aptitude, weight_communication,
        min_dimensions_required, threshold_ready, threshold_nearly_ready, updated_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (college_id) DO UPDATE SET
        weight_interview = EXCLUDED.weight_interview,
        weight_coding = EXCLUDED.weight_coding,
        weight_aptitude = EXCLUDED.weight_aptitude,
        weight_communication = EXCLUDED.weight_communication,
        min_dimensions_required = EXCLUDED.min_dimensions_required,
        threshold_ready = EXCLUDED.threshold_ready,
        threshold_nearly_ready = EXCLUDED.threshold_nearly_ready,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW()
      RETURNING *`,
      [
        collegeId,
        Number(weight_interview),
        Number(weight_coding),
        Number(weight_aptitude),
        Number(weight_communication),
        Math.min(4, Math.max(1, parseInt(min_dimensions_required, 10) || 2)),
        Number(threshold_ready),
        Number(threshold_nearly_ready),
        req.user.id
      ]
    );
    res.json({ config: upd.rows[0] });
  } catch (err) {
    console.error('[PUT /placement-readiness/config]', err);
    res.status(500).json({ error: 'Failed to update scoring configuration' });
  }
});

// ============================================================================
// 3. ADMIN: OVERVIEW DASHBOARD (Real DB metrics, filters, charts)
// ============================================================================
router.get('/admin/overview', requireCampusUser, requireAdmin, async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { departmentId, batchId, academicYear, search } = req.query;

  try {
    const config = await getScoringConfig(collegeId);
    const studentRows = await getCollegeStudentsList(collegeId, { departmentId, batchId, academicYear, search });
    const records = [];
    for (const sr of studentRows) {
      const r = await computeStudentReadiness(sr.id, collegeId, { config });
      if (r) records.push(r);
    }

    const totalStudents = records.length;
    const assessed = records.filter((r) => r.readiness.classification !== 'ASSESSMENT_PENDING');
    const placementReady = records.filter((r) => r.readiness.classification === 'PLACEMENT_READY');
    const nearlyReady = records.filter((r) => r.readiness.classification === 'NEARLY_READY');
    const needsImprovement = records.filter((r) => r.readiness.classification === 'NEEDS_IMPROVEMENT');
    const assessmentPending = records.filter((r) => r.readiness.classification === 'ASSESSMENT_PENDING');
    const inTraining = records.filter((r) => r.readiness.inTraining);
    const improved = records.filter((r) => r.readiness.improved);

    // Active placement drives eligibility (strictly separate from readiness)
    const driveReadiness = await evaluatePlacementDriveReadiness(collegeId, records);
    const eligibleStudentIds = new Set();
    for (const d of driveReadiness) {
      for (const sb of d.studentBreakdown) {
        if (sb.eligibilityStatus === 'ELIGIBLE' || sb.eligibilityStatus === 'ALREADY_APPLIED') {
          eligibleStudentIds.add(sb.studentId);
        }
      }
    }

    // Averages across genuinely assessed students only
    const avgOf = (arr) => {
      const vals = arr.filter((v) => v != null);
      return vals.length > 0 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    };

    const dimensionAverages = {
      interview: avgOf(records.map((r) => r.readiness.dimensionScores.interview)),
      coding: avgOf(records.map((r) => r.readiness.dimensionScores.coding)),
      aptitude: avgOf(records.map((r) => r.readiness.dimensionScores.aptitude)),
      communication: avgOf(records.map((r) => r.readiness.dimensionScores.communication))
    };

    // Department comparison
    const deptMap = new Map();
    for (const r of records) {
      const key = r.student.departmentName || 'Unassigned';
      if (!deptMap.has(key)) {
        deptMap.set(key, {
          departmentId: r.student.departmentId,
          department: key,
          totalStudents: 0,
          assessed: 0,
          placementReady: 0,
          nearlyReady: 0,
          needsImprovement: 0,
          assessmentPending: 0,
          interviewScores: [],
          codingScores: [],
          aptitudeScores: [],
          weakTopicCounts: {}
        });
      }
      const d = deptMap.get(key);
      d.totalStudents += 1;
      if (r.readiness.classification !== 'ASSESSMENT_PENDING') d.assessed += 1;
      if (r.readiness.classification === 'PLACEMENT_READY') d.placementReady += 1;
      else if (r.readiness.classification === 'NEARLY_READY') d.nearlyReady += 1;
      else if (r.readiness.classification === 'NEEDS_IMPROVEMENT') d.needsImprovement += 1;
      else d.assessmentPending += 1;
      if (r.readiness.dimensionScores.interview != null) d.interviewScores.push(r.readiness.dimensionScores.interview);
      if (r.readiness.dimensionScores.coding != null) d.codingScores.push(r.readiness.dimensionScores.coding);
      if (r.readiness.dimensionScores.aptitude != null) d.aptitudeScores.push(r.readiness.dimensionScores.aptitude);
      for (const w of r.weakSkills) d.weakTopicCounts[w.skill] = (d.weakTopicCounts[w.skill] || 0) + 1;
    }

    const departmentComparison = Array.from(deptMap.values()).map((d) => ({
      departmentId: d.departmentId,
      department: d.department,
      totalStudents: d.totalStudents,
      assessed: d.assessed,
      placementReady: d.placementReady,
      nearlyReady: d.nearlyReady,
      needsImprovement: d.needsImprovement,
      assessmentPending: d.assessmentPending,
      avgInterviewScore: avgOf(d.interviewScores),
      avgCodingScore: avgOf(d.codingScores),
      avgAptitudeScore: avgOf(d.aptitudeScores),
      topWeakTopics: Object.entries(d.weakTopicCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([topic, count]) => ({ topic, count }))
    }));

    // Batch comparison
    const batchMap = new Map();
    for (const r of records) {
      const key = r.student.batchName || 'Unassigned';
      if (!batchMap.has(key)) {
        batchMap.set(key, {
          batchId: r.student.batchId,
          batch: key,
          academicYear: r.student.academicYear,
          totalStudents: 0,
          placementReady: 0,
          needsImprovement: 0,
          assessmentPending: 0,
          scores: []
        });
      }
      const b = batchMap.get(key);
      b.totalStudents += 1;
      if (r.readiness.classification === 'PLACEMENT_READY') b.placementReady += 1;
      else if (r.readiness.classification === 'NEEDS_IMPROVEMENT') b.needsImprovement += 1;
      else if (r.readiness.classification === 'ASSESSMENT_PENDING') b.assessmentPending += 1;
      if (r.readiness.overallScore != null) b.scores.push(r.readiness.overallScore);
    }

    const batchComparison = Array.from(batchMap.values()).map((b) => ({
      ...b,
      avgReadinessScore: avgOf(b.scores)
    }));

    // Top recurring skill gaps across college
    const gapCounts = {};
    for (const r of records) {
      for (const w of r.weakSkills) {
        gapCounts[w.skill] = (gapCounts[w.skill] || 0) + 1;
      }
    }
    const topRecurringSkillGaps = Object.entries(gapCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([skill, studentCount]) => ({ skill, studentCount }));

    res.json({
      generatedAt: new Date().toISOString(),
      filtersApplied: { departmentId: departmentId || 'ALL', batchId: batchId || 'ALL', academicYear: academicYear || 'ALL' },
      config,
      metrics: {
        totalStudents,
        assessedStudents: assessed.length,
        placementReadyCount: placementReady.length,
        nearlyReadyCount: nearlyReady.length,
        needsImprovementCount: needsImprovement.length,
        assessmentPendingCount: assessmentPending.length,
        inTrainingCount: inTraining.length,
        improvedCount: improved.length,
        eligibleForActiveDrivesCount: eligibleStudentIds.size
      },
      distribution: [
        { name: 'Placement Ready', value: placementReady.length, color: '#10b981' },
        { name: 'Nearly Ready', value: nearlyReady.length, color: '#3b82f6' },
        { name: 'Needs Improvement', value: needsImprovement.length, color: '#f59e0b' },
        { name: 'Assessment Pending', value: assessmentPending.length, color: '#94a3b8' }
      ],
      dimensionAverages,
      departmentComparison,
      batchComparison,
      topRecurringSkillGaps,
      drives: driveReadiness,
      students: records.map((r) => ({
        studentId: r.student.id,
        name: r.student.name,
        email: r.student.email,
        rollNumber: r.student.rollNumber,
        departmentName: r.student.departmentName,
        batchName: r.student.batchName,
        targetRole: r.student.targetRole,
        classification: r.readiness.classification,
        overallScore: r.readiness.overallScore,
        coveragePercent: r.readiness.coveragePercent,
        confidenceLevel: r.readiness.confidenceLevel,
        lastAssessmentDate: r.readiness.lastAssessmentDate,
        inTraining: r.readiness.inTraining,
        interviewScore: r.readiness.dimensionScores.interview,
        codingScore: r.readiness.dimensionScores.coding,
        aptitudeScore: r.readiness.dimensionScores.aptitude,
        communicationScore: r.readiness.dimensionScores.communication,
        weakSkillsCount: r.weakSkills.length,
        applicationsCount: r.applications.length
      }))
    });
  } catch (err) {
    console.error('[GET /placement-readiness/admin/overview]', err);
    res.status(500).json({ error: 'Failed to compute placement readiness overview' });
  }
});

// ============================================================================
// 4. INDIVIDUAL STUDENT READINESS PROFILE & SKILL GAP ANALYSIS
// ============================================================================
router.get('/students/:studentId', requireCampusUser, requireTeacherOrAdmin, async (req, res) => {
  const { studentId } = req.params;
  const { targetRole } = req.query;
  const role = req.campusContext.system_role;
  const collegeId = req.campusContext.college_id;

  try {
    if (role === 'TUTOR') {
      const check = await db.query(
        `SELECT 1 FROM teacher_student_connections WHERE teacher_user_id = $1 AND student_user_id = $2 AND status = 'APPROVED' LIMIT 1`,
        [req.user.id, studentId]
      );
      if (check.rows.length === 0) {
        return res.status(403).json({ error: 'Forbidden: Teachers can only view assigned students.' });
      }
    }

    const readiness = await computeStudentReadiness(studentId, collegeId, { targetRole });
    if (!readiness) return res.status(404).json({ error: 'Student not found' });

    const skillGap = await analyzeStudentSkillGap(studentId, collegeId, targetRole);
    const plansRes = await db.query(
      `SELECT * FROM learning_plans WHERE student_user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [studentId]
    );

    // Save a lightweight snapshot if none saved today (builds real history over time)
    await db.query(
      `INSERT INTO readiness_snapshots (
        student_user_id, college_id, overall_score, classification, coverage_percent,
        dimensions_assessed, dimension_scores, weak_skills, strong_skills, target_role, evidence_summary
      )
      SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
      WHERE NOT EXISTS (
        SELECT 1 FROM readiness_snapshots
        WHERE student_user_id = $1 AND calculated_at::date = CURRENT_DATE
      )`,
      [
        studentId,
        collegeId,
        readiness.readiness.overallScore,
        readiness.readiness.classification,
        readiness.readiness.coveragePercent,
        readiness.readiness.dimensionsAssessed,
        JSON.stringify(readiness.readiness.dimensionScores),
        JSON.stringify(readiness.weakSkills),
        JSON.stringify(readiness.strongSkills),
        readiness.student.targetRole,
        readiness.readiness.explanation
      ]
    ).catch(() => {});

    res.json({
      ...readiness,
      skillGap,
      improvementPlans: plansRes.rows
    });
  } catch (err) {
    console.error('[GET /placement-readiness/students/:id]', err);
    res.status(500).json({ error: 'Failed to load student readiness profile' });
  }
});

// ============================================================================
// 5. AI PERSONALIZED IMPROVEMENT PLAN (Draft only — requires approval)
// ============================================================================
router.post('/students/:studentId/generate-plan', requireCampusUser, requireTeacherOrAdmin, async (req, res) => {
  const { studentId } = req.params;
  const { targetRole } = req.body;
  const collegeId = req.campusContext.college_id;

  try {
    if (req.campusContext.system_role === 'TUTOR') {
      const check = await db.query(
        `SELECT 1 FROM teacher_student_connections WHERE teacher_user_id = $1 AND student_user_id = $2 AND status = 'APPROVED' LIMIT 1`,
        [req.user.id, studentId]
      );
      if (check.rows.length === 0) {
        return res.status(403).json({ error: 'Forbidden: Student not assigned to you.' });
      }
    }

    const result = await generatePlacementImprovementPlan(studentId, collegeId, req.user.id, targetRole);
    if (!result) return res.status(404).json({ error: 'Student not found' });
    res.json(result);
  } catch (err) {
    console.error('[POST /placement-readiness/students/:id/generate-plan]', err);
    res.status(500).json({ error: 'Failed to generate improvement plan' });
  }
});

// ============================================================================
// 6. TRAINING PROGRAMS CRUD & PARTICIPATION
// ============================================================================
router.get('/training-programs', requireCampusUser, requireAdmin, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT tp.*, d.name as department_name, b.name as batch_name, u.full_name as trainer_name,
              (SELECT COUNT(*)::int FROM training_participants p WHERE p.training_program_id = tp.id) as participant_count,
              (SELECT COUNT(*)::int FROM training_participants p WHERE p.training_program_id = tp.id AND p.status = 'COMPLETED') as completed_count
       FROM training_programs tp
       LEFT JOIN departments d ON d.id = tp.department_id
       LEFT JOIN batches b ON b.id = tp.batch_id
       LEFT JOIN users u ON u.id = tp.trainer_user_id
       WHERE tp.college_id = $1
       ORDER BY tp.created_at DESC`,
      [req.campusContext.college_id]
    );
    res.json({ programs: result.rows });
  } catch (err) {
    console.error('[GET /training-programs]', err);
    res.status(500).json({ error: 'Failed to load training programs' });
  }
});

router.post('/training-programs', requireCampusUser, requireAdmin, async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const {
    title, description, targetTopics = [], learningObjectives = '',
    departmentId = null, batchId = null, trainerUserId = null,
    startDate = null, endDate = null, studentIds = []
  } = req.body;

  if (!title || !title.trim()) return res.status(400).json({ error: 'Program title is required' });

  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const ins = await client.query(
      `INSERT INTO training_programs (
        college_id, created_by, trainer_user_id, department_id, batch_id,
        title, description, target_topics, learning_objectives, start_date, end_date, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'ACTIVE')
      RETURNING *`,
      [
        collegeId,
        req.user.id,
        trainerUserId || null,
        departmentId || null,
        batchId || null,
        title.trim(),
        description || '',
        JSON.stringify(Array.isArray(targetTopics) ? targetTopics : []),
        learningObjectives,
        startDate || null,
        endDate || null
      ]
    );
    const program = ins.rows[0];

    let targetStudents = Array.isArray(studentIds) ? studentIds : [];
    if (targetStudents.length === 0 && (departmentId || batchId)) {
      const stuRows = await getCollegeStudentsList(collegeId, { departmentId, batchId });
      targetStudents = stuRows.map((s) => s.id);
    }

    for (const sid of targetStudents) {
      await client.query(
        `INSERT INTO training_participants (training_program_id, student_user_id, status)
         VALUES ($1, $2, 'ENROLLED') ON CONFLICT (training_program_id, student_user_id) DO NOTHING`,
        [program.id, sid]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ program: { ...program, participant_count: targetStudents.length, completed_count: 0 } });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[POST /training-programs]', err);
    res.status(500).json({ error: 'Failed to create training program' });
  } finally {
    client.release();
  }
});

router.patch('/training-programs/:programId', requireCampusUser, requireAdmin, async (req, res) => {
  const { status } = req.body;
  if (!['PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  try {
    const upd = await db.query(
      `UPDATE training_programs SET status = $1, updated_at = NOW()
       WHERE id = $2 AND college_id = $3 RETURNING *`,
      [status, req.params.programId, req.campusContext.college_id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Training program not found' });
    res.json({ program: upd.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update training program' });
  }
});

// ============================================================================
// 7. STUDENT SELF READINESS SUMMARY (Read-only — cannot edit scores!)
// ============================================================================
router.get('/my-readiness', async (req, res) => {
  try {
    const readiness = await computeStudentReadiness(req.user.id, req.campusContext?.college_id || null);
    if (!readiness) return res.status(404).json({ error: 'Student profile not found' });
    const skillGap = await analyzeStudentSkillGap(req.user.id, req.campusContext?.college_id || null);
    const plansRes = await db.query(
      `SELECT * FROM learning_plans WHERE student_user_id = $1 AND status IN ('APPROVED','ACTIVE','COMPLETED') ORDER BY created_at DESC LIMIT 5`,
      [req.user.id]
    );
    res.json({
      readiness: readiness.readiness,
      evidence: readiness.evidence,
      weakSkills: readiness.weakSkills,
      strongSkills: readiness.strongSkills,
      skillGap,
      approvedPlans: plansRes.rows
    });
  } catch (err) {
    console.error('[GET /placement-readiness/my-readiness]', err);
    res.status(500).json({ error: 'Failed to load your placement readiness' });
  }
});

export default router;
