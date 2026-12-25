-- Release 3 of hrms-foundation: the lock (DESIGN sections 1 and 3, ADR-007). The app signs in as axiom_app, and each connection
-- says which company it reads as (app.company). Postgres then hides every other company's rows. No row is changed.
-- Runs as one transaction. The owner's login is not limited, so release 2 still works. Way back: undo.sql.

-- Take every lock in one statement, so waiting for busy tables is limited to 5 seconds in total. After this nothing waits.
SET LOCAL statement_timeout = '5s';
DO $$ BEGIN
  EXECUTE (SELECT 'LOCK TABLE ' || string_agg(format('%I', tablename), ', ' ORDER BY tablename) || ' IN ACCESS EXCLUSIVE MODE'
           FROM pg_tables WHERE schemaname = current_schema() AND tablename NOT IN ('_prisma_migrations', 'RateLimit'));
END $$;
SET LOCAL statement_timeout = 0;

-- The app's login. It has no password here: scripts/app-login.mjs sets one from APP_DB_PASSWORD at startup.
-- Logins belong to the whole server, so another database on it may already have created this one.
DO $$ BEGIN
  CREATE ROLE axiom_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
END $$;

-- The company this connection reads as; null when none is known.
CREATE FUNCTION app_company() RETURNS TEXT LANGUAGE sql STABLE PARALLEL SAFE AS $$ SELECT NULLIF(current_setting('app.company', true), '') $$;

-- Links: refuse one to a record the caller cannot see. Arguments: column, parent table, parent column.
-- pg_temp comes last, so a temporary table cannot stand in for a real one.
CREATE FUNCTION app_check_link() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE ok BOOLEAN;
BEGIN
  EXECUTE format('SELECT $1.%1$I IS NULL OR EXISTS (SELECT 1 FROM %2$I WHERE %3$I = $1.%1$I)', TG_ARGV[0], TG_ARGV[1], TG_ARGV[2]) INTO ok USING NEW;
  IF NOT ok THEN
    RAISE EXCEPTION '%.%: record not found in this company', TG_TABLE_NAME, TG_ARGV[0] USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  -- Every table with a companyId, found in the catalogue so that none can be missed.
  FOR r IN SELECT table_name::text AS t FROM information_schema.columns WHERE table_schema = current_schema() AND column_name = 'companyId' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.t);
    EXECUTE format('CREATE POLICY company ON %I USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company())', r.t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO axiom_app', r.t);
    -- New rows take the connection's company. The fallback to ours is for release 2, which names no company; the policy
    -- refuses it on the app's login. Release 4 removes it.
    IF r.t <> 'SupportAccess' THEN
      EXECUTE format('ALTER TABLE %I ALTER COLUMN "companyId" SET DEFAULT COALESCE(app_company(), ''home''::text)', r.t);
    END IF;
  END LOOP;
  -- Every link between company tables. Foreign keys alone accept another company's record.
  FOR r IN
    SELECT ch.relname AS child, a.attname AS col, p.relname AS parent, k.attname AS key FROM pg_constraint c
    JOIN pg_class ch ON ch.oid = c.conrelid JOIN pg_class p ON p.oid = c.confrelid
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute k ON k.attrelid = c.confrelid AND k.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace AND p.relname <> 'Company'
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION app_check_link(%L, %L, %L)',
      'company_link_' || r.col, r.col, r.child, r.col, r.parent, r.key);
  END LOOP;
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO axiom_app', current_schema());
END $$;

-- The company list: a company reads itself; a connection with no company reads all, for sign-in and background jobs.
ALTER TABLE "Company" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "Company" FOR SELECT USING ("id" = app_company() OR app_company() IS NULL);
GRANT SELECT ON "Company" TO axiom_app;

-- Pilot requests from the public page: anyone may add one, only our company reads them.
ALTER TABLE "PilotRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY add_pilot ON "PilotRequest" FOR INSERT WITH CHECK (true);
CREATE POLICY read_pilot ON "PilotRequest" FOR SELECT USING (app_company() = 'home');
GRANT SELECT, INSERT ON "PilotRequest" TO axiom_app;

-- Request limits are shared and hold no company data.
GRANT SELECT, INSERT, UPDATE, DELETE ON "RateLimit" TO axiom_app;
GRANT USAGE ON SEQUENCE dsa_variant_seq TO axiom_app;

-- Public pages start from a random code. These run with the owner's rights and return only the company's id.
-- pg_temp comes last, so a temporary table cannot stand in for a real one.
CREATE FUNCTION app_company_of_certificate(code TEXT) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT "companyId" FROM "Attempt" WHERE "certificateCode" = code $$;
CREATE FUNCTION app_company_of_share(token TEXT) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$ SELECT "companyId" FROM "DriveRound" WHERE "shareToken" = token $$;
REVOKE ALL ON FUNCTION app_company_of_certificate(TEXT), app_company_of_share(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_company_of_certificate(TEXT), app_company_of_share(TEXT) TO axiom_app;

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '3_lock' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
