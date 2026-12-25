// hrms-foundation release 6, task 35: any sheet can be read, and nothing unclear is guessed (SPEC section 9, FR-B16, FR-B21).
import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { readGrid } from "../../src/lib/sheets";
import { dayOrder, findHeadings, isSensitive, matchColumns, parseDay, statusWord, suggestColumns, typeWord } from "../../src/lib/people/import-read";

const csv = (s: string) => readGrid(Buffer.from(s), "people.csv", { maxRows: 50 });
async function xlsx(fill: (ws: ExcelJS.Worksheet) => void) {
  const wb = new ExcelJS.Workbook();
  fill(wb.addWorksheet("People"));
  return readGrid(Buffer.from(await wb.xlsx.writeBuffer()), "people.xlsx", { maxRows: 50 });
}

test("title rows above the headings: the heading row is found, and rows keep their number in the file", async () => {
  const sheets = await xlsx((ws) => {
    ws.addRow(["Employee master report"]);
    ws.mergeCells("A1:D1");
    ws.addRow([]);
    ws.addRow(["Employee No", "Employee Name", "Date Of Join", "Location"]);
    ws.addRow(["0042", "Asha Rao", new Date(Date.UTC(2023, 5, 12)), "Pune"]);
  });
  assert.deepEqual(findHeadings(sheets), { sheet: 0, row: 3 });
  assert.deepEqual(sheets[0].rows.at(-1), { row: 4, cells: ["0042", "Asha Rao", "2023-06-12", "Pune"] });
});

test("leading zeros stay, from text, from a 0000 format and from CSV", async () => {
  const [s] = await xlsx((ws) => {
    ws.addRow(["Code"]);
    ws.addRow(["007"]);
    ws.addRow([7]).getCell(1).numFmt = "0000";
  });
  assert.deepEqual(s.rows.map((r) => r.cells[0]), ["Code", "007", "0007"]);
  assert.equal((await csv("Code\n0042"))[0].rows[1].cells[0], "0042");
});

test("cells merged down a column all carry the value that is shown", async () => {
  const [s] = await xlsx((ws) => {
    ws.addRow(["Code", "Department"]);
    ws.addRow(["1", "Risk"]);
    ws.addRow(["2"]);
    ws.mergeCells("B2:B3");
  });
  assert.equal(s.rows[2].cells[1], "Risk");
});

test("a CSV saved by an older Excel is read with its accents", async () => {
  const [s] = await readGrid(Buffer.from([0x4e, 0x0a, 0x4a, 0x6f, 0x73, 0xe9]), "p.csv", { maxRows: 5 });
  assert.equal(s.rows[1].cells[0], "José");
});

test("too many rows are refused", async () => {
  await assert.rejects(readGrid(Buffer.from("a\n".repeat(60)), "p.csv", { maxRows: 50 }), /Too many rows/);
});

test("dates: day first or month first is a choice; what is clear needs none", () => {
  assert.equal(parseDay("03/04/2026", "dmy"), "2026-04-03");
  assert.equal(parseDay("03/04/2026", "mdy"), "2026-03-04");
  for (const o of ["dmy", "mdy"] as const) {
    for (const s of ["2023-06-12", "12-Jun-2023", "12 June 2023", "Jun 12, 2023", "12-Jun-23", "2023-06-12T00:00:00", "2023/06/12", "45089"]) assert.equal(parseDay(s, o), "2023-06-12", `${s} ${o}`);
  }
  assert.equal(parseDay("12/06/2023 00:00:00", "dmy"), "2023-06-12");
  for (const s of ["31/02/2026", "13/13/2026", "soon", "2026", "12-Foo-2023"]) assert.equal(parseDay(s, "dmy"), null, s);
});

test("a two-digit year is read as the past for a birth date", () => {
  assert.equal(parseDay("12-Jun-93", "dmy", "2026-12-25"), "1993-06-12");
  assert.equal(parseDay("12-Jun-19", "dmy", "2012-12-25"), "1919-06-12");
});

test("the date order is suggested only when the file shows it", () => {
  assert.equal(dayOrder(["03/04/2026", "25/04/2026"]), "dmy");
  assert.equal(dayOrder(["03/04/2026", "04/25/2026"]), "mdy");
  assert.equal(dayOrder(["03/04/2026"]), null);
  assert.equal(dayOrder(["2026-04-03"]), "none");
});

test("columns are suggested from their headings; the manager's number beats the manager's name", () => {
  const h = ["Employee Number", "Display Name", "Work Email", "Date Of Joining", "Legal Entity", "Location", "Worker Type", "Reporting Manager", "Reporting Manager Employee Number", "Annual CTC", "Shoe size"];
  assert.deepEqual(suggestColumns(h, "PEOPLE"), ["number", "name", "workEmail", "joinedOn", "LEGAL_ENTITY", "LOCATION", "EMPLOYMENT_TYPE", null, "MANAGER", null, null]);
});

test("a manager column with only names in it is left for HR to decide; names with a number are fine", () => {
  const h = ["Employee ID", "Reporting To"];
  assert.deepEqual(suggestColumns(h, "PEOPLE", {}, [["1", "Meera Rao"], ["2", ""]]), ["number", null]);
  assert.deepEqual(suggestColumns(h, "PEOPLE", {}, [["1", "Meera Rao (E-7)"]]), ["number", "MANAGER"]);
});

test("in past job changes an empty cell says nothing, and None says there was none", () => {
  const r = matchColumns(grid([["Code", "From", "Dept", "Grade"], ["1", "2020-01-01", "None", ""]]), 1, { kind: "HISTORY", columns: ["number", "startsOn", "DEPARTMENT", "GRADE"], order: null, same: {}, today: "2026-12-25" });
  assert.deepEqual(r.rows[0].cells, { number: "1", startsOn: "2020-01-01", DEPARTMENT: "None", GRADE: "" });
});

test("a saved match wins over the suggestion, also for the second of two columns with one name", () => {
  assert.deepEqual(suggestColumns(["Code", "Unit", "Unit"], "PEOPLE", { code: "number", unit: "LOCATION", "unit#2": "DEPARTMENT" }), ["number", "LOCATION", "DEPARTMENT"]);
});

test("salary, bank and ID columns are named as such and never suggested", () => {
  for (const h of ["CTC", "Basic Salary", "Bank Account No", "IFSC Code", "PAN", "PAN Number", "AadhaarNo", "UAN", "PF Number", "monthly_gross"]) assert.ok(isSensitive(h), h);
  for (const h of ["Company", "Department", "Joining date", "Location", "Panel", "Designation"]) assert.ok(!isSensitive(h), h);
  assert.deepEqual(suggestColumns(["PAN", "Bank Name"], "PEOPLE"), [null, null]);
});

const grid = (rows: string[][]) => rows.map((cells, i) => ({ row: i + 1, cells }));
const BASE = ["Code", "Name", "Joined", "Entity", "Place", "Type"];
const PICK = ["number", "name", "joinedOn", "LEGAL_ENTITY", "LOCATION", "EMPLOYMENT_TYPE"] as const;

test("only matched columns are kept, and what is skipped is named", () => {
  const r = matchColumns(grid([[...BASE, "PAN", "Shoe size"], ["007", "Asha Rao", "03/04/2020", "Acme", "Pune", "Perm", "ABCDE1234F", "7"]]), 1, { kind: "PEOPLE", columns: [...PICK, null, null], order: "dmy", same: {}, today: "2026-12-25" });
  assert.deepEqual(r.rows, [{ row: 2, cells: { number: "007", name: "Asha Rao", joinedOn: "2020-04-03", LEGAL_ENTITY: "Acme", LOCATION: "Pune", EMPLOYMENT_TYPE: "Perm" }, bad: [] }]);
  assert.deepEqual(r.skipped, ["PAN", "Shoe size"]);
  assert.ok(!JSON.stringify(r).includes("ABCDE1234F"));
});

test("first, middle and last name make one name; dashes and N/A are empty; one value can stand for everyone", () => {
  const r = matchColumns(grid([["Code", "First", "Middle", "Last", "Joined", "Dept", "Place"], ["1", "Asha", "", "Rao", "2020-01-01", "N/A", "-"]]), 1, {
    kind: "PEOPLE", columns: ["number", "firstName", "middleName", "lastName", "joinedOn", "DEPARTMENT", "LOCATION"], order: null, same: { LEGAL_ENTITY: "Acme", EMPLOYMENT_TYPE: "Permanent" }, today: "2026-12-25",
  });
  assert.deepEqual(r.rows[0].cells, { number: "1", name: "Asha Rao", joinedOn: "2020-01-01", DEPARTMENT: "", LOCATION: "", LEGAL_ENTITY: "Acme", EMPLOYMENT_TYPE: "Permanent" });
});

test("a date that cannot be read is a problem of its row, not of the file", () => {
  const r = matchColumns(grid([BASE, ["1", "A", "soon", "Acme", "Pune", "Perm"], ["2", "B", "2020-01-01", "Acme", "Pune", "Perm"]]), 1, { kind: "PEOPLE", columns: [...PICK], order: null, same: {}, today: "2026-12-25" });
  assert.deepEqual(r.rows.map((x) => x.bad), [["Joining date “soon” is not a date we can read."], []]);
});

test("what must be settled first is asked: missing columns, one column twice, the date order", () => {
  const go = (columns: (string | null)[], order: "dmy" | null = "dmy") => () => matchColumns(grid([BASE, ["1", "A", "03/04/2020", "Acme", "Pune", "Perm"]]), 1, { kind: "PEOPLE", columns: columns as never, order, same: {}, today: "2026-12-25" });
  assert.throws(go([null, "name", "joinedOn", "LEGAL_ENTITY", "LOCATION", "EMPLOYMENT_TYPE"]), /employee number/i);
  assert.throws(go(["number", "name", "joinedOn", "LEGAL_ENTITY", "LOCATION", null]), /employment type/i);
  assert.throws(go(["number", "name", "joinedOn", "LOCATION", "LOCATION", "EMPLOYMENT_TYPE"]), /Two columns/);
  assert.throws(go([...PICK], null), /day or the month/);
});

test("a cell our own export guarded against formulas comes back as it was", () => {
  const r = matchColumns(grid([[...BASE, "Phone"], ["1", "A", "2020-01-01", "Acme", "Pune", "Perm", "'+91 98000 00000"]]), 1, { kind: "PEOPLE", columns: [...PICK, "phone"], order: null, same: {}, today: "2026-12-25" });
  assert.equal(r.rows[0].cells.phone, "+91 98000 00000");
});

test("common words for type and status are known; an unclear one is not guessed", () => {
  assert.deepEqual(["Perm", "Full Time", "INTERN", "Fixed-term", "Consultant", "Contract"].map(typeWord), ["PERMANENT", "PERMANENT", "INTERN", "FIXED_TERM", "CONTRACTOR", null]);
  assert.deepEqual(["Working", "Relieved", "Serving Notice", "Not joined", "Paused"].map(statusWord), ["active", "left", "notice", "joining", null]);
});

test("FTE is a permanent employee; Contract could mean two things, so it is asked about", () => {
  assert.equal(typeWord("FTE"), "PERMANENT");
  assert.equal(typeWord("Contract"), null);
});

test("one enormous cell cannot hold up the server", () => {
  const t = Date.now();
  for (const cell of ["T".repeat(60_000), "1".repeat(60_000) + "x", " ".repeat(60_000) + "x"]) {
    assert.equal(parseDay(cell, "dmy"), null);
    assert.equal(dayOrder([cell]), "none");
  }
  assert.ok(Date.now() - t < 300, `${Date.now() - t} ms`);
});

test("Na, Nil and None are names", () => {
  const m = (last: string) => matchColumns([{ row: 1, cells: ["no", "first", "last", "joined"] }, { row: 2, cells: ["1", "Priya", last, "2024-01-01"] }], 1,
    { kind: "PEOPLE", columns: ["number", "firstName", "lastName", "joinedOn"], order: null, same: { LEGAL_ENTITY: "a", LOCATION: "b", EMPLOYMENT_TYPE: "c" }, today: "2026-01-01" }).rows[0].cells.name;
  assert.deepEqual(["Na", "Nil", "None", "-", "N/A", "NULL"].map(m), ["Priya Na", "Priya Nil", "Priya None", "Priya", "Priya", "Priya"]);
});
