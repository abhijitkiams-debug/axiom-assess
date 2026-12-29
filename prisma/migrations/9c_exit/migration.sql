-- Release 13: probation and exit (specs/features/time-and-exit, DESIGN sections 3 and 6). Four new tables, locked like the rest (3_lock), and what
-- a letter template is for. Runs after 9b_leave. Way back: undo.sql.
-- Release 12 keeps working on it, but knows nothing of exits. Before going back once exits are in use, retire the templates that aren't for offers
-- (release 12 would offer them), and until coming forward again don't change a last day, answer leave of someone leaving or undo an import.
-- The dates of leaving stay in one place, "EmploymentPeriod": an exit says why and how, and never repeats them.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "EmploymentPeriod" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "LetterTemplate" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

ALTER TABLE "LetterTemplate" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'OFFER',
  ADD CONSTRAINT "LetterTemplate_purpose_check" CHECK ("purpose" IN ('OFFER', 'CONFIRMATION', 'LEAVING'));

-- One for each time someone works here. "endsOn" never decides anything by itself. Extending moves it and clears the manager's view; the audit log keeps both.
CREATE TABLE "Probation" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "endsOn" DATE NOT NULL,
    "view" TEXT,
    "viewNote" TEXT,
    "viewById" TEXT,
    "viewAt" TIMESTAMP(3),
    "decision" TEXT,
    "reason" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Probation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Probation_view_check" CHECK ("view" IS NOT NULL AND "view" IN ('CONFIRM', 'EXTEND', 'END') AND "viewAt" IS NOT NULL AND "viewById" IS NOT NULL OR "view" IS NULL AND "viewAt" IS NULL AND "viewById" IS NULL),
    CONSTRAINT "Probation_decision_check" CHECK ("decision" IS NOT NULL AND "decision" IN ('CONFIRMED', 'ENDED') AND "decidedAt" IS NOT NULL AND "decidedById" IS NOT NULL OR "decision" IS NULL AND "decidedAt" IS NULL AND "decidedById" IS NULL),
    CONSTRAINT "Probation_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "EmploymentPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- "Left" is worked out from the last day, never set. "why" says why the dates differ from the notice.
CREATE TABLE "Exit" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'ASKED',
    "askedLastDay" DATE,
    "reason" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "why" TEXT,
    "confirmedById" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "endedById" TEXT,
    "endedAt" TIMESTAMP(3),
    "accessClosedById" TEXT,
    "accessClosedAt" TIMESTAMP(3),
    "releaseWhy" TEXT,
    "lettersReleasedById" TEXT,
    "lettersReleasedAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Exit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Exit_kind_check" CHECK ("kind" IN ('RESIGNED', 'DISMISSED', 'RETRENCHED', 'CONTRACT_END', 'RETIRED', 'DIED', 'ABSENT')),
    CONSTRAINT "Exit_state_check" CHECK ("state" IN ('ASKED', 'CONFIRMED', 'WITHDRAWN', 'CANCELLED')),
    CONSTRAINT "Exit_confirmed_check" CHECK (("confirmedAt" IS NULL) = ("confirmedById" IS NULL) AND ("state" <> 'CONFIRMED' OR "confirmedAt" IS NOT NULL)),
    CONSTRAINT "Exit_ended_check" CHECK (("endedAt" IS NULL) = ("endedById" IS NULL) AND ("state" IN ('WITHDRAWN', 'CANCELLED')) = ("endedAt" IS NOT NULL)),
    CONSTRAINT "Exit_closed_check" CHECK (("accessClosedAt" IS NULL) = ("accessClosedById" IS NULL)),
    CONSTRAINT "Exit_released_check" CHECK (("lettersReleasedAt" IS NULL) = ("lettersReleasedById" IS NULL)),
    CONSTRAINT "Exit_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "EmploymentPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- As "JoiningTask", but "days" count from the last day. Letters wait for the tasks marked "needed".
CREATE TABLE "ExitTask" (
    "id" TEXT NOT NULL,
    "exitId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "ownerId" TEXT,
    "days" INTEGER NOT NULL,
    "needed" BOOLEAN NOT NULL DEFAULT false,
    "doneById" TEXT,
    "doneAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "ExitTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ExitTask_owner_check" CHECK ("owner" IN ('HR', 'MANAGER', 'PERSON') AND ("owner" = 'PERSON') = ("ownerId" IS NOT NULL)),
    CONSTRAINT "ExitTask_done_check" CHECK (("doneAt" IS NULL) = ("doneById" IS NULL)),
    CONSTRAINT "ExitTask_exitId_fkey" FOREIGN KEY ("exitId") REFERENCES "Exit"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ExitTask_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Letters that go with a record, sealed and bound to their own row (ADR-008). The person sees one from "releasedAt" on.
CREATE TABLE "EmployeeFile" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "exitId" TEXT,
    "purpose" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeeFile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmployeeFile_purpose_check" CHECK ("purpose" IN ('CONFIRMATION', 'LEAVING') AND ("purpose" = 'LEAVING') = ("exitId" IS NOT NULL)),
    CONSTRAINT "EmployeeFile_type_check" CHECK ("type" = 'pdf'),
    CONSTRAINT "EmployeeFile_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmployeeFile_exitId_fkey" FOREIGN KEY ("exitId") REFERENCES "Exit"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Encrypted bytes do not get smaller, so Postgres need not try.
ALTER TABLE "EmployeeFile" ALTER COLUMN "data" SET STORAGE EXTERNAL;

CREATE UNIQUE INDEX "Probation_periodId_key" ON "Probation"("periodId");
CREATE INDEX "Probation_endsOn_idx" ON "Probation"("endsOn");
-- One open exit a person: only their latest time here can have one, and a new time starts after the last one ended.
CREATE UNIQUE INDEX "Exit_one_open" ON "Exit"("periodId") WHERE "state" IN ('ASKED', 'CONFIRMED');
CREATE INDEX "Exit_periodId_idx" ON "Exit"("periodId");
CREATE INDEX "Exit_state_idx" ON "Exit"("state");
CREATE INDEX "ExitTask_exitId_idx" ON "ExitTask"("exitId");
CREATE INDEX "ExitTask_ownerId_idx" ON "ExitTask"("ownerId");
CREATE INDEX "EmployeeFile_employeeId_idx" ON "EmployeeFile"("employeeId");
CREATE INDEX "EmployeeFile_exitId_idx" ON "EmployeeFile"("exitId");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['Probation', 'Exit', 'ExitTask', 'EmployeeFile'];
  t TEXT;
BEGIN
  FOREACH t IN ARRAY added LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY company ON %I USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO axiom_app', t);
  END LOOP;
  FOR r IN
    SELECT ch.relname AS child, a.attname AS col, p.relname AS parent, k.attname AS key FROM pg_constraint c
    JOIN pg_class ch ON ch.oid = c.conrelid JOIN pg_class p ON p.oid = c.confrelid
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    JOIN pg_attribute k ON k.attrelid = c.confrelid AND k.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace AND ch.relname = ANY (added)
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION app_check_link(%L, %L, %L)',
      'company_link_' || r.col, r.col, r.child, r.col, r.parent, r.key);
  END LOOP;
END $$;

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9c_exit' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
