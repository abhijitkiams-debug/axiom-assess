// hrms-foundation AC-B10: files laid out like four common HRMS exports import without editing. Made-up people.
// The layouts are ours, from what these products publish; each is to be checked against a real export before we claim support.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readGrid } from "../../src/lib/sheets";
import { dayOrder, findHeadings, matchColumns, suggestColumns, type Order } from "../../src/lib/people/import-read";
import { makePlan, type Item, type Words } from "../../src/lib/people/import-plan";

const items: Item[] = ([["LEGAL_ENTITY", "Acme India"], ["LOCATION", "Pune"], ["LOCATION", "Bengaluru"], ["DEPARTMENT", "Risk"], ["DESIGNATION", "Analyst"], ["DESIGNATION", "Risk Head"], ["GRADE", "G3"]] as const).map(([kind, name]) => ({ id: name, kind, name, code: null, retiredOn: null }));
const run = async (csv: string[], order: Order | null, same: Record<string, string> = {}, words: Words = {}) => {
  const [sheet] = await readGrid(Buffer.from(csv.join("\n")), "export.csv", { maxRows: 5000 });
  const { row } = findHeadings([sheet]);
  const at = sheet.rows.findIndex((r) => r.row === row);
  const columns = suggestColumns(sheet.rows[at].cells, "PEOPLE", {}, sheet.rows.slice(at + 1).map((r) => r.cells));
  const { rows, skipped } = matchColumns(sheet.rows, row, { kind: "PEOPLE", columns, order, same, today: "2026-12-25" });
  const plan = makePlan({ kind: "PEOPLE", payload: { own: false, people: rows, history: [], earlier: [], structure: [] }, items, people: [], words, take: new Set(), selves: [], today: "2026-12-25" });
  return { skipped, lines: plan.lines, meera: plan.after.find((p) => p.name === "Meera Rao")!, priya: plan.after.find((p) => p.name === "Priya Nair")! };
};
function good({ lines, meera, priya }: Awaited<ReturnType<typeof run>>, status = "left") {
  assert.deepEqual(lines.map((l) => [l.state, l.why]), [["new", []], ["new", []]]);
  assert.deepEqual([meera.periods[0].joinedOn, priya.periods[0].joinedOn], ["2020-01-04", "2023-06-12"]);
  assert.equal(priya.rows.find((r) => r.field === "MANAGER")?.value, meera.id);
  assert.equal(priya.periods[0].lastDay, status === "left" ? "2026-11-30" : null);
}

test("Keka: day-month-name dates, several headings we don't hold", async () => {
  const r = await run([
    "Employee Number,Display Name,Full Name,Work Email,Date Of Birth,Mobile Phone,Date Joined,Legal Entity,Business Unit,Department,Location,Job Title,Worker Type,Reporting To,Reporting Manager Employee Number,Employment Status,Last Working Day,Annual CTC,PAN Number",
    "K-02,Priya,Priya Nair,priya@example.test,03-Feb-1995,9800000002,12-Jun-2023,Acme India,Lending,Risk,Pune,Analyst,Permanent,Meera Rao,K-01,Relieved,30-Nov-2026,900000,ABCDE1234F",
    "K-01,Meera,Meera Rao,meera@example.test,01-Mar-1985,9800000001,04-Jan-2020,Acme India,Lending,Risk,Pune,Risk Head,Permanent,,,Working,,1900000,ABCDE1234G",
  ], null);
  good(r);
  assert.deepEqual(r.skipped, ["Display Name", "Business Unit", "Reporting To", "Annual CTC", "PAN Number"]);
});

test("Darwinbox: names in parts, day-first dates", async () => {
  const csv = [
    "Employee ID,First Name,Middle Name,Last Name,Company Email ID,Date of Joining,Group Company,Department Name,Office Location,Designation Name,Band,Employee Type,Direct Manager Employee ID,Direct Manager Name,Date of Exit,Employee Status",
    "D002,Priya,,Nair,priya@example.test,12-06-2023,Acme India,Risk,Pune,Analyst,G3,Permanent,D001,Meera Rao,30-11-2026,Inactive",
    "D001,Meera,,Rao,meera@example.test,04-01-2020,Acme India,Risk,Pune,Risk Head,G3,Permanent,,,,Active",
  ];
  assert.equal(dayOrder(["30-11-2026"]), "dmy");
  good(await run(csv, "dmy"));
});

test("greytHR: a title above the headings, and no legal entity", async () => {
  const csv = [
    "Employee Master Report,,,,,,,,,,",
    "Generated on 25 Dec 2026,,,,,,,,,,",
    "Employee No,Employee Name,Email,Join Date,Leaving Date,Status,Location,Department,Designation,Manager Employee No,Employment Type",
    "00002,Priya Nair,priya@example.test,12 Jun 2023,30 Nov 2026,Resigned,Pune,Risk,Analyst,00001,Regular",
    "00001,Meera Rao,meera@example.test,04 Jan 2020,,Confirmed,Pune,Risk,Risk Head,,Regular",
  ];
  // "Resigned" may mean gone or on notice, so it is asked about once.
  assert.match((await run(csv, null, { LEGAL_ENTITY: "Acme India" })).lines[0].why.join(), /Status “Resigned” is not a word we know/);
  good(await run(csv, null, { LEGAL_ENTITY: "Acme India" }, { status: { resigned: "left" } }));
});

test("Zoho People: the manager as a name with the number after it", async () => {
  good(await run([
    "EmployeeID,First Name,Last Name,Email address,Department,Location,Title,Reporting To,Date of joining,Employee Status,Employee type,Date of exit,Added By",
    "Z2,Priya,Nair,priya@example.test,Risk,Pune,Analyst,Meera Rao Z1,12-Jun-2023,Active,Permanent,,admin",
    "Z1,Meera,Rao,meera@example.test,Risk,Pune,Risk Head,,04-Jan-2020,Active,Permanent,,admin",
  ], null, { LEGAL_ENTITY: "Acme India" }), "active");
});
