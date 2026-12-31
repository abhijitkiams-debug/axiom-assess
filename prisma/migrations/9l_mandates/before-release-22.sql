-- Before going back to release 22, which doesn't know recruiters and fails on every page that lists users, and which would put open mandates on the public
-- jobs page. A recruiter who is also an employee keeps their own record; every other one is switched off. Open mandates are put on hold.
-- With release 24 in place again: make them recruiters on Users, and lift the holds.
-- Redeploy release 22 right after this, and run it once more when that is up, in case someone was added in between.
-- Run with: npx prisma db execute --file prisma/migrations/9l_mandates/before-release-22.sql --schema prisma/schema.prisma
BEGIN;

UPDATE "User" u SET "role" = 'EMPLOYEE' WHERE "role" = 'RECRUITER' AND EXISTS (SELECT 1 FROM "Employee" e WHERE e."userId" = u."id");
UPDATE "User" SET "role" = 'VIEWER', "active" = false WHERE "role" = 'RECRUITER';

WITH held AS (
  UPDATE "Opening" o SET "state" = 'PAUSED' FROM "Mandate" m WHERE m."openingId" = o."id" AND o."state" = 'OPEN' RETURNING m."id"
)
UPDATE "Mandate" SET "holds" = "holds" || jsonb_build_array(jsonb_build_object('from', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD'), 'to', NULL))
WHERE "id" IN (SELECT "id" FROM held);

COMMIT;
