import db from '../db.js';

export async function up() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    console.log('[MIGRATION 015] Upgrading College Management & Placement Administration schema...');

    // 1. Department heads
    await client.query(`
      ALTER TABLE departments
      ADD COLUMN IF NOT EXISTS head_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS head_name VARCHAR(255);
    `);

    // 2. Batch sections
    await client.query(`
      ALTER TABLE batches
      ADD COLUMN IF NOT EXISTS section VARCHAR(50) DEFAULT 'A';
    `);

    // 3. Batch tutors subjects
    await client.query(`
      ALTER TABLE batch_tutors
      ADD COLUMN IF NOT EXISTS subject VARCHAR(255);
    `);

    // 4. Student enrollments section & roll number
    await client.query(`
      ALTER TABLE student_enrollments
      ADD COLUMN IF NOT EXISTS section VARCHAR(50) DEFAULT 'A',
      ADD COLUMN IF NOT EXISTS roll_number VARCHAR(100);
    `);

    // 5. College profile settings & institutional security
    await client.query(`
      ALTER TABLE colleges
      ADD COLUMN IF NOT EXISTS address TEXT,
      ADD COLUMN IF NOT EXISTS website VARCHAR(255),
      ADD COLUMN IF NOT EXISTS data_retention_days INTEGER DEFAULT 365,
      ADD COLUMN IF NOT EXISTS allow_student_self_registration BOOLEAN DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS require_email_verification BOOLEAN DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS rbac_settings JSONB DEFAULT '{"allow_faculty_job_posting": false, "student_view_all_batches": false, "strict_domain_validation": true}'::jsonb;
    `);

    // 6. Notices and Announcements Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS college_notices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
        author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        category VARCHAR(50) DEFAULT 'GENERAL',
        target_type VARCHAR(50) DEFAULT 'ALL',
        target_department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
        target_batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
        priority VARCHAR(20) DEFAULT 'NORMAL',
        expires_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_college_notices_college 
      ON college_notices(college_id, created_at DESC);
    `);

    // 7. Audit Logs Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
        actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action VARCHAR(100) NOT NULL,
        target_entity VARCHAR(50),
        target_id VARCHAR(100),
        details JSONB DEFAULT '{}'::jsonb,
        ip_address VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_audit_logs_college 
      ON audit_logs(college_id, created_at DESC);
    `);

    // 8. Performance Indexes
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_hr_jobs_college 
      ON hr_jobs(college_id);

      CREATE INDEX IF NOT EXISTS idx_campus_users_college_role 
      ON campus_users(college_id, system_role);

      CREATE INDEX IF NOT EXISTS idx_student_enrollments_batch 
      ON student_enrollments(batch_id);
    `);

    await client.query('COMMIT');
    console.log('[MIGRATION 015] College Management System migration completed successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[MIGRATION 015] Failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.endsWith('015_college_management_system.js')) {
  up().then(() => process.exit(0)).catch(() => process.exit(1));
}
