-- Before going back to the release before 33, which doesn't know accounts with a company's own role and fails on every page that lists users.
-- Someone who is also an employee keeps their own record; every other one is switched off. The roles, and what each account was given, are kept.
-- With release 33 in place again: give them their role on Users, and switch them on.
-- Redeploy the release before right after this, and run it once more when that is up, in case someone was added in between.
-- Run with: npx prisma db execute --file prisma/migrations/9q_roles/before-going-back.sql --schema prisma/schema.prisma
BEGIN;

UPDATE "User" u SET "role" = 'EMPLOYEE' WHERE "role" = 'STAFF' AND EXISTS (SELECT 1 FROM "Employee" e WHERE e."userId" = u."id");
UPDATE "User" SET "role" = 'VIEWER', "active" = false WHERE "role" = 'STAFF';

COMMIT;
