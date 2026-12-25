import db from '../db.js';
import realtimeBus from './realtimeBus.js';
import { createNotification } from './notificationService.js';

/**
 * Resolve exact recipient user IDs for a college notice from authoritative DB relationships.
 * Supported target types:
 * - 'ALL'              -> all active campus users (students + faculty) in the college
 * - 'ALL_STUDENTS'     -> all active students in the college
 * - 'ALL_FACULTY'      -> all active tutors/faculty in the college
 * - 'DEPARTMENT'       -> all active students in target_department_id
 * - 'BATCH'            -> all active enrolled students in target_batch_id
 * - 'SELECTED_STUDENTS'-> specific student user IDs verified to belong to this college
 */
export async function resolveNoticeRecipients(clientOrDb, notice) {
  const { college_id: collegeId, target_type: targetType, target_department_id: deptId, target_batch_id: batchId, target_student_ids: studentIds } = notice;

  if (targetType === 'ALL_STUDENTS') {
    const r = await clientOrDb.query(
      `SELECT DISTINCT user_id FROM campus_users WHERE college_id = $1 AND system_role = 'STUDENT' AND status = 'ACTIVE'`,
      [collegeId]
    );
    return r.rows.map((row) => row.user_id);
  }

  if (targetType === 'ALL_FACULTY') {
    const r = await clientOrDb.query(
      `SELECT DISTINCT user_id FROM campus_users WHERE college_id = $1 AND system_role = 'TUTOR' AND status = 'ACTIVE'`,
      [collegeId]
    );
    return r.rows.map((row) => row.user_id);
  }

  if (targetType === 'DEPARTMENT' && deptId) {
    const r = await clientOrDb.query(
      `SELECT DISTINCT user_id FROM campus_users WHERE college_id = $1 AND department_id = $2 AND system_role IN ('STUDENT','TUTOR') AND status = 'ACTIVE'`,
      [collegeId, deptId]
    );
    return r.rows.map((row) => row.user_id);
  }

  if (targetType === 'BATCH' && batchId) {
    const r = await clientOrDb.query(
      `SELECT DISTINCT se.student_user_id as user_id
       FROM student_enrollments se
       JOIN batches b ON b.id = se.batch_id
       WHERE se.batch_id = $1 AND b.college_id = $2 AND se.status = 'ACTIVE'`,
      [batchId, collegeId]
    );
    return r.rows.map((row) => row.user_id);
  }

  if (targetType === 'SELECTED_STUDENTS' && Array.isArray(studentIds) && studentIds.length > 0) {
    const r = await clientOrDb.query(
      `SELECT DISTINCT user_id FROM campus_users
       WHERE college_id = $1 AND user_id = ANY($2::uuid[]) AND status = 'ACTIVE'`,
      [collegeId, studentIds]
    );
    return r.rows.map((row) => row.user_id);
  }

  // Default: 'ALL' -> all active students & faculty in this college
  const r = await clientOrDb.query(
    `SELECT DISTINCT user_id FROM campus_users
     WHERE college_id = $1 AND system_role IN ('STUDENT','TUTOR') AND status = 'ACTIVE'`,
    [collegeId]
  );
  return r.rows.map((row) => row.user_id);
}

/**
 * Transactionally publish a notice, create idempotent notice_recipients rows,
 * create idempotent central notifications, and emit real-time SSE updates.
 */
export async function publishNoticeAndNotify(noticeId, collegeId) {
  const client = await db.getClient();
  let notice;
  let recipientIds = [];

  try {
    await client.query('BEGIN');

    const nRes = await client.query(
      `SELECT * FROM college_notices WHERE id = $1 AND college_id = $2`,
      [noticeId, collegeId]
    );
    if (nRes.rows.length === 0) {
      await client.query('ROLLBACK');
      throw new Error('Notice not found');
    }
    notice = nRes.rows[0];

    const upd = await client.query(
      `UPDATE college_notices
       SET status = 'PUBLISHED',
           published_at = COALESCE(published_at, NOW()),
           updated_at = NOW()
       WHERE id = $1 AND college_id = $2
       RETURNING *`,
      [noticeId, collegeId]
    );
    notice = upd.rows[0];

    recipientIds = await resolveNoticeRecipients(client, notice);

    let insertedRecipients = 0;
    for (const uid of recipientIds) {
      const ins = await client.query(
        `INSERT INTO notice_recipients (notice_id, user_id, college_id, is_read)
         VALUES ($1, $2, $3, FALSE)
         ON CONFLICT (notice_id, user_id) DO NOTHING
         RETURNING id`,
        [notice.id, uid, collegeId]
      );
      if (ins.rows.length > 0) insertedRecipients += 1;
    }

    await client.query('COMMIT');

    // Create idempotent central notifications + real-time push outside tx
    for (const uid of recipientIds) {
      await createNotification({
        userId: uid,
        type: 'NEW_NOTICE',
        title: `[${notice.category || 'NOTICE'}] ${notice.title}`,
        body: String(notice.content || '').slice(0, 140),
        entityType: 'NOTICE',
        entityId: notice.id,
        dedupeKey: `notice:${notice.id}:${uid}`
      });
      realtimeBus.emitToUser(uid, 'notice_published', { noticeId: notice.id, title: notice.title, category: notice.category });
    }

    return {
      notice,
      totalRecipients: recipientIds.length,
      newlyCreatedRecipients: insertedRecipients
    };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
}

export default { resolveNoticeRecipients, publishNoticeAndNotify };
