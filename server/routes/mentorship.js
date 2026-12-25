import express from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import db from '../db.js';
import { authenticateToken } from './auth.js';
import { getJwtSecret } from '../config/jwt.js';
import realtimeBus from '../services/realtimeBus.js';
import { createNotification } from '../services/notificationService.js';
import {
  computeStudentPerformanceMetrics,
  buildAssignmentQuestions,
  evaluateConceptualAnswer,
  generateStudentWeakTopicAnalysis,
  teacherAssistantRespond,
  studentStudyAssistantRespond
} from '../services/mentorshipAiService.js';

const router = express.Router();

// ============================================================================
// AUTHORIZATION HELPERS (Server-side DB enforced, never trusting client role)
// ============================================================================

async function resolveUserRoleContext(userId) {
  const res = await db.query(
    `SELECT cu.id as campus_user_id, cu.college_id, cu.system_role, cu.status as membership_status
     FROM campus_users cu
     WHERE cu.user_id = $1 AND cu.status = 'ACTIVE'
     ORDER BY (CASE
       WHEN cu.system_role = 'SUPER_ADMIN' THEN 1
       WHEN cu.system_role = 'TUTOR' THEN 2
       WHEN cu.system_role = 'COLLEGE_ADMIN' THEN 3
       WHEN cu.system_role = 'HR' THEN 4
       ELSE 5
     END) ASC, cu.created_at DESC
     LIMIT 1`,
    [userId]
  );

  if (res.rows.length === 0) {
    return { role: 'STUDENT', collegeId: null, campusUserId: null };
  }
  return {
    role: res.rows[0].system_role || 'STUDENT',
    collegeId: res.rows[0].college_id || null,
    campusUserId: res.rows[0].campus_user_id
  };
}

const loadRoleContext = async (req, res, next) => {
  try {
    req.roleContext = await resolveUserRoleContext(req.user.id);
    next();
  } catch (err) {
    console.error('[mentorship loadRoleContext]', err);
    res.status(500).json({ error: 'Failed to resolve user role' });
  }
};

const requireTeacher = (req, res, next) => {
  const r = req.roleContext?.role;
  if (r !== 'TUTOR' && r !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Forbidden: Teacher privileges are required for this action.' });
  }
  next();
};

async function isTeacherApprovedForStudent(teacherId, studentId) {
  const res = await db.query(
    `SELECT 1 FROM teacher_student_connections
     WHERE teacher_user_id = $1 AND student_user_id = $2 AND status = 'APPROVED'
     LIMIT 1`,
    [teacherId, studentId]
  );
  if (res.rows.length > 0) return true;

  // Also check legacy batch_tutors + student_enrollments and auto-sync
  const legacyRes = await db.query(
    `SELECT c.id as class_id
     FROM student_enrollments se
     JOIN batch_tutors bt ON se.batch_id = bt.batch_id
     LEFT JOIN classes c ON c.batch_id = se.batch_id
     WHERE se.student_user_id = $1 AND bt.tutor_user_id = $2 AND se.status = 'ACTIVE'
     LIMIT 1`,
    [studentId, teacherId]
  );
  if (legacyRes.rows.length > 0) {
    await db.query(
      `INSERT INTO teacher_student_connections (teacher_user_id, student_user_id, class_id, status, initiated_by, responded_at)
       VALUES ($1, $2, $3, 'APPROVED', 'TEACHER', NOW())
       ON CONFLICT (teacher_user_id, student_user_id) DO UPDATE SET status = 'APPROVED', responded_at = NOW()`,
      [teacherId, studentId, legacyRes.rows[0].class_id || null]
    );
    return true;
  }
  return false;
}

function generateUniqueInviteCode() {
  return 'IQ-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

// ============================================================================
// 1. REAL-TIME SSE STREAM (Chat messages, Notifications, Task updates)
// ============================================================================
router.get('/stream', async (req, res) => {
  const token = req.query.token || (req.headers.authorization && req.headers.authorization.split(' ')[1]);
  if (!token) return res.status(401).json({ error: 'Authentication token required' });

  let decoded;
  try {
    decoded = jwt.verify(token, getJwtSecret());
  } catch (_) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  const userId = String(decoded.id);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ userId, ts: new Date().toISOString() })}\n\n`);
  realtimeBus.addClient(userId, res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
    } catch (_) {
      clearInterval(heartbeat);
      realtimeBus.removeClient(userId, res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    realtimeBus.removeClient(userId, res);
  });
});

// All remaining mentorship routes require Bearer JWT + DB role context
router.use(authenticateToken);
router.use(loadRoleContext);

// ============================================================================
// 2. CLASSES & INVITATION CODES / LINKS
// ============================================================================

// GET /api/mentorship/classes
router.get('/classes', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';

  try {
    if (isTeacher) {
      const result = await db.query(
        `SELECT c.*,
                (SELECT COUNT(*)::int FROM class_members cm WHERE cm.class_id = c.id AND cm.status = 'APPROVED') as student_count,
                (SELECT COUNT(*)::int FROM class_members cm WHERE cm.class_id = c.id AND cm.status = 'PENDING') as pending_count
         FROM classes c
         WHERE c.teacher_user_id = $1
         ORDER BY c.created_at DESC`,
        [userId]
      );
      return res.json({ classes: result.rows });
    }

    const result = await db.query(
      `SELECT c.id, c.name, c.subject, c.description, c.academic_year, c.status as class_status,
              cm.id as membership_id, cm.status as membership_status, cm.joined_via, cm.requested_at, cm.responded_at,
              u.id as teacher_id, u.full_name as teacher_name, u.email as teacher_email
       FROM class_members cm
       JOIN classes c ON c.id = cm.class_id
       JOIN users u ON u.id = c.teacher_user_id
       WHERE cm.student_user_id = $1
       ORDER BY cm.created_at DESC`,
      [userId]
    );
    res.json({ classes: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/classes]', err);
    res.status(500).json({ error: 'Failed to load classes' });
  }
});

// POST /api/mentorship/classes (Teacher creates a class with invite code)
router.post('/classes', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const collegeId = req.roleContext.collegeId;
  const { name, subject, description, academic_year } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Class name is required' });
  }

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    // If teacher belongs to a college, also create a synced batch for backward compatibility
    let batchId = null;
    if (collegeId) {
      let deptRes = await client.query('SELECT id FROM departments WHERE college_id = $1 LIMIT 1', [collegeId]);
      let deptId = deptRes.rows[0]?.id;
      if (!deptId) {
        const createdDept = await client.query(
          `INSERT INTO departments (college_id, name, code) VALUES ($1, 'Computer Science & Engineering', 'CSE') RETURNING id`,
          [collegeId]
        );
        deptId = createdDept.rows[0].id;
      }
      const bRes = await client.query(
        `INSERT INTO batches (college_id, department_id, name, academic_year, status)
         VALUES ($1, $2, $3, $4, 'ACTIVE') RETURNING id`,
        [collegeId, deptId, name.trim(), academic_year || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`]
      );
      batchId = bRes.rows[0].id;
      await client.query(
        `INSERT INTO batch_tutors (batch_id, tutor_user_id, subject) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [batchId, teacherId, subject || null]
      );
    }

    const inviteCode = generateUniqueInviteCode();
    const classRes = await client.query(
      `INSERT INTO classes (teacher_user_id, college_id, batch_id, name, subject, description, academic_year, invite_code)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        teacherId,
        collegeId,
        batchId,
        name.trim(),
        subject?.trim() || null,
        description?.trim() || null,
        academic_year || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`,
        inviteCode
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({ class: { ...classRes.rows[0], student_count: 0, pending_count: 0 } });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[POST /mentorship/classes]', err);
    res.status(500).json({ error: 'Failed to create class' });
  } finally {
    client.release();
  }
});

// PATCH /api/mentorship/classes/:classId
router.patch('/classes/:classId', requireTeacher, async (req, res) => {
  const { classId } = req.params;
  const { name, subject, description, academic_year, invite_enabled, status } = req.body;
  try {
    const upd = await db.query(
      `UPDATE classes
       SET name = COALESCE($1, name),
           subject = COALESCE($2, subject),
           description = COALESCE($3, description),
           academic_year = COALESCE($4, academic_year),
           invite_enabled = COALESCE($5, invite_enabled),
           status = COALESCE($6, status),
           updated_at = NOW()
       WHERE id = $7 AND teacher_user_id = $8
       RETURNING *`,
      [name, subject, description, academic_year, invite_enabled, status, classId, req.user.id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Class not found or access denied' });
    res.json({ class: upd.rows[0] });
  } catch (err) {
    console.error('[PATCH /mentorship/classes/:id]', err);
    res.status(500).json({ error: 'Failed to update class' });
  }
});

// POST /api/mentorship/classes/:classId/regenerate-code
router.post('/classes/:classId/regenerate-code', requireTeacher, async (req, res) => {
  const { classId } = req.params;
  try {
    const newCode = generateUniqueInviteCode();
    const upd = await db.query(
      `UPDATE classes SET invite_code = $1, updated_at = NOW() WHERE id = $2 AND teacher_user_id = $3 RETURNING *`,
      [newCode, classId, req.user.id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Class not found or access denied' });
    res.json({ class: upd.rows[0] });
  } catch (err) {
    console.error('[POST regenerate-code]', err);
    res.status(500).json({ error: 'Failed to regenerate invite code' });
  }
});

// POST /api/mentorship/classes/join-by-code (Student joins class via invite code or invite link)
router.post('/classes/join-by-code', async (req, res) => {
  const studentId = req.user.id;
  const { inviteCode, requireApproval } = req.body;

  if (req.roleContext.role === 'TUTOR') {
    return res.status(403).json({ error: 'Teachers cannot enroll as students in a class.' });
  }

  const cleanCode = String(inviteCode || '').trim().toUpperCase();
  if (!cleanCode) {
    return res.status(400).json({ error: 'Invitation code is required' });
  }

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const clsRes = await client.query(
      `SELECT c.*, u.full_name as teacher_name, u.email as teacher_email
       FROM classes c
       JOIN users u ON u.id = c.teacher_user_id
       WHERE UPPER(c.invite_code) = $1 AND c.status = 'ACTIVE'`,
      [cleanCode]
    );

    if (clsRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Invalid or expired class invitation code.' });
    }

    const cls = clsRes.rows[0];
    if (!cls.invite_enabled) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Invitations are currently paused for this class.' });
    }

    if (cls.teacher_user_id === studentId) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'You cannot join your own class as a student.' });
    }

    const targetStatus = requireApproval ? 'PENDING' : 'APPROVED';

    await client.query(
      `INSERT INTO class_members (class_id, student_user_id, status, joined_via, responded_at, responded_by)
       VALUES ($1, $2, $3::varchar, 'INVITE_CODE', CASE WHEN $3::text = 'APPROVED' THEN NOW() ELSE NULL END, CASE WHEN $3::text = 'APPROVED' THEN $4::uuid ELSE NULL END)
       ON CONFLICT (class_id, student_user_id)
       DO UPDATE SET status = $3::varchar, joined_via = 'INVITE_CODE', updated_at = NOW(), responded_at = CASE WHEN $3::text = 'APPROVED' THEN NOW() ELSE NULL END`,
      [cls.id, studentId, targetStatus, cls.teacher_user_id]
    );

    const connRes = await client.query(
      `INSERT INTO teacher_student_connections (teacher_user_id, student_user_id, class_id, status, initiated_by, responded_at)
       VALUES ($1, $2, $3, $4::varchar, 'STUDENT', CASE WHEN $4::text = 'APPROVED' THEN NOW() ELSE NULL END)
       ON CONFLICT (teacher_user_id, student_user_id)
       DO UPDATE SET class_id = COALESCE(EXCLUDED.class_id, teacher_student_connections.class_id),
                     status = CASE WHEN teacher_student_connections.status = 'APPROVED' THEN 'APPROVED' ELSE EXCLUDED.status END,
                     responded_at = CASE WHEN EXCLUDED.status = 'APPROVED' THEN NOW() ELSE teacher_student_connections.responded_at END,
                     updated_at = NOW()
       RETURNING *`,
      [cls.teacher_user_id, studentId, cls.id, targetStatus]
    );

    // Sync to batch student_enrollments if linked to a college batch
    if (targetStatus === 'APPROVED' && cls.batch_id) {
      if (cls.college_id) {
        await client.query(
          `INSERT INTO campus_users (user_id, college_id, system_role, status)
           VALUES ($1, $2, 'STUDENT', 'ACTIVE') ON CONFLICT (user_id, college_id) DO NOTHING`,
          [studentId, cls.college_id]
        );
      }
      await client.query(
        `INSERT INTO student_enrollments (student_user_id, batch_id, status)
         VALUES ($1, $2, 'ACTIVE')
         ON CONFLICT (student_user_id, batch_id) DO UPDATE SET status = 'ACTIVE'`,
        [studentId, cls.batch_id]
      );
    }

    // Ensure 1-to-1 conversation exists when approved
    if (targetStatus === 'APPROVED') {
      const convRes = await client.query(
        `INSERT INTO conversations (teacher_user_id, student_user_id, class_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (teacher_user_id, student_user_id) DO UPDATE SET class_id = COALESCE(conversations.class_id, EXCLUDED.class_id)
         RETURNING id`,
        [cls.teacher_user_id, studentId, cls.id]
      );
      const convId = convRes.rows[0].id;
      await client.query(
        `INSERT INTO conversation_participants (conversation_id, user_id, role)
         VALUES ($1, $2, 'TEACHER'), ($1, $3, 'STUDENT')
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [convId, cls.teacher_user_id, studentId]
      );
    }

    const stuUserRes = await client.query('SELECT full_name, email FROM users WHERE id = $1', [studentId]);
    const studentName = stuUserRes.rows[0]?.full_name || stuUserRes.rows[0]?.email || 'A student';

    await client.query('COMMIT');

    await createNotification({
      userId: cls.teacher_user_id,
      type: targetStatus === 'PENDING' ? 'CLASS_JOIN_REQUEST' : 'CLASS_STUDENT_JOINED',
      title: targetStatus === 'PENDING' ? 'New Class Join Request' : 'Student Joined Your Class',
      body: `${studentName} ${targetStatus === 'PENDING' ? 'requested to join' : 'joined'} "${cls.name}" using your invite code.`,
      entityType: 'CLASS',
      entityId: cls.id
    });
    realtimeBus.emitToUser(cls.teacher_user_id, 'connection_updated', { classId: cls.id, studentId, status: targetStatus });

    res.status(201).json({
      message: targetStatus === 'APPROVED'
        ? `Successfully joined ${cls.name} (${cls.teacher_name}).`
        : `Join request sent to ${cls.teacher_name} for approval.`,
      class: cls,
      connection: connRes.rows[0]
    });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[POST /mentorship/classes/join-by-code]', err);
    res.status(500).json({ error: 'Failed to join class' });
  } finally {
    client.release();
  }
});

// ============================================================================
// 3. TEACHER–STUDENT CONNECTIONS (Request, Approve, Reject, Remove)
// ============================================================================

// GET /api/mentorship/teachers/directory (Students browse available teachers to request connection)
router.get('/teachers/directory', async (req, res) => {
  const studentId = req.user.id;
  try {
    const result = await db.query(
      `SELECT u.id as teacher_id, u.full_name, u.email,
              c.name as college_name,
              (SELECT json_agg(json_build_object('id', cls.id, 'name', cls.name, 'subject', cls.subject))
               FROM classes cls WHERE cls.teacher_user_id = u.id AND cls.status = 'ACTIVE') as classes,
              tsc.status as connection_status
       FROM campus_users cu
       JOIN users u ON u.id = cu.user_id
       LEFT JOIN colleges c ON c.id = cu.college_id
       LEFT JOIN teacher_student_connections tsc ON tsc.teacher_user_id = u.id AND tsc.student_user_id = $1
       WHERE cu.system_role = 'TUTOR' AND cu.status = 'ACTIVE' AND u.id != $1
       ORDER BY u.full_name ASC`,
      [studentId]
    );
    res.json({ teachers: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/teachers/directory]', err);
    res.status(500).json({ error: 'Failed to load teachers directory' });
  }
});

// POST /api/mentorship/connections/request (Student requests connection with teacher)
router.post('/connections/request', async (req, res) => {
  const studentId = req.user.id;
  const { teacherId, classId, message } = req.body;

  if (req.roleContext.role === 'TUTOR') {
    return res.status(403).json({ error: 'Only students can initiate mentorship requests.' });
  }
  if (!teacherId) return res.status(400).json({ error: 'teacherId is required' });

  try {
    // Verify target user is actually an active TUTOR
    const tRes = await db.query(
      `SELECT u.id, u.full_name FROM campus_users cu JOIN users u ON u.id = cu.user_id
       WHERE cu.user_id = $1 AND cu.system_role = 'TUTOR' AND cu.status = 'ACTIVE' LIMIT 1`,
      [teacherId]
    );
    if (tRes.rows.length === 0) {
      return res.status(404).json({ error: 'Target teacher account not found.' });
    }

    const connRes = await db.query(
      `INSERT INTO teacher_student_connections (teacher_user_id, student_user_id, class_id, status, initiated_by, request_message)
       VALUES ($1, $2, $3, 'PENDING', 'STUDENT', $4)
       ON CONFLICT (teacher_user_id, student_user_id)
       DO UPDATE SET
         status = CASE WHEN teacher_student_connections.status = 'APPROVED' THEN 'APPROVED' ELSE 'PENDING' END,
         class_id = COALESCE(EXCLUDED.class_id, teacher_student_connections.class_id),
         request_message = COALESCE(EXCLUDED.request_message, teacher_student_connections.request_message),
         updated_at = NOW()
       RETURNING *`,
      [teacherId, studentId, classId || null, message || null]
    );

    if (classId) {
      await db.query(
        `INSERT INTO class_members (class_id, student_user_id, status, joined_via, request_note)
         VALUES ($1, $2, 'PENDING', 'REQUEST', $3)
         ON CONFLICT (class_id, student_user_id) DO UPDATE SET status = 'PENDING', request_note = $3, updated_at = NOW()`,
        [classId, studentId, message || null]
      );
    }

    const stuRes = await db.query('SELECT full_name FROM users WHERE id = $1', [studentId]);
    await createNotification({
      userId: teacherId,
      type: 'CONNECTION_REQUEST',
      title: 'New Student Connection Request',
      body: `${stuRes.rows[0]?.full_name || 'A student'} requested to connect with you.`,
      entityType: 'CONNECTION',
      entityId: connRes.rows[0].id
    });
    realtimeBus.emitToUser(teacherId, 'connection_updated', connRes.rows[0]);

    res.status(201).json({ connection: connRes.rows[0] });
  } catch (err) {
    console.error('[POST /mentorship/connections/request]', err);
    res.status(500).json({ error: 'Failed to send connection request' });
  }
});

// GET /api/mentorship/connections
router.get('/connections', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';

  try {
    if (isTeacher) {
      const result = await db.query(
        `SELECT tsc.*, u.full_name as student_name, u.email as student_email, u.target_role,
                c.name as class_name, c.invite_code
         FROM teacher_student_connections tsc
         JOIN users u ON u.id = tsc.student_user_id
         LEFT JOIN classes c ON c.id = tsc.class_id
         WHERE tsc.teacher_user_id = $1
         ORDER BY (CASE tsc.status WHEN 'PENDING' THEN 1 WHEN 'APPROVED' THEN 2 WHEN 'REJECTED' THEN 3 ELSE 4 END), tsc.updated_at DESC`,
        [userId]
      );
      return res.json({ connections: result.rows });
    }

    const result = await db.query(
      `SELECT tsc.*, u.full_name as teacher_name, u.email as teacher_email,
              c.name as class_name, c.subject as class_subject
       FROM teacher_student_connections tsc
       JOIN users u ON u.id = tsc.teacher_user_id
       LEFT JOIN classes c ON c.id = tsc.class_id
       WHERE tsc.student_user_id = $1
       ORDER BY (CASE tsc.status WHEN 'APPROVED' THEN 1 WHEN 'PENDING' THEN 2 ELSE 3 END), tsc.updated_at DESC`,
      [userId]
    );
    res.json({ connections: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/connections]', err);
    res.status(500).json({ error: 'Failed to fetch connections' });
  }
});

// PATCH /api/mentorship/connections/:connectionId (Teacher approves / rejects / removes connection)
router.patch('/connections/:connectionId', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const { connectionId } = req.params;
  const { status, classId } = req.body;

  if (!['APPROVED', 'REJECTED', 'REMOVED'].includes(status)) {
    return res.status(400).json({ error: 'Status must be APPROVED, REJECTED, or REMOVED' });
  }

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const connRes = await client.query(
      `UPDATE teacher_student_connections
       SET status = $1,
           class_id = COALESCE($2, class_id),
           responded_at = NOW(),
           updated_at = NOW()
       WHERE id = $3 AND teacher_user_id = $4
       RETURNING *`,
      [status, classId || null, connectionId, teacherId]
    );

    if (connRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Connection request not found' });
    }

    const conn = connRes.rows[0];
    if (conn.class_id) {
      await client.query(
        `INSERT INTO class_members (class_id, student_user_id, status, joined_via, responded_at, responded_by)
         VALUES ($1, $2, $3, 'REQUEST', NOW(), $4)
         ON CONFLICT (class_id, student_user_id)
         DO UPDATE SET status = $3, responded_at = NOW(), responded_by = $4, updated_at = NOW()`,
        [conn.class_id, conn.student_user_id, status, teacherId]
      );

      // Sync batch enrollment if applicable
      const clsRes = await client.query('SELECT batch_id, college_id FROM classes WHERE id = $1', [conn.class_id]);
      const batchId = clsRes.rows[0]?.batch_id;
      const collegeId = clsRes.rows[0]?.college_id;
      if (batchId) {
        if (status === 'APPROVED') {
          if (collegeId) {
            await client.query(
              `INSERT INTO campus_users (user_id, college_id, system_role, status)
               VALUES ($1, $2, 'STUDENT', 'ACTIVE') ON CONFLICT (user_id, college_id) DO NOTHING`,
              [conn.student_user_id, collegeId]
            );
          }
          await client.query(
            `INSERT INTO student_enrollments (student_user_id, batch_id, status)
             VALUES ($1, $2, 'ACTIVE') ON CONFLICT (student_user_id, batch_id) DO UPDATE SET status = 'ACTIVE'`,
            [conn.student_user_id, batchId]
          );
        } else if (status === 'REMOVED' || status === 'REJECTED') {
          await client.query(
            `UPDATE student_enrollments SET status = 'INACTIVE' WHERE student_user_id = $1 AND batch_id = $2`,
            [conn.student_user_id, batchId]
          );
        }
      }
    }

    if (status === 'APPROVED') {
      const convRes = await client.query(
        `INSERT INTO conversations (teacher_user_id, student_user_id, class_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (teacher_user_id, student_user_id) DO UPDATE SET class_id = COALESCE(conversations.class_id, EXCLUDED.class_id)
         RETURNING id`,
        [teacherId, conn.student_user_id, conn.class_id]
      );
      await client.query(
        `INSERT INTO conversation_participants (conversation_id, user_id, role)
         VALUES ($1, $2, 'TEACHER'), ($1, $3, 'STUDENT')
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [convRes.rows[0].id, teacherId, conn.student_user_id]
      );
    }

    const tRes = await client.query('SELECT full_name FROM users WHERE id = $1', [teacherId]);
    await client.query('COMMIT');

    await createNotification({
      userId: conn.student_user_id,
      type: `CONNECTION_${status}`,
      title: `Teacher Connection ${status.charAt(0) + status.slice(1).toLowerCase()}`,
      body: `${tRes.rows[0]?.full_name || 'Your teacher'} marked your connection status as ${status.toLowerCase()}.`,
      entityType: 'CONNECTION',
      entityId: conn.id
    });
    realtimeBus.emitToUser(conn.student_user_id, 'connection_updated', conn);

    res.json({ connection: conn });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[PATCH /mentorship/connections/:id]', err);
    res.status(500).json({ error: 'Failed to update connection' });
  } finally {
    client.release();
  }
});

// ============================================================================
// 4. ASSIGNMENTS & DAILY TASKS (Creation, Editing, Publishing, Practice, Submission)
// ============================================================================

// POST /api/mentorship/assignments (Teacher creates & assigns task to class, selected students, or individual)
router.post('/assignments', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const {
    title,
    description = '',
    instructions = '',
    referenceMaterial = '',
    topic,
    subtopics = [],
    difficulty = 'Medium',
    questionType = 'MCQ',
    taskKind = 'DAILY_TASK',
    questionCount = 5,
    startDate,
    dueDate,
    status = 'PUBLISHED',
    targetType = 'CLASS', // 'CLASS' | 'STUDENTS' | 'INDIVIDUAL'
    classId = null,
    studentIds = [],
    customQuestions = null,
    sourceRecommendationId = null
  } = req.body;

  if (!title || !title.trim() || !topic || !topic.trim()) {
    return res.status(400).json({ error: 'Task title and topic are required' });
  }

  const parsedDue = dueDate ? new Date(dueDate) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const parsedStart = startDate ? new Date(startDate) : new Date();
  const safeCount = Math.min(30, Math.max(1, parseInt(questionCount, 10) || 5));

  const client = await db.getClient();
  try {
    // Resolve authorized student recipients
    let recipientIds = [];
    if (targetType === 'CLASS' && classId) {
      const clsCheck = await client.query(
        'SELECT id FROM classes WHERE id = $1 AND teacher_user_id = $2',
        [classId, teacherId]
      );
      if (clsCheck.rows.length === 0) {
        return res.status(403).json({ error: 'Forbidden: You do not own this class.' });
      }
      const memRes = await client.query(
        `SELECT student_user_id FROM class_members WHERE class_id = $1 AND status = 'APPROVED'`,
        [classId]
      );
      recipientIds = memRes.rows.map((r) => r.student_user_id);
    } else if (Array.isArray(studentIds) && studentIds.length > 0) {
      for (const sid of studentIds) {
        const ok = await isTeacherApprovedForStudent(teacherId, sid);
        if (!ok) {
          return res.status(403).json({ error: `Forbidden: Student ${sid} is not connected/approved under your mentorship.` });
        }
        recipientIds.push(sid);
      }
    } else if (status === 'PUBLISHED') {
      return res.status(400).json({ error: 'Select a class with approved students or at least one connected student.' });
    }

    recipientIds = [...new Set(recipientIds)];
    if (status === 'PUBLISHED' && recipientIds.length === 0) {
      return res.status(400).json({ error: 'No approved students found in the selected target. Invite or approve students first.' });
    }

    // Build / fetch questions before opening main transaction
    const questionsToInsert = Array.isArray(customQuestions) && customQuestions.length > 0
      ? customQuestions
      : await buildAssignmentQuestions({
          topic: topic.trim(),
          subtopics: Array.isArray(subtopics) ? subtopics : [],
          difficulty,
          questionType,
          count: safeCount
        });

    if (questionsToInsert.length === 0) {
      return res.status(503).json({ error: 'Unable to prepare questions for this topic right now. Please try another topic or question type.' });
    }

    await client.query('BEGIN');

    const assignRes = await client.query(
      `INSERT INTO assignments (
        teacher_user_id, class_id, title, description, instructions, reference_material,
        topic, subtopics, difficulty, question_type, task_kind, question_count,
        start_date, due_date, status, source_recommendation_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *`,
      [
        teacherId,
        classId || null,
        title.trim(),
        description,
        instructions,
        referenceMaterial,
        topic.trim(),
        JSON.stringify(Array.isArray(subtopics) ? subtopics : []),
        difficulty,
        questionType,
        taskKind,
        questionsToInsert.length,
        parsedStart,
        parsedDue,
        status,
        sourceRecommendationId
      ]
    );
    const assignment = assignRes.rows[0];

    for (let i = 0; i < questionsToInsert.length; i++) {
      const q = questionsToInsert[i];
      await client.query(
        `INSERT INTO assignment_questions (
          assignment_id, order_index, question_type, topic, subtopic, difficulty,
          aptitude_question_id, coding_problem_id, question_text, options, correct_answer,
          explanation, starter_code, test_cases
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          assignment.id,
          i + 1,
          q.question_type || 'MCQ',
          q.topic || topic.trim(),
          q.subtopic || null,
          q.difficulty || difficulty,
          q.aptitude_question_id || null,
          q.coding_problem_id || null,
          q.question_text,
          q.options ? JSON.stringify(q.options) : null,
          q.correct_answer || null,
          q.explanation || null,
          q.starter_code ? JSON.stringify(q.starter_code) : null,
          q.test_cases ? JSON.stringify(q.test_cases) : null
        ]
      );
    }

    for (const sid of recipientIds) {
      await client.query(
        `INSERT INTO assignment_students (
          assignment_id, student_user_id, teacher_user_id, class_id, status,
          assigned_questions_count, due_date
        )
        VALUES ($1, $2, $3, $4, 'NOT_STARTED', $5, $6)
        ON CONFLICT (assignment_id, student_user_id) DO NOTHING`,
        [assignment.id, sid, teacherId, classId || null, questionsToInsert.length, parsedDue]
      );
    }

    if (sourceRecommendationId) {
      await client.query(
        `UPDATE ai_recommendations
         SET status = 'ASSIGNED', assigned_assignment_id = $1, reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $3`,
        [assignment.id, teacherId, sourceRecommendationId]
      );
    }

    const tUserRes = await client.query('SELECT full_name FROM users WHERE id = $1', [teacherId]);
    const teacherName = tUserRes.rows[0]?.full_name || 'Your Teacher';

    await client.query('COMMIT');

    if (status === 'PUBLISHED') {
      for (const sid of recipientIds) {
        await createNotification({
          userId: sid,
          type: 'NEW_ASSIGNMENT',
          title: `New ${taskKind === 'DAILY_TASK' ? 'Daily Task' : 'Assignment'}: ${assignment.title}`,
          body: `${teacherName} assigned ${questionsToInsert.length} ${topic} questions (${difficulty}). Due ${parsedDue.toLocaleDateString()}.`,
          entityType: 'ASSIGNMENT',
          entityId: assignment.id,
          dedupeKey: `assign:${assignment.id}:${sid}`
        });
        realtimeBus.emitToUser(sid, 'assignment_updated', { assignmentId: assignment.id });
      }
    }

    res.status(201).json({ assignment, questionCount: questionsToInsert.length, assignedStudentsCount: recipientIds.length });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    console.error('[POST /mentorship/assignments]', err);
    res.status(500).json({ error: err.message || 'Failed to create assignment' });
  } finally {
    client.release();
  }
});

// GET /api/mentorship/assignments
router.get('/assignments', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';

  try {
    if (isTeacher) {
      // Sync overdue status for incomplete assignments past due_date
      await db.query(
        `UPDATE assignment_students SET status = 'OVERDUE', updated_at = NOW()
         WHERE teacher_user_id = $1 AND status IN ('NOT_STARTED','IN_PROGRESS') AND due_date < NOW()`,
        [userId]
      );

      const result = await db.query(
        `SELECT a.*, c.name as class_name,
                (SELECT COUNT(*)::int FROM assignment_students ast WHERE ast.assignment_id = a.id) as assigned_count,
                (SELECT COUNT(*)::int FROM assignment_students ast WHERE ast.assignment_id = a.id AND ast.status = 'COMPLETED') as completed_count,
                (SELECT COUNT(*)::int FROM assignment_students ast WHERE ast.assignment_id = a.id AND ast.status = 'IN_PROGRESS') as in_progress_count,
                (SELECT COUNT(*)::int FROM assignment_students ast WHERE ast.assignment_id = a.id AND ast.status = 'OVERDUE') as overdue_count,
                (SELECT ROUND(AVG(ast.accuracy_percent)::numeric, 1) FROM assignment_students ast WHERE ast.assignment_id = a.id AND ast.attempted_count > 0) as avg_accuracy
         FROM assignments a
         LEFT JOIN classes c ON c.id = a.class_id
         WHERE a.teacher_user_id = $1
         ORDER BY a.created_at DESC`,
        [userId]
      );
      return res.json({ assignments: result.rows });
    }

    // Student: mark overdue automatically, then list assigned tasks
    await db.query(
      `UPDATE assignment_students SET status = 'OVERDUE', updated_at = NOW()
       WHERE student_user_id = $1 AND status IN ('NOT_STARTED','IN_PROGRESS') AND due_date < NOW()`,
      [userId]
    );

    const result = await db.query(
      `SELECT ast.*, a.title, a.description, a.instructions, a.reference_material,
              a.topic, a.subtopics, a.difficulty, a.question_type, a.task_kind,
              a.question_count, a.start_date, a.status as assignment_status,
              u.full_name as teacher_name, u.email as teacher_email,
              c.name as class_name,
              ts.submitted_at as receipt_submitted_at
       FROM assignment_students ast
       JOIN assignments a ON a.id = ast.assignment_id
       JOIN users u ON u.id = ast.teacher_user_id
       LEFT JOIN classes c ON c.id = ast.class_id
       LEFT JOIN task_submissions ts ON ts.assignment_student_id = ast.id
       WHERE ast.student_user_id = $1 AND a.status IN ('PUBLISHED', 'CLOSED')
       ORDER BY (CASE ast.status WHEN 'OVERDUE' THEN 1 WHEN 'IN_PROGRESS' THEN 2 WHEN 'NOT_STARTED' THEN 3 ELSE 4 END), ast.due_date ASC`,
      [userId]
    );

    // Trigger approaching deadline notifications (within 24h) once per task
    for (const task of result.rows) {
      if (task.status !== 'COMPLETED' && new Date(task.due_date).getTime() - Date.now() < 24 * 3600 * 1000 && new Date(task.due_date) > new Date()) {
        await createNotification({
          userId,
          type: 'DEADLINE_APPROACHING',
          title: 'Task Deadline Approaching',
          body: `"${task.title}" (${task.topic}) is due soon.`,
          entityType: 'ASSIGNMENT',
          entityId: task.assignment_id,
          dedupeKey: `deadline:${task.assignment_id}:${userId}`
        });
      }
    }

    res.json({ assignments: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/assignments]', err);
    res.status(500).json({ error: 'Failed to load assignments' });
  }
});

// GET /api/mentorship/assignments/:assignmentId
router.get('/assignments/:assignmentId', async (req, res) => {
  const userId = req.user.id;
  const { assignmentId } = req.params;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';

  try {
    const aRes = await db.query(
      `SELECT a.*, u.full_name as teacher_name, c.name as class_name
       FROM assignments a
       JOIN users u ON u.id = a.teacher_user_id
       LEFT JOIN classes c ON c.id = a.class_id
       WHERE a.id = $1`,
      [assignmentId]
    );
    if (aRes.rows.length === 0) return res.status(404).json({ error: 'Assignment not found' });
    const assignment = aRes.rows[0];

    if (isTeacher) {
      if (assignment.teacher_user_id !== userId && req.roleContext.role !== 'SUPER_ADMIN') {
        return res.status(403).json({ error: 'Forbidden: You do not own this assignment.' });
      }
      const qRes = await db.query(
        `SELECT * FROM assignment_questions WHERE assignment_id = $1 ORDER BY order_index ASC`,
        [assignmentId]
      );
      const studentsRes = await db.query(
        `SELECT ast.*, u.full_name as student_name, u.email as student_email,
                ts.submitted_at as receipt_submitted_at, ts.topics_practiced
         FROM assignment_students ast
         JOIN users u ON u.id = ast.student_user_id
         LEFT JOIN task_submissions ts ON ts.assignment_student_id = ast.id
         WHERE ast.assignment_id = $1
         ORDER BY ast.status ASC, u.full_name ASC`,
        [assignmentId]
      );
      const attemptsRes = await db.query(
        `SELECT qa.*, u.full_name as student_name
         FROM question_attempts qa
         JOIN users u ON u.id = qa.student_user_id
         WHERE qa.assignment_id = $1
         ORDER BY qa.attempted_at DESC`,
        [assignmentId]
      );
      return res.json({
        assignment,
        questions: qRes.rows,
        students: studentsRes.rows,
        attempts: attemptsRes.rows
      });
    }

    // Student authorization check
    const asRes = await db.query(
      `SELECT * FROM assignment_students WHERE assignment_id = $1 AND student_user_id = $2`,
      [assignmentId, userId]
    );
    if (asRes.rows.length === 0 || assignment.status === 'DRAFT') {
      return res.status(403).json({ error: 'Forbidden: This assignment is not assigned to you.' });
    }
    const assignmentStudent = asRes.rows[0];

    const qRes = await db.query(
      `SELECT id, assignment_id, order_index, question_type, topic, subtopic, difficulty,
              coding_problem_id, aptitude_question_id, question_text, options, starter_code,
              test_cases,
              CASE WHEN $2::text = 'COMPLETED' THEN correct_answer ELSE NULL END as correct_answer,
              CASE WHEN $2::text = 'COMPLETED' THEN explanation ELSE NULL END as explanation
       FROM assignment_questions
       WHERE assignment_id = $1
       ORDER BY order_index ASC`,
      [assignmentId, assignmentStudent.status]
    );

    const attRes = await db.query(
      `SELECT * FROM question_attempts
       WHERE assignment_student_id = $1
       ORDER BY attempted_at ASC`,
      [assignmentStudent.id]
    );

    res.json({
      assignment,
      assignmentStudent,
      questions: qRes.rows,
      attempts: attRes.rows
    });
  } catch (err) {
    console.error('[GET /mentorship/assignments/:id]', err);
    res.status(500).json({ error: 'Failed to load assignment details' });
  }
});

// PATCH /api/mentorship/assignments/:assignmentId (Teacher edits / publishes / extends due date / closes)
router.patch('/assignments/:assignmentId', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const { assignmentId } = req.params;
  const { title, description, instructions, referenceMaterial, dueDate, status } = req.body;

  try {
    const existingRes = await db.query(
      `SELECT * FROM assignments WHERE id = $1 AND teacher_user_id = $2`,
      [assignmentId, teacherId]
    );
    if (existingRes.rows.length === 0) return res.status(404).json({ error: 'Assignment not found' });

    const prev = existingRes.rows[0];
    const upd = await db.query(
      `UPDATE assignments
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           instructions = COALESCE($3, instructions),
           reference_material = COALESCE($4, reference_material),
           due_date = COALESCE($5, due_date),
           status = COALESCE($6, status),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [title, description, instructions, referenceMaterial, dueDate ? new Date(dueDate) : null, status, assignmentId]
    );

    if (dueDate) {
      await db.query(
        `UPDATE assignment_students
         SET due_date = $1::timestamptz,
             status = CASE WHEN status = 'OVERDUE' AND $1::timestamptz > NOW() THEN (CASE WHEN attempted_count > 0 THEN 'IN_PROGRESS' ELSE 'NOT_STARTED' END) ELSE status END,
             updated_at = NOW()
         WHERE assignment_id = $2`,
        [new Date(dueDate), assignmentId]
      );
    }

    // Notify assigned students if newly published
    if (prev.status === 'DRAFT' && status === 'PUBLISHED') {
      const students = await db.query(`SELECT student_user_id FROM assignment_students WHERE assignment_id = $1`, [assignmentId]);
      for (const s of students.rows) {
        await createNotification({
          userId: s.student_user_id,
          type: 'NEW_ASSIGNMENT',
          title: `New Task Published: ${upd.rows[0].title}`,
          body: `Your teacher published "${upd.rows[0].title}" (${upd.rows[0].topic}).`,
          entityType: 'ASSIGNMENT',
          entityId: assignmentId,
          dedupeKey: `assign:${assignmentId}:${s.student_user_id}`
        });
      }
    }

    res.json({ assignment: upd.rows[0] });
  } catch (err) {
    console.error('[PATCH /mentorship/assignments/:id]', err);
    res.status(500).json({ error: 'Failed to update assignment' });
  }
});

// POST /api/mentorship/assignments/:assignmentId/questions/attempt (Student attempts a question)
router.post('/assignments/:assignmentId/questions/attempt', async (req, res) => {
  const studentId = req.user.id;
  const { assignmentId } = req.params;
  const { questionId, submittedAnswer, submittedCode, language, timeSpentSeconds = 0, codingPassed = null } = req.body;

  if (!questionId) return res.status(400).json({ error: 'questionId is required' });

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const asRes = await client.query(
      `SELECT ast.*, a.status as assignment_status
       FROM assignment_students ast
       JOIN assignments a ON a.id = ast.assignment_id
       WHERE ast.assignment_id = $1 AND ast.student_user_id = $2`,
      [assignmentId, studentId]
    );
    if (asRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Forbidden: Task not assigned to you.' });
    }
    const asRow = asRes.rows[0];
    if (asRow.assignment_status === 'CLOSED') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This assignment has been closed by your teacher.' });
    }
    if (asRow.status === 'COMPLETED') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This assignment has already been submitted and completed.' });
    }

    const qRes = await client.query(
      `SELECT * FROM assignment_questions WHERE id = $1 AND assignment_id = $2`,
      [questionId, assignmentId]
    );
    if (qRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Question not found in this assignment.' });
    }
    const question = qRes.rows[0];

    // Prevent recording blank/unanswered questions as attempted
    const hasAnswer = question.question_type === 'CODING'
      ? Boolean(submittedCode && String(submittedCode).trim())
      : Boolean(submittedAnswer && String(submittedAnswer).trim());
    if (!hasAnswer) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'An answer or code submission is required before recording an attempt.' });
    }

    let evaluationStatus = 'INCORRECT';
    let scorePercent = 0;
    let aiFeedback = question.explanation || '';

    if (question.question_type === 'MCQ') {
      const isCorrect = String(submittedAnswer).trim().toLowerCase() === String(question.correct_answer || '').trim().toLowerCase();
      evaluationStatus = isCorrect ? 'CORRECT' : 'INCORRECT';
      scorePercent = isCorrect ? 100 : 0;
      aiFeedback = isCorrect
        ? `Correct! ${question.explanation || ''}`.trim()
        : `Incorrect. Correct answer: ${question.correct_answer}. ${question.explanation || ''}`.trim();
    } else if (question.question_type === 'CODING') {
      // Check against stored coding_test_cases or explicit codingPassed flag from Piston execution
      if (codingPassed === true) {
        evaluationStatus = 'CORRECT';
        scorePercent = 100;
        aiFeedback = 'All test cases passed.';
      } else if (codingPassed === 'PARTIAL') {
        evaluationStatus = 'PARTIAL';
        scorePercent = 50;
        aiFeedback = 'Some test cases passed; review edge cases.';
      } else if (submittedCode && submittedCode.trim().length > 20) {
        // Basic structural/fallback evaluation if not executed against Piston
        evaluationStatus = codingPassed === false ? 'INCORRECT' : 'PARTIAL';
        scorePercent = codingPassed === false ? 0 : 50;
        aiFeedback = codingPassed === false
          ? 'Solution did not pass test cases. Check logic and edge cases.'
          : 'Code saved. Run tests in Coding Sandbox or verify edge cases before final submission.';
      }

      // Mirror into coding_attempts if linked to a coding_problem_id
      if (question.coding_problem_id) {
        await client.query(
          `INSERT INTO coding_attempts (user_id, problem_id, language, code_content, status)
           VALUES ($1, $2, $3, $4, $5)`,
          [studentId, question.coding_problem_id, language || 'python', submittedCode, evaluationStatus === 'CORRECT' ? 'solved' : 'attempted']
        );
      }
    } else {
      // CONCEPTUAL open-ended answer
      const evalRes = await evaluateConceptualAnswer({
        questionText: question.question_text,
        expectedAnswer: question.correct_answer,
        studentAnswer: submittedAnswer,
        topic: question.topic,
        difficulty: question.difficulty
      });
      evaluationStatus = evalRes.evaluationStatus;
      scorePercent = evalRes.scorePercent;
      aiFeedback = evalRes.feedback;
    }

    const prevCountRes = await client.query(
      `SELECT COUNT(*)::int as c FROM question_attempts WHERE assignment_student_id = $1 AND assignment_question_id = $2`,
      [asRow.id, questionId]
    );
    const attemptNumber = (prevCountRes.rows[0]?.c || 0) + 1;

    const attemptRes = await client.query(
      `INSERT INTO question_attempts (
        assignment_student_id, assignment_id, assignment_question_id, student_user_id,
        topic, difficulty, question_type, submitted_answer, submitted_code, language,
        evaluation_status, score_percent, ai_feedback, time_spent_seconds, attempt_number
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING *`,
      [
        asRow.id,
        assignmentId,
        questionId,
        studentId,
        question.topic,
        question.difficulty,
        question.question_type,
        submittedAnswer ? String(submittedAnswer) : null,
        submittedCode ? String(submittedCode) : null,
        language || null,
        evaluationStatus,
        scorePercent,
        aiFeedback,
        Math.max(0, parseInt(timeSpentSeconds, 10) || 0),
        attemptNumber
      ]
    );

    // Recompute assignment_students progress strictly from latest genuine attempt per question
    const aggRes = await client.query(
      `WITH latest AS (
         SELECT DISTINCT ON (assignment_question_id)
           assignment_question_id, evaluation_status, time_spent_seconds
         FROM question_attempts
         WHERE assignment_student_id = $1
         ORDER BY assignment_question_id, attempted_at DESC
       )
       SELECT
         COUNT(*)::int as attempted_count,
         COUNT(*) FILTER (WHERE evaluation_status = 'CORRECT')::int as correct_count,
         COUNT(*) FILTER (WHERE evaluation_status = 'INCORRECT')::int as incorrect_count,
         COUNT(*) FILTER (WHERE evaluation_status = 'PARTIAL')::int as partial_count,
         COALESCE((SELECT SUM(time_spent_seconds)::int FROM question_attempts WHERE assignment_student_id = $1), 0) as total_time
       FROM latest`,
      [asRow.id]
    );

    const agg = aggRes.rows[0];
    const accuracy = agg.attempted_count > 0
      ? Math.round(((agg.correct_count + agg.partial_count * 0.5) / agg.attempted_count) * 10000) / 100
      : 0;

    const updatedAs = await client.query(
      `UPDATE assignment_students
       SET status = 'IN_PROGRESS',
           attempted_count = $1,
           completed_count = $1,
           correct_count = $2,
           incorrect_count = $3,
           partial_count = $4,
           accuracy_percent = $5,
           time_spent_seconds = $6,
           started_at = COALESCE(started_at, NOW()),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        agg.attempted_count,
        agg.correct_count,
        agg.incorrect_count,
        agg.partial_count,
        accuracy,
        agg.total_time,
        asRow.id
      ]
    );

    await client.query('COMMIT');
    res.status(201).json({
      attempt: attemptRes.rows[0],
      assignmentStudent: updatedAs.rows[0]
    });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    console.error('[POST question attempt]', err);
    res.status(500).json({ error: 'Failed to record question attempt' });
  } finally {
    client.release();
  }
});

// POST /api/mentorship/assignments/:assignmentId/submit (Student completes & submits task)
router.post('/assignments/:assignmentId/submit', async (req, res) => {
  const studentId = req.user.id;
  const { assignmentId } = req.params;

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    const asRes = await client.query(
      `SELECT ast.*, a.title, a.topic, a.difficulty, a.status as assignment_status
       FROM assignment_students ast
       JOIN assignments a ON a.id = ast.assignment_id
       WHERE ast.assignment_id = $1 AND ast.student_user_id = $2`,
      [assignmentId, studentId]
    );
    if (asRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Forbidden: Task not assigned to you.' });
    }

    const asRow = asRes.rows[0];
    if (asRow.status === 'COMPLETED') {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'This task has already been submitted.' });
    }

    // Recompute authoritative latest counts from question_attempts
    const aggRes = await client.query(
      `WITH latest AS (
         SELECT DISTINCT ON (qa.assignment_question_id)
           qa.assignment_question_id, qa.evaluation_status, qa.topic
         FROM question_attempts qa
         WHERE qa.assignment_student_id = $1
         ORDER BY qa.assignment_question_id, qa.attempted_at DESC
       )
       SELECT
         COUNT(*)::int as attempted_count,
         COUNT(*) FILTER (WHERE evaluation_status = 'CORRECT')::int as correct_count,
         COUNT(*) FILTER (WHERE evaluation_status = 'INCORRECT')::int as incorrect_count,
         COUNT(*) FILTER (WHERE evaluation_status = 'PARTIAL')::int as partial_count,
         COALESCE(array_agg(DISTINCT topic), '{}') as topics_practiced,
         COALESCE((SELECT SUM(time_spent_seconds)::int FROM question_attempts WHERE assignment_student_id = $1), 0) as total_time
       FROM latest`,
      [asRow.id]
    );
    const agg = aggRes.rows[0];

    // Enforce task completion condition: all assigned questions must have genuine recorded attempts
    if (agg.attempted_count < asRow.assigned_questions_count) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `Please attempt all ${asRow.assigned_questions_count} assigned questions before submitting (${agg.attempted_count}/${asRow.assigned_questions_count} attempted).`
      });
    }

    const accuracy = agg.attempted_count > 0
      ? Math.round(((agg.correct_count + agg.partial_count * 0.5) / agg.attempted_count) * 10000) / 100
      : 0;

    const updatedAs = await client.query(
      `UPDATE assignment_students
       SET status = 'COMPLETED',
           attempted_count = $1,
           completed_count = $1,
           correct_count = $2,
           incorrect_count = $3,
           partial_count = $4,
           accuracy_percent = $5,
           time_spent_seconds = $6,
           submitted_at = NOW(),
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [agg.attempted_count, agg.correct_count, agg.incorrect_count, agg.partial_count, accuracy, agg.total_time, asRow.id]
    );

    const subRes = await client.query(
      `INSERT INTO task_submissions (
        assignment_student_id, assignment_id, student_user_id,
        questions_assigned, questions_attempted, questions_completed,
        correct_answers, incorrect_answers, partial_answers,
        accuracy_percent, total_time_spent_seconds, topics_practiced, difficulty
      )
      VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (assignment_student_id) DO UPDATE SET
        questions_attempted = EXCLUDED.questions_attempted,
        questions_completed = EXCLUDED.questions_completed,
        correct_answers = EXCLUDED.correct_answers,
        incorrect_answers = EXCLUDED.incorrect_answers,
        partial_answers = EXCLUDED.partial_answers,
        accuracy_percent = EXCLUDED.accuracy_percent,
        total_time_spent_seconds = EXCLUDED.total_time_spent_seconds,
        submitted_at = NOW()
      RETURNING *`,
      [
        asRow.id,
        assignmentId,
        studentId,
        asRow.assigned_questions_count,
        agg.attempted_count,
        agg.correct_count,
        agg.incorrect_count,
        agg.partial_count,
        accuracy,
        agg.total_time,
        JSON.stringify(agg.topics_practiced || [asRow.topic]),
        asRow.difficulty
      ]
    );

    const stuRes = await client.query('SELECT full_name FROM users WHERE id = $1', [studentId]);
    const studentName = stuRes.rows[0]?.full_name || 'A student';

    await client.query('COMMIT');

    await createNotification({
      userId: asRow.teacher_user_id,
      type: 'TASK_SUBMITTED',
      title: 'Student Completed Assignment',
      body: `${studentName} submitted "${asRow.title}" with ${accuracy}% accuracy (${agg.correct_count}/${agg.attempted_count} correct).`,
      entityType: 'ASSIGNMENT',
      entityId: assignmentId,
      dedupeKey: `submitted:${asRow.id}`
    });
    realtimeBus.emitToUser(asRow.teacher_user_id, 'assignment_updated', { assignmentId, studentId, status: 'COMPLETED' });

    res.json({
      message: 'Task submitted successfully!',
      assignmentStudent: updatedAs.rows[0],
      submission: subRes.rows[0]
    });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    console.error('[POST submit task]', err);
    res.status(500).json({ error: 'Failed to submit task' });
  } finally {
    client.release();
  }
});

// ============================================================================
// 5. TEACHER MONITORING & STUDENT PROGRESS DASHBOARDS (100% Real DB Data)
// ============================================================================

// GET /api/mentorship/teacher/overview
router.get('/teacher/overview', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  try {
    // Update overdue tasks
    await db.query(
      `UPDATE assignment_students SET status = 'OVERDUE', updated_at = NOW()
       WHERE teacher_user_id = $1 AND status IN ('NOT_STARTED','IN_PROGRESS') AND due_date < NOW()`,
      [teacherId]
    );

    // Connected students
    const connRes = await db.query(
      `SELECT student_user_id FROM teacher_student_connections WHERE teacher_user_id = $1 AND status = 'APPROVED'`,
      [teacherId]
    );
    const studentIds = connRes.rows.map((r) => r.student_user_id);

    if (studentIds.length === 0) {
      return res.json({
        stats: {
          totalConnectedStudents: 0,
          activeStudents: 0,
          completedTodayCount: 0,
          notStartedTodayCount: 0,
          incompleteOrOverdueCount: 0,
          totalQuestionsAttempted: 0,
          averageAccuracy: null,
          pendingRequestsCount: 0
        },
        topicPerformance: [],
        recentActivity: []
      });
    }

    const pendingReqRes = await db.query(
      `SELECT COUNT(*)::int as c FROM teacher_student_connections WHERE teacher_user_id = $1 AND status = 'PENDING'`,
      [teacherId]
    );

    // Active in last 7 days
    const activeRes = await db.query(
      `SELECT COUNT(DISTINCT u.id)::int as c
       FROM users u
       WHERE u.id = ANY($1)
       AND (
         EXISTS (SELECT 1 FROM question_attempts qa WHERE qa.student_user_id = u.id AND qa.attempted_at >= NOW() - INTERVAL '7 DAYS')
         OR EXISTS (SELECT 1 FROM aptitude_sessions aps WHERE aps.user_id = u.id AND aps.created_at >= NOW() - INTERVAL '7 DAYS')
         OR EXISTS (SELECT 1 FROM coding_attempts ca WHERE ca.user_id = u.id AND ca.created_at >= NOW() - INTERVAL '7 DAYS')
         OR EXISTS (SELECT 1 FROM interview_sessions iss WHERE iss.user_id = u.id AND iss.created_at >= NOW() - INTERVAL '7 DAYS')
       )`,
      [studentIds]
    );

    // Today's task statuses (tasks due today or created today)
    const todayTasksRes = await db.query(
      `SELECT
         COUNT(DISTINCT student_user_id) FILTER (WHERE status = 'COMPLETED' AND (submitted_at::date = CURRENT_DATE OR due_date::date = CURRENT_DATE))::int as completed_today,
         COUNT(DISTINCT student_user_id) FILTER (WHERE status = 'NOT_STARTED' AND (created_at::date = CURRENT_DATE OR due_date::date = CURRENT_DATE))::int as not_started_today,
         COUNT(DISTINCT student_user_id) FILTER (WHERE status IN ('IN_PROGRESS', 'OVERDUE'))::int as incomplete_or_overdue
       FROM assignment_students
       WHERE teacher_user_id = $1 AND student_user_id = ANY($2)`,
      [teacherId, studentIds]
    );

    // Notify teacher about overdue students once per day
    const overdueRes = await db.query(
      `SELECT ast.id, ast.assignment_id, a.title, u.full_name as student_name
       FROM assignment_students ast
       JOIN assignments a ON a.id = ast.assignment_id
       JOIN users u ON u.id = ast.student_user_id
       WHERE ast.teacher_user_id = $1 AND ast.status = 'OVERDUE'
       LIMIT 10`,
      [teacherId]
    );
    for (const ov of overdueRes.rows) {
      await createNotification({
        userId: teacherId,
        type: 'STUDENT_OVERDUE',
        title: 'Overdue Student Task',
        body: `${ov.student_name} has an overdue task: "${ov.title}".`,
        entityType: 'ASSIGNMENT',
        entityId: ov.assignment_id,
        dedupeKey: `overdue:${ov.id}:${new Date().toISOString().slice(0, 10)}`
      });
    }

    // Aggregate question attempts across connected students
    const qaStatsRes = await db.query(
      `SELECT
         COUNT(*)::int as total_attempted,
         COUNT(*) FILTER (WHERE evaluation_status = 'CORRECT')::int as total_correct,
         COUNT(*) FILTER (WHERE evaluation_status = 'PARTIAL')::int as total_partial
       FROM question_attempts
       WHERE student_user_id = ANY($1)`,
      [studentIds]
    );
    const qaTotal = qaStatsRes.rows[0].total_attempted || 0;
    const qaCorrect = qaStatsRes.rows[0].total_correct || 0;
    const qaPartial = qaStatsRes.rows[0].total_partial || 0;
    const averageAccuracy = qaTotal > 0
      ? Math.round(((qaCorrect + qaPartial * 0.5) / qaTotal) * 1000) / 10
      : null;

    // Topic-wise performance across connected students
    const topicRes = await db.query(
      `SELECT topic,
              COUNT(*)::int as attempted,
              COUNT(*) FILTER (WHERE evaluation_status = 'CORRECT')::int as correct,
              COUNT(*) FILTER (WHERE evaluation_status = 'INCORRECT')::int as incorrect,
              ROUND((COUNT(*) FILTER (WHERE evaluation_status = 'CORRECT')::numeric / NULLIF(COUNT(*), 0)) * 100, 1) as accuracy
       FROM question_attempts
       WHERE student_user_id = ANY($1)
       GROUP BY topic
       ORDER BY attempted DESC`,
      [studentIds]
    );

    // Recent student activity (genuine DB rows)
    const activityRes = await db.query(
      `SELECT * FROM (
         SELECT 'TASK_SUBMITTED' as activity_type, u.id as student_id, u.full_name as student_name,
                'Submitted "' || a.title || '" (' || ts.accuracy_percent || '%)' as description,
                ts.submitted_at as timestamp
         FROM task_submissions ts
         JOIN assignments a ON a.id = ts.assignment_id
         JOIN users u ON u.id = ts.student_user_id
         WHERE a.teacher_user_id = $1
         UNION ALL
         SELECT 'QUESTION_ATTEMPT' as activity_type, u.id as student_id, u.full_name as student_name,
                'Practiced ' || qa.topic || ' (' || qa.evaluation_status || ')' as description,
                qa.attempted_at as timestamp
         FROM question_attempts qa
         JOIN users u ON u.id = qa.student_user_id
         WHERE qa.student_user_id = ANY($2)
         UNION ALL
         SELECT 'INTERVIEW' as activity_type, u.id as student_id, u.full_name as student_name,
                'Completed ' || COALESCE(iss.category, 'Mock') || ' Interview' as description,
                iss.created_at as timestamp
         FROM interview_sessions iss
         JOIN users u ON u.id = iss.user_id
         WHERE iss.user_id = ANY($2) AND iss.status = 'COMPLETED'
       ) acts
       ORDER BY timestamp DESC
       LIMIT 15`,
      [teacherId, studentIds]
    );

    res.json({
      stats: {
        totalConnectedStudents: studentIds.length,
        activeStudents: activeRes.rows[0].c,
        completedTodayCount: todayTasksRes.rows[0].completed_today,
        notStartedTodayCount: todayTasksRes.rows[0].not_started_today,
        incompleteOrOverdueCount: todayTasksRes.rows[0].incomplete_or_overdue,
        totalQuestionsAttempted: qaTotal,
        averageAccuracy,
        pendingRequestsCount: pendingReqRes.rows[0].c
      },
      topicPerformance: topicRes.rows,
      recentActivity: activityRes.rows
    });
  } catch (err) {
    console.error('[GET /mentorship/teacher/overview]', err);
    res.status(500).json({ error: 'Failed to load teacher overview' });
  }
});

// GET /api/mentorship/teacher/students
router.get('/teacher/students', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const { classId, search } = req.query;

  try {
    let query = `
      SELECT
        u.id as user_id,
        u.full_name,
        u.email,
        u.target_role,
        u.target_level,
        tsc.id as connection_id,
        tsc.status as connection_status,
        tsc.responded_at as connected_at,
        COALESCE(
          (SELECT string_agg(c2.name, ', ')
           FROM class_members cm2
           JOIN classes c2 ON c2.id = cm2.class_id
           WHERE cm2.student_user_id = u.id AND c2.teacher_user_id = $1 AND cm2.status = 'APPROVED'),
          'Direct Mentorship'
        ) as class_names,
        (SELECT COUNT(*)::int FROM question_attempts qa WHERE qa.student_user_id = u.id) as questions_attempted,
        (SELECT COUNT(*)::int FROM question_attempts qa WHERE qa.student_user_id = u.id AND qa.evaluation_status = 'CORRECT') as correct_answers,
        (SELECT ROUND((COUNT(*) FILTER (WHERE qa.evaluation_status = 'CORRECT')::numeric / NULLIF(COUNT(*), 0)) * 100, 1)
         FROM question_attempts qa WHERE qa.student_user_id = u.id) as accuracy_percent,
        (SELECT COUNT(*)::int FROM assignment_students ast WHERE ast.student_user_id = u.id AND ast.teacher_user_id = $1) as total_assigned_tasks,
        (SELECT COUNT(*)::int FROM assignment_students ast WHERE ast.student_user_id = u.id AND ast.teacher_user_id = $1 AND ast.status = 'COMPLETED') as completed_tasks,
        (SELECT ast.status FROM assignment_students ast
         WHERE ast.student_user_id = u.id AND ast.teacher_user_id = $1
         ORDER BY ast.due_date DESC LIMIT 1) as latest_task_status,
        (SELECT MAX(dt) FROM (
           SELECT attempted_at as dt FROM question_attempts WHERE student_user_id = u.id
           UNION ALL SELECT created_at as dt FROM interview_sessions WHERE user_id = u.id
           UNION ALL SELECT created_at as dt FROM coding_attempts WHERE user_id = u.id
         ) acts) as last_activity_at
      FROM teacher_student_connections tsc
      JOIN users u ON u.id = tsc.student_user_id
      WHERE tsc.teacher_user_id = $1 AND tsc.status = 'APPROVED'
    `;
    const params = [teacherId];
    let idx = 2;

    if (classId && classId !== 'all') {
      query += ` AND EXISTS (SELECT 1 FROM class_members cm WHERE cm.class_id = $${idx++} AND cm.student_user_id = u.id AND cm.status = 'APPROVED')`;
      params.push(classId);
    }
    if (search && search.trim()) {
      query += ` AND (u.full_name ILIKE $${idx} OR u.email ILIKE $${idx})`;
      params.push(`%${search.trim()}%`);
      idx++;
    }

    query += ` ORDER BY u.full_name ASC`;
    const result = await db.query(query, params);
    res.json({ students: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/teacher/students]', err);
    res.status(500).json({ error: 'Failed to fetch connected students' });
  }
});

// GET /api/mentorship/teacher/students/:studentId (Full individual student profile & attempts)
router.get('/teacher/students/:studentId', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const { studentId } = req.params;

  try {
    const allowed = await isTeacherApprovedForStudent(teacherId, studentId);
    if (!allowed) {
      return res.status(403).json({ error: 'Forbidden: You can only inspect students connected to your classes.' });
    }

    const uRes = await db.query(
      `SELECT id, full_name, email, target_role, target_level, preferred_coding_language, created_at
       FROM users WHERE id = $1`,
      [studentId]
    );
    if (uRes.rows.length === 0) return res.status(404).json({ error: 'Student not found' });

    const classesRes = await db.query(
      `SELECT c.id, c.name, c.subject, cm.status, cm.responded_at
       FROM class_members cm
       JOIN classes c ON c.id = cm.class_id
       WHERE cm.student_user_id = $1 AND c.teacher_user_id = $2`,
      [studentId, teacherId]
    );

    const taskHistoryRes = await db.query(
      `SELECT ast.*, a.title, a.topic, a.difficulty, a.question_type, a.task_kind,
              ts.submitted_at as receipt_submitted_at, ts.topics_practiced
       FROM assignment_students ast
       JOIN assignments a ON a.id = ast.assignment_id
       LEFT JOIN task_submissions ts ON ts.assignment_student_id = ast.id
       WHERE ast.student_user_id = $1 AND ast.teacher_user_id = $2
       ORDER BY ast.due_date DESC`,
      [studentId, teacherId]
    );

    const attemptsRes = await db.query(
      `SELECT qa.*, aq.question_text, aq.options, aq.correct_answer, aq.subtopic, a.title as assignment_title
       FROM question_attempts qa
       JOIN assignment_questions aq ON aq.id = qa.assignment_question_id
       JOIN assignments a ON a.id = qa.assignment_id
       WHERE qa.student_user_id = $1 AND a.teacher_user_id = $2
       ORDER BY qa.attempted_at DESC
       LIMIT 100`,
      [studentId, teacherId]
    );

    const feedbackRes = await db.query(
      `SELECT tf.*, u.full_name as teacher_name
       FROM teacher_feedback tf
       JOIN users u ON u.id = tf.teacher_user_id
       WHERE tf.student_user_id = $1 AND tf.teacher_user_id = $2
       ORDER BY tf.created_at DESC`,
      [studentId, teacherId]
    );

    const recsRes = await db.query(
      `SELECT * FROM ai_recommendations WHERE student_user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [studentId]
    );

    const plansRes = await db.query(
      `SELECT * FROM learning_plans WHERE student_user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [studentId]
    );

    const metrics = await computeStudentPerformanceMetrics(studentId);

    // Determine improving vs needs support trend from recent daily history
    let trajectory = 'INSUFFICIENT_DATA';
    if (metrics.dailyHistory.length >= 2) {
      const first = metrics.dailyHistory[0].accuracy;
      const last = metrics.dailyHistory[metrics.dailyHistory.length - 1].accuracy;
      trajectory = last >= first + 5 ? 'IMPROVING' : last <= first - 5 ? 'NEEDS_SUPPORT' : 'STEADY';
    } else if (metrics.summary.totalAttempted > 0) {
      trajectory = metrics.summary.overallAccuracy < 65 ? 'NEEDS_SUPPORT' : 'STEADY';
    }

    res.json({
      student: uRes.rows[0],
      classes: classesRes.rows,
      taskHistory: taskHistoryRes.rows,
      questionAttempts: attemptsRes.rows,
      feedback: feedbackRes.rows,
      aiRecommendations: recsRes.rows,
      learningPlans: plansRes.rows,
      metrics,
      trajectory
    });
  } catch (err) {
    console.error('[GET /mentorship/teacher/students/:id]', err);
    res.status(500).json({ error: 'Failed to load student performance details' });
  }
});

// GET /api/mentorship/student/overview (Real Student Dashboard data)
router.get('/student/overview', async (req, res) => {
  const studentId = req.user.id;
  try {
    await db.query(
      `UPDATE assignment_students SET status = 'OVERDUE', updated_at = NOW()
       WHERE student_user_id = $1 AND status IN ('NOT_STARTED','IN_PROGRESS') AND due_date < NOW()`,
      [studentId]
    );

    const metrics = await computeStudentPerformanceMetrics(studentId);

    const tasksRes = await db.query(
      `SELECT ast.*, a.title, a.description, a.topic, a.difficulty, a.question_type, a.task_kind,
              u.full_name as teacher_name
       FROM assignment_students ast
       JOIN assignments a ON a.id = ast.assignment_id
       JOIN users u ON u.id = ast.teacher_user_id
       WHERE ast.student_user_id = $1 AND a.status IN ('PUBLISHED', 'CLOSED')
       ORDER BY ast.due_date ASC`,
      [studentId]
    );

    const teachersRes = await db.query(
      `SELECT tsc.*, u.full_name as teacher_name, u.email as teacher_email, c.name as class_name
       FROM teacher_student_connections tsc
       JOIN users u ON u.id = tsc.teacher_user_id
       LEFT JOIN classes c ON c.id = tsc.class_id
       WHERE tsc.student_user_id = $1
       ORDER BY tsc.updated_at DESC`,
      [studentId]
    );

    const feedbackRes = await db.query(
      `SELECT tf.*, u.full_name as teacher_name
       FROM teacher_feedback tf
       JOIN users u ON u.id = tf.teacher_user_id
       WHERE tf.student_user_id = $1
       ORDER BY tf.created_at DESC
       LIMIT 10`,
      [studentId]
    );

    const recsRes = await db.query(
      `SELECT * FROM ai_recommendations WHERE student_user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [studentId]
    );

    const plansRes = await db.query(
      `SELECT * FROM learning_plans WHERE student_user_id = $1 AND status IN ('APPROVED', 'ACTIVE', 'COMPLETED') ORDER BY created_at DESC LIMIT 5`,
      [studentId]
    );

    // Weekly progress (last 7 days)
    const weeklyProgress = metrics.dailyHistory.slice(-7);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todaysTasks = tasksRes.rows.filter((t) => {
      const dueStr = new Date(t.due_date).toISOString().slice(0, 10);
      const startStr = new Date(t.start_date || t.created_at).toISOString().slice(0, 10);
      return t.task_kind === 'DAILY_TASK' && (dueStr === todayStr || startStr === todayStr || t.status !== 'COMPLETED');
    });

    res.json({
      summary: metrics.summary,
      todaysTasks,
      allTasks: tasksRes.rows,
      weeklyProgress,
      topicBreakdown: metrics.topicBreakdown,
      weakTopics: metrics.weakTopics,
      strongTopics: metrics.strongTopics,
      connections: teachersRes.rows,
      feedback: feedbackRes.rows,
      aiRecommendations: recsRes.rows,
      learningPlans: plansRes.rows
    });
  } catch (err) {
    console.error('[GET /mentorship/student/overview]', err);
    res.status(500).json({ error: 'Failed to load student overview' });
  }
});

// ============================================================================
// 6. TEACHER FEEDBACK & STUDENT FOLLOW-THROUGH
// ============================================================================

// POST /api/mentorship/feedback (Teacher creates feedback for an approved student)
router.post('/feedback', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const {
    studentId,
    assignmentId = null,
    taskSubmissionId = null,
    feedbackText,
    weakTopics = [],
    recommendedMaterials = [],
    suggestedPractice = [],
    improvementGoals = ''
  } = req.body;

  if (!studentId || !feedbackText || !feedbackText.trim()) {
    return res.status(400).json({ error: 'studentId and feedbackText are required' });
  }

  try {
    const allowed = await isTeacherApprovedForStudent(teacherId, studentId);
    if (!allowed) {
      return res.status(403).json({ error: 'Forbidden: Student is not connected to your mentorship.' });
    }

    const ins = await db.query(
      `INSERT INTO teacher_feedback (
        teacher_user_id, student_user_id, assignment_id, task_submission_id,
        feedback_text, weak_topics, recommended_materials, suggested_practice, improvement_goals
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        teacherId,
        studentId,
        assignmentId,
        taskSubmissionId,
        feedbackText.trim(),
        JSON.stringify(Array.isArray(weakTopics) ? weakTopics : []),
        JSON.stringify(Array.isArray(recommendedMaterials) ? recommendedMaterials : []),
        JSON.stringify(Array.isArray(suggestedPractice) ? suggestedPractice : []),
        improvementGoals
      ]
    );

    const tRes = await db.query('SELECT full_name FROM users WHERE id = $1', [teacherId]);
    const teacherName = tRes.rows[0]?.full_name || 'Your Teacher';

    await createNotification({
      userId: studentId,
      type: 'TEACHER_FEEDBACK',
      title: 'New Teacher Feedback Received',
      body: `${teacherName} sent personalized feedback: "${feedbackText.trim().slice(0, 90)}${feedbackText.trim().length > 90 ? '...' : ''}"`,
      entityType: 'FEEDBACK',
      entityId: ins.rows[0].id
    });
    realtimeBus.emitToUser(studentId, 'feedback_received', ins.rows[0]);

    res.status(201).json({ feedback: ins.rows[0] });
  } catch (err) {
    console.error('[POST /mentorship/feedback]', err);
    res.status(500).json({ error: 'Failed to submit feedback' });
  }
});

// GET /api/mentorship/feedback
router.get('/feedback', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';

  try {
    if (isTeacher) {
      const result = await db.query(
        `SELECT tf.*, u.full_name as student_name, u.email as student_email, a.title as assignment_title
         FROM teacher_feedback tf
         JOIN users u ON u.id = tf.student_user_id
         LEFT JOIN assignments a ON a.id = tf.assignment_id
         WHERE tf.teacher_user_id = $1
         ORDER BY tf.created_at DESC`,
        [userId]
      );
      return res.json({ feedback: result.rows });
    }

    const result = await db.query(
      `SELECT tf.*, u.full_name as teacher_name, u.email as teacher_email, a.title as assignment_title
       FROM teacher_feedback tf
       JOIN users u ON u.id = tf.teacher_user_id
       LEFT JOIN assignments a ON a.id = tf.assignment_id
       WHERE tf.student_user_id = $1
       ORDER BY tf.created_at DESC`,
      [userId]
    );
    res.json({ feedback: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/feedback]', err);
    res.status(500).json({ error: 'Failed to load feedback' });
  }
});

// PATCH /api/mentorship/feedback/:feedbackId/follow-through
// Students can only update acknowledgment/follow-through progress; they cannot alter teacher feedback text.
router.patch('/feedback/:feedbackId/follow-through', async (req, res) => {
  const userId = req.user.id;
  const { feedbackId } = req.params;
  const { studentAcknowledged, followThroughStatus } = req.body;

  if (followThroughStatus && !['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(followThroughStatus)) {
    return res.status(400).json({ error: 'Invalid follow-through status' });
  }

  try {
    const upd = await db.query(
      `UPDATE teacher_feedback
       SET student_acknowledged = COALESCE($1, student_acknowledged),
           follow_through_status = COALESCE($2, follow_through_status),
           updated_at = NOW()
       WHERE id = $3 AND (student_user_id = $4 OR teacher_user_id = $4)
       RETURNING *`,
      [
        typeof studentAcknowledged === 'boolean' ? studentAcknowledged : null,
        followThroughStatus || null,
        feedbackId,
        userId
      ]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Feedback record not found or forbidden' });
    res.json({ feedback: upd.rows[0] });
  } catch (err) {
    console.error('[PATCH feedback follow-through]', err);
    res.status(500).json({ error: 'Failed to update feedback status' });
  }
});

// ============================================================================
// 7. REAL-TIME 1-TO-1 TEACHER–STUDENT CHAT
// ============================================================================

// GET /api/mentorship/conversations
router.get('/conversations', async (req, res) => {
  const userId = req.user.id;
  const { search } = req.query;

  try {
    let query = `
      SELECT conv.*,
             tu.full_name as teacher_name, tu.email as teacher_email,
             su.full_name as student_name, su.email as student_email,
             c.name as class_name,
             (SELECT COUNT(*)::int FROM messages m
              WHERE m.conversation_id = conv.id
                AND m.sender_user_id != $1
                AND m.read_at IS NULL) as unread_count
      FROM conversations conv
      JOIN users tu ON tu.id = conv.teacher_user_id
      JOIN users su ON su.id = conv.student_user_id
      LEFT JOIN classes c ON c.id = conv.class_id
      WHERE (conv.teacher_user_id = $1 OR conv.student_user_id = $1)
        AND EXISTS (
          SELECT 1 FROM teacher_student_connections tsc
          WHERE tsc.teacher_user_id = conv.teacher_user_id
            AND tsc.student_user_id = conv.student_user_id
            AND tsc.status = 'APPROVED'
        )
    `;
    const params = [userId];
    if (search && search.trim()) {
      query += ` AND (tu.full_name ILIKE $2 OR su.full_name ILIKE $2 OR tu.email ILIKE $2 OR su.email ILIKE $2)`;
      params.push(`%${search.trim()}%`);
    }
    query += ` ORDER BY conv.last_message_at DESC`;

    const result = await db.query(query, params);
    res.json({ conversations: result.rows });
  } catch (err) {
    console.error('[GET /mentorship/conversations]', err);
    res.status(500).json({ error: 'Failed to load conversations' });
  }
});

// POST /api/mentorship/conversations (Open or retrieve authorized 1-to-1 conversation)
router.post('/conversations', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';
  const { otherUserId } = req.body;

  if (!otherUserId) return res.status(400).json({ error: 'otherUserId is required' });

  const teacherId = isTeacher ? userId : otherUserId;
  const studentId = isTeacher ? otherUserId : userId;

  try {
    const allowed = await isTeacherApprovedForStudent(teacherId, studentId);
    if (!allowed) {
      return res.status(403).json({ error: 'Forbidden: An approved teacher-student connection is required before messaging.' });
    }

    const convRes = await db.query(
      `INSERT INTO conversations (teacher_user_id, student_user_id)
       VALUES ($1, $2)
       ON CONFLICT (teacher_user_id, student_user_id) DO UPDATE SET last_message_at = conversations.last_message_at
       RETURNING *`,
      [teacherId, studentId]
    );
    const conv = convRes.rows[0];

    await db.query(
      `INSERT INTO conversation_participants (conversation_id, user_id, role)
       VALUES ($1, $2, 'TEACHER'), ($1, $3, 'STUDENT')
       ON CONFLICT (conversation_id, user_id) DO NOTHING`,
      [conv.id, teacherId, studentId]
    );

    const enriched = await db.query(
      `SELECT conv.*, tu.full_name as teacher_name, tu.email as teacher_email,
              su.full_name as student_name, su.email as student_email
       FROM conversations conv
       JOIN users tu ON tu.id = conv.teacher_user_id
       JOIN users su ON su.id = conv.student_user_id
       WHERE conv.id = $1`,
      [conv.id]
    );

    res.status(201).json({ conversation: enriched.rows[0] });
  } catch (err) {
    console.error('[POST /mentorship/conversations]', err);
    res.status(500).json({ error: 'Failed to open conversation' });
  }
});

// GET /api/mentorship/conversations/:conversationId/messages
router.get('/conversations/:conversationId/messages', async (req, res) => {
  const userId = req.user.id;
  const { conversationId } = req.params;

  try {
    const convRes = await db.query(
      `SELECT * FROM conversations WHERE id = $1 AND (teacher_user_id = $2 OR student_user_id = $2)`,
      [conversationId, userId]
    );
    if (convRes.rows.length === 0) {
      return res.status(403).json({ error: 'Forbidden: You are not a participant in this conversation.' });
    }
    const conv = convRes.rows[0];

    // Mark incoming messages as read
    const readRes = await db.query(
      `UPDATE messages SET read_at = NOW()
       WHERE conversation_id = $1 AND sender_user_id != $2 AND read_at IS NULL
       RETURNING id`,
      [conversationId, userId]
    );
    await db.query(
      `UPDATE conversation_participants SET last_read_at = NOW() WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId]
    );

    if (readRes.rows.length > 0) {
      const otherId = conv.teacher_user_id === userId ? conv.student_user_id : conv.teacher_user_id;
      realtimeBus.emitToUser(otherId, 'message_read', { conversationId, readBy: userId, readAt: new Date().toISOString() });
    }

    const msgRes = await db.query(
      `SELECT m.*, u.full_name as sender_name, a.title as assignment_title
       FROM messages m
       JOIN users u ON u.id = m.sender_user_id
       LEFT JOIN assignments a ON a.id = m.assignment_id
       WHERE m.conversation_id = $1
       ORDER BY m.created_at ASC`,
      [conversationId]
    );

    res.json({ messages: msgRes.rows });
  } catch (err) {
    console.error('[GET messages]', err);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// POST /api/mentorship/conversations/:conversationId/messages
router.post('/conversations/:conversationId/messages', async (req, res) => {
  const userId = req.user.id;
  const { conversationId } = req.params;
  const { body, assignmentId = null } = req.body;

  if (!body || !String(body).trim()) {
    return res.status(400).json({ error: 'Message body cannot be empty' });
  }

  try {
    const convRes = await db.query(
      `SELECT * FROM conversations WHERE id = $1 AND (teacher_user_id = $2 OR student_user_id = $2)`,
      [conversationId, userId]
    );
    if (convRes.rows.length === 0) {
      return res.status(403).json({ error: 'Forbidden: You are not authorized to send messages in this conversation.' });
    }
    const conv = convRes.rows[0];

    const cleanBody = String(body).trim();
    const ins = await db.query(
      `INSERT INTO messages (conversation_id, sender_user_id, body, assignment_id)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [conversationId, userId, cleanBody, assignmentId]
    );

    await db.query(
      `UPDATE conversations SET last_message_at = NOW(), last_message_preview = $1 WHERE id = $2`,
      [cleanBody.slice(0, 120), conversationId]
    );

    const senderRes = await db.query('SELECT full_name FROM users WHERE id = $1', [userId]);
    const senderName = senderRes.rows[0]?.full_name || 'User';
    const message = { ...ins.rows[0], sender_name: senderName };

    const recipientId = conv.teacher_user_id === userId ? conv.student_user_id : conv.teacher_user_id;

    // Real-time delivery to both sender (multi-tab) and recipient
    realtimeBus.emitToUsers([userId, recipientId], 'message', message);

    await createNotification({
      userId: recipientId,
      type: 'NEW_MESSAGE',
      title: `New message from ${senderName}`,
      body: cleanBody.slice(0, 100),
      entityType: 'CONVERSATION',
      entityId: conversationId
    });

    res.status(201).json({ message });
  } catch (err) {
    console.error('[POST message]', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// POST /api/mentorship/conversations/:conversationId/read
router.post('/conversations/:conversationId/read', async (req, res) => {
  const userId = req.user.id;
  const { conversationId } = req.params;
  try {
    const convRes = await db.query(
      `SELECT * FROM conversations WHERE id = $1 AND (teacher_user_id = $2 OR student_user_id = $2)`,
      [conversationId, userId]
    );
    if (convRes.rows.length === 0) return res.status(403).json({ error: 'Forbidden' });
    const conv = convRes.rows[0];

    await db.query(
      `UPDATE messages SET read_at = NOW() WHERE conversation_id = $1 AND sender_user_id != $2 AND read_at IS NULL`,
      [conversationId, userId]
    );
    await db.query(
      `UPDATE conversation_participants SET last_read_at = NOW() WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId]
    );

    const otherId = conv.teacher_user_id === userId ? conv.student_user_id : conv.teacher_user_id;
    realtimeBus.emitToUser(otherId, 'message_read', { conversationId, readBy: userId, readAt: new Date().toISOString() });

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark conversation read' });
  }
});

// ============================================================================
// 8. AI WEAK-TOPIC ANALYSIS, LEARNING PLANS & ASSISTANTS
// ============================================================================

// POST /api/mentorship/ai/analyze/:studentId
router.post('/ai/analyze/:studentId', async (req, res) => {
  const actorId = req.user.id;
  const { studentId } = req.params;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';

  try {
    let teacherId = null;
    if (actorId === studentId) {
      // Find primary approved teacher if any
      const tRes = await db.query(
        `SELECT teacher_user_id FROM teacher_student_connections WHERE student_user_id = $1 AND status = 'APPROVED' LIMIT 1`,
        [studentId]
      );
      teacherId = tRes.rows[0]?.teacher_user_id || null;
    } else if (isTeacher) {
      const ok = await isTeacherApprovedForStudent(actorId, studentId);
      if (!ok) return res.status(403).json({ error: 'Forbidden: Student is not connected to you.' });
      teacherId = actorId;
    } else {
      return res.status(403).json({ error: 'Forbidden: Cannot analyze another student.' });
    }

    const analysis = await generateStudentWeakTopicAnalysis(studentId, teacherId);

    if (analysis.hasData && analysis.recommendations.length > 0) {
      await createNotification({
        userId: studentId,
        type: 'AI_RECOMMENDATION',
        title: 'New AI Learning Recommendation',
        body: `Analysis ready: ${analysis.recommendations[0].title}`,
        entityType: 'AI_RECOMMENDATION',
        entityId: analysis.recommendations[0].id
      });
    }

    res.json(analysis);
  } catch (err) {
    console.error('[POST /mentorship/ai/analyze]', err);
    res.status(500).json({ error: 'Failed to generate AI performance analysis' });
  }
});

// GET /api/mentorship/ai/recommendations
router.get('/ai/recommendations', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';
  const { studentId } = req.query;

  try {
    if (isTeacher) {
      let query = `
        SELECT r.*, u.full_name as student_name, u.email as student_email
        FROM ai_recommendations r
        JOIN users u ON u.id = r.student_user_id
        WHERE (r.teacher_user_id = $1 OR EXISTS (
          SELECT 1 FROM teacher_student_connections tsc
          WHERE tsc.teacher_user_id = $1 AND tsc.student_user_id = r.student_user_id AND tsc.status = 'APPROVED'
        ))
      `;
      const params = [userId];
      if (studentId) {
        query += ` AND r.student_user_id = $2`;
        params.push(studentId);
      }
      query += ` ORDER BY r.created_at DESC LIMIT 30`;
      const recs = await db.query(query, params);

      let pQuery = `
        SELECT lp.*, u.full_name as student_name
        FROM learning_plans lp
        JOIN users u ON u.id = lp.student_user_id
        WHERE (lp.teacher_user_id = $1 OR EXISTS (
          SELECT 1 FROM teacher_student_connections tsc
          WHERE tsc.teacher_user_id = $1 AND tsc.student_user_id = lp.student_user_id AND tsc.status = 'APPROVED'
        ))
      `;
      if (studentId) pQuery += ` AND lp.student_user_id = $2`;
      pQuery += ` ORDER BY lp.created_at DESC LIMIT 15`;
      const plans = await db.query(pQuery, params);

      return res.json({ recommendations: recs.rows, learningPlans: plans.rows });
    }

    const recs = await db.query(
      `SELECT * FROM ai_recommendations WHERE student_user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [userId]
    );
    const plans = await db.query(
      `SELECT * FROM learning_plans WHERE student_user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [userId]
    );
    res.json({ recommendations: recs.rows, learningPlans: plans.rows });
  } catch (err) {
    console.error('[GET /mentorship/ai/recommendations]', err);
    res.status(500).json({ error: 'Failed to load AI recommendations' });
  }
});

// PATCH /api/mentorship/ai/recommendations/:recId (Teacher approves / edits / rejects / assigns as task)
router.patch('/ai/recommendations/:recId', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const { recId } = req.params;
  const { status, title, topic, recommendedCount, difficulty, assignNow = false, dueDate = null } = req.body;

  try {
    const recRes = await db.query(`SELECT * FROM ai_recommendations WHERE id = $1`, [recId]);
    if (recRes.rows.length === 0) return res.status(404).json({ error: 'Recommendation not found' });
    const rec = recRes.rows[0];

    const allowed = await isTeacherApprovedForStudent(teacherId, rec.student_user_id);
    if (!allowed) return res.status(403).json({ error: 'Forbidden: Student is not connected to you.' });

    const finalTitle = title?.trim() || rec.title;
    const finalTopic = topic?.trim() || rec.topic;
    const finalCount = Math.min(30, Math.max(1, parseInt(recommendedCount, 10) || rec.recommended_count));
    const finalDiff = difficulty || rec.difficulty;
    const nextStatus = assignNow ? 'ASSIGNED' : (status || 'APPROVED');

    let createdAssignment = null;
    if (assignNow) {
      const questions = await buildAssignmentQuestions({
        topic: finalTopic,
        subtopics: Array.isArray(rec.subtopics) ? rec.subtopics : [],
        difficulty: finalDiff,
        questionType: 'MCQ',
        count: finalCount
      });
      const parsedDue = dueDate ? new Date(dueDate) : new Date(Date.now() + 48 * 3600 * 1000);
      const aIns = await db.query(
        `INSERT INTO assignments (
          teacher_user_id, title, description, instructions, topic, subtopics, difficulty,
          question_type, task_kind, question_count, due_date, status, source_recommendation_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'MCQ', 'DAILY_TASK', $8, $9, 'PUBLISHED', $10)
        RETURNING *`,
        [
          teacherId,
          finalTitle,
          rec.reason,
          `Teacher-approved AI targeted practice for ${finalTopic}.`,
          finalTopic,
          JSON.stringify(rec.subtopics || []),
          finalDiff,
          questions.length,
          parsedDue,
          rec.id
        ]
      );
      createdAssignment = aIns.rows[0];

      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        await db.query(
          `INSERT INTO assignment_questions (
            assignment_id, order_index, question_type, topic, subtopic, difficulty,
            aptitude_question_id, question_text, options, correct_answer, explanation
          )
          VALUES ($1, $2, 'MCQ', $3, $4, $5, $6, $7, $8, $9, $10)`,
          [createdAssignment.id, i + 1, q.topic, q.subtopic, q.difficulty, q.aptitude_question_id, q.question_text, JSON.stringify(q.options), q.correct_answer, q.explanation]
        );
      }

      await db.query(
        `INSERT INTO assignment_students (assignment_id, student_user_id, teacher_user_id, status, assigned_questions_count, due_date)
         VALUES ($1, $2, $3, 'NOT_STARTED', $4, $5)`,
        [createdAssignment.id, rec.student_user_id, teacherId, questions.length, parsedDue]
      );

      await createNotification({
        userId: rec.student_user_id,
        type: 'NEW_ASSIGNMENT',
        title: `New Practice Task: ${finalTitle}`,
        body: `Your teacher approved an AI practice task (${questions.length} ${finalTopic} questions).`,
        entityType: 'ASSIGNMENT',
        entityId: createdAssignment.id
      });
    }

    const upd = await db.query(
      `UPDATE ai_recommendations
       SET title = $1, topic = $2, recommended_count = $3, difficulty = $4,
           status = $5, assigned_assignment_id = COALESCE($6, assigned_assignment_id),
           reviewed_by = $7, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $8
       RETURNING *`,
      [finalTitle, finalTopic, finalCount, finalDiff, nextStatus, createdAssignment?.id || null, teacherId, recId]
    );

    res.json({ recommendation: upd.rows[0], assignment: createdAssignment });
  } catch (err) {
    console.error('[PATCH ai/recommendations]', err);
    res.status(500).json({ error: 'Failed to update AI recommendation' });
  }
});

// PATCH /api/mentorship/ai/learning-plans/:planId
router.patch('/ai/learning-plans/:planId', async (req, res) => {
  const userId = req.user.id;
  const isTeacher = req.roleContext.role === 'TUTOR' || req.roleContext.role === 'SUPER_ADMIN';
  const { planId } = req.params;
  const { status, steps, title } = req.body;

  try {
    const lpRes = await db.query('SELECT * FROM learning_plans WHERE id = $1', [planId]);
    if (lpRes.rows.length === 0) return res.status(404).json({ error: 'Learning plan not found' });
    const plan = lpRes.rows[0];

    if (isTeacher) {
      const ok = await isTeacherApprovedForStudent(userId, plan.student_user_id);
      if (!ok) return res.status(403).json({ error: 'Forbidden' });

      const upd = await db.query(
        `UPDATE learning_plans
         SET status = COALESCE($1::varchar, status),
             steps = COALESCE($2::jsonb, steps),
             title = COALESCE($3::varchar, title),
             approved_by = CASE WHEN $1::text IN ('APPROVED','ACTIVE') THEN $4::uuid ELSE approved_by END,
             approved_at = CASE WHEN $1::text IN ('APPROVED','ACTIVE') THEN NOW() ELSE approved_at END,
             updated_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [status || null, steps ? JSON.stringify(steps) : null, title || null, userId, planId]
      );
      if (status === 'APPROVED' || status === 'ACTIVE') {
        await createNotification({
          userId: plan.student_user_id,
          type: 'LEARNING_PLAN_APPROVED',
          title: 'Learning Plan Approved by Teacher',
          body: `Your teacher approved "${upd.rows[0].title}".`,
          entityType: 'LEARNING_PLAN',
          entityId: planId
        });
      }
      return res.json({ learningPlan: upd.rows[0] });
    }

    // Student can update checkpoint completion on their own approved/active plan
    if (plan.student_user_id !== userId) return res.status(403).json({ error: 'Forbidden' });
    const upd = await db.query(
      `UPDATE learning_plans
       SET steps = COALESCE($1, steps), updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [steps ? JSON.stringify(steps) : null, planId]
    );
    res.json({ learningPlan: upd.rows[0] });
  } catch (err) {
    console.error('[PATCH learning-plans]', err);
    res.status(500).json({ error: 'Failed to update learning plan' });
  }
});

// POST /api/mentorship/ai/teacher-assistant
router.post('/ai/teacher-assistant', requireTeacher, async (req, res) => {
  const teacherId = req.user.id;
  const { studentId, prompt, action } = req.body;

  try {
    if (studentId) {
      const ok = await isTeacherApprovedForStudent(teacherId, studentId);
      if (!ok) return res.status(403).json({ error: 'Forbidden: Student is not connected to you.' });
    }
    const result = await teacherAssistantRespond({ teacherId, studentId, prompt, action });
    res.json(result);
  } catch (err) {
    console.error('[POST /ai/teacher-assistant]', err);
    res.status(500).json({ error: 'AI teacher assistant is temporarily unavailable' });
  }
});

// POST /api/mentorship/ai/student-assistant
router.post('/ai/student-assistant', async (req, res) => {
  const studentId = req.user.id;
  const { prompt, mode, questionAttemptId } = req.body;

  try {
    const result = await studentStudyAssistantRespond({ studentId, prompt, mode, questionAttemptId });
    res.json(result);
  } catch (err) {
    console.error('[POST /ai/student-assistant]', err);
    res.status(500).json({ error: 'AI study assistant is temporarily unavailable' });
  }
});

// ============================================================================
// 9. NOTIFICATIONS
// ============================================================================

// GET /api/mentorship/notifications
router.get('/notifications', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user.id]
    );
    const unreadCount = result.rows.filter((n) => !n.is_read).length;
    res.json({ notifications: result.rows, unreadCount });
  } catch (err) {
    console.error('[GET /notifications]', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

// PATCH /api/mentorship/notifications/:id/read
router.patch('/notifications/:id/read', async (req, res) => {
  try {
    const upd = await db.query(
      `UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE id = $1 AND user_id = $2 RETURNING *`,
      [req.params.id, req.user.id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ error: 'Notification not found' });
    res.json({ notification: upd.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark notification read' });
  }
});

// POST /api/mentorship/notifications/read-all
router.post('/notifications/read-all', async (req, res) => {
  try {
    await db.query(
      `UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE user_id = $1 AND is_read = FALSE`,
      [req.user.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark all notifications read' });
  }
});

export default router;
