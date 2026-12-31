-- Before going back to release 21, which doesn't know "held" and could not open a page with one. Gives every held time back; booked interviews stay.
-- Nobody is lost: with release 22 in place again the plan proposes them a new time. Redeploy release 21 right after this, and run it once more when
-- that is up, in case a time was held in between.
-- Run with: npx prisma db execute --file prisma/migrations/9k_interview_times/release-held.sql --schema prisma/schema.prisma
UPDATE "InterviewBooking" SET "status" = 'CANCELLED', "why" = 'AGAIN' WHERE "status" = 'HELD';
