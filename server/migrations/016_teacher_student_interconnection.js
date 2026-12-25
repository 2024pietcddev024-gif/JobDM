import db from '../db.js';
import crypto from 'crypto';

function generateInviteCode() {
  return 'IQ-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

export async function up() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    console.log('[MIGRATION 016] Creating Teacher-Student Interconnection, Tasks, Chat, AI Mentorship, Notifications & RLS...');

    // Helper SQL function for resolving active user ID from either Supabase Auth JWT (auth.uid()) or app session setting
    await client.query(`
      CREATE OR REPLACE FUNCTION public.current_actor_id()
      RETURNS UUID
      LANGUAGE sql
      STABLE
      AS $$
        SELECT COALESCE(
          NULLIF(current_setting('app.current_user_id', true), '')::uuid,
          auth.uid()
        );
      $$;
    `);

    // 1. CLASSES (Bridges existing batches with standalone teacher invite-code classes)
    await client.query(`
      CREATE TABLE IF NOT EXISTS classes (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        teacher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
        batch_id UUID UNIQUE REFERENCES batches(id) ON DELETE SET NULL,
        name VARCHAR(255) NOT NULL,
        subject VARCHAR(255),
        description TEXT,
        academic_year VARCHAR(50),
        invite_code VARCHAR(32) UNIQUE NOT NULL,
        invite_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_user_id);
      CREATE INDEX IF NOT EXISTS idx_classes_invite_code ON classes(invite_code);
    `);

    // 2. CLASS MEMBERS (Student-Class enrollment with approval status)
    await client.query(`
      CREATE TABLE IF NOT EXISTS class_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        class_id UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED')),
        joined_via VARCHAR(30) NOT NULL DEFAULT 'INVITE_CODE' CHECK (joined_via IN ('INVITE_CODE', 'INVITE_LINK', 'REQUEST', 'TEACHER_ADDED', 'BATCH_SYNC')),
        request_note TEXT,
        requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        responded_at TIMESTAMPTZ,
        responded_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_class_member UNIQUE (class_id, student_user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_class_members_student ON class_members(student_user_id, status);
      CREATE INDEX IF NOT EXISTS idx_class_members_class ON class_members(class_id, status);
    `);

    // 3. TEACHER-STUDENT CONNECTIONS (Canonical mentorship relationship)
    await client.query(`
      CREATE TABLE IF NOT EXISTS teacher_student_connections (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        teacher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED')),
        initiated_by VARCHAR(20) NOT NULL DEFAULT 'STUDENT' CHECK (initiated_by IN ('STUDENT', 'TEACHER')),
        request_message TEXT,
        responded_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_teacher_student UNIQUE (teacher_user_id, student_user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_tsc_teacher ON teacher_student_connections(teacher_user_id, status);
      CREATE INDEX IF NOT EXISTS idx_tsc_student ON teacher_student_connections(student_user_id, status);
    `);

    // 4. ASSIGNMENTS (Daily tasks and multi-question assignments)
    await client.query(`
      CREATE TABLE IF NOT EXISTS assignments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        teacher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        instructions TEXT,
        reference_material TEXT,
        topic VARCHAR(120) NOT NULL,
        subtopics JSONB NOT NULL DEFAULT '[]'::jsonb,
        difficulty VARCHAR(30) NOT NULL DEFAULT 'Medium' CHECK (difficulty IN ('Easy', 'Medium', 'Hard', 'Mixed')),
        question_type VARCHAR(30) NOT NULL DEFAULT 'MCQ' CHECK (question_type IN ('MCQ', 'CODING', 'CONCEPTUAL', 'MIXED')),
        task_kind VARCHAR(30) NOT NULL DEFAULT 'DAILY_TASK' CHECK (task_kind IN ('DAILY_TASK', 'ASSIGNMENT')),
        question_count INTEGER NOT NULL DEFAULT 5 CHECK (question_count > 0 AND question_count <= 50),
        start_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        due_date TIMESTAMPTZ NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT', 'PUBLISHED', 'CLOSED')),
        source_recommendation_id UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_assignments_teacher ON assignments(teacher_user_id, status, due_date);
      CREATE INDEX IF NOT EXISTS idx_assignments_class ON assignments(class_id);
    `);

    // 5. ASSIGNMENT QUESTIONS
    await client.query(`
      CREATE TABLE IF NOT EXISTS assignment_questions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        order_index INTEGER NOT NULL DEFAULT 1,
        question_type VARCHAR(30) NOT NULL DEFAULT 'MCQ' CHECK (question_type IN ('MCQ', 'CODING', 'CONCEPTUAL')),
        topic VARCHAR(120) NOT NULL,
        subtopic VARCHAR(120),
        difficulty VARCHAR(30) NOT NULL DEFAULT 'Medium',
        aptitude_question_id UUID REFERENCES aptitude_questions(id) ON DELETE SET NULL,
        coding_problem_id VARCHAR(255) REFERENCES coding_problems(id) ON DELETE SET NULL,
        question_text TEXT NOT NULL,
        options JSONB,
        correct_answer TEXT,
        explanation TEXT,
        starter_code JSONB,
        test_cases JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_assignment_questions_assignment ON assignment_questions(assignment_id, order_index);
    `);

    // 6. ASSIGNMENT STUDENTS (Per-student task allocation & live computed metrics)
    await client.query(`
      CREATE TABLE IF NOT EXISTS assignment_students (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        teacher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'NOT_STARTED' CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE')),
        assigned_questions_count INTEGER NOT NULL DEFAULT 0,
        attempted_count INTEGER NOT NULL DEFAULT 0,
        completed_count INTEGER NOT NULL DEFAULT 0,
        correct_count INTEGER NOT NULL DEFAULT 0,
        incorrect_count INTEGER NOT NULL DEFAULT 0,
        partial_count INTEGER NOT NULL DEFAULT 0,
        accuracy_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
        time_spent_seconds INTEGER NOT NULL DEFAULT 0,
        started_at TIMESTAMPTZ,
        submitted_at TIMESTAMPTZ,
        due_date TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_assignment_student UNIQUE (assignment_id, student_user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_assignment_students_student ON assignment_students(student_user_id, status);
      CREATE INDEX IF NOT EXISTS idx_assignment_students_teacher ON assignment_students(teacher_user_id, status);
    `);

    // 7. QUESTION ATTEMPTS (Granular per-question recorded attempts & answers)
    await client.query(`
      CREATE TABLE IF NOT EXISTS question_attempts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        assignment_student_id UUID NOT NULL REFERENCES assignment_students(id) ON DELETE CASCADE,
        assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        assignment_question_id UUID NOT NULL REFERENCES assignment_questions(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        topic VARCHAR(120) NOT NULL,
        difficulty VARCHAR(30) NOT NULL DEFAULT 'Medium',
        question_type VARCHAR(30) NOT NULL DEFAULT 'MCQ',
        submitted_answer TEXT,
        submitted_code TEXT,
        language VARCHAR(50),
        evaluation_status VARCHAR(20) NOT NULL CHECK (evaluation_status IN ('CORRECT', 'INCORRECT', 'PARTIAL')),
        score_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
        ai_feedback TEXT,
        time_spent_seconds INTEGER NOT NULL DEFAULT 0,
        attempt_number INTEGER NOT NULL DEFAULT 1,
        attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_question_attempts_student ON question_attempts(student_user_id, attempted_at DESC);
      CREATE INDEX IF NOT EXISTS idx_question_attempts_as ON question_attempts(assignment_student_id, assignment_question_id);
      CREATE INDEX IF NOT EXISTS idx_question_attempts_topic ON question_attempts(student_user_id, topic);
    `);

    // 8. TASK SUBMISSIONS (Official completion receipt)
    await client.query(`
      CREATE TABLE IF NOT EXISTS task_submissions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        assignment_student_id UUID UNIQUE NOT NULL REFERENCES assignment_students(id) ON DELETE CASCADE,
        assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        questions_assigned INTEGER NOT NULL,
        questions_attempted INTEGER NOT NULL,
        questions_completed INTEGER NOT NULL,
        correct_answers INTEGER NOT NULL,
        incorrect_answers INTEGER NOT NULL,
        partial_answers INTEGER NOT NULL DEFAULT 0,
        accuracy_percent NUMERIC(5,2) NOT NULL,
        total_time_spent_seconds INTEGER NOT NULL DEFAULT 0,
        topics_practiced JSONB NOT NULL DEFAULT '[]'::jsonb,
        difficulty VARCHAR(30) NOT NULL,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_task_submissions_student ON task_submissions(student_user_id, submitted_at DESC);
    `);

    // 9. TEACHER FEEDBACK
    await client.query(`
      CREATE TABLE IF NOT EXISTS teacher_feedback (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        teacher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL,
        task_submission_id UUID REFERENCES task_submissions(id) ON DELETE SET NULL,
        feedback_text TEXT NOT NULL,
        weak_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
        recommended_materials JSONB NOT NULL DEFAULT '[]'::jsonb,
        suggested_practice JSONB NOT NULL DEFAULT '[]'::jsonb,
        improvement_goals TEXT,
        student_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
        follow_through_status VARCHAR(30) NOT NULL DEFAULT 'PENDING' CHECK (follow_through_status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_teacher_feedback_student ON teacher_feedback(student_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_teacher_feedback_teacher ON teacher_feedback(teacher_user_id, created_at DESC);
    `);

    // 10. AI RECOMMENDATIONS
    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_recommendations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        teacher_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        topic VARCHAR(120) NOT NULL,
        subtopics JSONB NOT NULL DEFAULT '[]'::jsonb,
        recommended_count INTEGER NOT NULL DEFAULT 5,
        difficulty VARCHAR(30) NOT NULL DEFAULT 'Medium',
        reason TEXT NOT NULL,
        evidence_metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW', 'APPROVED', 'EDITED', 'REJECTED', 'ASSIGNED')),
        assigned_assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL,
        reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_ai_rec_student ON ai_recommendations(student_user_id, status);
    `);

    // 11. LEARNING PLANS
    await client.query(`
      CREATE TABLE IF NOT EXISTS learning_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        teacher_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        plan_type VARCHAR(20) NOT NULL DEFAULT 'WEEKLY' CHECK (plan_type IN ('DAILY', 'WEEKLY')),
        title VARCHAR(255) NOT NULL,
        weak_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
        steps JSONB NOT NULL DEFAULT '[]'::jsonb,
        status VARCHAR(30) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'ACTIVE', 'COMPLETED', 'REJECTED')),
        approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
        approved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_learning_plans_student ON learning_plans(student_user_id, created_at DESC);
    `);

    // 12. CONVERSATIONS, PARTICIPANTS & MESSAGES (1-to-1 Teacher-Student Chat)
    await client.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        teacher_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
        last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_message_preview TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_conversation_pair UNIQUE (teacher_user_id, student_user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_conversations_teacher ON conversations(teacher_user_id, last_message_at DESC);
      CREATE INDEX IF NOT EXISTS idx_conversations_student ON conversations(student_user_id, last_message_at DESC);

      CREATE TABLE IF NOT EXISTS conversation_participants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role VARCHAR(20) NOT NULL CHECK (role IN ('TEACHER', 'STUDENT')),
        last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_conv_participant UNIQUE (conversation_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_conv_part_user ON conversation_participants(user_id);

      CREATE TABLE IF NOT EXISTS messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sender_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        assignment_id UUID REFERENCES assignments(id) ON DELETE SET NULL,
        read_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);
    `);

    // 13. NOTIFICATIONS
    await client.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type VARCHAR(60) NOT NULL,
        title VARCHAR(255) NOT NULL,
        body TEXT NOT NULL,
        entity_type VARCHAR(60),
        entity_id VARCHAR(120),
        dedupe_key VARCHAR(255),
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        read_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read, created_at DESC);
    `);

    // 14. BACKFILL existing batches + batch_tutors + student_enrollments into classes, class_members & teacher_student_connections
    const existingBatchesRes = await client.query(`
      SELECT b.id as batch_id, b.college_id, b.name, b.academic_year, b.status,
             bt.tutor_user_id, bt.subject
      FROM batches b
      JOIN batch_tutors bt ON b.id = bt.batch_id
    `);

    for (const row of existingBatchesRes.rows) {
      const code = generateInviteCode();
      const classRes = await client.query(`
        INSERT INTO classes (teacher_user_id, college_id, batch_id, name, subject, academic_year, invite_code, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (batch_id) DO UPDATE SET updated_at = NOW()
        RETURNING id
      `, [
        row.tutor_user_id,
        row.college_id,
        row.batch_id,
        row.name,
        row.subject || 'General Placement Prep',
        row.academic_year || '2026-2027',
        code,
        row.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE'
      ]);
      const classId = classRes.rows[0].id;

      const enrolledRes = await client.query(`
        SELECT student_user_id, status FROM student_enrollments WHERE batch_id = $1
      `, [row.batch_id]);

      for (const stu of enrolledRes.rows) {
        const mappedStatus = stu.status === 'ACTIVE' ? 'APPROVED' : 'REMOVED';
        await client.query(`
          INSERT INTO class_members (class_id, student_user_id, status, joined_via, responded_at, responded_by)
          VALUES ($1, $2, $3, 'BATCH_SYNC', NOW(), $4)
          ON CONFLICT (class_id, student_user_id) DO NOTHING
        `, [classId, stu.student_user_id, mappedStatus, row.tutor_user_id]);

        await client.query(`
          INSERT INTO teacher_student_connections (teacher_user_id, student_user_id, class_id, status, initiated_by, responded_at)
          VALUES ($1, $2, $3, $4, 'TEACHER', NOW())
          ON CONFLICT (teacher_user_id, student_user_id) DO NOTHING
        `, [row.tutor_user_id, stu.student_user_id, classId, mappedStatus]);
      }
    }

    // 15. GRANT permissions to authenticated role & ENABLE ROW LEVEL SECURITY + REAL POLICIES
    const rlsTables = [
      'classes',
      'class_members',
      'teacher_student_connections',
      'assignments',
      'assignment_questions',
      'assignment_students',
      'question_attempts',
      'task_submissions',
      'teacher_feedback',
      'ai_recommendations',
      'learning_plans',
      'conversations',
      'conversation_participants',
      'messages',
      'notifications'
    ];

    await client.query(`GRANT USAGE ON SCHEMA public TO authenticated`);
    for (const tbl of rlsTables) {
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${tbl} TO authenticated`);
      await client.query(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`);
    }

    // Helper: drop & recreate policies idempotently
    const policies = [
      // CLASSES: Teacher manages own classes; approved/pending student members can read; anyone authenticated can lookup active invite_code via RPC/select
      `DROP POLICY IF EXISTS classes_teacher_all ON classes`,
      `CREATE POLICY classes_teacher_all ON classes FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id())
       WITH CHECK (teacher_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS classes_member_select ON classes`,
      `CREATE POLICY classes_member_select ON classes FOR SELECT TO authenticated
       USING (EXISTS (SELECT 1 FROM class_members cm WHERE cm.class_id = classes.id AND cm.student_user_id = public.current_actor_id() AND cm.status IN ('PENDING','APPROVED')))`,

      // CLASS MEMBERS: Student reads/requests own membership; Teacher of the class manages members
      `DROP POLICY IF EXISTS class_members_student_select ON class_members`,
      `CREATE POLICY class_members_student_select ON class_members FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS class_members_student_insert ON class_members`,
      `CREATE POLICY class_members_student_insert ON class_members FOR INSERT TO authenticated
       WITH CHECK (student_user_id = public.current_actor_id() AND status = 'PENDING')`,
      `DROP POLICY IF EXISTS class_members_teacher_all ON class_members`,
      `CREATE POLICY class_members_teacher_all ON class_members FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM classes c WHERE c.id = class_members.class_id AND c.teacher_user_id = public.current_actor_id()))
       WITH CHECK (EXISTS (SELECT 1 FROM classes c WHERE c.id = class_members.class_id AND c.teacher_user_id = public.current_actor_id()))`,

      // TEACHER STUDENT CONNECTIONS: Student reads/requests own; Teacher manages own
      `DROP POLICY IF EXISTS tsc_student_select ON teacher_student_connections`,
      `CREATE POLICY tsc_student_select ON teacher_student_connections FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS tsc_student_insert ON teacher_student_connections`,
      `CREATE POLICY tsc_student_insert ON teacher_student_connections FOR INSERT TO authenticated
       WITH CHECK (student_user_id = public.current_actor_id() AND status = 'PENDING')`,
      `DROP POLICY IF EXISTS tsc_teacher_all ON teacher_student_connections`,
      `CREATE POLICY tsc_teacher_all ON teacher_student_connections FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id())
       WITH CHECK (teacher_user_id = public.current_actor_id())`,

      // ASSIGNMENTS: Teacher owns assignments; Assigned students can read published assignments
      `DROP POLICY IF EXISTS assignments_teacher_all ON assignments`,
      `CREATE POLICY assignments_teacher_all ON assignments FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id())
       WITH CHECK (teacher_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS assignments_student_select ON assignments`,
      `CREATE POLICY assignments_student_select ON assignments FOR SELECT TO authenticated
       USING (status IN ('PUBLISHED','CLOSED') AND EXISTS (SELECT 1 FROM assignment_students ast WHERE ast.assignment_id = assignments.id AND ast.student_user_id = public.current_actor_id()))`,

      // ASSIGNMENT QUESTIONS: Teacher of assignment manages; Assigned student reads
      `DROP POLICY IF EXISTS aq_teacher_all ON assignment_questions`,
      `CREATE POLICY aq_teacher_all ON assignment_questions FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM assignments a WHERE a.id = assignment_questions.assignment_id AND a.teacher_user_id = public.current_actor_id()))
       WITH CHECK (EXISTS (SELECT 1 FROM assignments a WHERE a.id = assignment_questions.assignment_id AND a.teacher_user_id = public.current_actor_id()))`,
      `DROP POLICY IF EXISTS aq_student_select ON assignment_questions`,
      `CREATE POLICY aq_student_select ON assignment_questions FOR SELECT TO authenticated
       USING (EXISTS (SELECT 1 FROM assignment_students ast WHERE ast.assignment_id = assignment_questions.assignment_id AND ast.student_user_id = public.current_actor_id()))`,

      // ASSIGNMENT STUDENTS: Teacher manages; Student reads own (cannot unilaterally mark completed without submission condition)
      `DROP POLICY IF EXISTS as_teacher_all ON assignment_students`,
      `CREATE POLICY as_teacher_all ON assignment_students FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id())
       WITH CHECK (teacher_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS as_student_select ON assignment_students`,
      `CREATE POLICY as_student_select ON assignment_students FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,

      // QUESTION ATTEMPTS: Student inserts/reads own; Approved teacher reads connected student's attempts
      `DROP POLICY IF EXISTS qa_student_select_insert ON question_attempts`,
      `CREATE POLICY qa_student_select ON question_attempts FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS qa_student_insert ON question_attempts`,
      `CREATE POLICY qa_student_insert ON question_attempts FOR INSERT TO authenticated
       WITH CHECK (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS qa_teacher_select ON question_attempts`,
      `CREATE POLICY qa_teacher_select ON question_attempts FOR SELECT TO authenticated
       USING (EXISTS (SELECT 1 FROM assignments a WHERE a.id = question_attempts.assignment_id AND a.teacher_user_id = public.current_actor_id())
              OR EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = question_attempts.student_user_id AND tsc.status = 'APPROVED'))`,

      // TASK SUBMISSIONS: Student reads/inserts own (only when attempted_count >= assigned_questions_count); Teacher reads own students
      `DROP POLICY IF EXISTS ts_student_select ON task_submissions`,
      `CREATE POLICY ts_student_select ON task_submissions FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS ts_student_insert ON task_submissions`,
      `CREATE POLICY ts_student_insert ON task_submissions FOR INSERT TO authenticated
       WITH CHECK (student_user_id = public.current_actor_id() AND questions_attempted >= questions_assigned AND questions_assigned > 0)`,
      `DROP POLICY IF EXISTS ts_teacher_select ON task_submissions`,
      `CREATE POLICY ts_teacher_select ON task_submissions FOR SELECT TO authenticated
       USING (EXISTS (SELECT 1 FROM assignments a WHERE a.id = task_submissions.assignment_id AND a.teacher_user_id = public.current_actor_id()))`,

      // TEACHER FEEDBACK: Teacher creates/updates own; Student only reads own (cannot edit official feedback text)
      `DROP POLICY IF EXISTS tf_teacher_all ON teacher_feedback`,
      `CREATE POLICY tf_teacher_all ON teacher_feedback FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id())
       WITH CHECK (teacher_user_id = public.current_actor_id() AND EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = teacher_feedback.student_user_id AND tsc.status = 'APPROVED'))`,
      `DROP POLICY IF EXISTS tf_student_select ON teacher_feedback`,
      `CREATE POLICY tf_student_select ON teacher_feedback FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,

      // AI RECOMMENDATIONS: Student reads own; Connected teacher reads/reviews
      `DROP POLICY IF EXISTS airec_student_select ON ai_recommendations`,
      `CREATE POLICY airec_student_select ON ai_recommendations FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS airec_teacher_all ON ai_recommendations`,
      `CREATE POLICY airec_teacher_all ON ai_recommendations FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id() OR EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = ai_recommendations.student_user_id AND tsc.status = 'APPROVED'))
       WITH CHECK (teacher_user_id = public.current_actor_id() OR EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = ai_recommendations.student_user_id AND tsc.status = 'APPROVED'))`,

      // LEARNING PLANS: Student reads own (or creates personal plan); Connected teacher manages
      `DROP POLICY IF EXISTS lp_student_select ON learning_plans`,
      `CREATE POLICY lp_student_select ON learning_plans FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS lp_teacher_all ON learning_plans`,
      `CREATE POLICY lp_teacher_all ON learning_plans FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id() OR EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = learning_plans.student_user_id AND tsc.status = 'APPROVED'))
       WITH CHECK (teacher_user_id = public.current_actor_id() OR EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = learning_plans.student_user_id AND tsc.status = 'APPROVED'))`,

      // CONVERSATIONS, PARTICIPANTS & MESSAGES: Strict participant-only access
      `DROP POLICY IF EXISTS conv_participant_all ON conversations`,
      `CREATE POLICY conv_participant_all ON conversations FOR ALL TO authenticated
       USING (teacher_user_id = public.current_actor_id() OR student_user_id = public.current_actor_id())
       WITH CHECK (teacher_user_id = public.current_actor_id() OR student_user_id = public.current_actor_id())`,

      `DROP POLICY IF EXISTS cp_participant_all ON conversation_participants`,
      `CREATE POLICY cp_participant_all ON conversation_participants FOR ALL TO authenticated
       USING (user_id = public.current_actor_id() OR EXISTS (SELECT 1 FROM conversations c WHERE c.id = conversation_participants.conversation_id AND (c.teacher_user_id = public.current_actor_id() OR c.student_user_id = public.current_actor_id())))
       WITH CHECK (user_id = public.current_actor_id() OR EXISTS (SELECT 1 FROM conversations c WHERE c.id = conversation_participants.conversation_id AND (c.teacher_user_id = public.current_actor_id() OR c.student_user_id = public.current_actor_id())))`,

      `DROP POLICY IF EXISTS msg_participant_select ON messages`,
      `CREATE POLICY msg_participant_select ON messages FOR SELECT TO authenticated
       USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND (c.teacher_user_id = public.current_actor_id() OR c.student_user_id = public.current_actor_id())))`,
      `DROP POLICY IF EXISTS msg_participant_insert ON messages`,
      `CREATE POLICY msg_participant_insert ON messages FOR INSERT TO authenticated
       WITH CHECK (sender_user_id = public.current_actor_id() AND EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND (c.teacher_user_id = public.current_actor_id() OR c.student_user_id = public.current_actor_id())))`,
      `DROP POLICY IF EXISTS msg_participant_update ON messages`,
      `CREATE POLICY msg_participant_update ON messages FOR UPDATE TO authenticated
       USING (EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND (c.teacher_user_id = public.current_actor_id() OR c.student_user_id = public.current_actor_id())))`,

      // NOTIFICATIONS: User only reads/updates own notifications
      `DROP POLICY IF EXISTS notif_owner_select ON notifications`,
      `CREATE POLICY notif_owner_select ON notifications FOR SELECT TO authenticated
       USING (user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS notif_owner_update ON notifications`,
      `CREATE POLICY notif_owner_update ON notifications FOR UPDATE TO authenticated
       USING (user_id = public.current_actor_id())`
    ];

    for (const sql of policies) {
      await client.query(sql);
    }

    // Add key tables to Supabase Realtime publication if present
    await client.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE messages; EXCEPTION WHEN duplicate_object THEN NULL; END;
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE notifications; EXCEPTION WHEN duplicate_object THEN NULL; END;
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE conversations; EXCEPTION WHEN duplicate_object THEN NULL; END;
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE teacher_feedback; EXCEPTION WHEN duplicate_object THEN NULL; END;
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE assignment_students; EXCEPTION WHEN duplicate_object THEN NULL; END;
        END IF;
      END $$;
    `);

    await client.query('COMMIT');
    console.log('[MIGRATION 016] Successfully created mentorship tables, backfilled batches, and enabled RLS policies.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[MIGRATION 016] Failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.endsWith('016_teacher_student_interconnection.js')) {
  up().then(() => process.exit(0)).catch(() => process.exit(1));
}
