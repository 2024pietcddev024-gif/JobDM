import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import db from '../db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export async function up() {
  console.log('[Migration 019] Creating Super Admin Onboarding, Licensing & Access Control tables...');

  // 1. Configurable Subscription Plans (no hardcoded limits)
  await db.query(`
    CREATE TABLE IF NOT EXISTS subscription_plans (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code VARCHAR(40) UNIQUE NOT NULL,
      name VARCHAR(100) NOT NULL,
      description TEXT,
      max_students INTEGER NOT NULL DEFAULT 100,
      max_teachers INTEGER NOT NULL DEFAULT 10,
      enabled_modules JSONB NOT NULL DEFAULT '["interviews","coding","aptitude","notices"]'::jsonb,
      price_monthly NUMERIC(10, 2) NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Seed default configurable plan definitions (reference config, not fake tenants/users)
  await db.query(`
    INSERT INTO subscription_plans (code, name, description, max_students, max_teachers, enabled_modules, price_monthly)
    VALUES
      ('FREE', 'Free', 'Starter tier for evaluation and small cohorts', 50, 5, '["interviews","aptitude","notices"]'::jsonb, 0),
      ('BASIC', 'Basic', 'Core campus interview, coding, and mentorship tools', 300, 25, '["interviews","coding","aptitude","notices","mentorship"]'::jsonb, 4999),
      ('PREMIUM', 'Premium', 'Full placement readiness, analytics, and AI coaching', 1500, 100, '["interviews","coding","aptitude","notices","mentorship","placement_readiness","analytics"]'::jsonb, 14999),
      ('ENTERPRISE', 'Enterprise', 'Unlimited-scale multi-department institutional licensing', 10000, 1000, '["interviews","coding","aptitude","notices","mentorship","placement_readiness","analytics","hr_portal","api_access"]'::jsonb, 39999)
    ON CONFLICT (code) DO NOTHING;
  `);

  // 2. College Onboarding Applications
  await db.query(`
    CREATE TABLE IF NOT EXISTS college_applications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
      college_name VARCHAR(255) NOT NULL,
      official_email VARCHAR(255) NOT NULL,
      contact_person VARCHAR(255),
      contact_number VARCHAR(50),
      address TEXT,
      website VARCHAR(255),
      affiliation VARCHAR(255),
      registration_details TEXT,
      verification_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
      status VARCHAR(32) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED', 'SUSPENDED')),
      review_notes TEXT,
      reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ,
      history JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_college_applications_status ON college_applications(status);
    CREATE INDEX IF NOT EXISTS idx_college_applications_email ON college_applications(LOWER(official_email));
  `);

  // 3. College Licenses & Subscription History
  await db.query(`
    CREATE TABLE IF NOT EXISTS college_licenses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      plan_id UUID REFERENCES subscription_plans(id) ON DELETE SET NULL,
      plan_code VARCHAR(40) NOT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED', 'REPLACED')),
      starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      max_students INTEGER NOT NULL DEFAULT 100,
      max_teachers INTEGER NOT NULL DEFAULT 10,
      enabled_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
      activated_by UUID REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_college_licenses_college ON college_licenses(college_id, status);
    CREATE INDEX IF NOT EXISTS idx_college_licenses_expiry ON college_licenses(expires_at);
  `);

  // 4. Secure Hashed, Expiring, Single-Use, Revocable Onboarding Invitations
  await db.query(`
    CREATE TABLE IF NOT EXISTS onboarding_invitations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      token_hash VARCHAR(128) UNIQUE NOT NULL,
      email VARCHAR(255) NOT NULL,
      full_name VARCHAR(255) NOT NULL,
      role VARCHAR(32) NOT NULL
        CHECK (role IN ('COLLEGE_ADMIN', 'TEACHER', 'STUDENT', 'HR_ADMIN')),
      college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
      batch_id UUID REFERENCES batches(id) ON DELETE SET NULL,
      roll_number VARCHAR(100),
      status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')),
      expires_at TIMESTAMPTZ NOT NULL,
      accepted_at TIMESTAMPTZ,
      accepted_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      revoked_at TIMESTAMPTZ,
      invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_onboarding_invitations_email ON onboarding_invitations(LOWER(email));
    CREATE INDEX IF NOT EXISTS idx_onboarding_invitations_college ON onboarding_invitations(college_id, status);
    CREATE INDEX IF NOT EXISTS idx_onboarding_invitations_hash ON onboarding_invitations(token_hash);
  `);

  // 5. Platform Audit Logs (never stores passwords, tokens, or secrets)
  await db.query(`
    CREATE TABLE IF NOT EXISTS platform_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(100) NOT NULL,
      target_entity VARCHAR(100) NOT NULL,
      target_id VARCHAR(255),
      college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_college ON platform_audit_logs(college_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_action ON platform_audit_logs(action, created_at DESC);
  `);

  // 6. Enable RLS on all new tables
  const rlsTables = [
    'subscription_plans',
    'college_applications',
    'college_licenses',
    'onboarding_invitations',
    'platform_audit_logs'
  ];

  for (const tbl of rlsTables) {
    await db.query(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY;`);
  }

  // Subscription plans: readable by authenticated users
  await db.query(`
    DROP POLICY IF EXISTS subscription_plans_read ON subscription_plans;
    CREATE POLICY subscription_plans_read ON subscription_plans
      FOR SELECT USING (is_active = true);
  `);

  // College applications: accessible by SUPER_ADMIN only (service bypasses for public submission)
  await db.query(`
    DROP POLICY IF EXISTS college_applications_super_admin ON college_applications;
    CREATE POLICY college_applications_super_admin ON college_applications
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM campus_users cu
          WHERE cu.user_id = public.current_actor_id()
            AND cu.system_role = 'SUPER_ADMIN'
            AND cu.status = 'ACTIVE'
        )
      );
  `);

  // College licenses: SUPER_ADMIN sees all; COLLEGE_ADMIN sees own college
  await db.query(`
    DROP POLICY IF EXISTS college_licenses_tenant ON college_licenses;
    CREATE POLICY college_licenses_tenant ON college_licenses
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM campus_users cu
          WHERE cu.user_id = public.current_actor_id()
            AND cu.status = 'ACTIVE'
            AND (cu.system_role = 'SUPER_ADMIN' OR (cu.system_role = 'COLLEGE_ADMIN' AND cu.college_id = college_licenses.college_id))
        )
      );
  `);

  // Onboarding invitations: SUPER_ADMIN sees all; COLLEGE_ADMIN sees own college
  await db.query(`
    DROP POLICY IF EXISTS onboarding_invitations_tenant ON onboarding_invitations;
    CREATE POLICY onboarding_invitations_tenant ON onboarding_invitations
      FOR ALL USING (
        EXISTS (
          SELECT 1 FROM campus_users cu
          WHERE cu.user_id = public.current_actor_id()
            AND cu.status = 'ACTIVE'
            AND (cu.system_role = 'SUPER_ADMIN' OR (cu.system_role = 'COLLEGE_ADMIN' AND cu.college_id = onboarding_invitations.college_id))
        )
      );
  `);

  // Platform audit logs: SUPER_ADMIN sees all; COLLEGE_ADMIN sees own college
  await db.query(`
    DROP POLICY IF EXISTS platform_audit_logs_tenant ON platform_audit_logs;
    CREATE POLICY platform_audit_logs_tenant ON platform_audit_logs
      FOR SELECT USING (
        EXISTS (
          SELECT 1 FROM campus_users cu
          WHERE cu.user_id = public.current_actor_id()
            AND cu.status = 'ACTIVE'
            AND (cu.system_role = 'SUPER_ADMIN' OR (cu.system_role = 'COLLEGE_ADMIN' AND cu.college_id = platform_audit_logs.college_id))
        )
      );
  `);

  console.log('[Migration 019] Done.');
}

// Allow standalone CLI execution
if (process.argv[1] && process.argv[1].endsWith('019_super_admin_onboarding_licensing.js')) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration 019] Failed:', err);
      process.exit(1);
    });
}
