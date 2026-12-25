import express from 'express';
import db from '../db.js';
import { authenticateToken } from './auth.js';
import { loadCampusContext, requireCampusUser, requireCampusRole } from '../middleware/campusAuth.js';
import { hashToken, createInvitation, acceptInvitation, logPlatformAudit } from '../services/onboardingService.js';
import { sendInvitationEmail } from '../services/emailService.js';

const router = express.Router();

// ─── Public Endpoints ─────────────────────────────────────────────────────────

// Submit a new college onboarding application
router.post('/applications', async (req, res) => {
  try {
    const {
      college_name,
      official_email,
      contact_person,
      contact_number,
      address,
      website,
      affiliation,
      registration_details,
      verification_documents
    } = req.body || {};

    if (!college_name || !college_name.trim()) {
      return res.status(400).json({ error: 'College name is required' });
    }
    if (!official_email || !official_email.includes('@')) {
      return res.status(400).json({ error: 'Valid official email is required' });
    }

    const docs = Array.isArray(verification_documents) ? verification_documents : [];
    const history = [{ status: 'PENDING', at: new Date().toISOString(), note: 'Application submitted' }];

    const result = await db.query(
      `INSERT INTO college_applications
         (college_name, official_email, contact_person, contact_number, address, website, affiliation, registration_details, verification_documents, status, history)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, 'PENDING', $10::jsonb)
       RETURNING *`,
      [
        college_name.trim(),
        official_email.trim().toLowerCase(),
        contact_person || null,
        contact_number || null,
        address || null,
        website || null,
        affiliation || null,
        registration_details || null,
        JSON.stringify(docs),
        JSON.stringify(history)
      ]
    );

    await logPlatformAudit({
      action: 'COLLEGE_APPLICATION_SUBMITTED',
      targetEntity: 'college_applications',
      targetId: result.rows[0].id,
      metadata: { college_name: college_name.trim(), official_email: official_email.trim().toLowerCase() }
    });

    res.status(201).json({ application: result.rows[0] });
  } catch (err) {
    console.error('[onboarding/applications POST]', err);
    res.status(500).json({ error: 'Failed to submit college application' });
  }
});

// Verify invitation token metadata before setting password
router.get('/invitations/verify', async (req, res) => {
  try {
    const rawToken = req.query.token;
    if (!rawToken) return res.status(400).json({ error: 'Token is required' });

    const tokenHash = hashToken(rawToken);
    const result = await db.query(
      `SELECT oi.id, oi.email, oi.full_name, oi.role, oi.status, oi.expires_at, c.name AS college_name, c.status AS college_status
       FROM onboarding_invitations oi
       JOIN colleges c ON c.id = oi.college_id
       WHERE oi.token_hash = $1`,
      [tokenHash]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Invalid invitation token' });
    const inv = result.rows[0];
    if (inv.status !== 'PENDING') return res.status(410).json({ error: `Invitation is ${inv.status.toLowerCase()}` });
    if (new Date(inv.expires_at).getTime() < Date.now()) {
      await db.query(`UPDATE onboarding_invitations SET status = 'EXPIRED' WHERE id = $1`, [inv.id]);
      return res.status(410).json({ error: 'Invitation has expired' });
    }
    if (inv.college_status === 'SUSPENDED') {
      return res.status(403).json({ error: 'College is currently suspended' });
    }

    res.json({ invitation: inv });
  } catch (err) {
    console.error('[onboarding/invitations/verify]', err);
    res.status(500).json({ error: 'Failed to verify invitation' });
  }
});

// Accept invitation & activate account
router.post('/invitations/accept', async (req, res) => {
  try {
    const { token, password } = req.body || {};
    const activated = await acceptInvitation({ rawToken: token, password });
    res.json({ message: 'Account activated successfully', account: activated });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Failed to accept invitation' });
  }
});

// ─── Super Admin Protected Endpoints ──────────────────────────────────────────
router.use(authenticateToken);
router.use(loadCampusContext);
router.use(requireCampusUser);
router.use(requireCampusRole('SUPER_ADMIN'));

// Real DB-derived overview metrics
router.get('/overview', async (req, res) => {
  try {
    const [colleges, apps, campusUsers, licenses] = await Promise.all([
      db.query(`
        SELECT
          COUNT(*)::int AS total_colleges,
          COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_colleges,
          COUNT(*) FILTER (WHERE status = 'SUSPENDED')::int AS suspended_colleges
        FROM colleges
      `),
      db.query(`
        SELECT COUNT(*)::int AS pending_applications
        FROM college_applications
        WHERE status IN ('PENDING', 'UNDER_REVIEW', 'CHANGES_REQUESTED')
      `),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE system_role = 'HR' AND status = 'ACTIVE')::int AS active_hr_accounts,
          COUNT(*) FILTER (WHERE system_role = 'TUTOR' AND status = 'ACTIVE')::int AS active_teachers,
          COUNT(*) FILTER (WHERE system_role = 'STUDENT' AND status = 'ACTIVE')::int AS enrolled_students
        FROM campus_users
      `),
      db.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_subscriptions,
          COUNT(*) FILTER (WHERE status = 'ACTIVE' AND expires_at <= NOW() + INTERVAL '30 days')::int AS expiring_licenses
        FROM college_licenses
      `)
    ]);

    res.json({
      ...colleges.rows[0],
      ...apps.rows[0],
      ...campusUsers.rows[0],
      ...licenses.rows[0]
    });
  } catch (err) {
    console.error('[onboarding/overview]', err);
    res.status(500).json({ error: 'Failed to load platform overview' });
  }
});

// Configurable subscription plans
router.get('/plans', async (req, res) => {
  try {
    const result = await db.query(`SELECT * FROM subscription_plans ORDER BY price_monthly ASC`);
    res.json({ plans: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load subscription plans' });
  }
});

router.patch('/plans/:planId', async (req, res) => {
  try {
    const { max_students, max_teachers, enabled_modules, price_monthly, is_active } = req.body || {};
    const result = await db.query(
      `UPDATE subscription_plans
       SET max_students = COALESCE($1, max_students),
           max_teachers = COALESCE($2, max_teachers),
           enabled_modules = COALESCE($3::jsonb, enabled_modules),
           price_monthly = COALESCE($4, price_monthly),
           is_active = COALESCE($5, is_active),
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        max_students ?? null,
        max_teachers ?? null,
        enabled_modules ? JSON.stringify(enabled_modules) : null,
        price_monthly ?? null,
        is_active ?? null,
        req.params.planId
      ]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Plan not found' });
    await logPlatformAudit({
      actorId: req.user.id,
      action: 'PLAN_UPDATED',
      targetEntity: 'subscription_plans',
      targetId: req.params.planId,
      metadata: { max_students, max_teachers, price_monthly, is_active }
    });
    res.json({ plan: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update plan' });
  }
});

// List & review college applications
router.get('/applications', async (req, res) => {
  try {
    const { status } = req.query;
    const params = [];
    let where = '';
    if (status && status !== 'ALL') {
      params.push(status);
      where = `WHERE status = $1`;
    }
    const result = await db.query(
      `SELECT * FROM college_applications ${where} ORDER BY created_at DESC`,
      params
    );
    res.json({ applications: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load applications' });
  }
});

router.patch('/applications/:id/review', async (req, res) => {
  try {
    const { status, review_notes } = req.body || {};
    const allowed = ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'SUSPENDED'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: 'Invalid application status' });
    }

    const appRes = await db.query(`SELECT * FROM college_applications WHERE id = $1`, [req.params.id]);
    if (appRes.rows.length === 0) return res.status(404).json({ error: 'Application not found' });

    const app = appRes.rows[0];
    let collegeId = app.college_id;

    // On approval, automatically create the college tenant record if it doesn't exist yet
    if (status === 'APPROVED' && !collegeId) {
      const code = `COL-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      const colInsert = await db.query(
        `INSERT INTO colleges (name, code, status, contact_email, contact_phone, verification_notes, verified_at, verified_by)
         VALUES ($1, $2, 'ACTIVE', $3, $4, $5, NOW(), $6)
         RETURNING id`,
        [app.college_name, code, app.official_email, app.contact_number, review_notes || null, req.user.id]
      );
      collegeId = colInsert.rows[0].id;
    }

    const newHistory = [
      ...(Array.isArray(app.history) ? app.history : []),
      { status, by: req.user.id, at: new Date().toISOString(), note: review_notes || null }
    ];

    const updated = await db.query(
      `UPDATE college_applications
       SET status = $1,
           college_id = COALESCE($2, college_id),
           review_notes = COALESCE($3, review_notes),
           reviewed_by = $4,
           reviewed_at = NOW(),
           history = $5::jsonb,
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [status, collegeId, review_notes || null, req.user.id, JSON.stringify(newHistory), req.params.id]
    );

    await logPlatformAudit({
      actorId: req.user.id,
      action: `COLLEGE_APPLICATION_${status}`,
      targetEntity: 'college_applications',
      targetId: req.params.id,
      collegeId,
      metadata: { review_notes }
    });

    res.json({ application: updated.rows[0] });
  } catch (err) {
    console.error('[onboarding/applications/:id/review]', err);
    res.status(500).json({ error: 'Failed to review application' });
  }
});

// College Licenses & Activation
router.get('/licenses', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT cl.*, c.name AS college_name, c.code AS college_code, c.status AS college_status
       FROM college_licenses cl
       JOIN colleges c ON c.id = cl.college_id
       ORDER BY cl.created_at DESC`
    );
    res.json({ licenses: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load licenses' });
  }
});

router.post('/colleges/:collegeId/activate-license', async (req, res) => {
  try {
    const { collegeId } = req.params;
    const { plan_code = 'BASIC', duration_days = 365, max_students, max_teachers, enabled_modules, notes } = req.body || {};

    const planRes = await db.query(`SELECT * FROM subscription_plans WHERE code = $1`, [String(plan_code).toUpperCase()]);
    if (planRes.rows.length === 0) return res.status(404).json({ error: 'Subscription plan not found' });
    const plan = planRes.rows[0];

    // Mark any prior active license as REPLACED
    await db.query(
      `UPDATE college_licenses SET status = 'REPLACED', updated_at = NOW() WHERE college_id = $1 AND status = 'ACTIVE'`,
      [collegeId]
    );

    const expiresAt = new Date(Date.now() + Number(duration_days) * 24 * 60 * 60 * 1000);
    const insertRes = await db.query(
      `INSERT INTO college_licenses
         (college_id, plan_id, plan_code, status, starts_at, expires_at, max_students, max_teachers, enabled_modules, activated_by, notes)
       VALUES ($1, $2, $3, 'ACTIVE', NOW(), $4, $5, $6, $7::jsonb, $8, $9)
       RETURNING *`,
      [
        collegeId,
        plan.id,
        plan.code,
        expiresAt,
        max_students ?? plan.max_students,
        max_teachers ?? plan.max_teachers,
        JSON.stringify(enabled_modules ?? plan.enabled_modules),
        req.user.id,
        notes || null
      ]
    );

    await db.query(`UPDATE colleges SET status = 'ACTIVE', updated_at = NOW() WHERE id = $1`, [collegeId]);

    await logPlatformAudit({
      actorId: req.user.id,
      action: 'COLLEGE_LICENSE_ACTIVATED',
      targetEntity: 'college_licenses',
      targetId: insertRes.rows[0].id,
      collegeId,
      metadata: { plan_code: plan.code, expires_at: expiresAt.toISOString() }
    });

    res.status(201).json({ license: insertRes.rows[0] });
  } catch (err) {
    console.error('[onboarding/activate-license]', err);
    res.status(500).json({ error: 'Failed to activate license' });
  }
});

// Invitations management
router.get('/invitations', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT oi.id, oi.email, oi.full_name, oi.role, oi.college_id, oi.status, oi.expires_at, oi.accepted_at, oi.created_at,
              c.name AS college_name, c.code AS college_code
       FROM onboarding_invitations oi
       JOIN colleges c ON c.id = oi.college_id
       ORDER BY oi.created_at DESC
       LIMIT 200`
    );
    res.json({ invitations: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load invitations' });
  }
});

router.post('/invitations', async (req, res) => {
  try {
    const { email, full_name, role, college_id, department_id, batch_id, roll_number, expires_in_hours } = req.body || {};
    const { invitation, token } = await createInvitation({
      email,
      fullName: full_name,
      role,
      collegeId: college_id,
      departmentId: department_id || null,
      batchId: batch_id || null,
      rollNumber: roll_number || null,
      invitedBy: req.user.id,
      expiresInHours: expires_in_hours || 72
    });

    const colRes = await db.query(`SELECT name FROM colleges WHERE id = $1`, [college_id]);
    const collegeName = colRes.rows[0]?.name || 'InterviewIQ';

    const emailDelivery = await sendInvitationEmail({
      to: invitation.email,
      fullName: invitation.full_name,
      role: invitation.role,
      collegeName,
      activationToken: token,
      expiresAt: invitation.expires_at
    });

    await logPlatformAudit({
      actorId: req.user.id,
      action: emailDelivery.sent ? 'INVITATION_EMAIL_SENT' : `INVITATION_EMAIL_${emailDelivery.status}`,
      targetEntity: 'onboarding_invitations',
      targetId: invitation.id,
      collegeId: college_id,
      metadata: { email: invitation.email, delivery_status: emailDelivery.status }
    });

    res.status(201).json({
      invitation,
      emailDelivery,
      // Returned once for the admin to deliver manually if SMTP is unconfigured; never stored in plaintext.
      activationToken: token
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to create invitation' });
  }
});

router.post('/invitations/:id/revoke', async (req, res) => {
  try {
    const result = await db.query(
      `UPDATE onboarding_invitations SET status = 'REVOKED', revoked_at = NOW() WHERE id = $1 AND status = 'PENDING' RETURNING id, college_id`,
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Pending invitation not found' });
    await logPlatformAudit({
      actorId: req.user.id,
      action: 'INVITATION_REVOKED',
      targetEntity: 'onboarding_invitations',
      targetId: req.params.id,
      collegeId: result.rows[0].college_id
    });
    res.json({ message: 'Invitation revoked' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to revoke invitation' });
  }
});

// Audit logs
router.get('/audit-logs', async (req, res) => {
  try {
    const result = await db.query(
      `SELECT pal.*, c.name AS college_name
       FROM platform_audit_logs pal
       LEFT JOIN colleges c ON c.id = pal.college_id
       ORDER BY pal.created_at DESC
       LIMIT 200`
    );
    res.json({ logs: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

export default router;
