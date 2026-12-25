import db from '../db.js';

export async function up() {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    console.log('[MIGRATION 018] Upgrading college_notices and creating notice_recipients with RLS...');

    await client.query(`
      ALTER TABLE college_notices
      ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'PUBLISHED'
        CHECK (status IN ('DRAFT', 'PUBLISHED', 'EXPIRED', 'ARCHIVED')),
      ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS target_student_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
    `);

    await client.query(`
      UPDATE college_notices
      SET published_at = COALESCE(published_at, created_at)
      WHERE status = 'PUBLISHED' AND published_at IS NULL;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS notice_recipients (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        notice_id UUID NOT NULL REFERENCES college_notices(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        read_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_notice_recipient UNIQUE (notice_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS idx_notice_recipients_user ON notice_recipients(user_id, is_read, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_notice_recipients_notice ON notice_recipients(notice_id, is_read);
    `);

    // Enable RLS on college_notices & notice_recipients
    await client.query(`GRANT USAGE ON SCHEMA public TO authenticated`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE college_notices TO authenticated`);
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notice_recipients TO authenticated`);
    await client.query(`ALTER TABLE college_notices ENABLE ROW LEVEL SECURITY`);
    await client.query(`ALTER TABLE notice_recipients ENABLE ROW LEVEL SECURITY`);

    const policies = [
      `DROP POLICY IF EXISTS cn_admin_all ON college_notices`,
      `CREATE POLICY cn_admin_all ON college_notices FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = college_notices.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))
       WITH CHECK (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = college_notices.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))`,

      `DROP POLICY IF EXISTS cn_recipient_select ON college_notices`,
      `CREATE POLICY cn_recipient_select ON college_notices FOR SELECT TO authenticated
       USING (status = 'PUBLISHED' AND EXISTS (SELECT 1 FROM notice_recipients nr WHERE nr.notice_id = college_notices.id AND nr.user_id = public.current_actor_id()))`,

      `DROP POLICY IF EXISTS nr_owner_select ON notice_recipients`,
      `CREATE POLICY nr_owner_select ON notice_recipients FOR SELECT TO authenticated
       USING (user_id = public.current_actor_id())`,

      `DROP POLICY IF EXISTS nr_owner_update ON notice_recipients`,
      `CREATE POLICY nr_owner_update ON notice_recipients FOR UPDATE TO authenticated
       USING (user_id = public.current_actor_id())`,

      `DROP POLICY IF EXISTS nr_admin_all ON notice_recipients`,
      `CREATE POLICY nr_admin_all ON notice_recipients FOR ALL TO authenticated
       USING (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = notice_recipients.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))
       WITH CHECK (EXISTS (SELECT 1 FROM campus_users cu WHERE cu.user_id = public.current_actor_id() AND cu.college_id = notice_recipients.college_id AND cu.system_role IN ('COLLEGE_ADMIN','SUPER_ADMIN') AND cu.status = 'ACTIVE'))`
    ];

    for (const sql of policies) {
      await client.query(sql);
    }

    // Add to Supabase Realtime publication if available
    await client.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE college_notices; EXCEPTION WHEN duplicate_object THEN NULL; END;
          BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE notice_recipients; EXCEPTION WHEN duplicate_object THEN NULL; END;
        END IF;
      END $$;
    `);

    await client.query('COMMIT');
    console.log('[MIGRATION 018] Notice delivery schema & RLS applied successfully.');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[MIGRATION 018] Failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

if (process.argv[1]?.endsWith('018_notices_delivery_and_rls.js')) {
  up().then(() => process.exit(0)).catch(() => process.exit(1));
}
