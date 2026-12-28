-- The numbers that must match before and after a release (specs/features/hrms-foundation/PLAN.md). Read-only.
-- One line per table: rows, records that are not ours, and a hash of every value except "companyId". Empty ones don't count, so a column a release adds is no change.
-- Save the output before and after, then `diff` the two. RateLimit changes by itself, so it is left out.
WITH counted AS (
  SELECT tablename::text AS name, query_to_xml(format($q$
    SELECT count(*) AS rows, count(*) FILTER (WHERE j->>'companyId' <> 'home') AS elsewhere, coalesce(md5(string_agg(h, '' ORDER BY h)), '-') AS hash
    FROM (SELECT to_jsonb(r) AS j, md5(jsonb_strip_nulls(to_jsonb(r) - 'companyId')::text) AS h FROM %I r) s$q$, tablename), false, true, '') AS x
  FROM pg_tables
  WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'RateLimit', 'Company', 'SupportAccess')
)
SELECT name AS "table", (xpath('/row/rows/text()', x))[1]::text::int AS "rows", (xpath('/row/elsewhere/text()', x))[1]::text::int AS elsewhere, (xpath('/row/hash/text()', x))[1]::text AS hash
FROM counted
UNION ALL SELECT 'dsa_variant_seq', last_value::int, 0, is_called::text FROM dsa_variant_seq -- its position, not rows
ORDER BY 1
