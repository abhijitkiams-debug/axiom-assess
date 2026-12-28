-- Release 9: joining (specs/features/offer-and-join, DESIGN section 2, Part B). Two new tables, locked like the rest (3_lock), and three
-- new empty columns on OfferFile. No existing value changes, so release 8 keeps working on it. Way back: undo.sql.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "Offer", "OfferFile" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- Nobody joins without a record, and a record is named only by someone who joined (BR-3).
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_joined_check" CHECK (("state" = 'JOINED') = ("employeeId" IS NOT NULL));

-- Documents and appointment letters are kept like offer letters: sealed, each bound to its own row (ADR-008).
ALTER TABLE "OfferFile"
    ADD COLUMN "documentId" TEXT,
    ADD COLUMN "review" TEXT,
    ADD COLUMN "reviewReason" TEXT,
    DROP CONSTRAINT "OfferFile_kind_check",
    ADD CONSTRAINT "OfferFile_kind_check" CHECK ("kind" IN ('LETTER', 'SIGNED', 'DOCUMENT', 'APPOINTMENT', 'APPOINTMENT_SIGNED')),
    ADD CONSTRAINT "OfferFile_document_check" CHECK (CASE "kind"
      WHEN 'DOCUMENT' THEN "documentId" IS NOT NULL AND "review" IS NOT NULL AND "review" IN ('WAITING', 'ACCEPTED', 'AGAIN') AND ("review" = 'AGAIN') = ("reviewReason" IS NOT NULL)
      ELSE "documentId" IS NULL AND "review" IS NULL AND "reviewReason" IS NULL END);

CREATE TABLE "Joining" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "joinOn" DATE NOT NULL,
    "moveReason" TEXT,
    "documents" JSONB NOT NULL DEFAULT '[]',
    "personalEmail" TEXT,
    "phone" TEXT,
    "birthDate" DATE,
    "address" TEXT,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "check" TEXT NOT NULL DEFAULT 'NOT_NEEDED',
    "checkNote" TEXT,
    "hold" TEXT,
    "letterId" TEXT,
    "signedId" TEXT,
    "signedAt" TIMESTAMP(3),
    "signedName" TEXT,
    "letterSha" TEXT,
    "passwordSetAt" TIMESTAMP(3),
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Joining_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Joining_check_check" CHECK ("check" IN ('NOT_NEEDED', 'IN_PROGRESS', 'CLEAR', 'CONCERN')),
    -- A signed appointment letter says when and how: by the person, with their name, or on paper, recorded by HR.
    CONSTRAINT "Joining_signed_check" CHECK (
      ("signedId" IS NULL AND "signedAt" IS NULL AND "signedName" IS NULL AND "letterSha" IS NULL AND "recordedById" IS NULL)
      OR ("signedId" IS NOT NULL AND "signedAt" IS NOT NULL AND (("recordedById" IS NOT NULL AND "signedName" IS NULL)
        OR ("recordedById" IS NULL AND "signedName" IS NOT NULL AND "letterSha" IS NOT NULL AND "letterId" IS NOT NULL)))),
    CONSTRAINT "Joining_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Joining_letterId_fkey" FOREIGN KEY ("letterId") REFERENCES "OfferFile"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "Joining_signedId_fkey" FOREIGN KEY ("signedId") REFERENCES "OfferFile"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE TABLE "JoiningTask" (
    "id" TEXT NOT NULL,
    "joiningId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "ownerId" TEXT,
    "days" INTEGER NOT NULL,
    "doneById" TEXT,
    "doneAt" TIMESTAMP(3),
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "JoiningTask_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "JoiningTask_owner_check" CHECK ("owner" IN ('HR', 'MANAGER', 'PERSON') AND ("owner" = 'PERSON') = ("ownerId" IS NOT NULL)),
    CONSTRAINT "JoiningTask_done_check" CHECK (("doneAt" IS NULL) = ("doneById" IS NULL)),
    CONSTRAINT "JoiningTask_joiningId_fkey" FOREIGN KEY ("joiningId") REFERENCES "Joining"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "JoiningTask_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Joining_offerId_key" ON "Joining"("offerId");
CREATE INDEX "Joining_letterId_idx" ON "Joining"("letterId");
CREATE INDEX "Joining_signedId_idx" ON "Joining"("signedId");
CREATE INDEX "JoiningTask_joiningId_idx" ON "JoiningTask"("joiningId");
CREATE INDEX "JoiningTask_ownerId_idx" ON "JoiningTask"("ownerId");

-- The lock and the link checks, exactly as 3_lock gives every other table.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['Joining', 'JoiningTask'];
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

-- As in 7_offers, and what a document was sent for stays too. Its review may change.
CREATE OR REPLACE FUNCTION offer_keep_file() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW."id", NEW."offerId", NEW."kind", NEW."name", NEW."type", NEW."size", NEW."sha256", NEW."createdById", NEW."createdAt", NEW."documentId")
     IS DISTINCT FROM (OLD."id", OLD."offerId", OLD."kind", OLD."name", OLD."type", OLD."size", OLD."sha256", OLD."createdById", OLD."createdAt", OLD."documentId")
     OR (NEW."data" IS NOT NULL AND NEW."data" IS DISTINCT FROM OLD."data") THEN
    RAISE EXCEPTION 'a stored offer file cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- A signed appointment letter stays as it was signed, like the answer to an offer (BR-4).
CREATE FUNCTION joining_keep_signed() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."signedId" IS NOT NULL AND (NEW."letterId", NEW."signedId", NEW."signedAt", NEW."signedName", NEW."letterSha", NEW."passwordSetAt", NEW."recordedById")
     IS DISTINCT FROM (OLD."letterId", OLD."signedId", OLD."signedAt", OLD."signedName", OLD."letterSha", OLD."passwordSetAt", OLD."recordedById") THEN
    RAISE EXCEPTION 'a signed appointment letter cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER joining_keep_signed BEFORE UPDATE ON "Joining" FOR EACH ROW EXECUTE FUNCTION joining_keep_signed();

-- Whoever accepted before this release: their joining, with the documents every company starts from (START_DOCUMENTS in src/lib/offers/setup.ts).
INSERT INTO "Joining"("id", "offerId", "joinOn", "documents", "companyId")
SELECT gen_random_uuid()::text, o."id", v."joinOn", '[
  {"id": "photo-id", "name": "Photo ID", "why": "To confirm who you are.", "required": true},
  {"id": "address-proof", "name": "Address proof", "why": "To confirm where you live.", "required": true},
  {"id": "qualification", "name": "Highest qualification", "why": "To confirm your education.", "required": true},
  {"id": "relieving-letter", "name": "Relieving letter from your last employer", "why": "To confirm that you have left your last job.", "required": false}
]'::jsonb, o."companyId"
FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o."id" AND v."number" = o."live"
WHERE o."state" = 'ACCEPTED';

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '8_joining' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
