import db from '../db.js';

const ROLE_SKILL_PROFILES = [
  {
    role_name: 'Software Developer',
    domain: 'fullstack',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'Programming Fundamentals', category: 'coding', minScore: 60, weight: 20 },
      { skill: 'OOPS', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'DBMS', category: 'aptitude', minScore: 55, weight: 15 },
      { skill: 'Aptitude & Reasoning', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 15 }
    ]
  },
  {
    role_name: 'Frontend Developer',
    domain: 'frontend',
    required_skills: [
      { skill: 'JavaScript / Web Fundamentals', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'Arrays & Strings', category: 'coding', minScore: 60, weight: 15 },
      { skill: 'Frontend Frameworks (React)', category: 'resume', minScore: 60, weight: 20 },
      { skill: 'UI/UX & Problem Solving', category: 'interview', minScore: 60, weight: 15 },
      { skill: 'Logical Reasoning', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 15 }
    ]
  },
  {
    role_name: 'Backend Developer',
    domain: 'backend',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 65, weight: 20 },
      { skill: 'OOPS', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'DBMS', category: 'aptitude', minScore: 65, weight: 20 },
      { skill: 'Operating Systems', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Computer Networks', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'REST APIs & System Design', category: 'interview', minScore: 60, weight: 25 }
    ]
  },
  {
    role_name: 'Full Stack Developer',
    domain: 'fullstack',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 60, weight: 20 },
      { skill: 'DBMS', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'OOPS', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'Frontend & Backend Skills', category: 'resume', minScore: 60, weight: 20 },
      { skill: 'Computer Networks', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 20 }
    ]
  },
  {
    role_name: 'Data Analyst',
    domain: 'data_science',
    required_skills: [
      { skill: 'DBMS', category: 'aptitude', minScore: 65, weight: 25 },
      { skill: 'Quantitative Aptitude', category: 'aptitude', minScore: 65, weight: 20 },
      { skill: 'Logical Reasoning', category: 'aptitude', minScore: 60, weight: 20 },
      { skill: 'Python / Basic Coding', category: 'coding', minScore: 55, weight: 15 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 20 }
    ]
  },
  {
    role_name: 'Data Scientist',
    domain: 'data_science',
    required_skills: [
      { skill: 'Quantitative Aptitude', category: 'aptitude', minScore: 70, weight: 20 },
      { skill: 'Logical Reasoning', category: 'aptitude', minScore: 65, weight: 15 },
      { skill: 'DBMS', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'Python / Algorithms', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 25 }
    ]
  },
  {
    role_name: 'AI/ML Engineer',
    domain: 'data_science',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'Quantitative Aptitude', category: 'aptitude', minScore: 65, weight: 20 },
      { skill: 'Python / ML Fundamentals', category: 'resume', minScore: 60, weight: 20 },
      { skill: 'Logical Reasoning', category: 'aptitude', minScore: 60, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 25 }
    ]
  },
  {
    role_name: 'Java Developer',
    domain: 'backend',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'OOPS', category: 'aptitude', minScore: 70, weight: 25 },
      { skill: 'DBMS', category: 'aptitude', minScore: 60, weight: 20 },
      { skill: 'Operating Systems', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 20 }
    ]
  },
  {
    role_name: 'Python Developer',
    domain: 'backend',
    required_skills: [
      { skill: 'Data Structures & Algorithms', category: 'coding', minScore: 65, weight: 25 },
      { skill: 'OOPS', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'DBMS', category: 'aptitude', minScore: 60, weight: 20 },
      { skill: 'Basic Coding', category: 'coding', minScore: 60, weight: 15 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 25 }
    ]
  },
  {
    role_name: 'Cloud Engineer',
    domain: 'devops',
    required_skills: [
      { skill: 'Operating Systems', category: 'aptitude', minScore: 65, weight: 25 },
      { skill: 'Computer Networks', category: 'aptitude', minScore: 65, weight: 25 },
      { skill: 'Basic Coding', category: 'coding', minScore: 55, weight: 15 },
      { skill: 'DBMS', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 25 }
    ]
  },
  {
    role_name: 'DevOps Engineer',
    domain: 'devops',
    required_skills: [
      { skill: 'Operating Systems', category: 'aptitude', minScore: 65, weight: 25 },
      { skill: 'Computer Networks', category: 'aptitude', minScore: 65, weight: 25 },
      { skill: 'Basic Coding', category: 'coding', minScore: 55, weight: 15 },
      { skill: 'Logical Reasoning', category: 'aptitude', minScore: 55, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 25 }
    ]
  },
  {
    role_name: 'Cybersecurity Analyst',
    domain: 'devops',
    required_skills: [
      { skill: 'Computer Networks', category: 'aptitude', minScore: 70, weight: 30 },
      { skill: 'Operating Systems', category: 'aptitude', minScore: 65, weight: 25 },
      { skill: 'Logical Reasoning', category: 'aptitude', minScore: 60, weight: 15 },
      { skill: 'Basic Coding', category: 'coding', minScore: 50, weight: 10 },
      { skill: 'Technical Communication', category: 'interview', minScore: 60, weight: 20 }
    ]
  }
];

export async function up() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    console.log('[MIGRATION 017] Creating Placement Readiness & Skill Gap Management schema...');

    // 1. Configurable readiness scoring weights & thresholds per college
    await client.query(`
      CREATE TABLE IF NOT EXISTS readiness_scoring_configs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        college_id UUID UNIQUE NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
        weight_interview NUMERIC(5,2) NOT NULL DEFAULT 30.00,
        weight_coding NUMERIC(5,2) NOT NULL DEFAULT 25.00,
        weight_aptitude NUMERIC(5,2) NOT NULL DEFAULT 25.00,
        weight_communication NUMERIC(5,2) NOT NULL DEFAULT 20.00,
        min_dimensions_required INTEGER NOT NULL DEFAULT 2 CHECK (min_dimensions_required BETWEEN 1 AND 4),
        threshold_ready NUMERIC(5,2) NOT NULL DEFAULT 75.00,
        threshold_nearly_ready NUMERIC(5,2) NOT NULL DEFAULT 55.00,
        updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    // 2. Industry role skill requirement profiles (reference catalog, NOT fake student data)
    await client.query(`
      CREATE TABLE IF NOT EXISTS role_skill_profiles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        role_name VARCHAR(120) UNIQUE NOT NULL,
        domain VARCHAR(80) NOT NULL,
        required_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (const profile of ROLE_SKILL_PROFILES) {
      await client.query(
        `INSERT INTO role_skill_profiles (role_name, domain, required_skills)
         VALUES ($1, $2, $3)
         ON CONFLICT (role_name) DO UPDATE SET
           domain = EXCLUDED.domain,
           required_skills = EXCLUDED.required_skills,
           updated_at = NOW()`,
        [profile.role_name, profile.domain, JSON.stringify(profile.required_skills)]
      );
    }

    // 3. Readiness history snapshots (tracks real calculated readiness over time)
    await client.query(`
      CREATE TABLE IF NOT EXISTS readiness_snapshots (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
        overall_score NUMERIC(5,2),
        classification VARCHAR(30) NOT NULL CHECK (classification IN ('PLACEMENT_READY', 'NEARLY_READY', 'NEEDS_IMPROVEMENT', 'ASSESSMENT_PENDING')),
        coverage_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
        dimensions_assessed INTEGER NOT NULL DEFAULT 0,
        dimension_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
        weak_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
        strong_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
        target_role VARCHAR(120),
        evidence_summary TEXT,
        calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_readiness_snapshots_student ON readiness_snapshots(student_user_id, calculated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_readiness_snapshots_college ON readiness_snapshots(college_id, calculated_at DESC);
    `);

    // 4. Training programs & participation
    await client.query(`
      CREATE TABLE IF NOT EXISTS training_programs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
        created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        trainer_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
        batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
        title VARCHAR(255) NOT NULL,
        description TEXT,
        target_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
        learning_objectives TEXT,
        start_date DATE,
        end_date DATE,
        status VARCHAR(30) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_training_programs_college ON training_programs(college_id, status);

      CREATE TABLE IF NOT EXISTS training_participants (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        training_program_id UUID NOT NULL REFERENCES training_programs(id) ON DELETE CASCADE,
        student_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(30) NOT NULL DEFAULT 'ENROLLED' CHECK (status IN ('ENROLLED', 'IN_PROGRESS', 'COMPLETED', 'DROPPED')),
        progress_notes TEXT,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_training_participant UNIQUE (training_program_id, student_user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_training_participants_student ON training_participants(student_user_id, status);
    `);

    // 5. Enable RLS & Grants
    const tables = [
      'readiness_scoring_configs',
      'role_skill_profiles',
      'readiness_snapshots',
      'training_programs',
      'training_participants'
    ];

    await client.query(`GRANT USAGE ON SCHEMA public TO authenticated`);
    for (const t of tables) {
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${t} TO authenticated`);
      await client.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
    }

    const policies = [
      // role_skill_profiles: read-only catalog for all authenticated users
      `DROP POLICY IF EXISTS rsp_read_all ON role_skill_profiles`,
      `CREATE POLICY rsp_read_all ON role_skill_profiles FOR SELECT TO authenticated USING (true)`,

      // readiness_scoring_configs: college admin manages own college
      `DROP POLICY IF EXISTS rsc_admin_all ON readiness_scoring_configs`,
      `CREATE POLICY rsc_admin_all ON readiness_scoring_configs FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = readiness_scoring_configs.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))
       WITH CHECK (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = readiness_scoring_configs.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))`,

      // readiness_snapshots: student reads own; teacher reads connected; college admin reads own college
      `DROP POLICY IF EXISTS rs_student_select ON readiness_snapshots`,
      `CREATE POLICY rs_student_select ON readiness_snapshots FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS rs_teacher_select ON readiness_snapshots`,
      `CREATE POLICY rs_teacher_select ON readiness_snapshots FOR SELECT TO authenticated
       USING (EXISTS (SELECT 1 FROM teacher_student_connections tsc WHERE tsc.teacher_user_id = public.current_actor_id() AND tsc.student_user_id = readiness_snapshots.student_user_id AND tsc.status = 'APPROVED'))`,
      `DROP POLICY IF EXISTS rs_admin_all ON readiness_snapshots`,
      `CREATE POLICY rs_admin_all ON readiness_snapshots FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = readiness_snapshots.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))
       WITH CHECK (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = readiness_snapshots.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))`,

      // training_programs: college admin manages own college; trainer reads assigned
      `DROP POLICY IF EXISTS tp_admin_all ON training_programs`,
      `CREATE POLICY tp_admin_all ON training_programs FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = training_programs.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))
       WITH CHECK (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = training_programs.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))`,
      `DROP POLICY IF EXISTS tp_trainer_select ON training_programs`,
      `CREATE POLICY tp_trainer_select ON training_programs FOR SELECT TO authenticated
       USING (trainer_user_id = public.current_actor_id())`,

      // training_participants: student reads own; admin manages college programs
      `DROP POLICY IF EXISTS tpart_student_select ON training_participants`,
      `CREATE POLICY tpart_student_select ON training_participants FOR SELECT TO authenticated
       USING (student_user_id = public.current_actor_id())`,
      `DROP POLICY IF EXISTS tpart_admin_all ON training_participants`,
      `CREATE POLICY tpart_admin_all ON training_participants FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM training_programs tp JOIN campus_users cu ON cu.college_id = tp.college_id WHERE tp.id = training_participants.training_program_id AND cu.user_id = public.current_actor_id() AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))
       WITH CHECK (EXISTS (SELECT 1 FROM training_programs tp JOIN campus_users cu ON cu.college_id = tp.college_id WHERE tp.id = training_participants.training_program_id AND cu.user_id = public.current_actor_id() AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))`
    ];

    for (const sql of policies) {
      await client.query(sql);
    }

    await client.query('COMMIT');
    console.log('[MIGRATION 017] Placement Readiness schema & RLS policies applied successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[MIGRATION 017] Failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.endsWith('017_placement_readiness.js')) {
  up().then(() => process.exit(0)).catch(() => process.exit(1));
}
