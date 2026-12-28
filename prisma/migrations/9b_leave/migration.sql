-- Release 12: leave and holidays (specs/features/time-and-exit, DESIGN section 3, ADR-010). Eleven new tables, locked like the rest (3_lock).
-- Nothing existing changes, so release 11 keeps working on it. Runs after 9a_referrals. Way back: undo.sql.
-- Amounts of leave are whole hundredths of a day.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "PeopleGroup", "ImportBatch" IN SHARE ROW EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- "days" repeats from "startsOn": 0 off, 1 half, 2 working. The first by "position" whose group fits is someone's; "forAll" comes last.
-- With neither a group nor "forAll" it is only for people HR gives it to by name.
CREATE TABLE "WorkPattern" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT,
    "forAll" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "startsOn" DATE NOT NULL,
    "days" INTEGER[] NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "WorkPattern_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorkPattern_days_check" CHECK (cardinality("days") BETWEEN 7 AND 42 AND cardinality("days") % 7 = 0 AND "days" <@ ARRAY[0, 1, 2]),
    CONSTRAINT "WorkPattern_start_check" CHECK (EXTRACT(ISODOW FROM "startsOn") = 1),
    CONSTRAINT "WorkPattern_all_check" CHECK (NOT "forAll" OR "groupId" IS NULL),
    CONSTRAINT "WorkPattern_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PeopleGroup"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- One person's own pattern from a date. No pattern: back to their group's.
CREATE TABLE "PatternFor" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "patternId" TEXT,
    "startsOn" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "PatternFor_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PatternFor_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PatternFor_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "WorkPattern"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "Holiday" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "optional" BOOLEAN NOT NULL DEFAULT false,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Holiday_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Holiday_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "HolidayPick" (
    "id" TEXT NOT NULL,
    "holidayId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "HolidayPick_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HolidayPick_holidayId_fkey" FOREIGN KEY ("holidayId") REFERENCES "Holiday"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HolidayPick_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The first by "position" that fits is someone's. No group: everyone except contractors. No "startsOn": not switched on.
CREATE TABLE "LeavePolicy" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "groupId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "yearMonth" INTEGER NOT NULL DEFAULT 1,
    "optionalHolidays" INTEGER NOT NULL DEFAULT 0,
    "startsOn" DATE,
    "endsOn" DATE,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeavePolicy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeavePolicy_month_check" CHECK ("yearMonth" BETWEEN 1 AND 12),
    CONSTRAINT "LeavePolicy_optional_check" CHECK ("optionalHolidays" BETWEEN 0 AND 50),
    CONSTRAINT "LeavePolicy_dates_check" CHECK ("endsOn" IS NULL OR ("startsOn" IS NOT NULL AND "endsOn" >= "startsOn")),
    CONSTRAINT "LeavePolicy_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PeopleGroup"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- One list for the company, so a balance survives a move to another policy.
CREATE TABLE "LeaveType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "private" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeaveType_pkey" PRIMARY KEY ("id")
);

-- What a policy says about a type from a date. "give": YEARLY, MONTHLY, WORKED (one day for every "workedPer" days after "workedAfter"),
-- HAND (only what HR gives) or NONE (no balance is kept, such as unpaid).
CREATE TABLE "LeaveRule" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "offered" BOOLEAN NOT NULL DEFAULT true,
    "give" TEXT NOT NULL,
    "days" INTEGER NOT NULL DEFAULT 0,
    "workedPer" INTEGER,
    "workedAfter" INTEGER,
    "canAsk" BOOLEAN NOT NULL DEFAULT true,
    "halfDays" BOOLEAN NOT NULL DEFAULT true,
    "mostAtOnce" INTEGER,
    "noticeDays" INTEGER NOT NULL DEFAULT 0,
    "documentAfter" INTEGER,
    "carry" INTEGER,
    "rest" TEXT NOT NULL DEFAULT 'LAPSE',
    "lapseDays" INTEGER,
    "waitMonths" INTEGER NOT NULL DEFAULT 0,
    "countsOff" BOOLEAN NOT NULL DEFAULT false,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeaveRule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeaveRule_give_check" CHECK ("give" IN ('YEARLY', 'MONTHLY', 'WORKED', 'HAND', 'NONE')),
    CONSTRAINT "LeaveRule_rest_check" CHECK ("rest" IN ('LAPSE', 'ENCASH')),
    CONSTRAINT "LeaveRule_worked_check" CHECK ("give" <> 'WORKED' OR ("workedPer" IS NOT NULL AND "workedPer" > 0 AND "workedAfter" IS NOT NULL AND "workedAfter" >= 0)),
    CONSTRAINT "LeaveRule_numbers_check" CHECK ("days" BETWEEN 0 AND 36600 AND "noticeDays" BETWEEN 0 AND 366 AND "waitMonths" BETWEEN 0 AND 60
      AND ("mostAtOnce" IS NULL OR "mostAtOnce" > 0) AND ("documentAfter" IS NULL OR "documentAfter" >= 0) AND ("carry" IS NULL OR "carry" >= 0) AND ("lapseDays" IS NULL OR "lapseDays" > 0)),
    CONSTRAINT "LeaveRule_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "LeavePolicy"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveRule_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "LeaveType"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "ruleId" TEXT,
    "fromDay" DATE NOT NULL,
    "toDay" DATE NOT NULL,
    "fromHalf" BOOLEAN NOT NULL DEFAULT false,
    "toHalf" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "formKey" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answer" TEXT,
    -- They asked to take back the days from here on; it had started, so the approver has to agree.
    "cancelFrom" DATE,
    "recountedAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeaveRequest_state_check" CHECK ("state" IN ('WAITING', 'APPROVED', 'DECLINED', 'CANCELLED')),
    CONSTRAINT "LeaveRequest_dates_check" CHECK ("toDay" >= "fromDay"),
    CONSTRAINT "LeaveRequest_answer_check" CHECK (
      ("state" NOT IN ('APPROVED', 'DECLINED') OR ("answeredById" IS NOT NULL AND "answeredAt" IS NOT NULL)) AND ("state" <> 'DECLINED' OR "answer" IS NOT NULL)),
    CONSTRAINT "LeaveRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveRequest_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "LeaveType"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "LeaveRequest_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "LeaveRule"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Each half day a live request uses. Turned down or cancelled, its rows go; the request stays. The rest of a request may be of another type, unpaid.
CREATE TABLE "LeaveDay" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "part" INTEGER NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeaveDay_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeaveDay_part_check" CHECK ("part" IN (1, 2)),
    CONSTRAINT "LeaveDay_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "LeaveRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveDay_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveDay_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "LeaveType"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- A balance is the sum of these (ADR-010). "year" is the first day of the leave year it belongs to, "on" the day it counts from.
CREATE TABLE "LeaveEntry" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,
    "year" DATE NOT NULL,
    "amount" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "on" DATE NOT NULL,
    "lapsesOn" DATE,
    "key" TEXT,
    "note" TEXT,
    "requestId" TEXT,
    "importId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeaveEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeaveEntry_kind_check" CHECK ("kind" IN ('OPENING', 'EARNED', 'LEAVING', 'GIVEN', 'TAKEN', 'RETURNED', 'CARRIED', 'LAPSED', 'ENCASH', 'CORRECTED')),
    -- An opening balance of nothing still says that earlier grants are already in it.
    CONSTRAINT "LeaveEntry_amount_check" CHECK ("amount" <> 0 OR "kind" = 'OPENING'),
    CONSTRAINT "LeaveEntry_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveEntry_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "LeaveType"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "LeaveEntry_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "LeaveRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveEntry_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ImportBatch"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Sealed, bound to its own row (ADR-008). Apart from the request, so that lists never load it.
CREATE TABLE "LeaveFile" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "deleteOn" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "LeaveFile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LeaveFile_type_check" CHECK ("type" IN ('pdf', 'jpg', 'png')),
    CONSTRAINT "LeaveFile_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "LeaveRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Encrypted bytes do not get smaller, so Postgres need not try.
ALTER TABLE "LeaveFile" ALTER COLUMN "data" SET STORAGE EXTERNAL;

CREATE UNIQUE INDEX "WorkPattern_one_for_all" ON "WorkPattern"("companyId") WHERE "forAll";
CREATE INDEX "WorkPattern_groupId_idx" ON "WorkPattern"("groupId");
CREATE UNIQUE INDEX "PatternFor_employeeId_startsOn_key" ON "PatternFor"("employeeId", "startsOn");
CREATE INDEX "PatternFor_patternId_idx" ON "PatternFor"("patternId");
CREATE UNIQUE INDEX "Holiday_locationId_day_key" ON "Holiday"("locationId", "day");
CREATE UNIQUE INDEX "HolidayPick_holidayId_employeeId_key" ON "HolidayPick"("holidayId", "employeeId");
CREATE INDEX "HolidayPick_employeeId_idx" ON "HolidayPick"("employeeId");
CREATE INDEX "LeavePolicy_groupId_idx" ON "LeavePolicy"("groupId");
CREATE UNIQUE INDEX "LeaveType_companyId_name_key" ON "LeaveType"("companyId", "name");
CREATE UNIQUE INDEX "LeaveRule_policyId_typeId_startsOn_key" ON "LeaveRule"("policyId", "typeId", "startsOn");
CREATE INDEX "LeaveRule_typeId_idx" ON "LeaveRule"("typeId");
-- Pressing Ask twice is one request.
CREATE UNIQUE INDEX "LeaveRequest_employeeId_formKey_key" ON "LeaveRequest"("employeeId", "formKey");
CREATE INDEX "LeaveRequest_employeeId_fromDay_idx" ON "LeaveRequest"("employeeId", "fromDay");
CREATE INDEX "LeaveRequest_state_idx" ON "LeaveRequest"("state");
CREATE INDEX "LeaveRequest_typeId_idx" ON "LeaveRequest"("typeId");
CREATE INDEX "LeaveRequest_ruleId_idx" ON "LeaveRequest"("ruleId");
-- One day can't be on two leaves; two halves may be (BR-3).
CREATE UNIQUE INDEX "LeaveDay_employeeId_day_part_key" ON "LeaveDay"("employeeId", "day", "part");
CREATE INDEX "LeaveDay_requestId_idx" ON "LeaveDay"("requestId");
CREATE INDEX "LeaveDay_typeId_idx" ON "LeaveDay"("typeId");
CREATE INDEX "LeaveDay_day_idx" ON "LeaveDay"("day");
-- The same grant counts once.
CREATE UNIQUE INDEX "LeaveEntry_employeeId_typeId_key_key" ON "LeaveEntry"("employeeId", "typeId", "key");
CREATE INDEX "LeaveEntry_typeId_idx" ON "LeaveEntry"("typeId");
CREATE INDEX "LeaveEntry_requestId_idx" ON "LeaveEntry"("requestId");
CREATE INDEX "LeaveEntry_importId_idx" ON "LeaveEntry"("importId");
CREATE INDEX "LeaveFile_requestId_idx" ON "LeaveFile"("requestId");
CREATE INDEX "LeaveFile_deleteOn_idx" ON "LeaveFile"("deleteOn");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['WorkPattern', 'PatternFor', 'Holiday', 'HolidayPick', 'LeavePolicy', 'LeaveType', 'LeaveRule', 'LeaveRequest', 'LeaveDay', 'LeaveEntry', 'LeaveFile'];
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

-- An entry is never edited: a mistake is a new entry. It goes only with its person, or when an import of opening balances is undone.
-- Runs after the company_link_ triggers (they fire by name).
CREATE FUNCTION leave_keep_entry() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."importId" IS NULL AND EXISTS (SELECT 1 FROM "Employee" WHERE "id" = OLD."employeeId") THEN
      RAISE EXCEPTION 'a leave entry cannot be deleted' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF (NEW."id", NEW."employeeId", NEW."typeId", NEW."year", NEW."amount", NEW."kind", NEW."on", NEW."lapsesOn", NEW."key", NEW."note", NEW."requestId", NEW."importId", NEW."createdById", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."employeeId", OLD."typeId", OLD."year", OLD."amount", OLD."kind", OLD."on", OLD."lapsesOn", OLD."key", OLD."note", OLD."requestId", OLD."importId", OLD."createdById", OLD."createdAt") THEN
    RAISE EXCEPTION 'a leave entry cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER leave_keep_entry BEFORE UPDATE OR DELETE ON "LeaveEntry" FOR EACH ROW EXECUTE FUNCTION leave_keep_entry();

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9b_leave' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
