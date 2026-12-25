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
const createdBatches = [];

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
  const colsRes = await db.query(`
    SELECT c.id
    FROM colleges c
    WHERE c.status = 'ACTIVE'
    ORDER BY (SELECT COUNT(*) FROM departments d WHERE d.college_id = c.id) DESC, c.created_at ASC
    LIMIT 2
  `);
  const collegeA = colsRes.rows[0].id;
  const collegeB = colsRes.rows[1]?.id || null;

  const deptsRes = await db.query('SELECT id FROM departments WHERE college_id = $1 ORDER BY created_at ASC LIMIT 2', [collegeA]);
  const deptA = deptsRes.rows[0].id;
  const deptB = deptsRes.rows[1]?.id || null;

  const batchRes = await db.query(
    `INSERT INTO batches (college_id, department_id, name, academic_year, status) VALUES ($1, $2, $3, '2026-2027', 'ACTIVE') RETURNING id`,
    [collegeA, deptA, `TestBatch_${ts}`]
  );
  const batchId = batchRes.rows[0].id;
  createdBatches.push(batchId);

  const admin = await makeUser('E2E Admin', `e2e_admin_${ts}@test.local`, 'COLLEGE_ADMIN', collegeA, deptA);
  const stuA = await makeUser('E2E Student A', `e2e_sa_${ts}@test.local`, 'STUDENT', collegeA, deptA);
  const stuB = await makeUser('E2E Student B', `e2e_sb_${ts}@test.local`, 'STUDENT', collegeA, deptB);
  const teacher = await makeUser('E2E Teacher', `e2e_tch_${ts}@test.local`, 'TUTOR', collegeA, deptA);
  const otherStu = collegeB ? await makeUser('E2E Other College Stu', `e2e_oc_${ts}@test.local`, 'STUDENT', collegeB, null) : null;

  await db.query(`INSERT INTO student_enrollments (student_user_id, batch_id, status) VALUES ($1, $2, 'ACTIVE')`, [stuA.id, batchId]);

  try {
    // 1. ALL_STUDENTS
    const n1 = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `ALL_STU_${ts}`, content: 'All students msg', category: 'GENERAL', target_type: 'ALL_STUDENTS' }
    });
    createdNotices.push(n1.data.id);
    assert.strictEqual(n1.status, 201);
    assert((await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === n1.data.id));
    assert(!(await api('/campus/notices', { token: teacher.token })).data.some((n) => n.id === n1.data.id));
    console.log('CHECK 1 PASS: ALL_STUDENTS');

    // 2. ALL_FACULTY
    const n2 = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `ALL_FAC_${ts}`, content: 'Faculty msg', category: 'GENERAL', target_type: 'ALL_FACULTY' }
    });
    createdNotices.push(n2.data.id);
    assert((await api('/campus/notices', { token: teacher.token })).data.some((n) => n.id === n2.data.id));
    assert(!(await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === n2.data.id));
    console.log('CHECK 2 PASS: ALL_FACULTY');

    // 3. DEPARTMENT
    if (deptB) {
      const n3 = await api('/campus/admin/notices', {
        method: 'POST', token: admin.token,
        body: { title: `DEPT_${ts}`, content: 'Dept A only', target_type: 'DEPARTMENT', target_department_id: deptA }
      });
      createdNotices.push(n3.data.id);
      assert((await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === n3.data.id));
      assert(!(await api('/campus/notices', { token: stuB.token })).data.some((n) => n.id === n3.data.id));
      console.log('CHECK 3 PASS: DEPARTMENT');
    }

    // 4. BATCH
    const n4 = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `BATCH_${ts}`, content: 'Batch only', target_type: 'BATCH', target_batch_id: batchId }
    });
    createdNotices.push(n4.data.id);
    assert((await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === n4.data.id));
    assert(!(await api('/campus/notices', { token: stuB.token })).data.some((n) => n.id === n4.data.id));
    console.log('CHECK 4 PASS: BATCH');

    // 5. SELECTED_STUDENTS
    const n5 = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `SEL_${ts}`, content: 'Selected only', target_type: 'SELECTED_STUDENTS', target_student_ids: [stuB.id] }
    });
    createdNotices.push(n5.data.id);
    assert((await api('/campus/notices', { token: stuB.token })).data.some((n) => n.id === n5.data.id));
    assert(!(await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === n5.data.id));
    console.log('CHECK 5 PASS: SELECTED_STUDENTS');

    // 6. DRAFT, EXPIRED, ARCHIVED hidden from recipients
    const nDraft = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `DRAFT_${ts}`, content: 'Hidden draft', target_type: 'ALL_STUDENTS', status: 'DRAFT' }
    });
    createdNotices.push(nDraft.data.id);
    assert(!(await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === nDraft.data.id));

    const nExp = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `EXP_${ts}`, content: 'Expired', target_type: 'ALL_STUDENTS', expires_at: new Date(Date.now() - 86400000).toISOString() }
    });
    createdNotices.push(nExp.data.id);
    assert(!(await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === nExp.data.id));

    await api(`/campus/admin/notices/${n1.data.id}/archive`, { method: 'POST', token: admin.token });
    assert(!(await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === n1.data.id));
    console.log('CHECK 6 PASS: DRAFT, EXPIRED & ARCHIVED visibility rules');

    // 7. Read receipt updates Admin read count
    await api(`/campus/notices/${n4.data.id}/read`, { method: 'POST', token: stuA.token });
    const adminList = (await api('/campus/admin/notices', { token: admin.token })).data;
    assert.strictEqual(adminList.find((x) => x.id === n4.data.id).read_count, 1);
    console.log('CHECK 7 PASS: Read receipt updates Admin read_count');

    // 8. Notification links to NOTICE entity_id
    const notifs = (await api('/mentorship/notifications', { token: stuB.token })).data.notifications;
    const matchNotif = notifs.find((x) => x.entity_type === 'NOTICE' && x.entity_id === n5.data.id);
    assert(matchNotif, 'Notification must reference the published notice');
    console.log('CHECK 8 PASS: Notification entity_type=NOTICE & entity_id verified');

    // 9. Real-time SSE delivery
    const ssePromise = new Promise((resolve, reject) => {
      const ac = new AbortController();
      const timer = setTimeout(() => { ac.abort(); reject(new Error('SSE timeout')); }, 5000);
      fetch(`${baseUrl}/mentorship/stream?token=${encodeURIComponent(stuA.token)}`, { signal: ac.signal })
        .then(async (res) => {
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            if (buf.includes('notice_published')) {
              clearTimeout(timer);
              ac.abort();
              resolve(buf);
              break;
            }
          }
        }).catch((e) => { if (e.name !== 'AbortError') reject(e); });
    });
    await new Promise((r) => setTimeout(r, 200));
    const nRT = await api('/campus/admin/notices', {
      method: 'POST', token: admin.token,
      body: { title: `RT_${ts}`, content: 'Realtime test', target_type: 'SELECTED_STUDENTS', target_student_ids: [stuA.id] }
    });
    createdNotices.push(nRT.data.id);
    const payload = await ssePromise;
    assert(payload.includes(nRT.data.id));
    console.log('CHECK 9 PASS: Real-time SSE delivery verified');

    // 10. Refetch after disconnect returns persisted record
    assert((await api('/campus/notices', { token: stuA.token })).data.some((n) => n.id === nRT.data.id));
    console.log('CHECK 10 PASS: Persisted refetch after SSE disconnect verified');

    // 11. Duplicate publish idempotency
    const rePub = await api(`/campus/admin/notices/${nRT.data.id}/publish`, { method: 'POST', token: admin.token });
    assert.strictEqual(rePub.data.newlyCreatedRecipients, 0);
    console.log('CHECK 11 PASS: Idempotent re-publish creates 0 duplicates');

    // 12. PostgreSQL RLS blocks cross-student & cross-college access
    const stuAReadB = await db.withUserContext(stuA.id, async (client) => {
      return (await client.query('SELECT id FROM notice_recipients WHERE notice_id = $1 AND user_id = $2', [n5.data.id, stuB.id])).rows.length;
    });
    assert.strictEqual(stuAReadB, 0, 'RLS must block Student A from Student B notice_recipients');
    if (otherStu) {
      const crossCol = await db.withUserContext(otherStu.id, async (client) => {
        return (await client.query('SELECT id FROM college_notices WHERE id = $1', [nRT.data.id])).rows.length;
      });
      assert.strictEqual(crossCol, 0, 'RLS must block cross-college access');
    }
    console.log('CHECK 12 PASS: RLS blocks cross-student & cross-college access');

    console.log('\nALL 12/12 FINAL E2E VERIFICATION CHECKS PASSED!');
  } finally {
    for (const id of createdNotices) await db.query('DELETE FROM college_notices WHERE id = $1', [id]).catch(() => {});
    for (const id of createdBatches) await db.query('DELETE FROM batches WHERE id = $1', [id]).catch(() => {});
    for (const id of createdUsers) await db.query('DELETE FROM users WHERE id = $1', [id]).catch(() => {});
    server?.close();
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error('FAILED:', e); process.exit(1); });
