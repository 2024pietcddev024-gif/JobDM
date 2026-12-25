import assert from 'assert';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import db from './db.js';
import app from './server.js';
import { getJwtSecret } from './config/jwt.js';

let server;
let baseUrl;
const createdUsers = [];

async function makeUser(name, email, role, collegeId) {
  const hash = await bcrypt.hash('TestPass123!', 10);
  const uRes = await db.query(
    `INSERT INTO users (email, password_hash, full_name) VALUES ($1, $2, $3) RETURNING id, email`,
    [email, hash, name]
  );
  const user = uRes.rows[0];
  createdUsers.push(user.id);
  await db.query(
    `INSERT INTO campus_users (user_id, college_id, system_role, status) VALUES ($1, $2, $3, 'ACTIVE')`,
    [user.id, collegeId, role]
  );
  const token = jwt.sign({ id: user.id, email: user.email, active_college_id: collegeId }, getJwtSecret(), { expiresIn: '1h' });
  return { ...user, token };
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function main() {
  await new Promise((r) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api`;
      r();
    });
  });

  const ts = Date.now();
  const colRes = await db.query("SELECT id FROM colleges WHERE status = 'ACTIVE' LIMIT 1");
  const collegeId = colRes.rows[0].id;

  const admin = await makeUser('PR Test Admin', `pr_admin_${ts}@test.local`, 'COLLEGE_ADMIN', collegeId);
  const studentPending = await makeUser('PR Pending Student', `pr_stu_${ts}@test.local`, 'STUDENT', collegeId);
  const teacher = await makeUser('PR Test Teacher', `pr_tch_${ts}@test.local`, 'TUTOR', collegeId);

  try {
    // 1. Role skill profiles catalog
    const rolesRes = await api('/placement-readiness/roles', { token: admin.token });
    assert.strictEqual(rolesRes.status, 200);
    assert(rolesRes.data.roles.length >= 12, 'Expected >= 12 role skill profiles');
    console.log('PASS 1: Role skill profiles loaded:', rolesRes.data.roles.length);

    // 2. Admin overview loads real data
    const ovRes = await api('/placement-readiness/admin/overview', { token: admin.token });
    assert.strictEqual(ovRes.status, 200, `Overview failed: ${JSON.stringify(ovRes.data)}`);
    assert(typeof ovRes.data.metrics.totalStudents === 'number');
    console.log('PASS 2: Admin overview metrics loaded:', ovRes.data.metrics);

    // 3. Student with 0 assessments must be classified as ASSESSMENT_PENDING (not weak)
    const stuRes = await api(`/placement-readiness/students/${studentPending.id}`, { token: admin.token });
    assert.strictEqual(stuRes.status, 200);
    assert.strictEqual(stuRes.data.readiness.classification, 'ASSESSMENT_PENDING');
    assert.strictEqual(stuRes.data.readiness.overallScore, null);
    console.log('PASS 3: Zero-data student classified as ASSESSMENT_PENDING with null score');

    // 4. AI plan generation refuses to fabricate plan for zero-data student
    const planRes = await api(`/placement-readiness/students/${studentPending.id}/generate-plan`, {
      method: 'POST',
      token: admin.token,
      body: { targetRole: 'Backend Developer' }
    });
    assert.strictEqual(planRes.status, 200);
    assert.strictEqual(planRes.data.hasData, false);
    console.log('PASS 4: AI improvement plan refuses to fabricate data for pending student');

    // 5. RBAC: Student cannot access admin overview or update config; unconnected teacher cannot view student
    const stuOv = await api('/placement-readiness/admin/overview', { token: studentPending.token });
    assert.strictEqual(stuOv.status, 403);
    const stuCfg = await api('/placement-readiness/config', { method: 'PUT', token: studentPending.token, body: {} });
    assert.strictEqual(stuCfg.status, 403);
    const tchStu = await api(`/placement-readiness/students/${studentPending.id}`, { token: teacher.token });
    assert.strictEqual(tchStu.status, 403);
    console.log('PASS 5: RBAC strictly enforces admin & assigned-teacher boundaries');

    // 6. Student can read own readiness summary
    const myRes = await api('/placement-readiness/my-readiness', { token: studentPending.token });
    assert.strictEqual(myRes.status, 200);
    assert.strictEqual(myRes.data.readiness.classification, 'ASSESSMENT_PENDING');
    console.log('PASS 6: Student self-readiness endpoint works (read-only)');

    // 7. Verify RLS enabled on all 5 new tables
    const rlsRes = await db.query(`
      SELECT tablename, rowsecurity FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename IN ('readiness_scoring_configs','role_skill_profiles','readiness_snapshots','training_programs','training_participants')
    `);
    assert.strictEqual(rlsRes.rows.length, 5);
    assert(rlsRes.rows.every((r) => r.rowsecurity), 'All 5 tables must have RLS enabled');
    console.log('PASS 7: RLS enabled on 5/5 Placement Readiness tables');

    console.log('\nALL 7 PLACEMENT READINESS TESTS PASSED!');
  } finally {
    for (const id of createdUsers) {
      await db.query('DELETE FROM users WHERE id = $1', [id]).catch(() => {});
    }
    server?.close();
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error('TEST FAILED:', e); process.exit(1); });
