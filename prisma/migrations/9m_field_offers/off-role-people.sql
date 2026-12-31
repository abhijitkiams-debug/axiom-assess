-- For going back to release 24: everyone an agency employs, who would then count as your own, for leave, attendance and policies too. Changes nothing.
-- Run with psql, as the database's owner: psql "$DATABASE_URL" -f prisma/migrations/9m_field_offers/off-role-people.sql
SELECT c."name" AS company, e."number", e."name", f."name" AS employer, p."joinedOn", p."lastDay"
FROM "EmploymentPeriod" p JOIN "Employee" e ON e."id" = p."employeeId" JOIN "FieldItem" f ON f."id" = p."employerId" JOIN "Company" c ON c."id" = p."companyId"
WHERE p."lastDay" IS NULL OR p."lastDay" >= current_date ORDER BY 1, 3, 2;
