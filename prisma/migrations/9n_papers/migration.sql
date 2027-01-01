-- Release 26: consent, papers and audit packs (specs/features/field-hiring, DESIGN-PART-B section 4). Three new tables, locked like the rest (3_lock), and
-- one column that says no for every mandate of today. No row of today changes. Runs after 9m_field_offers.
-- Way back: redeploy release 25, which runs with this in place. It doesn't delete papers on their day. undo.sql takes it all away.

-- The new column and links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Application", "Mandate" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Whether this lender wants a police verification.
ALTER TABLE "Mandate" ADD COLUMN "verification" BOOLEAN NOT NULL DEFAULT false;

-- The yes. A row here is the consent; taking it back deletes the row, and every paper with it.
CREATE TABLE "FieldIdentity" (
    "applicationId" TEXT NOT NULL,
    "consentText" TEXT NOT NULL, -- the words they agreed to
    "consentAt" TIMESTAMP(3) NOT NULL,
    "pan" TEXT, -- sealed for "field-pan:<applicationId>" (ADR-008)
    "panPrint" TEXT, -- a keyed fingerprint, to find the same PAN on somebody else
    "aadhaar" TEXT, -- the last four digits, sealed for "field-aadhaar:<applicationId>"; the whole number is kept nowhere (D9)
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "FieldIdentity_pkey" PRIMARY KEY ("applicationId"),
    CONSTRAINT "FieldIdentity_consentText_check" CHECK (btrim("consentText") <> ''),
    CONSTRAINT "FieldIdentity_pan_check" CHECK (("pan" IS NULL) = ("panPrint" IS NULL)),
    CONSTRAINT "FieldIdentity_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "FieldIdentity_panPrint_idx" ON "FieldIdentity"("panPrint");

CREATE TABLE "Paper" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "askId" TEXT NOT NULL, -- which one of the list
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL, -- pdf | jpg | png | docx
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "data" BYTEA, -- sealed for "paper:<id>"; empty once an uncovered Aadhaar was deleted
    "issuedOn" DATE,
    "expiresOn" DATE,
    "state" TEXT NOT NULL DEFAULT 'WAITING',
    "why" TEXT, -- it is asked for again
    "addedById" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Paper_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Paper_state_check" CHECK ("state" IN ('WAITING', 'ACCEPTED', 'AGAIN')),
    CONSTRAINT "Paper_data_check" CHECK ("data" IS NOT NULL OR "state" = 'AGAIN'),
    CONSTRAINT "Paper_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "FieldIdentity"("applicationId") ON DELETE CASCADE ON UPDATE CASCADE
);
ALTER TABLE "Paper" ALTER COLUMN "data" SET STORAGE EXTERNAL; -- sealed bytes don't get smaller
CREATE INDEX "Paper_applicationId_idx" ON "Paper"("applicationId");
-- The one in use, and beside it the one that is to replace it.
CREATE UNIQUE INDEX "Paper_one_accepted" ON "Paper"("applicationId", "askId") WHERE "state" = 'ACCEPTED';
CREATE UNIQUE INDEX "Paper_one_open" ON "Paper"("applicationId", "askId") WHERE "state" <> 'ACCEPTED';

-- What went out. By IDs and fingerprints, so it says nothing about somebody who has since been deleted.
CREATE TABLE "Pack" (
    "id" TEXT NOT NULL,
    "forWhom" TEXT NOT NULL,
    "picked" JSONB NOT NULL, -- Pick in src/lib/field/packs.ts, and whether only complete people were taken
    "files" JSONB NOT NULL, -- [{ part, applicationId, paperId, sha256, size }]
    "parts" INTEGER NOT NULL,
    "byId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Pack_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Pack_forWhom_check" CHECK (btrim("forWhom") <> '')
);
CREATE INDEX "Pack_at_idx" ON "Pack"("at");
CREATE FUNCTION paper_keep_pack() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'a pack cannot be changed' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER paper_keep_pack BEFORE UPDATE ON "Pack" FOR EACH ROW WHEN (NEW IS DISTINCT FROM OLD) EXECUTE FUNCTION paper_keep_pack();

-- The lock and the link checks, exactly as 3_lock gives every other table.
ALTER TABLE "FieldIdentity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Paper" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Pack" ENABLE ROW LEVEL SECURITY;
CREATE POLICY company ON "FieldIdentity" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "Paper" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
CREATE POLICY company ON "Pack" USING ("companyId" = app_company()) WITH CHECK ("companyId" = app_company());
GRANT SELECT, INSERT, UPDATE, DELETE ON "FieldIdentity", "Paper", "Pack" TO axiom_app;
CREATE TRIGGER "company_link_applicationId" BEFORE INSERT OR UPDATE OF "applicationId" ON "FieldIdentity" FOR EACH ROW EXECUTE FUNCTION app_check_link('applicationId', 'Application', 'id');
CREATE TRIGGER "company_link_applicationId" BEFORE INSERT OR UPDATE OF "applicationId" ON "Paper" FOR EACH ROW EXECUTE FUNCTION app_check_link('applicationId', 'FieldIdentity', 'applicationId');

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9n_papers' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
