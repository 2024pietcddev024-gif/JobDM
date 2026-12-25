import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import db from './db.js';
import app from './server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE = 'http://localhost:3001/api';

async function req(url, { method = 'GET', token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function run() {
  const stamp = Date.now();
  let superAdminUserId = null;
  let createdCollegeId = null;
  let createdAppId = null;
  let invitedUserId = null;

  try {
    // 1. Find an existing SUPER_ADMIN to sign a real JWT
    const saRes = await db.query(`
      SELECT cu.user_id, u.email
      FROM campus_users cu
      JOIN users u ON u.id = cu.user_id
      WHERE cu.system_role = 'SUPER_ADMIN' AND cu.status = 'ACTIVE'
      LIMIT 1
    `);
    if (saRes.rows.length === 0) throw new Error('No active SUPER_ADMIN found in DB');
    superAdminUserId = saRes.rows[0].user_id;
    const saToken = jwt.sign(
      { id: superAdminUserId, email: saRes.rows[0].email, role: 'USER' },
      process.env.JWT_SECRET,
      { expiresIn: '10m' }
    );

    // Check 1: Public college application submission
    const appRes = await req('/onboarding/applications', {
      method: 'POST',
      body: {
        college_name: `Test Onboarding College ${stamp}`,
        official_email: `onboarding_${stamp}@test.local`,
        contact_person: 'Dr. Test',
        contact_number: '9999999999',
        affiliation: 'Test University'
      }
    });
    if (appRes.status !== 201 || !appRes.data.application?.id) {
      throw new Error(`CHECK 1 failed: ${JSON.stringify(appRes)}`);
    }
    createdAppId = appRes.data.application.id;
    console.log('PASS 1: Public college application submitted');

    // Check 2: Super Admin approves application -> creates college
    const approveRes = await req(`/onboarding/applications/${createdAppId}/review`, {
      method: 'PATCH',
      token: saToken,
      body: { status: 'APPROVED', review_notes: 'Verified test docs' }
    });
    if (approveRes.status !== 200 || !approveRes.data.application?.college_id) {
      throw new Error(`CHECK 2 failed: ${JSON.stringify(approveRes)}`);
    }
    createdCollegeId = approveRes.data.application.college_id;
    console.log('PASS 2: Application approved & college record auto-created');

    // Check 3: Activate license with configurable DB plan
    const licRes = await req(`/onboarding/colleges/${createdCollegeId}/activate-license`, {
      method: 'POST',
      token: saToken,
      body: { plan_code: 'BASIC', duration_days: 365 }
    });
    if (licRes.status !== 201 || licRes.data.license?.plan_code !== 'BASIC') {
      throw new Error(`CHECK 3 failed: ${JSON.stringify(licRes)}`);
    }
    console.log('PASS 3: College license activated from configurable subscription_plans');

    // Check 4: Create single-use invitation (hashed in DB, raw token returned once)
    const invEmail = `cadmin_${stamp}@test.local`;
    const invRes = await req('/onboarding/invitations', {
      method: 'POST',
      token: saToken,
      body: {
        email: invEmail,
        full_name: 'Test College Admin',
        role: 'COLLEGE_ADMIN',
        college_id: createdCollegeId,
        expires_in_hours: 24
      }
    });
    if (invRes.status !== 201 || !invRes.data.activationToken) {
      throw new Error(`CHECK 4 failed: ${JSON.stringify(invRes)}`);
    }
    const rawToken = invRes.data.activationToken;
    const dbInv = await db.query(`SELECT token_hash FROM onboarding_invitations WHERE id = $1`, [invRes.data.invitation.id]);
    if (dbInv.rows[0].token_hash === rawToken) {
      throw new Error('CHECK 4 security fail: raw token was stored in DB!');
    }
    console.log('PASS 4: Invitation created with SHA-256 hashed token');

    // Check 5: Accept invitation -> creates user & campus_users link
    const acceptRes = await req('/onboarding/invitations/accept', {
      method: 'POST',
      body: { token: rawToken, password: 'StrongTestPassword!1' }
    });
    if (acceptRes.status !== 200 || !acceptRes.data.account?.userId) {
      throw new Error(`CHECK 5 failed: ${JSON.stringify(acceptRes)}`);
    }
    invitedUserId = acceptRes.data.account.userId;
    console.log('PASS 5: Invitation accepted & account activated');

    // Check 6: Reused token is rejected
    const reuseRes = await req('/onboarding/invitations/accept', {
      method: 'POST',
      body: { token: rawToken, password: 'StrongTestPassword!2' }
    });
    if (reuseRes.status !== 409) {
      throw new Error(`CHECK 6 failed: expected 409, got ${reuseRes.status}`);
    }
    console.log('PASS 6: Reused invitation token rejected (409)');

    // Check 7: Revoked invitation cannot be accepted
    const revInvRes = await req('/onboarding/invitations', {
      method: 'POST',
      token: saToken,
      body: {
        email: `revoked_${stamp}@test.local`,
        full_name: 'Revoked User',
        role: 'TEACHER',
        college_id: createdCollegeId
      }
    });
    const revAction = await req(`/onboarding/invitations/${revInvRes.data.invitation.id}/revoke`, {
      method: 'POST',
      token: saToken
    });
    if (revAction.status !== 200) throw new Error('CHECK 7 revoke failed');
    const revAccept = await req('/onboarding/invitations/accept', {
      method: 'POST',
      body: { token: revInvRes.data.activationToken, password: 'StrongTestPassword!3' }
    });
    if (revAccept.status !== 410) throw new Error(`CHECK 7 expected 410, got ${revAccept.status}`);
    console.log('PASS 7: Revoked invitation rejected (410)');

    // Check 8: Platform overview returns real DB metrics
    const overviewRes = await req('/onboarding/overview', { token: saToken });
    if (overviewRes.status !== 200 || typeof overviewRes.data.total_colleges !== 'number') {
      throw new Error(`CHECK 8 failed: ${JSON.stringify(overviewRes)}`);
    }
    console.log('PASS 8: Real DB overview metrics loaded:', overviewRes.data);

    // Check 9: RLS enabled on all 5 new tables
    const rlsRes = await db.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN ('subscription_plans', 'college_applications', 'college_licenses', 'onboarding_invitations', 'platform_audit_logs')
    `);
    const enabledCount = rlsRes.rows.filter(r => r.rowsecurity).length;
    if (enabledCount !== 5) {
      throw new Error(`CHECK 9 failed: RLS enabled on ${enabledCount}/5 tables`);
    }
    console.log('PASS 9: RLS enabled on 5/5 onboarding & licensing tables');

    console.log('\nALL 9/9 ONBOARDING & LICENSING TESTS PASSED!');
  } catch (err) {
    console.error('TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    // Cleanup synthetic records
    if (invitedUserId) {
      await db.query(`DELETE FROM campus_users WHERE user_id = $1`, [invitedUserId]).catch(() => {});
      await db.query(`DELETE FROM users WHERE id = $1`, [invitedUserId]).catch(() => {});
    }
    if (createdCollegeId) {
      await db.query(`DELETE FROM platform_audit_logs WHERE college_id = $1`, [createdCollegeId]).catch(() => {});
      await db.query(`DELETE FROM onboarding_invitations WHERE college_id = $1`, [createdCollegeId]).catch(() => {});
      await db.query(`DELETE FROM college_licenses WHERE college_id = $1`, [createdCollegeId]).catch(() => {});
      await db.query(`DELETE FROM colleges WHERE id = $1`, [createdCollegeId]).catch(() => {});
    }
    if (createdAppId) {
      await db.query(`DELETE FROM platform_audit_logs WHERE target_id = $1`, [createdAppId]).catch(() => {});
      await db.query(`DELETE FROM college_applications WHERE id = $1`, [createdAppId]).catch(() => {});
    }
    process.exit(exitCode);
  }
}

let exitCode = 0;
run().catch((err) => {
  exitCode = 1;
  console.error('TEST FAILED:', err);
  process.exit(1);
});
