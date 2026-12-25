import express from 'express';
import bcrypt from 'bcrypt';
import db from '../db.js';
import { authenticateToken } from './auth.js';
import { loadCampusContext, requireCampusUser, requireCampusRole } from '../middleware/campusAuth.js';
import { bulkProvisionUsers } from '../services/bulkProvisioningService.js';
import { sendPasswordResetEmail } from '../services/emailService.js';
import { publishNoticeAndNotify } from '../services/noticeService.js';

const router = express.Router();
const pool = { query: db.query };

// Authentication and Multi-Tenant RBAC Enforcement
router.use(authenticateToken);
router.use(loadCampusContext);
router.use(requireCampusUser);
// Only allow COLLEGE_ADMIN for these administrative endpoints
router.use(requireCampusRole('COLLEGE_ADMIN'));

// Centralized Audit Log Helper (Strictly College-Scoped)
async function logAuditEvent(collegeId, actorId, action, targetEntity, targetId, details = {}, ip = null) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (college_id, actor_id, action, target_entity, target_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [collegeId, actorId, action, targetEntity, targetId ? String(targetId) : null, JSON.stringify(details), ip]
    );
  } catch (err) {
    console.error('[audit_logs] Failed to record audit event:', err.message);
  }
}

// ============================================================================
// 1. COLLEGE PROFILE & IDENTITY
// ============================================================================
router.get('/me', (req, res) => {
  const { campus_user_id, college_id, system_role, status, college_name, college_code } = req.campusContext;
  res.json({
    campus_user_id,
    user_id: req.user.id,
    college_id,
    role: system_role,
    status,
    college_name,
    college_code
  });
});

router.get('/college', async (req, res) => {
  try {
    const collegeId = req.campusContext.college_id;
    const result = await pool.query('SELECT * FROM colleges WHERE id = $1', [collegeId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'College not found' });
    res.json(result.rows[0]);
  } catch (error) {
    console.error('[GET /college] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/college', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const {
    name, contact_email, contact_phone, official_email_domain,
    address, website, data_retention_days,
    allow_student_self_registration, require_email_verification, rbac_settings
  } = req.body;

  try {
    const updated = await pool.query(`
      UPDATE colleges
      SET name = COALESCE($1, name),
          contact_email = COALESCE($2, contact_email),
          contact_phone = COALESCE($3, contact_phone),
          official_email_domain = COALESCE($4, official_email_domain),
          address = COALESCE($5, address),
          website = COALESCE($6, website),
          data_retention_days = COALESCE($7, data_retention_days),
          allow_student_self_registration = COALESCE($8, allow_student_self_registration),
          require_email_verification = COALESCE($9, require_email_verification),
          rbac_settings = COALESCE($10, rbac_settings),
          updated_at = NOW()
      WHERE id = $11
      RETURNING *
    `, [
      name, contact_email, contact_phone, official_email_domain,
      address, website,
      data_retention_days ? parseInt(data_retention_days, 10) : null,
      allow_student_self_registration !== undefined ? Boolean(allow_student_self_registration) : null,
      require_email_verification !== undefined ? Boolean(require_email_verification) : null,
      rbac_settings ? JSON.stringify(rbac_settings) : null,
      collegeId
    ]);

    if (updated.rows.length === 0) return res.status(404).json({ error: 'College not found' });

    await logAuditEvent(collegeId, req.user.id, 'COLLEGE_SETTINGS_UPDATED', 'colleges', collegeId, { updatedFields: Object.keys(req.body) }, req.ip);

    res.json(updated.rows[0]);
  } catch (error) {
    console.error('[PATCH /college] error:', error);
    res.status(500).json({ error: 'Failed to update institutional settings' });
  }
});

// ============================================================================
// 2. AUDIT LOGS & LOGIN HISTORY
// ============================================================================
router.get('/audit-logs', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { action, limit = 50, offset = 0 } = req.query;

  try {
    let query = `
      SELECT al.*, u.full_name as actor_name, u.email as actor_email
      FROM audit_logs al
      JOIN users u ON al.actor_id = u.id
      WHERE al.college_id = $1
    `;
    const params = [collegeId];

    if (action) {
      params.push(action);
      query += ` AND al.action = $${params.length}`;
    }

    query += ` ORDER BY al.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(Math.min(parseInt(limit, 10) || 50, 100), parseInt(offset, 10) || 0);

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET /audit-logs] error:', error);
    res.status(500).json({ error: 'Server error loading audit logs' });
  }
});

router.get('/login-history', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        u.id as user_id,
        u.full_name,
        u.email,
        cu.system_role,
        cu.status as membership_status,
        u.last_sign_in_at,
        d.name as department_name
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      WHERE cu.college_id = $1 AND u.last_sign_in_at IS NOT NULL
      ORDER BY u.last_sign_in_at DESC
      LIMIT 100
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET /login-history] error:', error);
    res.status(500).json({ error: 'Server error loading login history' });
  }
});

// ============================================================================
// 3. STUDENT MANAGEMENT (CRUD + ASSIGNMENTS + STATUS)
// ============================================================================
router.get('/students', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { search, departmentId, batchId, status } = req.query;

  try {
    let query = `
      SELECT 
        u.id as user_id,
        u.id as student_user_id,
        cu.id as campus_user_id,
        u.full_name,
        u.email,
        cu.institutional_email,
        cu.roll_number,
        cu.status,
        cu.created_at,
        cu.verified_at,
        d.id as department_id,
        d.name as department_name,
        b.id as batch_id,
        b.name as batch_name,
        COALESCE(se.section, b.section, 'A') as section,
        (SELECT COUNT(*) FROM interview_sessions iss WHERE iss.user_id = u.id AND (iss.status = 'COMPLETED' OR iss.status IS NULL))::int as interviews_count,
        (SELECT ROUND(AVG(overall_score)::numeric, 1) FROM interview_sessions iss WHERE iss.user_id = u.id AND (iss.status = 'COMPLETED' OR iss.status IS NULL)) as average_score,
        (SELECT COUNT(DISTINCT problem_id) FROM coding_attempts WHERE user_id = u.id AND status = 'solved')::int as coding_solved,
        (SELECT COUNT(*) FROM aptitude_sessions WHERE user_id = u.id AND is_completed = true)::int as aptitude_completed
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      LEFT JOIN student_enrollments se ON se.student_user_id = u.id
      LEFT JOIN batches b ON se.batch_id = b.id AND b.college_id = $1
      WHERE cu.college_id = $1 AND cu.system_role = 'STUDENT'
    `;
    const params = [collegeId];

    if (search && search.trim()) {
      params.push(`%${search.trim().toLowerCase()}%`);
      query += ` AND (LOWER(u.full_name) LIKE $${params.length} OR LOWER(u.email) LIKE $${params.length} OR LOWER(cu.roll_number) LIKE $${params.length})`;
    }

    if (departmentId) {
      params.push(departmentId);
      query += ` AND cu.department_id = $${params.length}`;
    }

    if (batchId) {
      params.push(batchId);
      query += ` AND se.batch_id = $${params.length}`;
    }

    if (status && status !== 'ALL') {
      params.push(status);
      query += ` AND cu.status = $${params.length}`;
    }

    query += ` ORDER BY u.full_name ASC`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET /students] error:', error);
    res.status(500).json({ error: 'Server error loading students' });
  }
});

router.post('/students', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { full_name, email, roll_number, department_id, batch_id, section = 'A', password } = req.body;

  if (!full_name || !email) {
    return res.status(400).json({ error: 'Full name and email are required' });
  }

  try {
    // Check if college exists and get code
    const colRes = await pool.query('SELECT code FROM colleges WHERE id = $1', [collegeId]);
    const collegeCode = colRes.rows[0]?.code || 'COLLEGE';

    const normalizedEmail = email.trim().toLowerCase();
    let userId;

    // Check if user already exists
    const userRes = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (userRes.rows.length > 0) {
      userId = userRes.rows[0].id;
      // Check if user already has campus_user identity in this college
      const cuCheck = await pool.query('SELECT id, system_role FROM campus_users WHERE user_id = $1 AND college_id = $2', [userId, collegeId]);
      if (cuCheck.rows.length > 0) {
        return res.status(409).json({ error: `User already enrolled as ${cuCheck.rows[0].system_role} in this college` });
      }
    } else {
      // Create user
      const tempPassword = password && password.trim() ? password.trim() : `${collegeCode.toUpperCase()}@${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(tempPassword, salt);

      const newUserRes = await pool.query(`
        INSERT INTO users (full_name, email, password_hash, must_change_password, college_email_verified, college_email_verified_at, created_at, updated_at)
        VALUES ($1, $2, $3, TRUE, TRUE, NOW(), NOW(), NOW())
        RETURNING id
      `, [full_name.trim(), normalizedEmail, hash]);
      userId = newUserRes.rows[0].id;
    }

    // Verify department belongs to this college if provided
    let verifiedDeptId = null;
    if (department_id) {
      const depRes = await pool.query('SELECT id FROM departments WHERE id = $1 AND college_id = $2', [department_id, collegeId]);
      if (depRes.rows.length > 0) verifiedDeptId = depRes.rows[0].id;
    }

    // Create campus_user
    const cuRes = await pool.query(`
      INSERT INTO campus_users (user_id, college_id, system_role, status, institutional_email, roll_number, department_id, verified_at, verified_by, verification_method, created_at, updated_at)
      VALUES ($1, $2, 'STUDENT', 'ACTIVE', $3, $4, $5, NOW(), $6, 'ADMIN_MANUAL', NOW(), NOW())
      RETURNING *
    `, [userId, collegeId, normalizedEmail, roll_number || null, verifiedDeptId, req.user.id]);

    // If batch_id provided, enroll in batch
    if (batch_id) {
      const batchCheck = await pool.query('SELECT id FROM batches WHERE id = $1 AND college_id = $2', [batch_id, collegeId]);
      if (batchCheck.rows.length > 0) {
        await pool.query(`
          INSERT INTO student_enrollments (batch_id, student_user_id, section, roll_number, status, enrolled_at)
          VALUES ($1, $2, $3, $4, 'ACTIVE', NOW())
          ON CONFLICT DO NOTHING
        `, [batch_id, userId, section || 'A', roll_number || null]);
      }
    }

    await logAuditEvent(collegeId, req.user.id, 'STUDENT_CREATED', 'users', userId, { name: full_name, email: normalizedEmail, roll_number }, req.ip);

    res.status(201).json({
      message: 'Student created and enrolled successfully',
      student: {
        id: userId,
        full_name,
        email: normalizedEmail,
        roll_number,
        department_id: verifiedDeptId,
        batch_id,
        section
      }
    });
  } catch (error) {
    console.error('[POST /students] error:', error);
    res.status(500).json({ error: 'Failed to create student' });
  }
});

router.patch('/students/:userId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;
  const { full_name, roll_number, department_id, batch_id, section, status } = req.body;

  try {
    // Check student belongs to this college
    const cuRes = await pool.query('SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = \'STUDENT\'', [userId, collegeId]);
    if (cuRes.rows.length === 0) return res.status(404).json({ error: 'Student not found in this college' });

    if (full_name) {
      await pool.query('UPDATE users SET full_name = $1, updated_at = NOW() WHERE id = $2', [full_name.trim(), userId]);
    }

    // Verify department belongs to college
    let verifiedDeptId = undefined;
    if (department_id !== undefined) {
      if (department_id === null || department_id === '') {
        verifiedDeptId = null;
      } else {
        const dRes = await pool.query('SELECT id FROM departments WHERE id = $1 AND college_id = $2', [department_id, collegeId]);
        if (dRes.rows.length > 0) verifiedDeptId = dRes.rows[0].id;
      }
    }

    await pool.query(`
      UPDATE campus_users
      SET roll_number = COALESCE($1, roll_number),
          department_id = CASE WHEN $2::uuid IS NOT NULL THEN $2::uuid ELSE department_id END,
          status = COALESCE($3, status),
          updated_at = NOW()
      WHERE user_id = $4 AND college_id = $5 AND system_role = 'STUDENT'
    `, [roll_number, verifiedDeptId, status, userId, collegeId]);

    // Handle batch assignment update if provided
    if (batch_id !== undefined) {
      if (batch_id === null || batch_id === '') {
        await pool.query(`
          DELETE FROM student_enrollments
          WHERE student_user_id = $1 AND batch_id IN (SELECT id FROM batches WHERE college_id = $2)
        `, [userId, collegeId]);
      } else {
        const bRes = await pool.query('SELECT id FROM batches WHERE id = $1 AND college_id = $2', [batch_id, collegeId]);
        if (bRes.rows.length > 0) {
          // Remove old batch enrollment in this college
          await pool.query(`
            DELETE FROM student_enrollments
            WHERE student_user_id = $1 AND batch_id IN (SELECT id FROM batches WHERE college_id = $2)
          `, [userId, collegeId]);

          await pool.query(`
            INSERT INTO student_enrollments (batch_id, student_user_id, section, roll_number, status, enrolled_at)
            VALUES ($1, $2, $3, $4, 'ACTIVE', NOW())
          `, [batch_id, userId, section || 'A', roll_number || null]);
        }
      }
    }

    await logAuditEvent(collegeId, req.user.id, 'STUDENT_UPDATED', 'users', userId, { updatedFields: Object.keys(req.body) }, req.ip);

    res.json({ message: 'Student updated successfully' });
  } catch (error) {
    console.error('[PATCH /students/:userId] error:', error);
    res.status(500).json({ error: 'Failed to update student' });
  }
});

router.patch('/students/:userId/status', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;
  const { status } = req.body;

  if (!status) return res.status(400).json({ error: 'Status is required (ACTIVE / INACTIVE / SUSPENDED)' });

  try {
    const check = await pool.query('SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = \'STUDENT\'', [userId, collegeId]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Student not found in this college' });

    const result = await pool.query(`
      UPDATE campus_users
      SET status = $1, updated_at = NOW()
      WHERE user_id = $2 AND college_id = $3 AND system_role = 'STUDENT'
      RETURNING *
    `, [status, userId, collegeId]);

    await logAuditEvent(collegeId, req.user.id, 'STUDENT_STATUS_CHANGED', 'users', userId, { newStatus: status }, req.ip);

    res.json({ message: `Student status updated to ${status}`, student: result.rows[0] });
  } catch (error) {
    console.error('[PATCH /students/:userId/status] error:', error);
    res.status(500).json({ error: 'Server error updating student status' });
  }
});

router.get('/students/:userId/reports', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;

  try {
    // Verify student belongs to this college
    const cuCheck = await pool.query(`
      SELECT cu.*, u.full_name, u.email, d.name as department_name, b.name as batch_name, se.section
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      LEFT JOIN student_enrollments se ON se.student_user_id = u.id
      LEFT JOIN batches b ON se.batch_id = b.id AND b.college_id = $1
      WHERE cu.user_id = $2 AND cu.college_id = $1 AND cu.system_role = 'STUDENT'
    `, [collegeId, userId]);

    if (cuCheck.rows.length === 0) return res.status(404).json({ error: 'Student not found in this college' });
    const profile = cuCheck.rows[0];

    // Interview History
    const interviewsRes = await pool.query(`
      SELECT id, category, role, difficulty, mode, overall_score, duration_minutes, created_at, status
      FROM interview_sessions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 20
    `, [userId]);

    // Aptitude History
    const aptitudeRes = await pool.query(`
      SELECT id, category, difficulty, total_questions, correct_answers, incorrect_answers, score, duration_minutes, is_completed, created_at
      FROM aptitude_sessions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 20
    `, [userId]);

    // Coding Submissions / Attempts
    const codingRes = await pool.query(`
      SELECT id, problem_id, language, status, created_at
      FROM coding_attempts
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 30
    `, [userId]);

    // Placement Applications
    const appsRes = await pool.query(`
      SELECT a.id, a.status, a.created_at, j.title as job_title, j.company_name, j.location, j.target_domain
      FROM hr_applications a
      JOIN hr_jobs j ON a.job_id = j.id
      WHERE a.candidate_id = $1
      ORDER BY a.created_at DESC
    `, [userId]);

    res.json({
      profile,
      interviews: interviewsRes.rows,
      aptitude: aptitudeRes.rows,
      coding: codingRes.rows,
      applications: appsRes.rows
    });
  } catch (error) {
    console.error('[GET /students/:userId/reports] error:', error);
    res.status(500).json({ error: 'Server error loading student reports' });
  }
});

// ============================================================================
// 4. FACULTY MANAGEMENT (CRUD + ASSIGNMENTS + SUBJECTS)
// ============================================================================
router.get('/tutors', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        u.id as user_id,
        cu.id as campus_user_id,
        u.full_name,
        u.email,
        cu.institutional_email,
        cu.status,
        cu.created_at,
        d.id as department_id,
        d.name as department_name,
        (SELECT COUNT(DISTINCT bt.batch_id) FROM batch_tutors bt JOIN batches b ON bt.batch_id = b.id WHERE bt.tutor_user_id = u.id AND b.college_id = $1)::int as assigned_batches_count,
        (SELECT COUNT(DISTINCT se.student_user_id) FROM batch_tutors bt JOIN batches b ON bt.batch_id = b.id JOIN student_enrollments se ON se.batch_id = b.id WHERE bt.tutor_user_id = u.id AND b.college_id = $1)::int as assigned_students_count,
        COALESCE((
          SELECT string_agg(DISTINCT bt.subject, ', ') 
          FROM batch_tutors bt 
          JOIN batches b ON bt.batch_id = b.id 
          WHERE bt.tutor_user_id = u.id AND b.college_id = $1 AND bt.subject IS NOT NULL
        ), 'General Faculty') as subjects
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      WHERE cu.college_id = $1 AND cu.system_role = 'TUTOR'
      ORDER BY u.full_name ASC
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET /tutors] error:', error);
    res.status(500).json({ error: 'Server error loading tutors' });
  }
});

router.post('/tutors', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { full_name, email, department_id, subject, password } = req.body;

  if (!full_name || !email) {
    return res.status(400).json({ error: 'Teacher full name and email are required' });
  }

  try {
    const colRes = await pool.query('SELECT code FROM colleges WHERE id = $1', [collegeId]);
    const collegeCode = colRes.rows[0]?.code || 'COLLEGE';

    const normalizedEmail = email.trim().toLowerCase();
    let userId;

    const userRes = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1', [normalizedEmail]);
    if (userRes.rows.length > 0) {
      userId = userRes.rows[0].id;
      const cuCheck = await pool.query('SELECT id, system_role FROM campus_users WHERE user_id = $1 AND college_id = $2', [userId, collegeId]);
      if (cuCheck.rows.length > 0) {
        return res.status(409).json({ error: `User already registered as ${cuCheck.rows[0].system_role} in this college` });
      }
    } else {
      const tempPassword = password && password.trim() ? password.trim() : `${collegeCode.toUpperCase()}#Prof${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash(tempPassword, salt);

      const newUserRes = await pool.query(`
        INSERT INTO users (full_name, email, password_hash, must_change_password, college_email_verified, college_email_verified_at, created_at, updated_at)
        VALUES ($1, $2, $3, TRUE, TRUE, NOW(), NOW(), NOW())
        RETURNING id
      `, [full_name.trim(), normalizedEmail, hash]);
      userId = newUserRes.rows[0].id;
    }

    let verifiedDeptId = null;
    if (department_id) {
      const depRes = await pool.query('SELECT id FROM departments WHERE id = $1 AND college_id = $2', [department_id, collegeId]);
      if (depRes.rows.length > 0) verifiedDeptId = depRes.rows[0].id;
    }

    const cuRes = await pool.query(`
      INSERT INTO campus_users (user_id, college_id, system_role, status, institutional_email, department_id, verified_at, verified_by, verification_method, created_at, updated_at)
      VALUES ($1, $2, 'TUTOR', 'ACTIVE', $3, $4, NOW(), $5, 'ADMIN_MANUAL', NOW(), NOW())
      RETURNING *
    `, [userId, collegeId, normalizedEmail, verifiedDeptId, req.user.id]);

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_CREATED', 'users', userId, { name: full_name, email: normalizedEmail, subject }, req.ip);

    res.status(201).json({
      message: 'Faculty account created successfully',
      tutor: {
        id: userId,
        full_name,
        email: normalizedEmail,
        department_id: verifiedDeptId,
        subject
      }
    });
  } catch (error) {
    console.error('[POST /tutors] error:', error);
    res.status(500).json({ error: 'Failed to create faculty account' });
  }
});

router.patch('/tutors/:userId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;
  const { full_name, department_id, status } = req.body;

  try {
    const cuRes = await pool.query('SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = \'TUTOR\'', [userId, collegeId]);
    if (cuRes.rows.length === 0) return res.status(404).json({ error: 'Teacher not found in this college' });

    if (full_name) {
      await pool.query('UPDATE users SET full_name = $1, updated_at = NOW() WHERE id = $2', [full_name.trim(), userId]);
    }

    let verifiedDeptId = undefined;
    if (department_id !== undefined) {
      if (department_id === null || department_id === '') {
        verifiedDeptId = null;
      } else {
        const dRes = await pool.query('SELECT id FROM departments WHERE id = $1 AND college_id = $2', [department_id, collegeId]);
        if (dRes.rows.length > 0) verifiedDeptId = dRes.rows[0].id;
      }
    }

    await pool.query(`
      UPDATE campus_users
      SET department_id = CASE WHEN $1::uuid IS NOT NULL THEN $1::uuid ELSE department_id END,
          status = COALESCE($2, status),
          updated_at = NOW()
      WHERE user_id = $3 AND college_id = $4 AND system_role = 'TUTOR'
    `, [verifiedDeptId, status, userId, collegeId]);

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_UPDATED', 'users', userId, { updatedFields: Object.keys(req.body) }, req.ip);

    res.json({ message: 'Teacher profile updated successfully' });
  } catch (error) {
    console.error('[PATCH /tutors/:userId] error:', error);
    res.status(500).json({ error: 'Failed to update teacher' });
  }
});

router.patch('/tutors/:userId/status', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;
  const { status } = req.body;
  if (!status) return res.status(400).json({ error: 'Status is required' });

  try {
    const checkRes = await pool.query('SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = \'TUTOR\'', [userId, collegeId]);
    if (checkRes.rows.length === 0) return res.status(404).json({ error: 'Tutor not found in this college' });

    const result = await pool.query(
      'UPDATE campus_users SET status = $1, updated_at = NOW() WHERE user_id = $2 AND college_id = $3 AND system_role = \'TUTOR\' RETURNING *',
      [status, userId, collegeId]
    );

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_STATUS_CHANGED', 'users', userId, { newStatus: status }, req.ip);

    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

// Tutor Assignments (Batches + Subjects)
router.get('/tutors/:userId/assignments', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;

  try {
    const result = await pool.query(`
      SELECT bt.id, bt.batch_id, bt.subject, bt.assigned_at, b.name as batch_name, b.academic_year, b.section, d.name as department_name
      FROM batch_tutors bt
      JOIN batches b ON bt.batch_id = b.id
      LEFT JOIN departments d ON b.department_id = d.id
      WHERE bt.tutor_user_id = $1 AND b.college_id = $2
      ORDER BY b.name ASC
    `, [userId, collegeId]);

    res.json(result.rows);
  } catch (error) {
    console.error('[GET /tutors/:userId/assignments] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/tutors/:userId/assignments', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;
  const { batch_id, subject } = req.body;

  if (!batch_id) return res.status(400).json({ error: 'Batch ID is required' });

  try {
    // Verify batch belongs to college
    const bRes = await pool.query('SELECT id FROM batches WHERE id = $1 AND college_id = $2', [batch_id, collegeId]);
    if (bRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found in this college' });

    // Verify tutor belongs to college
    const tRes = await pool.query("SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = 'TUTOR'", [userId, collegeId]);
    if (tRes.rows.length === 0) return res.status(404).json({ error: 'Tutor not found in this college' });

    const check = await pool.query('SELECT id FROM batch_tutors WHERE batch_id = $1 AND tutor_user_id = $2', [batch_id, userId]);
    if (check.rows.length > 0) {
      // Update subject if already assigned
      const updated = await pool.query('UPDATE batch_tutors SET subject = COALESCE($1, subject) WHERE batch_id = $2 AND tutor_user_id = $3 RETURNING *', [subject, batch_id, userId]);
      return res.json(updated.rows[0]);
    }

    const inserted = await pool.query(
      'INSERT INTO batch_tutors (batch_id, tutor_user_id, subject) VALUES ($1, $2, $3) RETURNING *',
      [batch_id, userId, subject || null]
    );

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_ASSIGNED_TO_BATCH', 'batch_tutors', inserted.rows[0].id, { tutorUserId: userId, batchId: batch_id, subject }, req.ip);

    res.status(201).json(inserted.rows[0]);
  } catch (error) {
    console.error('[POST /tutors/:userId/assignments] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/tutors/:userId/assignments/:batchId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId, batchId } = req.params;

  try {
    const bRes = await pool.query('SELECT id FROM batches WHERE id = $1 AND college_id = $2', [batchId, collegeId]);
    if (bRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found in this college' });

    const result = await pool.query('DELETE FROM batch_tutors WHERE batch_id = $1 AND tutor_user_id = $2 RETURNING id', [batchId, userId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Assignment not found' });

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_UNASSIGNED_FROM_BATCH', 'batch_tutors', null, { tutorUserId: userId, batchId }, req.ip);

    res.json({ message: 'Teacher unassigned from batch successfully' });
  } catch (error) {
    console.error('[DELETE /tutors/:userId/assignments/:batchId] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============================================================================
// 5. DEPARTMENT MANAGEMENT
// ============================================================================
router.get('/departments', async (req, res) => {
  try {
    const collegeId = req.campusContext.college_id;
    const result = await pool.query(`
      SELECT 
        d.id, 
        d.name, 
        d.code, 
        d.created_at, 
        d.updated_at,
        d.head_user_id,
        COALESCE(u.full_name, d.head_name) as head_name,
        u.email as head_email,
        (SELECT COUNT(*) FROM batches b WHERE b.department_id = d.id AND b.college_id = $1)::int as batches_count,
        (SELECT COUNT(DISTINCT cu.user_id) FROM campus_users cu WHERE cu.department_id = d.id AND cu.college_id = $1 AND cu.system_role = 'STUDENT')::int as students_count,
        (SELECT COUNT(DISTINCT cu.user_id) FROM campus_users cu WHERE cu.department_id = d.id AND cu.college_id = $1 AND cu.system_role = 'TUTOR')::int as tutors_count
      FROM departments d
      LEFT JOIN users u ON d.head_user_id = u.id
      WHERE d.college_id = $1 
      ORDER BY d.name
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/departments', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { name, code, head_user_id, head_name } = req.body;
  if (!name || !code) return res.status(400).json({ error: 'Name and code are required' });

  try {
    let verifiedHeadId = null;
    if (head_user_id) {
      const uRes = await pool.query('SELECT id, full_name FROM users WHERE id = $1', [head_user_id]);
      if (uRes.rows.length > 0) verifiedHeadId = uRes.rows[0].id;
    }

    const result = await pool.query(
      `INSERT INTO departments (college_id, name, code, head_user_id, head_name) 
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [collegeId, name.trim(), code.trim().toUpperCase(), verifiedHeadId, head_name || null]
    );

    await logAuditEvent(collegeId, req.user.id, 'DEPARTMENT_CREATED', 'departments', result.rows[0].id, { name, code }, req.ip);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    if (error.code === '23505') return res.status(409).json({ error: 'Department code already exists in this college' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/departments/:departmentId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { departmentId } = req.params;
  const { name, code, head_user_id, head_name } = req.body;
  
  try {
    const depRes = await pool.query('SELECT college_id FROM departments WHERE id = $1', [departmentId]);
    if (depRes.rows.length === 0) return res.status(404).json({ error: 'Department not found' });
    if (depRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Department belongs to another college' });

    let verifiedHeadId = undefined;
    if (head_user_id !== undefined) {
      if (head_user_id === null || head_user_id === '') {
        verifiedHeadId = null;
      } else {
        const uRes = await pool.query('SELECT id FROM users WHERE id = $1', [head_user_id]);
        if (uRes.rows.length > 0) verifiedHeadId = uRes.rows[0].id;
      }
    }

    const result = await pool.query(
      `UPDATE departments 
       SET name = COALESCE($1, name), 
           code = COALESCE($2, code), 
           head_user_id = CASE WHEN $3::uuid IS NOT NULL THEN $3::uuid ELSE head_user_id END,
           head_name = COALESCE($4, head_name),
           updated_at = NOW() 
       WHERE id = $5 RETURNING *`,
      [name ? name.trim() : null, code ? code.trim().toUpperCase() : null, verifiedHeadId, head_name, departmentId]
    );

    await logAuditEvent(collegeId, req.user.id, 'DEPARTMENT_UPDATED', 'departments', departmentId, { name, code }, req.ip);

    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);
    if (error.code === '23505') return res.status(409).json({ error: 'Department code already exists in this college' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/departments/:departmentId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { departmentId } = req.params;

  try {
    const depRes = await pool.query('SELECT college_id, name FROM departments WHERE id = $1', [departmentId]);
    if (depRes.rows.length === 0) return res.status(404).json({ error: 'Department not found' });
    if (depRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Department belongs to another college' });

    // Check if batches exist in this department
    const batchCheck = await pool.query('SELECT COUNT(*) as count FROM batches WHERE department_id = $1', [departmentId]);
    if (parseInt(batchCheck.rows[0].count, 10) > 0) {
      return res.status(409).json({ error: 'Cannot delete department with active batches. Reassign or delete batches first.' });
    }

    await pool.query('DELETE FROM departments WHERE id = $1 AND college_id = $2', [departmentId, collegeId]);
    await logAuditEvent(collegeId, req.user.id, 'DEPARTMENT_DELETED', 'departments', departmentId, { name: depRes.rows[0].name }, req.ip);

    res.json({ message: 'Department deleted successfully', id: departmentId });
  } catch (error) {
    console.error('[DELETE /departments/:departmentId] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/departments/:departmentId/members', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { departmentId } = req.params;

  try {
    const depRes = await pool.query('SELECT name, code FROM departments WHERE id = $1 AND college_id = $2', [departmentId, collegeId]);
    if (depRes.rows.length === 0) return res.status(404).json({ error: 'Department not found' });

    // Faculty
    const faculty = await pool.query(`
      SELECT u.id, u.full_name, u.email, cu.status, cu.created_at
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      WHERE cu.department_id = $1 AND cu.college_id = $2 AND cu.system_role = 'TUTOR'
      ORDER BY u.full_name ASC
    `, [departmentId, collegeId]);

    // Students
    const students = await pool.query(`
      SELECT u.id, u.full_name, u.email, cu.roll_number, cu.status, b.name as batch_name, cu.created_at
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN student_enrollments se ON se.student_user_id = u.id
      LEFT JOIN batches b ON se.batch_id = b.id
      WHERE cu.department_id = $1 AND cu.college_id = $2 AND cu.system_role = 'STUDENT'
      ORDER BY u.full_name ASC
    `, [departmentId, collegeId]);

    res.json({
      department: depRes.rows[0],
      faculty: faculty.rows,
      students: students.rows
    });
  } catch (error) {
    console.error('[GET /departments/:departmentId/members] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============================================================================
// 6. BATCH MANAGEMENT (CRUD + SECTIONS + MEMBERS)
// ============================================================================
router.get('/batches', async (req, res) => {
  try {
    const collegeId = req.campusContext.college_id;
    const result = await pool.query(`
      SELECT 
        b.id,
        b.name,
        b.academic_year,
        b.department_id,
        b.status,
        b.created_at,
        b.updated_at,
        COALESCE(b.section, 'A') as section,
        d.name as department_name,
        d.code as department_code,
        (SELECT COUNT(DISTINCT se.student_user_id) FROM student_enrollments se WHERE se.batch_id = b.id)::int as students_count,
        (SELECT COUNT(DISTINCT bt.tutor_user_id) FROM batch_tutors bt WHERE bt.batch_id = b.id)::int as tutors_count
      FROM batches b
      LEFT JOIN departments d ON b.department_id = d.id
      WHERE b.college_id = $1 
      ORDER BY b.name
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/batches', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { name, academic_year, department_id, section = 'A', status } = req.body;
  if (!name || !academic_year || !department_id) {
    return res.status(400).json({ error: 'Name, academic year, and department ID are required' });
  }

  try {
    const depRes = await pool.query('SELECT college_id FROM departments WHERE id = $1', [department_id]);
    if (depRes.rows.length === 0) return res.status(404).json({ error: 'Department not found' });
    if (depRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Department belongs to another college' });

    const result = await pool.query(
      `INSERT INTO batches (college_id, department_id, name, academic_year, section, status) 
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'ACTIVE')) RETURNING *`,
      [collegeId, department_id, name.trim(), academic_year.trim(), section ? section.trim() : 'A', status]
    );

    await logAuditEvent(collegeId, req.user.id, 'BATCH_CREATED', 'batches', result.rows[0].id, { name, academic_year, section }, req.ip);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/batches/:batchId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId } = req.params;
  const { name, academic_year, department_id, section, status } = req.body;

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    if (department_id) {
      const depRes = await pool.query('SELECT college_id FROM departments WHERE id = $1', [department_id]);
      if (depRes.rows.length === 0) return res.status(404).json({ error: 'Department not found' });
      if (depRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Target department belongs to another college' });
    }

    const result = await pool.query(
      `UPDATE batches 
       SET name = COALESCE($1, name), 
           academic_year = COALESCE($2, academic_year), 
           department_id = COALESCE($3, department_id), 
           section = COALESCE($4, section),
           status = COALESCE($5, status), 
           updated_at = NOW() 
       WHERE id = $6 RETURNING *`,
      [name, academic_year, department_id, section, status, batchId]
    );

    await logAuditEvent(collegeId, req.user.id, 'BATCH_UPDATED', 'batches', batchId, { name, academic_year, section, status }, req.ip);

    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/batches/:batchId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId } = req.params;

  try {
    const batchRes = await pool.query('SELECT college_id, name FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    // Clean up enrollments and tutor assignments first
    await pool.query('DELETE FROM student_enrollments WHERE batch_id = $1', [batchId]);
    await pool.query('DELETE FROM batch_tutors WHERE batch_id = $1', [batchId]);
    await pool.query('DELETE FROM batches WHERE id = $1 AND college_id = $2', [batchId, collegeId]);

    await logAuditEvent(collegeId, req.user.id, 'BATCH_DELETED', 'batches', batchId, { name: batchRes.rows[0].name }, req.ip);

    res.json({ message: 'Batch deleted successfully', id: batchId });
  } catch (error) {
    console.error('[DELETE /batches/:batchId] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/batches/:batchId/tutors', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId } = req.params;

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    const result = await pool.query(`
      SELECT bt.id, bt.batch_id, bt.tutor_user_id, bt.subject, bt.assigned_at, u.full_name, u.email
      FROM batch_tutors bt
      JOIN users u ON bt.tutor_user_id = u.id
      WHERE bt.batch_id = $1
    `, [batchId]);
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/batches/:batchId/tutors', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId } = req.params;
  const { tutorUserId, subject } = req.body;

  if (!tutorUserId) return res.status(400).json({ error: 'Tutor user ID is required' });

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    const tutorRes = await pool.query(
      "SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = 'TUTOR' AND status = 'ACTIVE'",
      [tutorUserId, collegeId]
    );
    if (tutorRes.rows.length === 0) return res.status(403).json({ error: 'Forbidden: Tutor does not belong to this college or is inactive' });

    const checkAssignment = await pool.query('SELECT id FROM batch_tutors WHERE batch_id = $1 AND tutor_user_id = $2', [batchId, tutorUserId]);
    if (checkAssignment.rows.length > 0) return res.status(409).json({ error: 'Tutor is already assigned to this batch' });

    const result = await pool.query(
      'INSERT INTO batch_tutors (batch_id, tutor_user_id, subject) VALUES ($1, $2, $3) RETURNING *',
      [batchId, tutorUserId, subject || null]
    );

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_ASSIGNED_TO_BATCH', 'batch_tutors', result.rows[0].id, { batchId, tutorUserId, subject }, req.ip);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    if (error.code === '23505') return res.status(409).json({ error: 'Duplicate assignment' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/batches/:batchId/tutors/:tutorUserId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId, tutorUserId } = req.params;

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    const result = await pool.query(
      'DELETE FROM batch_tutors WHERE batch_id = $1 AND tutor_user_id = $2 RETURNING id',
      [batchId, tutorUserId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Assignment not found' });

    await logAuditEvent(collegeId, req.user.id, 'TUTOR_REMOVED_FROM_BATCH', 'batch_tutors', null, { batchId, tutorUserId }, req.ip);

    res.json({ success: true, message: 'Tutor removed from batch' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/batches/:batchId/students', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId } = req.params;

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    const result = await pool.query(`
      SELECT se.id as enrollment_id, se.batch_id, se.student_user_id, COALESCE(se.section, 'A') as section, se.enrolled_at,
             u.full_name, u.email, cu.roll_number, cu.status as membership_status
      FROM student_enrollments se
      JOIN users u ON se.student_user_id = u.id
      JOIN campus_users cu ON cu.user_id = u.id AND cu.college_id = $1 AND cu.system_role = 'STUDENT'
      WHERE se.batch_id = $2
      ORDER BY u.full_name ASC
    `, [collegeId, batchId]);

    res.json(result.rows);
  } catch (error) {
    console.error('[GET /batches/:batchId/students] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/batches/:batchId/students', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId } = req.params;
  const { studentUserId, section = 'A' } = req.body;

  if (!studentUserId) return res.status(400).json({ error: 'Student user ID is required' });

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    const userRes = await pool.query('SELECT id FROM users WHERE id = $1', [studentUserId]);
    if (userRes.rows.length === 0) return res.status(404).json({ error: 'Student user not found' });

    // Ensure campus_user exists
    const cuRes = await pool.query(
      "SELECT id FROM campus_users WHERE user_id = $1 AND college_id = $2 AND system_role = 'STUDENT'",
      [studentUserId, collegeId]
    );
    if (cuRes.rows.length === 0) {
      await pool.query(
        "INSERT INTO campus_users (user_id, college_id, system_role, status) VALUES ($1, $2, 'STUDENT', 'ACTIVE')",
        [studentUserId, collegeId]
      );
    }

    const checkEnrollment = await pool.query('SELECT id FROM student_enrollments WHERE batch_id = $1 AND student_user_id = $2', [batchId, studentUserId]);
    if (checkEnrollment.rows.length > 0) return res.status(409).json({ error: 'Student is already enrolled in this batch' });

    const result = await pool.query(
      'INSERT INTO student_enrollments (batch_id, student_user_id, section) VALUES ($1, $2, $3) RETURNING *',
      [batchId, studentUserId, section || 'A']
    );

    await logAuditEvent(collegeId, req.user.id, 'STUDENT_ENROLLED_IN_BATCH', 'student_enrollments', result.rows[0].id, { batchId, studentUserId, section }, req.ip);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error(error);
    if (error.code === '23505') return res.status(409).json({ error: 'Duplicate enrollment' });
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/batches/:batchId/students/:studentUserId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { batchId, studentUserId } = req.params;

  try {
    const batchRes = await pool.query('SELECT college_id FROM batches WHERE id = $1', [batchId]);
    if (batchRes.rows.length === 0) return res.status(404).json({ error: 'Batch not found' });
    if (batchRes.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Batch belongs to another college' });

    const result = await pool.query(
      'DELETE FROM student_enrollments WHERE batch_id = $1 AND student_user_id = $2 RETURNING id',
      [batchId, studentUserId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Enrollment not found' });

    await logAuditEvent(collegeId, req.user.id, 'STUDENT_REMOVED_FROM_BATCH', 'student_enrollments', null, { batchId, studentUserId }, req.ip);

    res.json({ success: true, message: 'Student removed from batch' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============================================================================
// 7. ROSTER & PENDING MEMBERSHIP MANAGEMENT
// ============================================================================
router.get('/roster', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT * FROM college_approved_roster 
      WHERE college_id = $1 
      ORDER BY created_at DESC
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET admin roster] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/roster', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { institutional_email, full_name, role, department_code, academic_year, batch_id } = req.body;

  if (!institutional_email || !institutional_email.includes('@')) {
    return res.status(400).json({ error: 'Valid institutional email is required' });
  }

  try {
    const result = await pool.query(`
      INSERT INTO college_approved_roster (college_id, institutional_email, full_name, role, department_code, academic_year, batch_id, added_by, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PRE_APPROVED')
      ON CONFLICT (college_id, institutional_email) 
      DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, batch_id = EXCLUDED.batch_id, updated_at = NOW()
      RETURNING *
    `, [
      collegeId, 
      institutional_email.trim().toLowerCase(), 
      full_name || null, 
      role || 'STUDENT', 
      department_code || null, 
      academic_year || null, 
      batch_id || null, 
      req.user.id
    ]);

    await logAuditEvent(collegeId, req.user.id, 'ROSTER_MEMBER_PREAPPROVED', 'college_approved_roster', result.rows[0].id, { email: institutional_email, role }, req.ip);

    res.status(201).json({
      message: 'Student pre-approved on institutional roster',
      rosterEntry: result.rows[0]
    });
  } catch (error) {
    console.error('[POST admin roster] error:', error);
    res.status(500).json({ error: error.message || 'Server error' });
  }
});

router.get('/pending-members', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        cu.id as campus_user_id,
        cu.user_id,
        u.full_name,
        u.email as account_email,
        cu.institutional_email,
        cu.system_role,
        cu.status as membership_status,
        cu.verification_method,
        cu.created_at
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      WHERE cu.college_id = $1 AND (cu.status = 'PENDING_VERIFICATION' OR cu.status = 'PENDING')
      ORDER BY cu.created_at DESC
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET admin pending-members] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/pending-members/:campusUserId/approve', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { campusUserId } = req.params;
  try {
    const check = await pool.query('SELECT user_id, college_id FROM campus_users WHERE id = $1', [campusUserId]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Member not found' });
    if (check.rows[0].college_id !== collegeId) return res.status(403).json({ error: 'Forbidden: Member belongs to another college' });

    const updated = await pool.query(`
      UPDATE campus_users
      SET status = 'ACTIVE',
          verified_at = NOW(),
          verified_by = $1,
          verification_method = 'COLLEGE_ADMIN_MANUAL',
          updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `, [req.user.id, campusUserId]);

    await pool.query(
      'UPDATE users SET college_email_verified = TRUE, college_email_verified_at = NOW() WHERE id = $1',
      [check.rows[0].user_id]
    );

    await logAuditEvent(collegeId, req.user.id, 'PENDING_MEMBER_APPROVED', 'campus_users', campusUserId, { userId: check.rows[0].user_id }, req.ip);

    res.json({ message: 'Campus member approved and activated.', membership: updated.rows[0] });
  } catch (error) {
    console.error('[approve pending member] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============================================================================
// 8. BULK ONBOARDING & PROVISIONING
// ============================================================================
router.post('/bulk-provision', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { users, forcePasswordChange = true, autoCreateDepartmentsAndBatches = true } = req.body;

  if (!Array.isArray(users) || users.length === 0) {
    return res.status(400).json({ error: 'A non-empty "users" array is required' });
  }

  try {
    const result = await bulkProvisionUsers(collegeId, req.user.id, users, {
      forcePasswordChange,
      autoCreateDepartmentsAndBatches
    });

    await logAuditEvent(collegeId, req.user.id, 'BULK_PROVISION_EXECUTED', 'campus_users', null, {
      totalSubmitted: users.length,
      successCount: result.summary?.successfulCount || 0,
      failedCount: result.summary?.failedCount || 0
    }, req.ip);

    res.status(201).json(result);
  } catch (error) {
    console.error('[POST /bulk-provision] error:', error);
    res.status(500).json({ error: error.message || 'Bulk provisioning failed' });
  }
});

router.get('/provisioned-directory', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        u.id as user_id,
        cu.id as campus_user_id,
        u.full_name,
        u.email,
        cu.institutional_email,
        cu.system_role,
        cu.status as membership_status,
        cu.roll_number,
        u.must_change_password,
        d.name as department_name,
        d.code as department_code,
        b.name as batch_name,
        b.academic_year,
        cu.created_at
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      LEFT JOIN student_enrollments se ON se.student_user_id = u.id AND cu.system_role = 'STUDENT'
      LEFT JOIN batch_tutors bt ON bt.tutor_user_id = u.id AND cu.system_role = 'TUTOR'
      LEFT JOIN batches b ON b.id = COALESCE(se.batch_id, bt.batch_id)
      WHERE cu.college_id = $1
      ORDER BY cu.system_role DESC, u.full_name ASC
    `, [collegeId]);

    res.json(result.rows);
  } catch (error) {
    console.error('[GET /provisioned-directory] error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/users/:userId/reset-password', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { userId } = req.params;
  const { temporary_password } = req.body;

  try {
    const userRes = await pool.query(
      `SELECT u.id, u.email, u.full_name, cu.system_role, c.name as college_name, c.code as college_code
       FROM users u
       JOIN campus_users cu ON cu.user_id = u.id AND cu.college_id = $1
       JOIN colleges c ON c.id = cu.college_id
       WHERE u.id = $2`,
      [collegeId, userId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'User does not belong to your college or was not found' });
    }

    const targetUser = userRes.rows[0];
    const collegeCode = targetUser.college_code || 'COLLEGE';

    const newTempPassword = temporary_password && temporary_password.trim() 
      ? temporary_password.trim() 
      : `${collegeCode.toUpperCase()}@${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newTempPassword, salt);

    await pool.query(
      'UPDATE users SET password_hash = $1, must_change_password = TRUE, updated_at = NOW() WHERE id = $2',
      [newHash, userId]
    );

    const emailResult = await sendPasswordResetEmail({
      toEmail: targetUser.email,
      recipientName: targetUser.full_name || 'Student',
      collegeName: targetUser.college_name || 'Your College',
      temporaryPassword: newTempPassword,
      role: targetUser.system_role
    });

    await logAuditEvent(collegeId, req.user.id, 'PASSWORD_RESET_BY_ADMIN', 'users', userId, { targetEmail: targetUser.email, role: targetUser.system_role }, req.ip);

    res.json({
      success: true,
      user: {
        id: userId,
        full_name: targetUser.full_name,
        email: targetUser.email,
        role: targetUser.system_role
      },
      temporary_password: newTempPassword,
      email_sent: emailResult.success,
      email_method: emailResult.method,
      mailto_link: emailResult.mailtoLink,
      email_subject: emailResult.subject,
      email_body: emailResult.textBody,
      message: `Password reset successfully. Notification email dispatched to ${targetUser.email}.`
    });
  } catch (error) {
    console.error('[POST /users/:userId/reset-password] error:', error);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// ============================================================================
// 9. PLACEMENT MANAGEMENT (COMPANIES, DRIVES, JOBS, APPLICATIONS & INTERVIEWS)
// ============================================================================
// Companies
router.get('/companies', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        cpc.*,
        COUNT(DISTINCT j.id) as open_jobs_count,
        COUNT(DISTINCT a.id) as applications_count,
        COUNT(DISTINCT CASE WHEN a.status = 'SHORTLISTED' OR a.status = 'OFFERED' THEN a.id END) as shortlisted_count
      FROM college_partner_companies cpc
      LEFT JOIN hr_jobs j ON j.partner_company_id = cpc.id AND j.status = 'OPEN'
      LEFT JOIN hr_applications a ON a.job_id = j.id
      WHERE cpc.college_id = $1
      GROUP BY cpc.id
      ORDER BY cpc.created_at DESC
    `, [collegeId]);

    const companies = result.rows;
    for (const comp of companies) {
      const jobsRes = await pool.query(`
        SELECT id, title, location, job_type, workplace_type, target_domain, skills, status, created_at,
               (SELECT COUNT(*) FROM hr_applications WHERE job_id = hr_jobs.id) as total_applicants
        FROM hr_jobs
        WHERE (partner_company_id = $1 OR (college_id = $2 AND LOWER(company_name) = LOWER($3)))
          AND status = 'OPEN'
        ORDER BY created_at DESC
      `, [comp.id, collegeId, comp.company_name]);
      comp.drives = jobsRes.rows;
      comp.active_drives = jobsRes.rows;
      comp.drives_count = jobsRes.rows.length;
    }

    res.json(companies);
  } catch (error) {
    console.error('[GET /companies] error:', error);
    res.status(500).json({ error: 'Server error loading partner companies' });
  }
});

router.post('/companies', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { 
    company_name, industry, recruiter_name, recruiter_email, 
    partnership_status = 'ACTIVE', tier = 'TIER_1', website, notes, mou_signed = true,
    is_approved = true
  } = req.body || {};

  if (!company_name || !company_name.trim()) {
    return res.status(400).json({ error: 'Company name is required' });
  }

  try {
    const newComp = await pool.query(`
      INSERT INTO college_partner_companies (
        college_id, company_name, industry, recruiter_name, recruiter_email,
        partnership_status, tier, website, notes, mou_signed, is_approved, approval_status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'APPROVED', NOW(), NOW())
      RETURNING *
    `, [
      collegeId, company_name.trim(), industry || 'Information Technology',
      recruiter_name || null, recruiter_email || null,
      partnership_status, tier, website || null, notes || null, Boolean(mou_signed), Boolean(is_approved)
    ]);

    await logAuditEvent(collegeId, req.user.id, 'COMPANY_ADDED', 'college_partner_companies', newComp.rows[0].id, { name: company_name }, req.ip);

    res.status(201).json(newComp.rows[0]);
  } catch (error) {
    console.error('[POST /companies] error:', error);
    res.status(500).json({ error: 'Failed to add partner company' });
  }
});

router.put('/companies/:id', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { id } = req.params;
  const { company_name, industry, recruiter_name, recruiter_email, partnership_status, tier, website, notes, mou_signed } = req.body || {};

  try {
    const updated = await pool.query(`
      UPDATE college_partner_companies
      SET company_name = COALESCE($1, company_name),
          industry = COALESCE($2, industry),
          recruiter_name = COALESCE($3, recruiter_name),
          recruiter_email = COALESCE($4, recruiter_email),
          partnership_status = COALESCE($5, partnership_status),
          tier = COALESCE($6, tier),
          website = COALESCE($7, website),
          notes = COALESCE($8, notes),
          mou_signed = COALESCE($9, mou_signed),
          updated_at = NOW()
      WHERE id = $10 AND college_id = $11
      RETURNING *
    `, [company_name, industry, recruiter_name, recruiter_email, partnership_status, tier, website, notes, mou_signed, id, collegeId]);

    if (updated.rows.length === 0) return res.status(404).json({ error: 'Partner company not found' });

    await logAuditEvent(collegeId, req.user.id, 'COMPANY_UPDATED', 'college_partner_companies', id, { company_name }, req.ip);

    res.json(updated.rows[0]);
  } catch (error) {
    console.error('[PUT /companies/:id] error:', error);
    res.status(500).json({ error: 'Failed to update partner company' });
  }
});

router.patch('/companies/:id/approval', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { id } = req.params;
  const { is_approved } = req.body || {};

  try {
    const approvedVal = Boolean(is_approved);
    const statusVal = approvedVal ? 'APPROVED' : 'PENDING';
    const updated = await pool.query(`
      UPDATE college_partner_companies
      SET is_approved = $1,
          approval_status = $2,
          approved_at = CASE WHEN $1 = TRUE THEN NOW() ELSE NULL END,
          updated_at = NOW()
      WHERE id = $3 AND college_id = $4
      RETURNING *
    `, [approvedVal, statusVal, id, collegeId]);

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: 'Partner company not found' });
    }

    await logAuditEvent(collegeId, req.user.id, 'COMPANY_APPROVAL_CHANGED', 'college_partner_companies', id, { approved: approvedVal }, req.ip);

    res.json({
      message: approvedVal 
        ? 'Company approved! Visible to all students in their Campus Jobs & Partners portal.' 
        : 'Company approval revoked. Hidden from student portal.',
      company: updated.rows[0]
    });
  } catch (error) {
    console.error('[PATCH /companies/:id/approval] error:', error);
    res.status(500).json({ error: 'Failed to update company approval status' });
  }
});

router.delete('/companies/:id', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { id } = req.params;

  try {
    const deleted = await pool.query(
      'DELETE FROM college_partner_companies WHERE id = $1 AND college_id = $2 RETURNING id, company_name',
      [id, collegeId]
    );
    if (deleted.rows.length === 0) return res.status(404).json({ error: 'Partner company not found' });

    await logAuditEvent(collegeId, req.user.id, 'COMPANY_DELETED', 'college_partner_companies', id, { company_name: deleted.rows[0].company_name }, req.ip);

    res.json({ message: 'Partner company removed successfully', id });
  } catch (error) {
    console.error('[DELETE /companies/:id] error:', error);
    res.status(500).json({ error: 'Failed to delete partner company' });
  }
});

// Placement Drives & Jobs
router.get('/jobs', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        j.*,
        cpc.company_name as partner_company_name,
        cpc.industry as partner_industry,
        cpc.tier as partner_tier,
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id)::int as total_applications,
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id AND a.status = 'SHORTLISTED')::int as shortlisted_count,
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id AND a.status = 'INTERVIEW_SCHEDULED')::int as interview_scheduled_count,
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id AND a.status = 'OFFERED')::int as offered_count
      FROM hr_jobs j
      LEFT JOIN college_partner_companies cpc ON j.partner_company_id = cpc.id
      WHERE j.college_id = $1
      ORDER BY j.created_at DESC
    `, [collegeId]);

    res.json(result.rows);
  } catch (error) {
    console.error('[GET /jobs] error:', error);
    res.status(500).json({ error: 'Server error loading campus jobs' });
  }
});

router.post('/jobs', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const {
    title, company_name, partner_company_id, description, skills,
    location, job_type = 'Full Time', workplace_type = 'Hybrid',
    target_domain = 'SOFTWARE_DEVELOPMENT', min_cgpa = 6.0,
    min_interview_score, min_coding_solved, deadline, experience_level
  } = req.body || {};

  if (!title || (!company_name && !partner_company_id)) {
    return res.status(400).json({ error: 'Drive title and company name are required' });
  }

  try {
    let resolvedCompanyName = company_name;
    let resolvedPartnerId = null;

    if (partner_company_id) {
      const compRes = await pool.query('SELECT id, company_name FROM college_partner_companies WHERE id = $1 AND college_id = $2', [partner_company_id, collegeId]);
      if (compRes.rows.length > 0) {
        resolvedPartnerId = compRes.rows[0].id;
        if (!resolvedCompanyName) resolvedCompanyName = compRes.rows[0].company_name;
      }
    }

    const result = await pool.query(`
      INSERT INTO hr_jobs (
        college_id, creator_id, partner_company_id, company_name, title, description, skills,
        location, job_type, workplace_type, target_domain, min_cgpa, min_interview_score, min_coding_solved,
        experience_level, deadline, status, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'OPEN', NOW(), NOW())
      RETURNING *
    `, [
      collegeId, req.user.id, resolvedPartnerId, resolvedCompanyName,
      title.trim(), description || `Campus placement drive for ${resolvedCompanyName}`,
      skills || 'Communication, Problem Solving',
      location || 'Campus / Hybrid',
      job_type, workplace_type, target_domain,
      min_cgpa ? parseFloat(min_cgpa) : 6.0,
      min_interview_score ? parseFloat(min_interview_score) : null,
      min_coding_solved ? parseInt(min_coding_solved, 10) : null,
      experience_level || 'Entry Level / Fresher',
      deadline || null
    ]);

    await logAuditEvent(collegeId, req.user.id, 'DRIVE_CREATED', 'hr_jobs', result.rows[0].id, { title, company: resolvedCompanyName }, req.ip);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('[POST /jobs] error:', error);
    res.status(500).json({ error: 'Failed to create placement drive' });
  }
});

router.patch('/jobs/:jobId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { jobId } = req.params;
  const { title, description, skills, location, job_type, workplace_type, target_domain, min_cgpa, status, deadline } = req.body;

  try {
    const jobCheck = await pool.query('SELECT id FROM hr_jobs WHERE id = $1 AND college_id = $2', [jobId, collegeId]);
    if (jobCheck.rows.length === 0) return res.status(404).json({ error: 'Placement drive not found' });

    const result = await pool.query(`
      UPDATE hr_jobs
      SET title = COALESCE($1, title),
          description = COALESCE($2, description),
          skills = COALESCE($3, skills),
          location = COALESCE($4, location),
          job_type = COALESCE($5, job_type),
          workplace_type = COALESCE($6, workplace_type),
          target_domain = COALESCE($7, target_domain),
          min_cgpa = COALESCE($8, min_cgpa),
          status = COALESCE($9, status),
          deadline = COALESCE($10, deadline),
          updated_at = NOW()
      WHERE id = $11 AND college_id = $12
      RETURNING *
    `, [
      title, description, skills, location, job_type, workplace_type, target_domain,
      min_cgpa ? parseFloat(min_cgpa) : null,
      status, deadline, jobId, collegeId
    ]);

    await logAuditEvent(collegeId, req.user.id, 'DRIVE_UPDATED', 'hr_jobs', jobId, { status }, req.ip);

    res.json(result.rows[0]);
  } catch (error) {
    console.error('[PATCH /jobs/:jobId] error:', error);
    res.status(500).json({ error: 'Failed to update placement drive' });
  }
});

router.delete('/jobs/:jobId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { jobId } = req.params;

  try {
    const jobCheck = await pool.query('SELECT id, title FROM hr_jobs WHERE id = $1 AND college_id = $2', [jobId, collegeId]);
    if (jobCheck.rows.length === 0) return res.status(404).json({ error: 'Placement drive not found' });

    await pool.query('DELETE FROM hr_applications WHERE job_id = $1', [jobId]);
    await pool.query('DELETE FROM hr_jobs WHERE id = $1 AND college_id = $2', [jobId, collegeId]);

    await logAuditEvent(collegeId, req.user.id, 'DRIVE_DELETED', 'hr_jobs', jobId, { title: jobCheck.rows[0].title }, req.ip);

    res.json({ message: 'Drive deleted successfully', id: jobId });
  } catch (error) {
    console.error('[DELETE /jobs/:jobId] error:', error);
    res.status(500).json({ error: 'Failed to delete placement drive' });
  }
});

// Student Applications & Status Tracking
router.get('/applications', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { jobId, status } = req.query;

  try {
    let query = `
      SELECT 
        a.id as application_id,
        a.status,
        a.resume_url,
        a.notes,
        a.created_at as applied_at,
        a.updated_at,
        j.id as job_id,
        j.title as job_title,
        j.company_name,
        u.id as candidate_id,
        u.full_name as candidate_name,
        u.email as candidate_email,
        cu.roll_number,
        d.name as department_name,
        b.name as batch_name,
        (SELECT ROUND(AVG(overall_score)::numeric, 1) FROM interview_sessions iss WHERE iss.user_id = u.id AND (iss.status = 'COMPLETED' OR iss.status IS NULL)) as avg_interview_score,
        (SELECT COUNT(DISTINCT problem_id) FROM coding_attempts WHERE user_id = u.id AND status = 'solved')::int as coding_solved
      FROM hr_applications a
      JOIN hr_jobs j ON a.job_id = j.id
      JOIN users u ON a.candidate_id = u.id
      JOIN campus_users cu ON cu.user_id = u.id AND cu.college_id = $1
      LEFT JOIN departments d ON cu.department_id = d.id
      LEFT JOIN student_enrollments se ON se.student_user_id = u.id
      LEFT JOIN batches b ON se.batch_id = b.id
      WHERE j.college_id = $1
    `;
    const params = [collegeId];

    if (jobId) {
      params.push(jobId);
      query += ` AND a.job_id = $${params.length}`;
    }

    if (status && status !== 'ALL') {
      params.push(status);
      query += ` AND a.status = $${params.length}`;
    }

    query += ` ORDER BY a.created_at DESC`;

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET /applications] error:', error);
    res.status(500).json({ error: 'Server error loading applications' });
  }
});

router.patch('/applications/:applicationId/status', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { applicationId } = req.params;
  const { status, notes } = req.body;

  if (!status) return res.status(400).json({ error: 'Status is required (APPLIED / SHORTLISTED / INTERVIEW_SCHEDULED / OFFERED / REJECTED)' });

  try {
    const appCheck = await pool.query(`
      SELECT a.id, j.title, u.full_name, u.email
      FROM hr_applications a
      JOIN hr_jobs j ON a.job_id = j.id
      JOIN users u ON a.candidate_id = u.id
      WHERE a.id = $1 AND j.college_id = $2
    `, [applicationId, collegeId]);

    if (appCheck.rows.length === 0) return res.status(404).json({ error: 'Application not found' });

    const result = await pool.query(`
      UPDATE hr_applications
      SET status = $1,
          notes = COALESCE($2, notes),
          updated_at = NOW()
      WHERE id = $3
      RETURNING *
    `, [status, notes, applicationId]);

    await logAuditEvent(collegeId, req.user.id, 'APPLICATION_STATUS_UPDATED', 'hr_applications', applicationId, { newStatus: status, candidate: appCheck.rows[0].full_name }, req.ip);

    res.json({ message: `Application status updated to ${status}`, application: result.rows[0] });
  } catch (error) {
    console.error('[PATCH /applications/:applicationId/status] error:', error);
    res.status(500).json({ error: 'Failed to update application status' });
  }
});

// Interview Scheduling
router.post('/applications/:applicationId/schedule', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { applicationId } = req.params;
  const { schedule_time, stage = 'ROUND_1', feedback, notes } = req.body;

  if (!schedule_time) return res.status(400).json({ error: 'Schedule time is required' });

  try {
    const appCheck = await pool.query(`
      SELECT a.id, a.candidate_id, j.title, u.full_name
      FROM hr_applications a
      JOIN hr_jobs j ON a.job_id = j.id
      JOIN users u ON a.candidate_id = u.id
      WHERE a.id = $1 AND j.college_id = $2
    `, [applicationId, collegeId]);

    if (appCheck.rows.length === 0) return res.status(404).json({ error: 'Application not found' });

    const result = await pool.query(`
      INSERT INTO hr_interviews (
        application_id, interviewer_id, schedule_time, stage, status, feedback, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, 'SCHEDULED', $5, NOW(), NOW())
      RETURNING *
    `, [applicationId, req.user.id, schedule_time, stage, feedback || notes || 'Campus Interview Scheduled']);

    // Update application status to INTERVIEW_SCHEDULED
    await pool.query(`
      UPDATE hr_applications SET status = 'INTERVIEW_SCHEDULED', updated_at = NOW() WHERE id = $1
    `, [applicationId]);

    await logAuditEvent(collegeId, req.user.id, 'INTERVIEW_SCHEDULED', 'hr_interviews', result.rows[0].id, { applicationId, candidate: appCheck.rows[0].full_name, schedule_time }, req.ip);

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('[POST /applications/:applicationId/schedule] error:', error);
    res.status(500).json({ error: 'Failed to schedule interview' });
  }
});

router.get('/interviews', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        i.id,
        i.application_id,
        i.schedule_time,
        i.stage,
        i.status,
        i.feedback,
        i.score,
        i.created_at,
        j.title as job_title,
        j.company_name,
        u.full_name as candidate_name,
        u.email as candidate_email,
        cu.roll_number,
        d.name as department_name
      FROM hr_interviews i
      JOIN hr_applications a ON i.application_id = a.id
      JOIN hr_jobs j ON a.job_id = j.id
      JOIN users u ON a.candidate_id = u.id
      JOIN campus_users cu ON cu.user_id = u.id AND cu.college_id = $1
      LEFT JOIN departments d ON cu.department_id = d.id
      WHERE j.college_id = $1
      ORDER BY i.schedule_time ASC
    `, [collegeId]);

    res.json(result.rows);
  } catch (error) {
    console.error('[GET /interviews] error:', error);
    res.status(500).json({ error: 'Server error loading interviews' });
  }
});

router.patch('/interviews/:interviewId', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { interviewId } = req.params;
  const { status, score, feedback } = req.body;

  try {
    const intCheck = await pool.query(`
      SELECT i.id FROM hr_interviews i
      JOIN hr_applications a ON i.application_id = a.id
      JOIN hr_jobs j ON a.job_id = j.id
      WHERE i.id = $1 AND j.college_id = $2
    `, [interviewId, collegeId]);

    if (intCheck.rows.length === 0) return res.status(404).json({ error: 'Interview not found' });

    const result = await pool.query(`
      UPDATE hr_interviews
      SET status = COALESCE($1, status),
          score = COALESCE($2, score),
          feedback = COALESCE($3, feedback),
          updated_at = NOW()
      WHERE id = $4
      RETURNING *
    `, [status, score ? parseInt(score, 10) : null, feedback, interviewId]);

    res.json(result.rows[0]);
  } catch (error) {
    console.error('[PATCH /interviews/:interviewId] error:', error);
    res.status(500).json({ error: 'Failed to update interview' });
  }
});

// ============================================================================
// 10. NOTICES & ANNOUNCEMENTS
// ============================================================================
router.get('/notices', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const result = await pool.query(`
      SELECT 
        n.*,
        u.full_name as author_name,
        d.name as target_department_name,
        b.name as target_batch_name,
        (SELECT COUNT(*)::int FROM notice_recipients nr WHERE nr.notice_id = n.id) as recipient_count,
        (SELECT COUNT(*)::int FROM notice_recipients nr WHERE nr.notice_id = n.id AND nr.is_read = TRUE) as read_count,
        (SELECT COUNT(*)::int FROM notice_recipients nr WHERE nr.notice_id = n.id AND nr.is_read = FALSE) as unread_count
      FROM college_notices n
      JOIN users u ON n.author_id = u.id
      LEFT JOIN departments d ON n.target_department_id = d.id
      LEFT JOIN batches b ON n.target_batch_id = b.id
      WHERE n.college_id = $1
      ORDER BY n.created_at DESC
    `, [collegeId]);
    res.json(result.rows);
  } catch (error) {
    console.error('[GET /notices] error:', error);
    res.status(500).json({ error: 'Server error loading notices' });
  }
});

router.post('/notices', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const {
    title, content, category = 'GENERAL', target_type = 'ALL',
    target_department_id, target_batch_id, target_student_ids = [],
    priority = 'NORMAL', expires_at, status = 'PUBLISHED'
  } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  const safeStatus = ['DRAFT', 'PUBLISHED'].includes(status) ? status : 'PUBLISHED';

  try {
    let verifiedDeptId = null;
    if (target_department_id) {
      const dRes = await pool.query('SELECT id FROM departments WHERE id = $1 AND college_id = $2', [target_department_id, collegeId]);
      if (dRes.rows.length > 0) verifiedDeptId = dRes.rows[0].id;
    }

    let verifiedBatchId = null;
    if (target_batch_id) {
      const bRes = await pool.query('SELECT id FROM batches WHERE id = $1 AND college_id = $2', [target_batch_id, collegeId]);
      if (bRes.rows.length > 0) verifiedBatchId = bRes.rows[0].id;
    }

    const result = await pool.query(`
      INSERT INTO college_notices (
        college_id, author_id, title, content, category, target_type,
        target_department_id, target_batch_id, target_student_ids,
        priority, expires_at, status, published_at, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::varchar, CASE WHEN $12::text = 'PUBLISHED' THEN NOW() ELSE NULL END, NOW(), NOW())
      RETURNING *
    `, [
      collegeId, req.user.id, title.trim(), content.trim(),
      category, target_type, verifiedDeptId, verifiedBatchId,
      JSON.stringify(Array.isArray(target_student_ids) ? target_student_ids : []),
      priority, expires_at || null, safeStatus
    ]);

    const createdNotice = result.rows[0];
    let delivery = { totalRecipients: 0, newlyCreatedRecipients: 0 };

    if (safeStatus === 'PUBLISHED') {
      delivery = await publishNoticeAndNotify(createdNotice.id, collegeId);
    }

    await logAuditEvent(collegeId, req.user.id, safeStatus === 'PUBLISHED' ? 'NOTICE_PUBLISHED' : 'NOTICE_DRAFT_CREATED', 'college_notices', createdNotice.id, {
      title, category, priority, target_type, recipientCount: delivery.totalRecipients
    }, req.ip);

    res.status(201).json({
      ...createdNotice,
      recipient_count: delivery.totalRecipients,
      read_count: 0,
      unread_count: delivery.totalRecipients
    });
  } catch (error) {
    console.error('[POST /notices] error:', error);
    res.status(500).json({ error: 'Failed to create announcement' });
  }
});

router.post('/notices/:id/publish', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const delivery = await publishNoticeAndNotify(req.params.id, collegeId);
    await logAuditEvent(collegeId, req.user.id, 'NOTICE_PUBLISHED', 'college_notices', req.params.id, {
      totalRecipients: delivery.totalRecipients,
      newlyCreatedRecipients: delivery.newlyCreatedRecipients
    }, req.ip);
    res.json({
      notice: delivery.notice,
      totalRecipients: delivery.totalRecipients,
      newlyCreatedRecipients: delivery.newlyCreatedRecipients
    });
  } catch (error) {
    console.error('[POST /notices/:id/publish] error:', error);
    res.status(error.message === 'Notice not found' ? 404 : 500).json({ error: error.message || 'Failed to publish notice' });
  }
});

router.post('/notices/:id/archive', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  try {
    const upd = await pool.query(
      `UPDATE college_notices SET status = 'ARCHIVED', updated_at = NOW() WHERE id = $1 AND college_id = $2 RETURNING *`,
      [req.params.id, collegeId]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Notice not found' });
    res.json(upd.rows[0]);
  } catch (error) {
    res.status(500).json({ error: 'Failed to archive notice' });
  }
});

router.patch('/notices/:id', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { id } = req.params;
  const { title, content, category, priority, expires_at } = req.body;

  try {
    const check = await pool.query('SELECT id FROM college_notices WHERE id = $1 AND college_id = $2', [id, collegeId]);
    if (check.rows.length === 0) return res.status(404).json({ error: 'Notice not found' });

    const result = await pool.query(`
      UPDATE college_notices
      SET title = COALESCE($1, title),
          content = COALESCE($2, content),
          category = COALESCE($3, category),
          priority = COALESCE($4, priority),
          expires_at = COALESCE($5, expires_at),
          updated_at = NOW()
      WHERE id = $6 AND college_id = $7
      RETURNING *
    `, [title, content, category, priority, expires_at, id, collegeId]);

    await logAuditEvent(collegeId, req.user.id, 'NOTICE_UPDATED', 'college_notices', id, { title }, req.ip);

    res.json(result.rows[0]);
  } catch (error) {
    console.error('[PATCH /notices/:id] error:', error);
    res.status(500).json({ error: 'Failed to update notice' });
  }
});

router.delete('/notices/:id', async (req, res) => {
  const collegeId = req.campusContext.college_id;
  const { id } = req.params;

  try {
    const result = await pool.query('DELETE FROM college_notices WHERE id = $1 AND college_id = $2 RETURNING id, title', [id, collegeId]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Notice not found' });

    await logAuditEvent(collegeId, req.user.id, 'NOTICE_DELETED', 'college_notices', id, { title: result.rows[0].title }, req.ip);

    res.json({ message: 'Notice deleted successfully', id });
  } catch (error) {
    console.error('[DELETE /notices/:id] error:', error);
    res.status(500).json({ error: 'Failed to delete notice' });
  }
});

// ============================================================================
// 11. REPORTS & COMPREHENSIVE EXPORT SUMMARY
// ============================================================================
router.get('/reports/summary', async (req, res) => {
  const collegeId = req.campusContext.college_id;

  try {
    // 1. Students full roster
    const studentsRes = await pool.query(`
      SELECT 
        u.full_name as "Student Name",
        u.email as "Account Email",
        cu.roll_number as "Roll Number",
        d.name as "Department",
        b.name as "Batch",
        COALESCE(se.section, 'A') as "Section",
        cu.status as "Status",
        (SELECT COUNT(*) FROM interview_sessions WHERE user_id = u.id AND (status = 'COMPLETED' OR status IS NULL)) as "Interviews Taken",
        (SELECT ROUND(AVG(overall_score)::numeric, 1) FROM interview_sessions WHERE user_id = u.id AND (status = 'COMPLETED' OR status IS NULL)) as "Avg Score",
        (SELECT COUNT(DISTINCT problem_id) FROM coding_attempts WHERE user_id = u.id AND status = 'solved') as "Coding Problems Solved",
        cu.created_at as "Enrollment Date"
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      LEFT JOIN student_enrollments se ON se.student_user_id = u.id
      LEFT JOIN batches b ON se.batch_id = b.id
      WHERE cu.college_id = $1 AND cu.system_role = 'STUDENT'
      ORDER BY u.full_name ASC
    `, [collegeId]);

    // 2. Faculty roster
    const facultyRes = await pool.query(`
      SELECT 
        u.full_name as "Faculty Name",
        u.email as "Email",
        d.name as "Department",
        cu.status as "Status",
        (SELECT COUNT(DISTINCT bt.batch_id) FROM batch_tutors bt JOIN batches b ON bt.batch_id = b.id WHERE bt.tutor_user_id = u.id AND b.college_id = $1) as "Assigned Batches",
        COALESCE((SELECT string_agg(DISTINCT bt.subject, ', ') FROM batch_tutors bt JOIN batches b ON bt.batch_id = b.id WHERE bt.tutor_user_id = u.id AND b.college_id = $1), 'General') as "Subjects"
      FROM campus_users cu
      JOIN users u ON cu.user_id = u.id
      LEFT JOIN departments d ON cu.department_id = d.id
      WHERE cu.college_id = $1 AND cu.system_role = 'TUTOR'
      ORDER BY u.full_name ASC
    `, [collegeId]);

    // 3. Departments summary
    const deptsRes = await pool.query(`
      SELECT 
        d.name as "Department Name",
        d.code as "Code",
        COALESCE(u.full_name, d.head_name, 'Not Assigned') as "Department Head",
        (SELECT COUNT(*) FROM batches b WHERE b.department_id = d.id AND b.college_id = $1) as "Batches",
        (SELECT COUNT(*) FROM campus_users cu WHERE cu.department_id = d.id AND cu.college_id = $1 AND cu.system_role = 'STUDENT') as "Total Students",
        (SELECT COUNT(*) FROM campus_users cu WHERE cu.department_id = d.id AND cu.college_id = $1 AND cu.system_role = 'TUTOR') as "Total Faculty"
      FROM departments d
      LEFT JOIN users u ON d.head_user_id = u.id
      WHERE d.college_id = $1
      ORDER BY d.name ASC
    `, [collegeId]);

    // 4. Batches summary
    const batchesRes = await pool.query(`
      SELECT 
        b.name as "Batch Name",
        b.academic_year as "Academic Year",
        d.name as "Department",
        COALESCE(b.section, 'A') as "Section",
        b.status as "Status",
        (SELECT COUNT(*) FROM student_enrollments se WHERE se.batch_id = b.id) as "Enrolled Students",
        (SELECT COUNT(*) FROM batch_tutors bt WHERE bt.batch_id = b.id) as "Assigned Tutors"
      FROM batches b
      JOIN departments d ON b.department_id = d.id
      WHERE b.college_id = $1
      ORDER BY b.name ASC
    `, [collegeId]);

    // 5. Placements summary
    const placementsRes = await pool.query(`
      SELECT 
        j.title as "Drive Title",
        j.company_name as "Company Name",
        j.target_domain as "Domain",
        j.job_type as "Job Type",
        j.status as "Drive Status",
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id) as "Total Applicants",
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id AND a.status = 'SHORTLISTED') as "Shortlisted",
        (SELECT COUNT(*) FROM hr_applications a WHERE a.job_id = j.id AND a.status = 'OFFERED') as "Offers Made"
      FROM hr_jobs j
      WHERE j.college_id = $1
      ORDER BY j.created_at DESC
    `, [collegeId]);

    res.json({
      students: studentsRes.rows,
      faculty: facultyRes.rows,
      departments: deptsRes.rows,
      batches: batchesRes.rows,
      placements: placementsRes.rows
    });
  } catch (error) {
    console.error('[GET /reports/summary] error:', error);
    res.status(500).json({ error: 'Server error generating reports summary' });
  }
});

export default router;
