// employee-timeline task 1 (AC-11): what the database itself refuses about promotions and added documents, and the way back to release 30.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { companyRows } from "../fixtures/company-rows";
import { peopleDb } from "../helpers/people";
import { EMPTY_STORY, hasTestDb, prismaCli } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  for (const c of ["home", "other"] as const) for (const sql of companyRows(c)) await d.query(sql);
});
after(async () => { await d?.close(); });
const no = (sql: string, why: RegExp) => assert.rejects(d.query(sql), why, sql);
const undo = () => prismaCli(["db", "execute", "--file", "prisma/migrations/9p_story/undo.sql", "--url", d.url], d.url);
const change = (id: string, field: string, item: string | null, promotion: boolean) =>
  `INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "startsOn", reason, "createdById", promotion) VALUES ('${id}', 'home-person', '${field}', ${item ? `'${item}'` : "NULL"}, '2027-03-01', 'x', 'home-hr', ${promotion})`;
type F = { purpose?: string; type?: string; sha?: string; number?: string; added?: boolean; dated?: string; promoted?: string };
const file = (id: string, x: F) => {
  const q = (s?: string) => (s ? `'${s}'` : "NULL");
  return `INSERT INTO "EmployeeFile"(id, "employeeId", purpose, name, type, size, sha256, data, "createdById", number, added, "datedOn", "promotedOn")
    VALUES ('${id}', 'home-person', '${x.purpose ?? "OFFER"}', 'n.pdf', '${x.type ?? "pdf"}', 1, '${x.sha ?? id}', 'x', 'home-hr', ${q(x.number)}, ${x.added ?? true}, ${q(x.dated)}, ${q(x.promoted)})`;
};

test("only a job or a grade can be a promotion, and the rest of what was said still can't be rewritten", opts, async () => {
  await no(change("p1", "DEPARTMENT", null, true), /EmploymentChange_promotion_check/);
  await d.query(change("p1", "GRADE", "g4", true));
  await d.query(`UPDATE "EmploymentChange" SET promotion = false WHERE id = 'p1'`);
  await d.query(`UPDATE "EmploymentChange" SET promotion = true WHERE id = 'p1'`);
  await no(`UPDATE "EmploymentChange" SET reason = 'y' WHERE id = 'p1'`, /cannot be rewritten/);
});

test("an added document has a day and no number; only an added one may be a picture", opts, async () => {
  await no(file("f", {}), /EmployeeFile_added_check/);
  await no(file("f", { dated: "2021-01-01", number: "2026-00099" }), /EmployeeFile_added_check/);
  await no(file("f", { added: false }), /EmployeeFile_added_check/);
  await no(file("f", { purpose: "GENERAL", dated: "2021-01-01" }), /EmployeeFile_added_check/);
  await no(file("f", { purpose: "CONFIRMATION", added: false, type: "png" }), /EmployeeFile_type_check/);
  await no(file("f", { dated: "2021-01-01", type: "docx" }), /EmployeeFile_type_check/);
  await no(file("f", { purpose: "NOTES", dated: "2021-01-01" }), /EmployeeFile_(added|purpose)_check/);
  await d.query(file("f1", { dated: "2021-01-01", type: "png", sha: "same" }));
  await no(file("f2", { dated: "2022-01-01", sha: "same" }), /already exists/);
});

test("a promotion letter made here names the day of its promotion", opts, async () => {
  await no(file("m", { purpose: "PROMOTION", added: false }), /EmployeeFile_promoted_check/);
  await no(file("m", { purpose: "PROMOTION", dated: "2021-01-01", promoted: "2021-01-01" }), /EmployeeFile_promoted_check/);
  await d.query(file("m", { purpose: "PROMOTION", added: false, promoted: "2027-03-01" }));
  await d.query(file("m2", { purpose: "PROMOTION", dated: "2021-01-01" }));
});

test("the undo is refused while there is something to lose, and can be run again", opts, async () => {
  assert.match(undo().out, /promotions or added documents exist/);
  for (const sql of EMPTY_STORY) await d.query(sql);
  const u = undo();
  assert.equal(u.code, 0, u.out);
  const again = prismaCli(["migrate", "deploy"], d.url);
  assert.equal(again.code, 0, again.out);
});
