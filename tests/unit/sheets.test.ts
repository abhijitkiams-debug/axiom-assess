import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { readGrid, readSheet, writeSheet, SheetError, STUDENT_COLUMNS, QUESTION_COLUMNS } from "../../src/lib/sheets";

async function xlsx(build: (ws: ExcelJS.Worksheet) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  build(wb.addWorksheet("S"));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("csv: quotes, escaped quotes, commas, CRLF, header aliases", async () => {
  const csv = 'Name,Roll  Number,E_Mail\r\n"Rao, Asha",101,NIT\r\n"He said ""hi""",102,NIT\r\n';
  const r = await readSheet(Buffer.from(csv), "s.csv");
  assert.deepEqual(r.headers, ["name", "roll number", "email"]);
  assert.equal(r.rows[0].row, 2);
  assert.equal(r.rows[0].cells["name"], "Rao, Asha");
  assert.equal(r.rows[1].cells["name"], 'He said "hi"');
  assert.equal(r.rows[1].cells["roll number"], "102");
});

test("xlsx: numbers, formulas, rich text, dates, hyperlinks, trimmed; blank rows skipped", async () => {
  const buf = await xlsx((ws) => {
    ws.addRow(["Name", "rollnumber", "Email", "Batch", "Dept"]);
    ws.addRow([" Asha ", 101, { text: "a@b.com", hyperlink: "mailto:a@b.com" }, { formula: "1+2026", result: 2027 }, { richText: [{ text: "C" }, { text: "SE" }] }]);
    ws.addRow([]);
    ws.addRow(["Bo", new Date(Date.UTC(2026, 0, 5)), "", 1.5, ""]);
  });
  const r = await readSheet(buf, "s.xlsx");
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows[0].cells, { name: "Asha", "roll number": "101", email: "a@b.com", batch: "2027", dept: "CSE" });
  assert.equal(r.rows[1].row, 4);
  assert.equal(r.rows[1].cells["roll number"], "2026-01-05");
  assert.equal(r.rows[1].cells["batch"], "1.5");
});

test("csv and xlsx read equally", async () => {
  const a = await readSheet(Buffer.from("name,roll number\nAsha,101\n"), "a.csv");
  const b = await readSheet(await xlsx((ws) => { ws.addRow(["name", "roll number"]); ws.addRow(["Asha", 101]); }), "a.xlsx");
  assert.deepEqual(a, b);
});

test("SheetError cases", async () => {
  await assert.rejects(readSheet(Buffer.alloc(0), "a.csv"), SheetError);
  await assert.rejects(readSheet(Buffer.from("\n\n"), "a.csv"), SheetError);
  await assert.rejects(readSheet(Buffer.from("a"), "a.txt"), SheetError);
  await assert.rejects(readSheet(Buffer.from("not a zip"), "a.xlsx"), SheetError);
  await assert.rejects(readSheet(Buffer.alloc(5 * 1024 * 1024 + 1, 97), "a.csv"), SheetError);
  await assert.rejects(readSheet(Buffer.from("name\na\nb\nc\n"), "a.csv", { maxRows: 2 }), SheetError);
});

test("writeSheet neutralises formulas and round-trips", async () => {
  const buf = await writeSheet(["name", "note"], [["=SUM(A1)", "ok"], ["+1", "-x"], ["@a", "\tb"]]);
  const r = await readSheet(buf, "o.xlsx");
  assert.equal(r.rows[0].cells["name"], "'=SUM(A1)");
  assert.equal(r.rows[1].cells["name"], "'+1");
  assert.equal(r.rows[1].cells["note"], "'-x");
  assert.equal(r.rows[2].cells["name"], "'@a");
  assert.equal(r.rows[0].cells["note"], "ok");
});

test("column sets", () => {
  assert.deepEqual([...STUDENT_COLUMNS], ["name", "roll number", "email", "department", "batch", "roles", "resume link"]);
  assert.equal(QUESTION_COLUMNS.length, 9);
});

test("tiny .xlsx (1-3 bytes) is a SheetError, not a RangeError", async () => {
  await assert.rejects(readSheet(Buffer.from("PK"), "a.xlsx"), SheetError);
  await assert.rejects(readSheet(Buffer.from("P"), "a.xlsx"), SheetError);
});

test("xlsx row cap enforced for far-down values; stray far-right cell does not blow up columns", async () => {
  const far = await xlsx((ws) => { ws.addRow(["name"]); ws.addRow(["a"]); ws.getCell("A1000000").value = "x"; });
  await assert.rejects(readSheet(far, "a.xlsx", { maxRows: 1 }), SheetError);
  const wide = await xlsx((ws) => { ws.addRow(["name", "roll number"]); ws.addRow(["a", 1]); ws.getCell("XFD2").value = "stray"; });
  const r = await readSheet(wide, "a.xlsx");
  assert.deepEqual(r.headers, ["name", "roll number"]);
  assert.deepEqual(Object.keys(r.rows[0].cells), ["name", "roll number"]);
});

test("xlsx displayed text honours number format (00123)", async () => {
  const buf = await xlsx((ws) => { ws.addRow(["roll number"]); const c = ws.getCell("A2"); c.value = 123; c.numFmt = "00000"; });
  assert.equal((await readSheet(buf, "a.xlsx")).rows[0].cells["roll number"], "00123");
});

test("csv: unclosed quote, duplicate headers, BOM, embedded newline, blank trailing rows", async () => {
  await assert.rejects(readSheet(Buffer.from('name\n"abc\n'), "a.csv"), /Unclosed quote in CSV near row 2/);
  await assert.rejects(readSheet(Buffer.from("name,Roll Number,roll_number\n"), "a.csv"), /roll number/);
  const r = await readSheet(Buffer.from('﻿name,email\n"line1\nline2",a@b.c\n\n,\n\n'), "a.csv");
  assert.deepEqual(r.headers, ["name", "email"]);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].cells["name"], "line1\nline2");
});

test("xlsx formula-error cell reads as empty", async () => {
  const buf = await xlsx((ws) => { ws.addRow(["name", "x"]); ws.addRow(["a", { error: "#DIV/0!" } as ExcelJS.CellErrorValue]); });
  assert.equal((await readSheet(buf, "a.xlsx")).rows[0].cells["x"], "");
});

test("xlsx: many whitespace-only rows over a wide header hit the cap fast", async () => {
  const buf = await xlsx((ws) => {
    ws.addRow(Array.from({ length: 300 }, (_, i) => `h${i}`));
    for (let i = 0; i < 5000; i++) ws.addRow(["  "]);
  });
  const t = Date.now();
  await assert.rejects(readSheet(buf, "a.xlsx", { maxRows: 100 }), SheetError);
  assert.ok(Date.now() - t < 5000);
});

test("xlsx: whitespace-only rows are skipped, not counted", async () => {
  const buf = await xlsx((ws) => { ws.addRow(["name"]); ws.addRow(["a"]); ws.addRow(["  "]); ws.addRow(["b"]); });
  const r = await readSheet(buf, "a.xlsx", { maxRows: 2 });
  assert.deepEqual(r.rows.map((x) => x.row), [2, 4]);
});

function zipOf(entries: [string, Buffer, Buffer?][]): Buffer {
  const locals: Buffer[] = [], cds: Buffer[] = [];
  let off = 0;
  for (const [name, raw, extra = Buffer.alloc(0)] of entries) {
    const data = zlib.deflateRawSync(raw), n = Buffer.from(name);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt16LE(extra.length, 30); c.writeUInt32LE(off, 42);
    locals.push(l, n, data); cds.push(c, n, extra); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(cds), eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

test("xlsx: forged (understated) central-directory size does not defeat the unpack limit", async () => {
  const bomb = Buffer.alloc(60 * 1024 * 1024, 32); // 60 MB of spaces, compresses to ~60 KB
  const z = zipOf([["a.xml", Buffer.from("<a/>")], ["xl/worksheets/sheet1.xml", bomb]]);
  await assert.rejects(readSheet(z, "a.xlsx"), SheetError); // honest sizes
  const cd = z.readUInt32LE(z.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16);
  const second = cd + 46 + "a.xml".length;
  assert.equal(z.readUInt32LE(second + 24), bomb.length);
  z.writeUInt32LE(1000, second + 24); // forge
  await assert.rejects(readSheet(z, "a.xlsx"), /too large or not a valid/);
});

test("xlsx: malformed zip directory is a SheetError", async () => {
  const good = zipOf([["a.xml", Buffer.from("<a/>")]]);
  const broken = Buffer.from(good);
  broken.writeUInt32LE(0, good.readUInt32LE(good.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16));
  await assert.rejects(readSheet(broken, "a.xlsx"), SheetError);
});

test("xlsx: forged low EOCD entry count does not hide entries from the unpack limit", async () => {
  const z = zipOf([["a.xml", Buffer.from("<a/>")], ["xl/worksheets/sheet1.xml", Buffer.alloc(60 * 1024 * 1024, 32)]]);
  const e = z.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  z.writeUInt16LE(1, e + 8); z.writeUInt16LE(1, e + 10); // jszip ignores the count and reads both records
  await assert.rejects(readSheet(z, "a.xlsx"), /too large or not a valid/);
});

test("xlsx: a '/'-named record renamed by a Unicode Path extra field is still inflated by the guard", async () => {
  const path = Buffer.from("xl/worksheets/sheet1.xml");
  const upath = Buffer.alloc(9 + path.length); // 0x7075: id, size, version 1, CRC32 of central name, UTF-8 path
  upath.writeUInt16LE(0x7075, 0); upath.writeUInt16LE(5 + path.length, 2); upath[4] = 1;
  upath.writeUInt32LE(zlib.crc32(Buffer.from("a/")), 5); path.copy(upath, 9);
  const z = zipOf([["a/", Buffer.alloc(60 * 1024 * 1024, 32), upath]]);
  const cd = z.readUInt32LE(z.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])) + 16);
  z.writeUInt32LE(1000, cd + 24); // forge the central uncompressed size
  await assert.rejects(readSheet(z, "a.xlsx"), /too large or not a valid/);
});

test("xlsx: bytes prepended before the zip are rejected", async () => {
  const z = zipOf([["a.xml", Buffer.from("<a/>")]]);
  const prefixed = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(60), z]);
  await assert.rejects(readSheet(prefixed, "a.xlsx"), /too large or not a valid/);
});

test("upload headers Role / Resume_Link / ResumeLink map to roles and resume link (hiring-drives review fix)", async () => {
  const r = await readSheet(Buffer.from("Name,Roll Number,Role,Resume_Link\nA,1,SDE,https://x.io\n"), "a.csv");
  assert.equal(r.rows[0].cells["roles"], "SDE");
  assert.equal(r.rows[0].cells["resume link"], "https://x.io");
  const s = await readSheet(Buffer.from("name,roll number,ROLES,ResumeLink\nA,1,SDE,https://y.io\n"), "b.csv");
  assert.equal(s.rows[0].cells["roles"], "SDE");
  assert.equal(s.rows[0].cells["resume link"], "https://y.io");
});

const withXml = async (extra: string) => {
  const zip = await JSZip.loadAsync(await xlsx((ws) => { ws.addRow(["number", "name"]); ws.addRow(["1", "Asha"]); }));
  const at = "xl/worksheets/sheet1.xml";
  zip.file(at, (await zip.file(at)!.async("string")).replace("</sheetData>", `</sheetData>${extra}`));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
};

test("xlsx: drop-down rules over a whole sheet cost nothing", async () => {
  const buf = await withXml('<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="A1:Z1048576"><formula1>"a,b"</formula1></dataValidation></dataValidations>');
  const t = Date.now();
  assert.equal((await readGrid(buf, "a.xlsx", { maxRows: 100 }))[0].rows.length, 2);
  assert.ok(Date.now() - t < 1_000, `${Date.now() - t} ms`);
});

test("xlsx: a huge merged area is refused, a normal one still fills its cells", async () => {
  const t = Date.now();
  for (const ref of ['ref="A1:XFD1048576"', "ref='A1:XFD1048576'", 'ref="A1&#58;XFD1048576"', 'x=">" ref="A1:XFD1048576"'])
    await assert.rejects(readGrid(await withXml(`<mergeCells count="1"><mergeCell ${ref}/></mergeCells>`), "a.xlsx", { maxRows: 100 }), SheetError, ref);
  assert.ok(Date.now() - t < 2_000, `${Date.now() - t} ms`);
  const rows = (await readGrid(await withXml('<mergeCells count="1"><mergeCell ref="B2:B3"/></mergeCells>'), "a.xlsx", { maxRows: 100 }))[0].rows;
  assert.deepEqual(rows.map((r) => r.cells), [["number", "name"], ["1", "Asha"], ["", "Asha"]]);
});

test("a cell is cut off at 1,000 characters", async () => {
  assert.equal((await readGrid(Buffer.from(`number,name\n1,${"x".repeat(5_000)}`), "a.csv", { maxRows: 9 }))[0].rows[1].cells[1].length, 1_000);
});
