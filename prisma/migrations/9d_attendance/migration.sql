-- Release 14: attendance (specs/features/time-and-exit, DESIGN sections 3 and 7). Eight new tables, locked like the rest (3_lock), and one
-- column on "LeaveRule" with a default, so release 13 keeps working on it. Runs after 9c_exit. Way back: undo.sql.
-- Times of day are minutes after midnight in the company's time zone. Amounts of days are whole hundredths, as for leave.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "PeopleGroup", "ImportBatch", "LeaveType" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "LeaveRule" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Is this the kind of leave someone gets back for working on a day off or a holiday (FR-C11)?
ALTER TABLE "LeaveRule" ADD COLUMN "forWorking" BOOLEAN NOT NULL DEFAULT false;

-- Ending at or before its start, a shift ends the next day.
CREATE TABLE "Shift" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" INTEGER NOT NULL,
    "endsAt" INTEGER NOT NULL,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "grace" INTEGER NOT NULL DEFAULT 0,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Shift_times_check" CHECK ("startsAt" BETWEEN 0 AND 1439 AND "endsAt" BETWEEN 0 AND 1439 AND "startsAt" <> "endsAt"),
    CONSTRAINT "Shift_break_check" CHECK ("breakMinutes" >= 0 AND "breakMinutes" < ("endsAt" - "startsAt" + 1440) % 1440 AND "grace" BETWEEN 0 AND 240)
);

-- Who marks, and how: the first by "position" whose group fits on the day. Everyone else counts as present unless on leave (D9).
-- "way": APP (the button), PLACE (the button, with where the phone is) or FILE (a device's file). No shift: any hours count.
CREATE TABLE "AttendanceRule" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "way" TEXT NOT NULL,
    "shiftId" TEXT,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "AttendanceRule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AttendanceRule_way_check" CHECK ("way" IN ('APP', 'PLACE', 'FILE')),
    CONSTRAINT "AttendanceRule_dates_check" CHECK ("endsOn" IS NULL OR "endsOn" >= "startsOn"),
    CONSTRAINT "AttendanceRule_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PeopleGroup"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "AttendanceRule_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "Site" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "metres" INTEGER NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Site_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Site_point_check" CHECK ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180 AND "metres" BETWEEN 20 AND 50000)
);

-- "receivedAt" later than "at": it waited on a phone without signal. "way" is empty only in a device file that doesn't say.
-- "place" is what was found at the time: SITE, OUTSIDE every site, KEPT (there are no sites) or MISSING. It outlives the point itself.
CREATE TABLE "Mark" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "way" TEXT,
    "source" TEXT NOT NULL,
    "place" TEXT,
    "key" TEXT NOT NULL,
    "importId" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Mark_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Mark_source_check" CHECK ("source" IN ('APP', 'FILE')),
    CONSTRAINT "Mark_way_check" CHECK (("way" IS NULL AND "source" = 'FILE') OR ("way" IS NOT NULL AND "way" IN ('IN', 'OUT'))),
    CONSTRAINT "Mark_place_check" CHECK ("place" IS NULL OR "place" IN ('SITE', 'OUTSIDE', 'KEPT', 'MISSING')),
    CONSTRAINT "Mark_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Mark_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ImportBatch"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Apart from the mark, so that it can be deleted after 90 days (D10) and the mark stays.
CREATE TABLE "MarkPlace" (
    "id" TEXT NOT NULL,
    "markId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" INTEGER NOT NULL,
    "siteId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "MarkPlace_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MarkPlace_point_check" CHECK ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180 AND "accuracy" >= 0),
    CONSTRAINT "MarkPlace_markId_fkey" FOREIGN KEY ("markId") REFERENCES "Mark"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MarkPlace_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Asked by the person, or written by HR. TIMES: when they were in and out, "outAt" past 1440 being the next day. COUNT: HR says how much
-- of the day counts as present. LIEU: a day, or half, back as leave of "typeId" for working on a day off. The marks stay as they were.
CREATE TABLE "DayFix" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "inAt" INTEGER,
    "outAt" INTEGER,
    "amount" INTEGER,
    "typeId" TEXT,
    "reason" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answer" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "DayFix_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DayFix_what_check" CHECK (CASE "kind"
      WHEN 'TIMES' THEN "inAt" IS NOT NULL AND "outAt" IS NOT NULL AND "inAt" BETWEEN 0 AND 1439 AND "outAt" > "inAt" AND "outAt" <= "inAt" + 1440 AND "amount" IS NULL AND "typeId" IS NULL
      WHEN 'COUNT' THEN "amount" IS NOT NULL AND "amount" IN (0, 50, 100) AND "inAt" IS NULL AND "outAt" IS NULL AND "typeId" IS NULL
      WHEN 'LIEU' THEN "amount" IS NOT NULL AND "amount" IN (50, 100) AND "typeId" IS NOT NULL AND "inAt" IS NULL AND "outAt" IS NULL
      ELSE false END),
    CONSTRAINT "DayFix_state_check" CHECK ("state" IN ('WAITING', 'APPROVED', 'DECLINED', 'CANCELLED')),
    CONSTRAINT "DayFix_answer_check" CHECK (
      ("state" NOT IN ('APPROVED', 'DECLINED') OR ("answeredById" IS NOT NULL AND "answeredAt" IS NOT NULL)) AND ("state" <> 'DECLINED' OR "answer" IS NOT NULL)),
    CONSTRAINT "DayFix_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DayFix_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "LeaveType"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- A closed month of one legal entity. Written once, with its days, in one save.
CREATE TABLE "Sheet" (
    "id" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "closedById" TEXT NOT NULL,
    "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Sheet_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Sheet_month_check" CHECK (EXTRACT(DAY FROM "month") = 1),
    CONSTRAINT "Sheet_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- One person's day as it stood. A day before the sheet's month is a later correction: "was" is what the earlier sheet said (FR-C13).
-- The parts of a day add up to one. NONE: a correction that takes the day out, such as a later joining date.
CREATE TABLE "SheetDay" (
    "sheetId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "state" TEXT NOT NULL,
    "present" INTEGER NOT NULL DEFAULT 0,
    "absent" INTEGER NOT NULL DEFAULT 0,
    "onLeave" INTEGER NOT NULL DEFAULT 0,
    "off" INTEGER NOT NULL DEFAULT 0,
    "holiday" INTEGER NOT NULL DEFAULT 0,
    "leave" JSONB NOT NULL DEFAULT '[]',
    "minutes" INTEGER,
    "why" TEXT NOT NULL DEFAULT '',
    "was" JSONB,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "SheetDay_pkey" PRIMARY KEY ("sheetId", "employeeId", "day"),
    CONSTRAINT "SheetDay_state_check" CHECK ("state" IN ('PRESENT', 'HALF', 'LEAVE', 'HOLIDAY', 'OFF', 'ABSENT', 'NONE')),
    CONSTRAINT "SheetDay_whole_check" CHECK (LEAST("present", "absent", "onLeave", "off", "holiday") >= 0
      AND "present" + "absent" + "onLeave" + "off" + "holiday" = CASE WHEN "state" = 'NONE' THEN 0 ELSE 100 END),
    CONSTRAINT "SheetDay_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "Sheet"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "SheetDay_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Shift_companyId_name_key" ON "Shift"("companyId", "name");
CREATE INDEX "AttendanceRule_groupId_idx" ON "AttendanceRule"("groupId");
CREATE INDEX "AttendanceRule_shiftId_idx" ON "AttendanceRule"("shiftId");
CREATE UNIQUE INDEX "Site_companyId_name_key" ON "Site"("companyId", "name");
-- The same mark, sent twice or read from the same file again, is one mark (AC-C1).
CREATE UNIQUE INDEX "Mark_employeeId_key_key" ON "Mark"("employeeId", "key");
CREATE INDEX "Mark_employeeId_at_idx" ON "Mark"("employeeId", "at");
CREATE INDEX "Mark_at_idx" ON "Mark"("at");
CREATE INDEX "Mark_importId_idx" ON "Mark"("importId");
CREATE UNIQUE INDEX "MarkPlace_markId_key" ON "MarkPlace"("markId");
CREATE INDEX "MarkPlace_siteId_idx" ON "MarkPlace"("siteId");
CREATE INDEX "MarkPlace_createdAt_idx" ON "MarkPlace"("createdAt");
-- One of a kind waits for an answer at a time.
CREATE UNIQUE INDEX "DayFix_one_waiting" ON "DayFix"("employeeId", "day", ("kind" = 'LIEU')) WHERE "state" = 'WAITING';
CREATE INDEX "DayFix_employeeId_day_idx" ON "DayFix"("employeeId", "day");
CREATE INDEX "DayFix_state_idx" ON "DayFix"("state");
CREATE INDEX "DayFix_typeId_idx" ON "DayFix"("typeId");
CREATE UNIQUE INDEX "Sheet_entityId_month_key" ON "Sheet"("entityId", "month");
CREATE INDEX "SheetDay_employeeId_day_idx" ON "SheetDay"("employeeId", "day");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['Shift', 'AttendanceRule', 'Site', 'Mark', 'MarkPlace', 'DayFix', 'Sheet', 'SheetDay'];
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

-- The first marks are kept, whatever is corrected later (FR-C9). A mark goes only with its person.
CREATE FUNCTION attendance_keep_mark() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'a mark cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (SELECT 1 FROM "Employee" WHERE "id" = OLD."employeeId") THEN
    RAISE EXCEPTION 'a mark cannot be deleted' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER attendance_keep_mark BEFORE UPDATE OR DELETE ON "Mark" FOR EACH ROW EXECUTE FUNCTION attendance_keep_mark();

-- A closed month never changes (D11). Its days are written in the save that closes it: the sheet's own row is from this transaction.
CREATE FUNCTION attendance_keep_sheet() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM "Sheet" s WHERE s."id" = NEW."sheetId" AND s.xmin = pg_current_xact_id()::xid) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'a closed sheet cannot be changed' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER attendance_keep_sheet BEFORE UPDATE OR DELETE ON "Sheet" FOR EACH ROW EXECUTE FUNCTION attendance_keep_sheet();
CREATE TRIGGER attendance_keep_sheet BEFORE INSERT OR UPDATE OR DELETE ON "SheetDay" FOR EACH ROW EXECUTE FUNCTION attendance_keep_sheet();

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9d_attendance' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
