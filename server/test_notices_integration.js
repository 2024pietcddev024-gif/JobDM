import assert from 'assert';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import db from './db.js';
import app from './server.js';
import { getJwtSecret } from './config/jwt.js';

let server;
let baseUrl;
const createdUsers = [];
const createdNotices = [];

async function makeUser(name, email, role, collegeId, deptId = null) {
  const hash = await bcrypt.hash('TestPass123!', 10);
  const uRes = await db.query(
    `INSERT INTO users (email, password_hash, full_name) VALUES ($1, $2, $3) RETURNING id, email`,
    [email, hash, name]
  );
  const user = uRes.rows[0];
  createdUsers.push(user.id);
  await db.query(
    `INSERT INTO campus_users (user_id, college_id, system_role, status, department_id) VALUES ($1, $2, $3, 'ACTIVE', $4)`,
    [user.id, collegeId, role, deptId]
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
  const deptRes = await db.query('SELECT id FROM departments WHERE college_id = $1 LIMIT 2', [collegeId]);
  const deptA = deptRes.rows[0]?.id || null;
  const deptB = deptRes.rows[1]?.id || null;

  const admin = await makeUser('Notice Admin', `n_admin_${ts}@test.local`, 'COLLEGE_ADMIN', collegeId, deptA);
  const stuA = await makeUser('Notice Student A', `n_sa_${ts}@test.local`, 'STUDENT', collegeId, deptA);
  const stuB = await makeUser('Notice Student B', `n_sb_${ts}@test.local`, 'STUDENT', collegeId, deptB);
  const fac = await makeUser('Notice Faculty', `n_fac_${ts}@test.local`, 'TUTOR', collegeId, deptA);

  try {
    // 1. ALL_STUDENTS notice reaches Student A & B, NOT faculty
    const pub1 = await api('/campus/admin/notices', {
      method: 'POST',
      token: admin.token,
      body: { title: `All Students Notice ${ts}`, content: 'Test announcement', category: 'PLACEMENT', target_type: 'ALL_STUDENTS', priority: 'HIGH' }
    });
    assert.strictEqual(pub1.status, 201);
    createdNotices.push(pub1.data.id);
    assert(pub1.data.recipient_count >= 2);

    const saNotices = await api('/campus/notices', { token: stuA.token });
    assert(saNotices.data.some((n) => n.id === pub1.data.id), 'Student A must see ALL_STUDENTS notice');
    const facNotices = await api('/campus/notices', { token: fac.token });
    assert(!facNotices.data.some((n) => n.id === pub1.data.id), 'Faculty must NOT see ALL_STUDENTS notice');
    console.log('PASS 1: ALL_STUDENTS notice delivered to students only');

    // 2. Mark as read updates Admin read_count
    const readRes = await api(`/campus/notices/${pub1.data.id}/read`, { method: 'POST', token: stuA.token });
    assert.strictEqual(readRes.status, 200);
    const adminList = await api('/campus/admin/notices', { token: admin.token });
    const row = adminList.data.find((n) => n.id === pub1.data.id);
    assert.strictEqual(row.read_count, 1);
    console.log('PASS 2: Read receipt updates Admin read_count accurately');

    // 3. Idempotent retry creates zero duplicates
    const retry = await api(`/campus/admin/notices/${pub1.data.id}/publish`, { method: 'POST', token: admin.token });
    assert.strictEqual(retry.status, 200);
    assert.strictEqual(retry.data.newlyCreatedRecipients, 0);
    console.log('PASS 3: Idempotent re-publish creates zero duplicate recipients/notifications');

    // 4. ALL_FACULTY notice reaches faculty, NOT students
    const pubFac = await api('/campus/admin/notices', {
      method: 'POST',
      token: admin.token,
      body: { title: `Faculty Notice ${ts}`, content: 'Meeting', category: 'GENERAL', target_type: 'ALL_FACULTY' }
    });
    createdNotices.push(pubFac.data.id);
    const facAfter = await api('/campus/notices', { token: fac.token });
    assert(facAfter.data.some((n) => n.id === pubFac.data.id));
    const saAfter = await api('/campus/notices', { token: stuA.token });
    assert(!saAfter.data.some((n) => n.id === pubFac.data.id));
    console.log('PASS 4: ALL_FACULTY notice delivered to faculty only');

    // 5. Department notice isolation
    if (deptA && deptB) {
      const pubDept = await api('/campus/admin/notices', {
        method: 'POST',
        token: admin.token,
        body: { title: `Dept A Notice ${ts}`, content: 'Dept A only', target_type: 'DEPARTMENT', target_department_id: deptA }
      });
      createdNotices.push(pubDept.data.id);
      const saDept = await api('/campus/notices', { token: stuA.token });
      const sbDept = await api('/campus/notices', { token: stuB.token });
      assert(saDept.data.some((n) => n.id === pubDept.data.id));
      assert(!sbDept.data.some((n) => n.id === pubDept.data.id));
      console.log('PASS 5: DEPARTMENT notice strictly isolated to target department');
    }

    // 6. Verify RLS enabled
    const rls = await db.query(`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('college_notices','notice_recipients')`);
    assert(rls.rows.length === 2 && rls.rows.every((r) => r.rowsecurity));
    console.log('PASS 6: RLS enabled on college_notices and notice_recipients');

    console.log('\nALL NOTICES INTEGRATION TESTS PASSED!');
  } finally {
    for (const nid of createdNotices) await db.query('DELETE FROM college_notices WHERE id = $1', [nid]).catch(() => {});
    for (const uid of createdUsers) await db.query('DELETE FROM users WHERE id = $1', [uid]).catch(() => {});
    server?.close();
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error('TEST FAILED:', e); process.exit(1); });
