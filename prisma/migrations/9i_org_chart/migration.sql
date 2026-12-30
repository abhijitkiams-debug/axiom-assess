-- Release 20: the organisation chart (specs/features/hr-home, DESIGN section 4). One new table and one new column, locked like the rest (3_lock). Runs after 9h_helpdesk.
-- Way back: redeploy release 19, which never reads them; what is stored waits. undo.sql takes them away.

-- The links briefly stop reads and writes of these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Who to go to in a department. They need not be anyone's manager.
ALTER TABLE "OrgItem" ADD COLUMN "headId" TEXT,
    ADD CONSTRAINT "OrgItem_headId_check" CHECK ("headId" IS NULL OR "kind" = 'DEPARTMENT'),
    ADD CONSTRAINT "OrgItem_headId_fkey" FOREIGN KEY ("headId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "OrgItem_headId_idx" ON "OrgItem"("headId");

-- A person's own photo, sealed. A table of its own, so that no list of people loads it.
CREATE TABLE "EmployeePhoto" (
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "EmployeePhoto_pkey" PRIMARY KEY ("employeeId"),
    CONSTRAINT "EmployeePhoto_type_check" CHECK ("type" = 'jpg'),
    CONSTRAINT "EmployeePhoto_size_check" CHECK ("size" BETWEEN 1 AND 307200),
    CONSTRAINT "EmployeePhoto_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "EmployeePhoto" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "EmployeePhoto" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "EmployeePhoto" TO axiom_app;
CREATE TRIGGER "company_link_employeeId" BEFORE INSERT OR UPDATE OF "employeeId" ON "EmployeePhoto" FOR EACH ROW EXECUTE FUNCTION app_check_link('employeeId', 'Employee', 'id');
CREATE TRIGGER "company_link_headId" BEFORE INSERT OR UPDATE OF "headId" ON "OrgItem" FOR EACH ROW EXECUTE FUNCTION app_check_link('headId', 'Employee', 'id');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9i_org_chart' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
