-- Release 15: rosters (specs/features/time-and-exit, DESIGN sections 3 and 7). Three new tables, locked like the rest (3_lock), and one column on
-- "SheetDay" with a default, so release 14 keeps working on it. Runs after 9d_attendance. Way back: undo.sql.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "Shift" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "SheetDay" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Approved minutes past the shift.
ALTER TABLE "SheetDay" ADD COLUMN "overtime" INTEGER NOT NULL DEFAULT 0, ADD CONSTRAINT "SheetDay_overtime_check" CHECK ("overtime" >= 0);

-- Once published, it replaces the pattern's day. "work" as in a pattern: 0 off, 1 half, 2 working. No shift on a working day: their rule's.
-- "changedAt": changed after it was published.
CREATE TABLE "RosterDay" (
    "employeeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "work" INTEGER NOT NULL,
    "shiftId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "changedAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "RosterDay_pkey" PRIMARY KEY ("employeeId", "day"),
    CONSTRAINT "RosterDay_work_check" CHECK ("work" BETWEEN 0 AND 2 AND ("work" > 0 OR "shiftId" IS NULL)),
    CONSTRAINT "RosterDay_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RosterDay_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Two people change a day with each other. ASKED: waits for the colleague. AGREED: waits for the manager.
CREATE TABLE "Swap" (
    "id" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'ASKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answer" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Swap_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Swap_two_check" CHECK ("fromId" <> "toId"),
    CONSTRAINT "Swap_state_check" CHECK ("state" IN ('ASKED', 'AGREED', 'APPROVED', 'DECLINED', 'CANCELLED')),
    CONSTRAINT "Swap_answer_check" CHECK ("state" NOT IN ('APPROVED', 'DECLINED') OR ("answeredById" IS NOT NULL AND "answeredAt" IS NOT NULL)),
    CONSTRAINT "Swap_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Swap_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The manager's answer about a day's time past the shift. No row: not answered, so it doesn't count.
CREATE TABLE "Overtime" (
    "employeeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "answeredById" TEXT NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Overtime_pkey" PRIMARY KEY ("employeeId", "day"),
    CONSTRAINT "Overtime_minutes_check" CHECK ("minutes" BETWEEN 1 AND 2880),
    CONSTRAINT "Overtime_state_check" CHECK ("state" IN ('APPROVED', 'DECLINED')),
    CONSTRAINT "Overtime_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "RosterDay_day_idx" ON "RosterDay"("day");
CREATE INDEX "RosterDay_shiftId_idx" ON "RosterDay"("shiftId");
CREATE UNIQUE INDEX "Swap_one_waiting" ON "Swap"("fromId", "day") WHERE "state" IN ('ASKED', 'AGREED');
CREATE INDEX "Swap_fromId_day_idx" ON "Swap"("fromId", "day");
CREATE INDEX "Swap_toId_day_idx" ON "Swap"("toId", "day");
CREATE INDEX "Swap_state_idx" ON "Swap"("state");
CREATE INDEX "Overtime_day_idx" ON "Overtime"("day");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['RosterDay', 'Swap', 'Overtime'];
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
    WHERE "migration_name" = '9e_rosters' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
