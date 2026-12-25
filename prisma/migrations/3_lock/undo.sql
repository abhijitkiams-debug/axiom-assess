-- Removes the lock (release 3). Redeploy release 2 first: any start of release 3 puts the lock back. Changes no rows.
-- Run with: npx prisma db execute --file prisma/migrations/3_lock/undo.sql --schema prisma/schema.prisma
BEGIN;

-- Take every lock in one statement, so waiting for busy tables is limited to 5 seconds in total. After this nothing waits.
SET LOCAL statement_timeout = '5s';
DO $$ BEGIN
  EXECUTE (SELECT 'LOCK TABLE ' || string_agg(format('%I', tablename), ', ' ORDER BY tablename) || ' IN ACCESS EXCLUSIVE MODE'
           FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations');
END $$;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Company" WHERE "id" <> 'home') THEN
    RAISE EXCEPTION 'another company exists; without the lock its records would be visible to ours';
  END IF;
  IF to_regclass('"Employee"') IS NOT NULL THEN
    RAISE EXCEPTION 'undo 4_people first';
  END IF;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT c.relname AS t, g.tgname AS name FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE NOT g.tgisinternal AND g.tgname LIKE 'company\_link\_%' LOOP
    EXECUTE format('DROP TRIGGER %I ON %I', r.name, r.t);
  END LOOP;
  FOR r IN SELECT tablename AS t, policyname AS name FROM pg_policies WHERE schemaname = current_schema() LOOP
    EXECUTE format('DROP POLICY %I ON %I', r.name, r.t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', r.t);
  END LOOP;
  FOR r IN SELECT table_name::text AS t FROM information_schema.columns WHERE table_schema = current_schema() AND column_name = 'companyId' AND table_name <> 'SupportAccess' LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN "companyId" SET DEFAULT ''home''', r.t);
  END LOOP;
END $$;

DROP FUNCTION app_check_link(), app_company_of_certificate(TEXT), app_company_of_share(TEXT), app_company();
-- The login stays, with no rights left: it may serve other databases on the same server.
DROP OWNED BY axiom_app;

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '3_lock';
COMMIT;
