import db from '../db.js';
import realtimeBus from './realtimeBus.js';

/**
 * Create a persistent notification (with optional dedupe_key to avoid duplicates)
 * and immediately push it over SSE to the target user.
 */
export async function createNotification({
  userId,
  type,
  title,
  body,
  entityType = null,
  entityId = null,
  dedupeKey = null
}) {
  if (!userId || !type || !title || !body) return null;

  try {
    const result = await db.query(
      `INSERT INTO notifications (user_id, type, title, body, entity_type, entity_id, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
       RETURNING *`,
      [userId, type, title, body, entityType, entityId ? String(entityId) : null, dedupeKey]
    );

    if (result.rows.length > 0) {
      const notif = result.rows[0];
      realtimeBus.emitToUser(userId, 'notification', notif);
      return notif;
    }
    return null;
  } catch (err) {
    console.error('[notificationService] failed to create notification:', err.message);
    return null;
  }
}

export default { createNotification };
