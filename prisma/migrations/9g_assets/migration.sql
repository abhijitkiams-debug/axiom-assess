-- Release 17: desks and assets (specs/features/run-the-day, DESIGN sections 2 and 5; ADR-011). Five new tables, locked like the rest (3_lock), and a
-- desk as the owner of a joining or exit task. Runs after 9f_policies. Way back: undo.sql.
-- Release 16 keeps working on it, but knows nothing of desks. Before going back, give every task that belongs to a desk to HR.

-- The links briefly stop writes to these tables. Waiting for that is limited to 5 seconds; after it nothing waits.
SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "ImportBatch" IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE "JoiningTask", "ExitTask" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

-- A named team, such as IT. "locationId": whose holidays count for its working days. "lettersWait": letters of someone who leaves wait for its items.
CREATE TABLE "Desk" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "locationId" TEXT,
    "lettersWait" BOOLEAN NOT NULL DEFAULT false,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Desk_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Desk_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- Someone counts only while they work here and can sign in; that is worked out, not kept.
CREATE TABLE "DeskMember" (
    "id" TEXT NOT NULL,
    "deskId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "lead" BOOLEAN NOT NULL DEFAULT false,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "DeskMember_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeskMember_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "Desk"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeskMember_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- "details": up to eight to fill in for each item, each { id, name }.
CREATE TABLE "AssetKind" (
    "id" TEXT NOT NULL,
    "deskId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '[]',
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "AssetKind_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssetKind_details_check" CHECK (jsonb_typeof("details") = 'array' AND jsonb_array_length("details") <= 8),
    CONSTRAINT "AssetKind_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "Desk"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- "details": what was filled in, by the id of the kind's detail. Who has it, and whether it is in stock, is its last entry and nowhere else.
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "kindId" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "locationId" TEXT,
    "importId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Asset_kindId_fkey" FOREIGN KEY ("kindId") REFERENCES "AssetKind"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "Asset_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "OrgItem"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT "Asset_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- An item's line (D6). "state" and "holderId" are as they are after it. A lost item, or one someone says they never got, keeps their name until
-- the desk settles it. The number is unique in the line, so of two people who act at once one is refused (AC-B1).
CREATE TABLE "AssetEntry" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "step" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "holderId" TEXT,
    "on" DATE NOT NULL,
    "condition" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT NOT NULL DEFAULT COALESCE(app_company(), 'home'::text),
    CONSTRAINT "AssetEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AssetEntry_step_check" CHECK ("step" IN ('ADDED', 'GIVEN', 'CONFIRMED', 'NOT_RECEIVED', 'DAMAGED', 'KEPT', 'RETURNED', 'LOST', 'FOUND', 'REPAIR', 'REPAIRED', 'RETIRED')),
    CONSTRAINT "AssetEntry_state_check" CHECK ("state" IN ('STOCK', 'WITH', 'NOT_RECEIVED', 'REPAIR', 'LOST', 'RETIRED')),
    CONSTRAINT "AssetEntry_holder_check" CHECK (("state" IN ('WITH', 'NOT_RECEIVED', 'LOST')) = ("holderId" IS NOT NULL)),
    CONSTRAINT "AssetEntry_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssetEntry_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE
);

-- A fourth owner. "kindId": the kind of item a joiner needs on the first day (FR-B9).
ALTER TABLE "JoiningTask" ADD COLUMN "deskId" TEXT, ADD COLUMN "kindId" TEXT,
  DROP CONSTRAINT "JoiningTask_owner_check",
  ADD CONSTRAINT "JoiningTask_owner_check" CHECK ("owner" IN ('HR', 'MANAGER', 'PERSON', 'DESK') AND ("owner" = 'PERSON') = ("ownerId" IS NOT NULL) AND ("owner" = 'DESK') = ("deskId" IS NOT NULL)),
  ADD CONSTRAINT "JoiningTask_kind_check" CHECK ("kindId" IS NULL OR "owner" = 'DESK'),
  ADD CONSTRAINT "JoiningTask_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "Desk"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
  ADD CONSTRAINT "JoiningTask_kindId_fkey" FOREIGN KEY ("kindId") REFERENCES "AssetKind"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "ExitTask" ADD COLUMN "deskId" TEXT,
  DROP CONSTRAINT "ExitTask_owner_check",
  ADD CONSTRAINT "ExitTask_owner_check" CHECK ("owner" IN ('HR', 'MANAGER', 'PERSON', 'DESK') AND ("owner" = 'PERSON') = ("ownerId" IS NOT NULL) AND ("owner" = 'DESK') = ("deskId" IS NOT NULL)),
  ADD CONSTRAINT "ExitTask_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "Desk"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Desk_companyId_name_key" ON "Desk"("companyId", "name");
CREATE INDEX "Desk_locationId_idx" ON "Desk"("locationId");
CREATE UNIQUE INDEX "DeskMember_deskId_employeeId_key" ON "DeskMember"("deskId", "employeeId");
CREATE UNIQUE INDEX "DeskMember_one_lead" ON "DeskMember"("deskId") WHERE "lead";
CREATE INDEX "DeskMember_employeeId_idx" ON "DeskMember"("employeeId");
CREATE UNIQUE INDEX "AssetKind_companyId_name_key" ON "AssetKind"("companyId", "name");
CREATE INDEX "AssetKind_deskId_idx" ON "AssetKind"("deskId");
CREATE UNIQUE INDEX "Asset_tag_key" ON "Asset"("companyId", lower("tag"));
CREATE INDEX "Asset_kindId_idx" ON "Asset"("kindId");
CREATE INDEX "Asset_locationId_idx" ON "Asset"("locationId");
CREATE INDEX "Asset_importId_idx" ON "Asset"("importId");
CREATE UNIQUE INDEX "AssetEntry_assetId_seq_key" ON "AssetEntry"("assetId", "seq");
CREATE INDEX "AssetEntry_holderId_idx" ON "AssetEntry"("holderId");
CREATE INDEX "JoiningTask_deskId_idx" ON "JoiningTask"("deskId");
CREATE INDEX "JoiningTask_kindId_idx" ON "JoiningTask"("kindId");
CREATE INDEX "ExitTask_deskId_idx" ON "ExitTask"("deskId");

-- The lock and the link checks, exactly as 3_lock gives every other table; for the two older tables only the checks of the new links.
DO $$
DECLARE
  r RECORD;
  added TEXT[] := ARRAY['Desk', 'DeskMember', 'AssetKind', 'Asset', 'AssetEntry'];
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
    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace
      AND (ch.relname = ANY (added) OR (ch.relname IN ('JoiningTask', 'ExitTask') AND a.attname IN ('deskId', 'kindId')))
  LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF %I ON %I FOR EACH ROW EXECUTE FUNCTION app_check_link(%L, %L, %L)',
      'company_link_' || r.col, r.col, r.child, r.col, r.parent, r.key);
  END LOOP;
END $$;

-- An item's history is never edited (D6, BR-5). An entry is the next in its line, on the day of the one before it or later, and goes only with its item.
CREATE FUNCTION asset_keep_entry() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  prev RECORD;
BEGIN
  IF TG_OP = 'UPDATE' OR (TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM "Asset" WHERE "id" = OLD."assetId")) THEN
    RAISE EXCEPTION 'an item''s history cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT "seq", "on" INTO prev FROM "AssetEntry" WHERE "assetId" = NEW."assetId" ORDER BY "seq" DESC LIMIT 1;
  IF NEW."seq" > COALESCE(prev."seq", 0) + 1 OR NEW."seq" < 1 THEN
    RAISE EXCEPTION 'this is not the next in its line' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."on" < prev."on" THEN
    RAISE EXCEPTION 'this day is before the entry before it' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER asset_keep_entry BEFORE INSERT OR UPDATE OR DELETE ON "AssetEntry" FOR EACH ROW EXECUTE FUNCTION asset_keep_entry();

-- Only undoing an import deletes items, and only those that did nothing but come in and be given out by it.
CREATE FUNCTION asset_keep_item() RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF OLD."importId" IS NULL OR EXISTS (SELECT 1 FROM "AssetEntry" WHERE "assetId" = OLD."id" AND "step" NOT IN ('ADDED', 'GIVEN')) THEN
    RAISE EXCEPTION 'this item has a history' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER asset_keep_item BEFORE DELETE ON "Asset" FOR EACH ROW EXECUTE FUNCTION asset_keep_item();

-- Recorded in the same transaction as the change, so "unfinished" always means "nothing was applied" (scripts/migrate.mjs).
DO $$ BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    UPDATE "_prisma_migrations" SET "finished_at" = now(), "applied_steps_count" = 1
    WHERE "migration_name" = '9g_assets' AND "finished_at" IS NULL AND "rolled_back_at" IS NULL;
  END IF;
END $$;
