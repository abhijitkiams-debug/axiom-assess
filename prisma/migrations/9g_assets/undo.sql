-- Removes what release 17 added for desks and assets. Redeploy release 16 first: release 17 cannot run without it.
-- Refused once there is an item, or a joining or exit task for a desk (also in the lists everyone starts with), since it would be lost:
-- give the tasks to HR, and with items leave it, unused, and fix forward. Desks, their members and kinds of item go.
-- Run with: npx prisma db execute --file prisma/migrations/9g_assets/undo.sql --schema prisma/schema.prisma
BEGIN;

SET LOCAL statement_timeout = '5s';
LOCK TABLE "Employee", "OrgItem", "ImportBatch", "JoiningTask", "ExitTask", "Setting", "Desk", "DeskMember", "AssetKind", "Asset", "AssetEntry" IN ACCESS EXCLUSIVE MODE;
SET LOCAL statement_timeout = 0;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "Asset") OR EXISTS (SELECT 1 FROM "JoiningTask" WHERE "owner" = 'DESK') OR EXISTS (SELECT 1 FROM "ExitTask" WHERE "owner" = 'DESK')
    OR EXISTS (SELECT 1 FROM "Setting" WHERE "key" IN ('joining.tasks', 'exit.tasks') AND "value"::jsonb @> '[{"owner":"DESK"}]') THEN
    RAISE EXCEPTION 'items, or tasks for a desk, exist; undoing would lose them';
  END IF;
END $$;

DROP TRIGGER "company_link_deskId" ON "JoiningTask";
DROP TRIGGER "company_link_kindId" ON "JoiningTask";
DROP TRIGGER "company_link_deskId" ON "ExitTask";
ALTER TABLE "JoiningTask" DROP CONSTRAINT "JoiningTask_owner_check", DROP CONSTRAINT "JoiningTask_kind_check", DROP COLUMN "deskId", DROP COLUMN "kindId",
  ADD CONSTRAINT "JoiningTask_owner_check" CHECK ("owner" IN ('HR', 'MANAGER', 'PERSON') AND ("owner" = 'PERSON') = ("ownerId" IS NOT NULL));
ALTER TABLE "ExitTask" DROP CONSTRAINT "ExitTask_owner_check", DROP COLUMN "deskId",
  ADD CONSTRAINT "ExitTask_owner_check" CHECK ("owner" IN ('HR', 'MANAGER', 'PERSON') AND ("owner" = 'PERSON') = ("ownerId" IS NOT NULL));
DROP TABLE "AssetEntry", "Asset", "AssetKind", "DeskMember", "Desk";
DROP FUNCTION asset_keep_entry(), asset_keep_item();
-- Files of items that were never brought in, or taken out again: release 16 would list them as files of employees.
DELETE FROM "ImportBatch" WHERE "state"->>'kind' = 'ASSETS';

DELETE FROM "_prisma_migrations" WHERE "migration_name" = '9g_assets';
COMMIT;
