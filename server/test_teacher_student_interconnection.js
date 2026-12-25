import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import assert from 'assert';
import db from './db.js';
import app from './server.js';
import { getJwtSecret } from './config/jwt.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

let server;
let baseUrl;
const createdUserIds = [];

async function createTestUser({ name, email, role = null, collegeId = null }) {
  const hash = await bcrypt.hash('TestPass123!', 10);
  const uRes = await db.query(
    `INSERT INTO users (email, password_hash, full_name, target_role, target_level)
     VALUES ($1, $2, $3, 'Software Engineer', 'Intermediate')
     RETURNING id, email, full_name`,
    [email, hash, name]
  );
  const user = uRes.rows[0];
  createdUserIds.push(user.id);

  if (role && collegeId) {
    await db.query(
      `INSERT INTO campus_users (user_id, college_id, system_role, status)
       VALUES ($1, $2, $3, 'ACTIVE')`,
      [user.id, collegeId, role]
    );
  }

  const token = jwt.sign(
    { id: user.id, email: user.email, ...(collegeId ? { active_college_id: collegeId } : {}) },
    getJwtSecret(),
    { expiresIn: '1h' }
  );

  return { ...user, token };
}

async function api(pathUrl, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${pathUrl}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function runTests() {
  console.log('================================================================');
  console.log('INTERVIEWIQ — END-TO-END TEACHER-STUDENT VERIFICATION SUITE');
  console.log('================================================================');

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });

  const ts = Date.now();
  const colRes = await db.query(`SELECT id FROM colleges LIMIT 1`);
  const collegeId = colRes.rows[0]?.id;
  assert(collegeId, 'At least one college must exist in DB for TUTOR context');

  const teacherA = await createTestUser({ name: 'Test Teacher A', email: `ta_${ts}@test.local`, role: 'TUTOR', collegeId });
  const teacherB = await createTestUser({ name: 'Test Teacher B', email: `tb_${ts}@test.local`, role: 'TUTOR', collegeId });
  const studentA = await createTestUser({ name: 'Test Student A', email: `sa_${ts}@test.local` }); // Independent student (no campus_users row)
  const studentB = await createTestUser({ name: 'Test Student B', email: `sb_${ts}@test.local`, role: 'STUDENT', collegeId });

  try {
    // ------------------------------------------------------------------
    // TEST 1: Teacher creates class, generates invite code, assigns task
    // ------------------------------------------------------------------
    console.log('\n[TEST 1] Teacher Class Creation & Invitation Code...');
    const clsRes = await api('/mentorship/classes', {
      method: 'POST',
      token: teacherA.token,
      body: { name: `Cohort_${ts}`, subject: 'DBMS', academic_year: '2026-2027' }
    });
    assert.strictEqual(clsRes.status, 201, `Class creation failed: ${JSON.stringify(clsRes.data)}`);
    const cls = clsRes.data.class;
    assert(cls.invite_code && cls.invite_code.startsWith('IQ-'), 'Invite code must be generated');
    console.log('  PASS: Created class', cls.name, 'with invite code', cls.invite_code);

    // ------------------------------------------------------------------
    // TEST 2: Student joins class via invitation code + Request/Approval flow
    // ------------------------------------------------------------------
    console.log('\n[TEST 2] Student Class Connection via Invite Code & Request/Approval...');
    const joinRes = await api('/mentorship/classes/join-by-code', {
      method: 'POST',
      token: studentA.token,
      body: { inviteCode: cls.invite_code }
    });
    assert.strictEqual(joinRes.status, 201, `Join by code failed: ${JSON.stringify(joinRes.data)}`);
    assert.strictEqual(joinRes.data.connection.status, 'APPROVED');

    // Verify both panels reflect the connection
    const tStudents = await api('/mentorship/teacher/students', { token: teacherA.token });
    assert(tStudents.data.students.some((s) => s.user_id === studentA.id), 'Teacher must see connected Student A');
    const sConns = await api('/mentorship/connections', { token: studentA.token });
    assert(sConns.data.connections.some((c) => c.teacher_user_id === teacherA.id && c.status === 'APPROVED'), 'Student must see approved Teacher A');

    // Also test Pending -> Rejected request flow with Student B -> Teacher A
    const reqRes = await api('/mentorship/connections/request', {
      method: 'POST',
      token: studentB.token,
      body: { teacherId: teacherA.id, message: 'Please mentor me' }
    });
    assert.strictEqual(reqRes.status, 201);
    assert.strictEqual(reqRes.data.connection.status, 'PENDING');
    const rejRes = await api(`/mentorship/connections/${reqRes.data.connection.id}`, {
      method: 'PATCH',
      token: teacherA.token,
      body: { status: 'REJECTED' }
    });
    assert.strictEqual(rejRes.status, 200);
    assert.strictEqual(rejRes.data.connection.status, 'REJECTED');
    console.log('  PASS: Invite-code join + Pending/Reject connection workflow verified');

    // ------------------------------------------------------------------
    // TEST 3: Daily Task Assignment, Attempt Tracking & Submission
    // ------------------------------------------------------------------
    console.log('\n[TEST 3] Daily Task Creation, Practice Attempts & Completion...');
    const assignRes = await api('/mentorship/assignments', {
      method: 'POST',
      token: teacherA.token,
      body: {
        title: 'DBMS Daily Drill',
        description: 'Practice normalization and SQL concepts',
        topic: 'DBMS',
        subtopics: ['Normalization', 'SQL Joins'],
        difficulty: 'Medium',
        questionType: 'MCQ',
        taskKind: 'DAILY_TASK',
        questionCount: 2,
        targetType: 'CLASS',
        classId: cls.id,
        status: 'PUBLISHED'
      }
    });
    assert.strictEqual(assignRes.status, 201, `Assignment creation failed: ${JSON.stringify(assignRes.data)}`);
    const assignmentId = assignRes.data.assignment.id;

    // Student opens task (must NOT receive correct_answer before completion)
    const detailBefore = await api(`/mentorship/assignments/${assignmentId}`, { token: studentA.token });
    assert.strictEqual(detailBefore.status, 200);
    assert.strictEqual(detailBefore.data.questions.length, 2);
    assert.strictEqual(detailBefore.data.questions[0].correct_answer, null, 'Correct answer must be hidden before task completion');

    // Confirm cannot submit before attempting all questions
    const prematureSubmit = await api(`/mentorship/assignments/${assignmentId}/submit`, {
      method: 'POST',
      token: studentA.token,
      body: {}
    });
    assert.strictEqual(prematureSubmit.status, 400, 'Premature task submission must be rejected');

    // Fetch real correct answers from DB for verification (1 correct, 1 incorrect -> 50% accuracy)
    const dbQs = await db.query('SELECT id, options, correct_answer FROM assignment_questions WHERE assignment_id = $1 ORDER BY order_index', [assignmentId]);
    const q1 = dbQs.rows[0];
    const q2 = dbQs.rows[1];
    const q2Wrong = (Array.isArray(q2.options) ? q2.options : []).find((o) => o !== q2.correct_answer) || 'Wrong Option';

    const att1 = await api(`/mentorship/assignments/${assignmentId}/questions/attempt`, {
      method: 'POST',
      token: studentA.token,
      body: { questionId: q1.id, submittedAnswer: q1.correct_answer, timeSpentSeconds: 15 }
    });
    assert.strictEqual(att1.status, 201);
    assert.strictEqual(att1.data.attempt.evaluation_status, 'CORRECT');

    const att2 = await api(`/mentorship/assignments/${assignmentId}/questions/attempt`, {
      method: 'POST',
      token: studentA.token,
      body: { questionId: q2.id, submittedAnswer: q2Wrong, timeSpentSeconds: 20 }
    });
    assert.strictEqual(att2.status, 201);
    assert.strictEqual(att2.data.attempt.evaluation_status, 'INCORRECT');

    const submitRes = await api(`/mentorship/assignments/${assignmentId}/submit`, {
      method: 'POST',
      token: studentA.token,
      body: {}
    });
    assert.strictEqual(submitRes.status, 200);
    assert.strictEqual(submitRes.data.assignmentStudent.status, 'COMPLETED');
    assert.strictEqual(Number(submitRes.data.submission.accuracy_percent), 50);
    console.log('  PASS: Attempts recorded (1 correct, 1 incorrect), accuracy=50%, task COMPLETED');

    // ------------------------------------------------------------------
    // TEST 4: Teacher Monitoring & Individual Student Profile
    // ------------------------------------------------------------------
    console.log('\n[TEST 4] Teacher Monitoring & Individual Student Performance...');
    const tOverview = await api('/mentorship/teacher/overview', { token: teacherA.token });
    assert.strictEqual(tOverview.status, 200);
    assert.strictEqual(tOverview.data.stats.totalConnectedStudents, 1);
    assert.strictEqual(tOverview.data.stats.totalQuestionsAttempted, 2);
    assert.strictEqual(tOverview.data.stats.averageAccuracy, 50);

    const tProfile = await api(`/mentorship/teacher/students/${studentA.id}`, { token: teacherA.token });
    assert.strictEqual(tProfile.status, 200);
    assert.strictEqual(tProfile.data.questionAttempts.length, 2);
    assert(tProfile.data.metrics.weakTopics.some((w) => w.topic === 'DBMS'), 'DBMS at 50% must appear as a weak topic');
    console.log('  PASS: Teacher overview & student profile reflect exact DB metrics and weak topics');

    // ------------------------------------------------------------------
    // TEST 5: Teacher Feedback
    // ------------------------------------------------------------------
    console.log('\n[TEST 5] Teacher Feedback & Follow-Through...');
    const fbRes = await api('/mentorship/feedback', {
      method: 'POST',
      token: teacherA.token,
      body: {
        studentId: studentA.id,
        assignmentId,
        feedbackText: 'Review 3NF normalization and practice join edge cases.',
        weakTopics: ['DBMS'],
        recommendedMaterials: ['Normalization Guide'],
        improvementGoals: 'Score >= 80% on next DBMS drill'
      }
    });
    assert.strictEqual(fbRes.status, 201);

    const sFb = await api('/mentorship/feedback', { token: studentA.token });
    assert.strictEqual(sFb.status, 200);
    assert.strictEqual(sFb.data.feedback.length, 1);

    const ftRes = await api(`/mentorship/feedback/${fbRes.data.feedback.id}/follow-through`, {
      method: 'PATCH',
      token: studentA.token,
      body: { studentAcknowledged: true, followThroughStatus: 'IN_PROGRESS' }
    });
    assert.strictEqual(ftRes.status, 200);
    assert.strictEqual(ftRes.data.feedback.follow_through_status, 'IN_PROGRESS');
    console.log('  PASS: Feedback delivered and student follow-through updated');

    // ------------------------------------------------------------------
    // TEST 6: Real-Time Chat (SSE Delivery, Persistence & Read Receipts)
    // ------------------------------------------------------------------
    console.log('\n[TEST 6] Real-Time Teacher-Student Chat & Read Status...');
    const convRes = await api('/mentorship/conversations', {
      method: 'POST',
      token: teacherA.token,
      body: { otherUserId: studentA.id }
    });
    assert.strictEqual(convRes.status, 201);
    const convId = convRes.data.conversation.id;

    // Open SSE stream as Student A and wait for real-time 'message' event
    const ssePromise = new Promise((resolve, reject) => {
      const ac = new AbortController();
      const timeout = setTimeout(() => { ac.abort(); reject(new Error('SSE message timeout')); }, 5000);
      fetch(`${baseUrl}/mentorship/stream?token=${encodeURIComponent(studentA.token)}`, { signal: ac.signal })
        .then(async (res) => {
          const reader = res.body.getReader();
          const dec = new TextDecoder();
          let buf = '';
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            if (buf.includes('event: message\n')) {
              clearTimeout(timeout);
              ac.abort();
              resolve(buf);
              break;
            }
          }
        })
        .catch((err) => {
          if (err.name !== 'AbortError') reject(err);
        });
    });

    await new Promise((r) => setTimeout(r, 200));
    const msg1 = await api(`/mentorship/conversations/${convId}/messages`, {
      method: 'POST',
      token: teacherA.token,
      body: { body: 'Hi Student A, please review your DBMS mistakes.', assignmentId }
    });
    assert.strictEqual(msg1.status, 201);

    const ssePayload = await ssePromise;
    assert(ssePayload.includes('Hi Student A, please review your DBMS mistakes.'), 'Student SSE stream must receive real-time message');

    // Student reads messages -> unread becomes 0 and read_at is set
    const sMsgs = await api(`/mentorship/conversations/${convId}/messages`, { token: studentA.token });
    assert.strictEqual(sMsgs.status, 200);
    assert(sMsgs.data.messages[0].read_at, 'Message read_at must be stamped when opened by recipient');

    // Student replies
    const msg2 = await api(`/mentorship/conversations/${convId}/messages`, {
      method: 'POST',
      token: studentA.token,
      body: { body: 'Thank you, I will revise Normalization today!' }
    });
    assert.strictEqual(msg2.status, 201);
    console.log('  PASS: Real-time SSE message delivery, persistence & read receipts verified');

    // ------------------------------------------------------------------
    // TEST 7: AI Recommendations, Learning Plan & Teacher Review/Approve
    // ------------------------------------------------------------------
    console.log('\n[TEST 7] AI Weak-Topic Analysis & Teacher Approval...');
    const aiRes = await api(`/mentorship/ai/analyze/${studentA.id}`, {
      method: 'POST',
      token: teacherA.token,
      body: {}
    });
    assert.strictEqual(aiRes.status, 200);
    assert.strictEqual(aiRes.data.hasData, true);
    assert(aiRes.data.recommendations.length > 0, 'Must generate data-backed AI recommendations');
    assert(aiRes.data.learningPlan, 'Must generate learning plan');

    const firstRec = aiRes.data.recommendations[0];
    const approveRec = await api(`/mentorship/ai/recommendations/${firstRec.id}`, {
      method: 'PATCH',
      token: teacherA.token,
      body: { status: 'APPROVED', assignNow: true, recommendedCount: 2 }
    });
    assert.strictEqual(approveRec.status, 200);
    assert.strictEqual(approveRec.data.recommendation.status, 'ASSIGNED');
    assert(approveRec.data.assignment, 'Approving with assignNow must publish official task');

    const studentAsst = await api('/mentorship/ai/student-assistant', {
      method: 'POST',
      token: studentA.token,
      body: { prompt: 'Explain 3NF simply', mode: 'EXPLAIN' }
    });
    assert.strictEqual(studentAsst.status, 200);
    assert(studentAsst.data.reply && studentAsst.data.reply.length > 10);
    console.log('  PASS: AI weak-topic analysis, teacher approval-to-task, and study assistant verified');

    // ------------------------------------------------------------------
    // TEST 8: Security, RBAC & Real Supabase RLS Policy Verification
    // ------------------------------------------------------------------
    console.log('\n[TEST 8] API Authorization & PostgreSQL Supabase RLS Enforcement...');
    // Unrelated student B cannot view Student A's assignment or chat
    const unauthAssign = await api(`/mentorship/assignments/${assignmentId}`, { token: studentB.token });
    assert.strictEqual(unauthAssign.status, 403, 'Student B must be blocked from Student A assignment');
    const unauthChat = await api(`/mentorship/conversations/${convId}/messages`, { token: studentB.token });
    assert.strictEqual(unauthChat.status, 403, 'Student B must be blocked from TeacherA-StudentA chat');

    // Unrelated teacher B cannot inspect Student A or send feedback
    const unauthMonitor = await api(`/mentorship/teacher/students/${studentA.id}`, { token: teacherB.token });
    assert.strictEqual(unauthMonitor.status, 403, 'Unconnected Teacher B must be blocked from Student A profile');
    const unauthFb = await api('/mentorship/feedback', {
      method: 'POST',
      token: teacherB.token,
      body: { studentId: studentA.id, feedbackText: 'Unauthorized' }
    });
    assert.strictEqual(unauthFb.status, 403, 'Unconnected Teacher B must be blocked from sending feedback');

    // Student cannot create teacher classes or promote self
    const stuCreateCls = await api('/mentorship/classes', {
      method: 'POST',
      token: studentA.token,
      body: { name: 'Hack Class' }
    });
    assert.strictEqual(stuCreateCls.status, 403, 'Student must not be able to create teacher classes');

    // Direct DB RLS verification as PostgreSQL `authenticated` role
    const rlsStudentA = await db.withUserContext(studentA.id, async (client) => {
      const m = await client.query('SELECT id FROM messages WHERE conversation_id = $1', [convId]);
      const qa = await client.query('SELECT id FROM question_attempts WHERE student_user_id = $1', [studentA.id]);
      return { msgs: m.rows.length, attempts: qa.rows.length };
    });
    assert.strictEqual(rlsStudentA.msgs, 2, 'RLS must allow Student A to read own conversation messages');
    assert.strictEqual(rlsStudentA.attempts, 2, 'RLS must allow Student A to read own question attempts');

    const rlsStudentB = await db.withUserContext(studentB.id, async (client) => {
      const m = await client.query('SELECT id FROM messages WHERE conversation_id = $1', [convId]);
      const qa = await client.query('SELECT id FROM question_attempts WHERE student_user_id = $1', [studentA.id]);
      const fb = await client.query('SELECT id FROM teacher_feedback WHERE student_user_id = $1', [studentA.id]);
      return { msgs: m.rows.length, attempts: qa.rows.length, fb: fb.rows.length };
    });
    assert.strictEqual(rlsStudentB.msgs, 0, 'RLS must block Student B from reading Student A chat messages');
    assert.strictEqual(rlsStudentB.attempts, 0, 'RLS must block Student B from reading Student A attempts');
    assert.strictEqual(rlsStudentB.fb, 0, 'RLS must block Student B from reading Student A feedback');

    const rlsTeacherB = await db.withUserContext(teacherB.id, async (client) => {
      const qa = await client.query('SELECT id FROM question_attempts WHERE student_user_id = $1', [studentA.id]);
      const m = await client.query('SELECT id FROM messages WHERE conversation_id = $1', [convId]);
      return { attempts: qa.rows.length, msgs: m.rows.length };
    });
    assert.strictEqual(rlsTeacherB.attempts, 0, 'RLS must block unconnected Teacher B from Student A attempts');
    assert.strictEqual(rlsTeacherB.msgs, 0, 'RLS must block unconnected Teacher B from Teacher A chat');
    console.log('  PASS: API RBAC and database-level Supabase RLS policies verified');

    // ------------------------------------------------------------------
    // TEST 9: Persistence & Notifications Check
    // ------------------------------------------------------------------
    console.log('\n[TEST 9] Persistence & Notifications...');
    const sNotifs = await api('/mentorship/notifications', { token: studentA.token });
    const tNotifs = await api('/mentorship/notifications', { token: teacherA.token });
    assert(sNotifs.data.notifications.length >= 2, 'Student notifications must persist');
    assert(tNotifs.data.notifications.length >= 2, 'Teacher notifications must persist');
    console.log('  PASS: Notifications, assignments, attempts, feedback & chat persisted across requests');

    console.log('\n================================================================');
    console.log('ALL 9 END-TO-END VERIFICATION TESTS PASSED!');
    console.log('================================================================');
  } finally {
    // Cleanup synthetic test records so DB stays clean
    for (const uid of createdUserIds) {
      await db.query('DELETE FROM users WHERE id = $1', [uid]).catch(() => {});
    }
    await db.query(`DELETE FROM batches WHERE name LIKE 'Cohort_%'`).catch(() => {});
    if (server) server.close();
  }
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\nTEST SUITE FAILED:', err);
    process.exit(1);
  });
