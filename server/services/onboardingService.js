import crypto from 'crypto';
import bcrypt from 'bcrypt';
import db from '../db.js';

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateSecureToken() {
  return crypto.randomBytes(32).toString('hex');
}

export async function logPlatformAudit({
  actorId = null,
  action,
  targetEntity,
  targetId = null,
  collegeId = null,
  metadata = {}
}) {
  // Never persist secrets, tokens, or passwords in audit logs
  const safeMeta = { ...(metadata || {}) };
  delete safeMeta.password;
  delete safeMeta.password_hash;
  delete safeMeta.token;
  delete safeMeta.rawToken;
  delete safeMeta.token_hash;

  await db.query(
    `INSERT INTO platform_audit_logs (actor_id, action, target_entity, target_id, college_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [actorId, action, targetEntity, targetId ? String(targetId) : null, collegeId, JSON.stringify(safeMeta)]
  );
}

export async function createInvitation({
  email,
  fullName,
  role,
  collegeId,
  departmentId = null,
  batchId = null,
  rollNumber = null,
  invitedBy = null,
  expiresInHours = 72
}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Valid email is required');
  }
  if (!fullName || !fullName.trim()) {
    throw new Error('Full name is required');
  }
  if (!['COLLEGE_ADMIN', 'TEACHER', 'STUDENT', 'HR_ADMIN'].includes(role)) {
    throw new Error('Invalid invitation role');
  }
  if (!collegeId) {
    throw new Error('College ID is required');
  }

  // Prevent duplicate active PENDING invitations for the same email/college/role
  const dupRes = await db.query(
    `SELECT id FROM onboarding_invitations
     WHERE LOWER(email) = $1 AND college_id = $2 AND role = $3 AND status = 'PENDING' AND expires_at > NOW()
     LIMIT 1`,
    [normalizedEmail, collegeId, role]
  );
  if (dupRes.rows.length > 0) {
    throw Object.assign(new Error('An active pending invitation already exists for this email, college, and role.'), { status: 409 });
  }

  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

  const result = await db.query(
    `INSERT INTO onboarding_invitations
       (token_hash, email, full_name, role, college_id, department_id, batch_id, roll_number, status, expires_at, invited_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9, $10)
     RETURNING id, email, full_name, role, college_id, department_id, batch_id, roll_number, status, expires_at, created_at`,
    [tokenHash, normalizedEmail, fullName.trim(), role, collegeId, departmentId, batchId, rollNumber, expiresAt, invitedBy]
  );

  await logPlatformAudit({
    actorId: invitedBy,
    action: 'INVITATION_CREATED',
    targetEntity: 'onboarding_invitations',
    targetId: result.rows[0].id,
    collegeId,
    metadata: { email: normalizedEmail, role, expires_at: expiresAt.toISOString() }
  });

  // Raw token is returned ONCE to the caller for delivery; only the SHA-256 hash is stored in DB.
  return {
    invitation: result.rows[0],
    token: rawToken
  };
}

export async function acceptInvitation({ rawToken, password }) {
  if (!rawToken || !String(rawToken).trim()) {
    throw Object.assign(new Error('Invitation token is required'), { status: 400 });
  }
  if (!password || String(password).length < 8) {
    throw Object.assign(new Error('Password must be at least 8 characters long'), { status: 400 });
  }

  const tokenHash = hashToken(rawToken);
  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    const invRes = await client.query(
      `SELECT oi.*, c.status AS college_status, c.name AS college_name
       FROM onboarding_invitations oi
       JOIN colleges c ON c.id = oi.college_id
       WHERE oi.token_hash = $1
       FOR UPDATE`,
      [tokenHash]
    );

    if (invRes.rows.length === 0) {
      throw Object.assign(new Error('Invalid invitation token'), { status: 404 });
    }

    const inv = invRes.rows[0];
    if (inv.status === 'ACCEPTED') {
      throw Object.assign(new Error('Invitation has already been used'), { status: 409 });
    }
    if (inv.status === 'REVOKED') {
      throw Object.assign(new Error('Invitation has been revoked'), { status: 410 });
    }
    if (inv.status === 'EXPIRED' || new Date(inv.expires_at).getTime() < Date.now()) {
      await client.query(`UPDATE onboarding_invitations SET status = 'EXPIRED' WHERE id = $1`, [inv.id]);
      await client.query('COMMIT');
      throw Object.assign(new Error('Invitation has expired'), { status: 410 });
    }
    if (inv.college_status === 'SUSPENDED') {
      throw Object.assign(new Error('College is currently suspended'), { status: 403 });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Reuse existing user if already present, otherwise create
    let userId;
    const existingUser = await client.query(`SELECT id FROM users WHERE LOWER(email) = LOWER($1)`, [inv.email]);
    if (existingUser.rows.length > 0) {
      userId = existingUser.rows[0].id;
      await client.query(
        `UPDATE users SET password_hash = $1, full_name = COALESCE(NULLIF($2, ''), full_name), updated_at = NOW() WHERE id = $3`,
        [passwordHash, inv.full_name, userId]
      );
    } else {
      const insertUser = await client.query(
        `INSERT INTO users (email, password_hash, full_name)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [inv.email, passwordHash, inv.full_name]
      );
      userId = insertUser.rows[0].id;
    }

    // Link campus_users (map external role names to DB campus_role enum)
    const mappedSystemRole = inv.role === 'HR_ADMIN' ? 'HR' : (inv.role === 'TEACHER' ? 'TUTOR' : inv.role);
    await client.query(
      `INSERT INTO campus_users (user_id, college_id, system_role, status)
       VALUES ($1, $2, $3, 'ACTIVE')
       ON CONFLICT (user_id, college_id)
       DO UPDATE SET system_role = EXCLUDED.system_role, status = 'ACTIVE', updated_at = NOW()`,
      [userId, inv.college_id, mappedSystemRole]
    );

    // Mark invitation accepted
    await client.query(
      `UPDATE onboarding_invitations
       SET status = 'ACCEPTED', accepted_at = NOW(), accepted_user_id = $2
       WHERE id = $1`,
      [inv.id, userId]
    );

    await client.query(
      `INSERT INTO platform_audit_logs (actor_id, action, target_entity, target_id, college_id, metadata)
       VALUES ($1, 'INVITATION_ACCEPTED', 'onboarding_invitations', $2, $3, $4::jsonb)`,
      [userId, inv.id, inv.college_id, JSON.stringify({ email: inv.email, role: inv.role })]
    );

    await client.query('COMMIT');

    return {
      userId,
      email: inv.email,
      fullName: inv.full_name,
      role: mappedSystemRole,
      collegeId: inv.college_id,
      collegeName: inv.college_name
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
