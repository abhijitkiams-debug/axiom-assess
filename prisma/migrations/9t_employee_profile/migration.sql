-- Release 36: an employee's About, identity and papers (specs/features/employee-profile, DESIGN section 1). Three new tables, locked like the rest (3_lock),
-- and one empty column on "EmployeePrivate". No row of today changes. Runs after 9s_apply_form.
-- Way back: redeploy the release before, which runs with this in place. It deletes none of it on its day. undo.sql takes it away.

-- The new column and links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "EmployeePrivate" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

ALTER TABLE "EmployeePrivate" ADD COLUMN "more" TEXT; -- the further details a company switched on, sealed for "employee-more:<employeeId>"

-- What somebody tells about themselves: one document in the shape of the application form (ADR-018).
CREATE TABLE "EmployeeProfile" (
    "employeeId" TEXT NOT NULL,
    "profile" JSONB NOT NULL,
    "fromId" TEXT, -- the application it was copied from; no link, since that one goes on its own day
    "version" INTEGER NOT NULL DEFAULT 1, -- every save names the version it started from
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeeProfile_pkey" PRIMARY KEY ("employeeId"),
    CONSTRAINT "EmployeeProfile_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The yes. A row here is the consent; without it there is no number and no paper (ADR-019).
CREATE TABLE "EmployeeIdentity" (
    "employeeId" TEXT NOT NULL,
    "consentText" TEXT NOT NULL, -- the words they agreed to
    "consentAt" TIMESTAMP(3) NOT NULL,
    "onPaperById" TEXT, -- who in HR says that they agreed on paper; empty: they did it here
    "pan" TEXT, -- sealed for "employee-pan:<employeeId>" (ADR-008)
    "panPrint" TEXT, -- the fingerprint "FieldIdentity" keeps, so that the same PAN is found in either
    "aadhaar" TEXT, -- the last four digits, sealed for "employee-aadhaar:<employeeId>"; the whole number is kept nowhere
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeeIdentity_pkey" PRIMARY KEY ("employeeId"),
    CONSTRAINT "EmployeeIdentity_consentText_check" CHECK (btrim("consentText") <> ''),
    CONSTRAINT "EmployeeIdentity_pan_check" CHECK (("pan" IS NULL) = ("panPrint" IS NULL)),
    CONSTRAINT "EmployeeIdentity_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "EmployeeIdentity_panPrint_idx" ON "EmployeeIdentity"("panPrint");

CREATE TABLE "EmployeePaper" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "askId" TEXT NOT NULL, -- which one of the company's list
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL, -- pdf | jpg
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA, -- sealed for "employee-paper:<id>"; empty once an uncovered Aadhaar was deleted
    "issuedOn" DATE,
    "expiresOn" DATE,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "why" TEXT, -- it is asked for again
    "addedById" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeePaper_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EmployeePaper_state_check" CHECK ("state" IN ('WAITING', 'ACCEPTED', 'AGAIN')),
    CONSTRAINT "EmployeePaper_data_check" CHECK ("data" IS NOT NULL OR "state" = 'AGAIN'),
    CONSTRAINT "EmployeePaper_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "EmployeeIdentity"("employeeId") ON DELETE CASCADE ON UPDATE CASCADE
);
ALTER TABLE "EmployeePaper" ALTER COLUMN "data" SET STORAGE EXTERNAL; -- sealed bytes don't get smaller
CREATE INDEX "EmployeePaper_employeeId_idx" ON "EmployeePaper"("employeeId");
-- The one in use, and beside it the one that is to replace it.
CREATE UNIQUE INDEX "EmployeePaper_one_accepted" ON "EmployeePaper"("employeeId", "askId") WHERE "state" = 'ACCEPTED';
CREATE UNIQUE INDEX "EmployeePaper_one_open" ON "EmployeePaper"("employeeId", "askId") WHERE "state" <> 'ACCEPTED';

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "EmployeeProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeeIdentity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeePaper" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "EmployeeProfile" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "EmployeeIdentity" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "EmployeePaper" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "EmployeeProfile", "EmployeeIdentity", "EmployeePaper" TO axiom_app;
CREATE TRIGGER "company_link_employeeId" BEFORE INSERT OR UPDATE OF "employeeId" ON "EmployeeProfile" FOR EACH ROW EXECUTE FUNCTION app_check_link('employeeId', 'Employee', 'id');
CREATE TRIGGER "company_link_employeeId" BEFORE INSERT OR UPDATE OF "employeeId" ON "EmployeeIdentity" FOR EACH ROW EXECUTE FUNCTION app_check_link('employeeId', 'Employee', 'id');
CREATE TRIGGER "company_link_employeeId" BEFORE INSERT OR UPDATE OF "employeeId" ON "EmployeePaper" FOR EACH ROW EXECUTE FUNCTION app_check_link('employeeId', 'EmployeeIdentity', 'employeeId');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9t_employee_profile' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
