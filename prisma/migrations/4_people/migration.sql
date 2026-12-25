-- Release 5 of hrms-foundation: employees (DESIGN-PART-B section 2). Nine new empty tables, locked like the rest (3_lock).
-- No existing row or column changes, so release 3 keeps working on it. Way back: undo.sql, only while the tables are empty.

-- The links to "User" briefly stop writes to it. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

CREATE TYPE "OrgKind" AS ENUM ('LEGAL_ENTITY', 'LOCATION', 'DEPARTMENT', 'GRADE', 'DESIGNATION', 'COST_CENTRE');
CREATE TYPE "DatedField" AS ENUM ('LEGAL_ENTITY', 'LOCATION', 'DEPARTMENT', 'GRADE', 'DESIGNATION', 'COST_CENTRE', 'MANAGER', 'EMPLOYMENT_TYPE');
CREATE TYPE "EmploymentType" AS ENUM ('PERMANENT', 'FIXED_TERM', 'INTERN', 'CONTRACTOR');

CREATE TABLE "OrgItem" (
    "id" TEXT NOT NULL,
    "kind" "OrgKind" NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "parentId" TEXT,
    "retiredOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "OrgItem_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrgItem_parent_check" CHECK ("parentId" IS NULL OR ("kind" = 'DEPARTMENT' AND "parentId" <> "id"))
);

CREATE TABLE "ImportBatch" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "file" BYTEA,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ImportMapping" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "ImportMapping_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PeopleGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "PeopleGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "workEmail" TEXT,
    "userId" TEXT,
    "candidateId" TEXT,
    "importId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Employee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Employee_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Employee_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "EmploymentPeriod" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "joinedOn" DATE NOT NULL,
    "noticeFrom" DATE,
    "lastDay" DATE,
    "reason" TEXT,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmploymentPeriod_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmploymentPeriod_order_check" CHECK ("lastDay" >= "joinedOn" AND ("noticeFrom" IS NULL OR ("noticeFrom" >= "joinedOn" AND "noticeFrom" <= "lastDay"))),
    CONSTRAINT "EmploymentPeriod_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "EmploymentChange" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "field" "DatedField" NOT NULL,
    "itemId" TEXT,
    "managerId" TEXT,
    "employmentType" "EmploymentType",
    "startsOn" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "correctsId" TEXT,
    "current" BOOLEAN NOT NULL DEFAULT true,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmploymentChange_pkey" PRIMARY KEY ("id"),
    -- The value sits in the column that fits the field, and nowhere else.
    CONSTRAINT "EmploymentChange_value_check" CHECK (
      ("managerId" IS NULL OR ("field" = 'MANAGER' AND "managerId" <> "employeeId"))
      AND ("employmentType" IS NULL OR "field" = 'EMPLOYMENT_TYPE')
      AND ("itemId" IS NULL OR "field" NOT IN ('MANAGER', 'EMPLOYMENT_TYPE'))),
    CONSTRAINT "EmploymentChange_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EmploymentChange_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "EmploymentChange_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "EmploymentChange_correctsId_fkey" FOREIGN KEY ("correctsId") REFERENCES "EmploymentChange"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE TABLE "EmployeePrivate" (
    "employeeId" TEXT NOT NULL,
    "personalEmail" TEXT,
    "phone" TEXT,
    "birthDate" DATE,
    "address" TEXT,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeePrivate_pkey" PRIMARY KEY ("employeeId"),
    CONSTRAINT "EmployeePrivate_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "EmployeeAccess" (
    "userId" TEXT NOT NULL,
    "everyone" BOOLEAN NOT NULL DEFAULT false,
    "entityIds" TEXT[],
    "locationIds" TEXT[],
    "grantedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeeAccess_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "EmployeeAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "OrgItem" ADD CONSTRAINT "OrgItem_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "OrgItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "OrgItem_companyId_kind_name_key" ON "OrgItem"("companyId", "kind", "name");
CREATE UNIQUE INDEX "PeopleGroup_companyId_name_key" ON "PeopleGroup"("companyId", "name");
CREATE UNIQUE INDEX "ImportMapping_companyId_name_key" ON "ImportMapping"("companyId", "name");
CREATE UNIQUE INDEX "Employee_userId_key" ON "Employee"("userId");
CREATE UNIQUE INDEX "Employee_companyId_number_key" ON "Employee"("companyId", "number");
CREATE INDEX "Employee_candidateId_idx" ON "Employee"("candidateId");
CREATE INDEX "Employee_importId_idx" ON "Employee"("importId");
CREATE UNIQUE INDEX "EmploymentPeriod_employeeId_joinedOn_key" ON "EmploymentPeriod"("employeeId", "joinedOn");
CREATE UNIQUE INDEX "EmploymentChange_correctsId_key" ON "EmploymentChange"("correctsId");
CREATE INDEX "EmploymentChange_employeeId_field_startsOn_idx" ON "EmploymentChange"("employeeId", "field", "startsOn");
CREATE INDEX "EmploymentChange_managerId_idx" ON "EmploymentChange"("managerId");
CREATE INDEX "EmploymentChange_itemId_idx" ON "EmploymentChange"("itemId");
-- Two values for one field on one date are refused, unless one corrects the other.
CREATE UNIQUE INDEX "EmploymentChange_one_per_date" ON "EmploymentChange"("employeeId", "field", "startsOn") WHERE "current";
-- Nobody has two open periods.
CREATE UNIQUE INDEX "EmploymentPeriod_one_open" ON "EmploymentPeriod"("employeeId") WHERE "lastDay" IS NULL;

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['OrgItem', 'ImportBatch', 'ImportMapping', 'PeopleGroup', 'Employee', 'EmploymentPeriod', 'EmploymentChange', 'EmployeePrivate', 'EmployeeAccess'];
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

-- A new dated row: its item must be of the field's kind, and the row it corrects stops counting.
-- Runs after the company_link_ triggers (they fire by name).
CREATE FUNCTION people_new_change() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW."itemId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "OrgItem" WHERE "id" = NEW."itemId" AND "kind"::text = NEW."field"::text) THEN
    RAISE EXCEPTION 'item is not a %', NEW."field" USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."correctsId" IS NOT NULL THEN
    UPDATE "EmploymentChange" SET "current" = false
    WHERE "id" = NEW."correctsId" AND "employeeId" = NEW."employeeId" AND "field" = NEW."field" AND "current";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'the corrected row is not a current one of the same person and field' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER people_new_change BEFORE INSERT ON "EmploymentChange" FOR EACH ROW EXECUTE FUNCTION people_new_change();

-- What was said stays as it was said: a row can only stop counting.
CREATE FUNCTION people_keep_change() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW."employeeId", NEW."field", NEW."itemId", NEW."managerId", NEW."employmentType", NEW."startsOn", NEW."reason", NEW."createdById", NEW."createdAt", NEW."correctsId")
     IS DISTINCT FROM (OLD."employeeId", OLD."field", OLD."itemId", OLD."managerId", OLD."employmentType", OLD."startsOn", OLD."reason", OLD."createdById", OLD."createdAt", OLD."correctsId")
     OR (NEW."current" AND NOT OLD."current") THEN
    RAISE EXCEPTION 'employment history cannot be rewritten' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER people_keep_change BEFORE UPDATE ON "EmploymentChange" FOR EACH ROW EXECUTE FUNCTION people_keep_change();

-- Everyone with their values on a date. Runs with the caller's rights, so the lock applies.
-- Someone who has not joined yet shows what they will join with. An empty value means none, or not known here.
CREATE FUNCTION employees_as_of(on_date DATE) RETURNS TABLE (
  "id" TEXT, "number" TEXT, "name" TEXT, "workEmail" TEXT, "userId" TEXT, "status" TEXT, "joinedOn" DATE, "noticeFrom" DATE, "lastDay" DATE,
  "entityId" TEXT, "locationId" TEXT, "departmentId" TEXT, "gradeId" TEXT, "designationId" TEXT, "costCentreId" TEXT, "managerId" TEXT, "employmentType" TEXT
) LANGUAGE sql STABLE AS $$
  SELECT e."id", e."number", e."name", e."workEmail", e."userId",
    CASE WHEN p."joinedOn" > on_date THEN 'joining' WHEN p."lastDay" < on_date THEN 'left' WHEN p."noticeFrom" <= on_date THEN 'notice' ELSE 'active' END,
    p."joinedOn", p."noticeFrom", p."lastDay",
    v."entityId", v."locationId", v."departmentId", v."gradeId", v."designationId", v."costCentreId", v."managerId", v."employmentType"
  FROM "Employee" e
  -- The latest period begun by then, else the first one to come.
  JOIN (
    SELECT DISTINCT ON (x."employeeId") * FROM "EmploymentPeriod" x
    ORDER BY x."employeeId", x."joinedOn" <= on_date DESC, abs(x."joinedOn" - on_date)
  ) p ON p."employeeId" = e."id"
  -- One pass over everyone. One lookup per person took a second for 10,000 people; this takes a fifth of that.
  LEFT JOIN (
    SELECT c."employeeId",
      max(c."itemId") FILTER (WHERE c."field" = 'LEGAL_ENTITY') AS "entityId",
      max(c."itemId") FILTER (WHERE c."field" = 'LOCATION') AS "locationId",
      max(c."itemId") FILTER (WHERE c."field" = 'DEPARTMENT') AS "departmentId",
      max(c."itemId") FILTER (WHERE c."field" = 'GRADE') AS "gradeId",
      max(c."itemId") FILTER (WHERE c."field" = 'DESIGNATION') AS "designationId",
      max(c."itemId") FILTER (WHERE c."field" = 'COST_CENTRE') AS "costCentreId",
      max(c."managerId") AS "managerId",
      max(c."employmentType"::text) AS "employmentType"
    FROM (
      SELECT DISTINCT ON (y."employeeId", y."field") y."employeeId", y."field", y."itemId", y."managerId", y."employmentType"
      FROM "EmploymentChange" y
      JOIN (SELECT "employeeId", min("joinedOn") AS "joinedOn" FROM "EmploymentPeriod" GROUP BY "employeeId") f ON f."employeeId" = y."employeeId"
      WHERE y."current" AND y."startsOn" <= GREATEST(on_date, f."joinedOn")
      ORDER BY y."employeeId", y."field", y."startsOn" DESC
    ) c
    GROUP BY c."employeeId"
  ) v ON v."employeeId" = e."id"
$$;

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '4_people' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
