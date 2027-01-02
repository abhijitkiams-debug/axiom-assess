import zlib from "node:zlib";
import ExcelJS from "exceljs";

export const STUDENT_COLUMNS = ["name", "roll number", "email", "department", "batch", "roles", "resume link"] as const;
export const QUESTION_COLUMNS = ["question", "option a", "option b", "option c", "option d", "option e", "correct answer", "difficulty", "explanation"] as const;

export const MAX_SHEET_BYTES = 5 * 1024 * 1024;

export class SheetError extends Error {}

const MAX_UNPACKED_TOTAL = 50 * 1024 * 1024;
const MAX_UNPACKED_ENTRY = 40 * 1024 * 1024;
const MAX_MERGED = 100_000; // cells
const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

/**
 * Zip-bomb guard. Declared sizes can be forged, so inflate every entry ourselves with a hard output cap
 * before exceljs/jszip sees the file; total and per-entry limits bound what they will later inflate.
 */
function checkUnpackedSize(buf: Buffer) {
  const bad = () => new SheetError("The file is too large or not a valid .xlsx file.");
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw bad();
  let off = buf.readUInt32LE(e + 16), total = 0, merged = 0;
  // CD must end exactly at the EOCD: no prepended bytes (jszip would shift offsets) and no zip64 records.
  if (off + buf.readUInt32LE(e + 12) !== e) throw bad();
  // jszip ignores the EOCD entry count and reads records while the signature matches, so walk them all.
  while (off < e) {
    if (off + 46 > e || buf.readUInt32LE(off) !== 0x02014b50) throw bad();
    const method = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20), local = buf.readUInt32LE(off + 42);
    // No skip by name: jszip may rename an entry (Unicode Path extra field), so every record is inflated.
    off += 46 + buf.readUInt16LE(off + 28) + buf.readUInt16LE(off + 30) + buf.readUInt16LE(off + 32);
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw bad();
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    if (csize === 0xffffffff || start + csize > buf.length) throw bad(); // zip64 or out of range
    const data = buf.subarray(start, start + csize);
    let out = data;
    if (method === 8 && data.length) { // empty deflate entries (directories) make zlib throw
      try { out = zlib.inflateRawSync(data, { maxOutputLength: Math.min(MAX_UNPACKED_ENTRY, MAX_UNPACKED_TOTAL - total) }); } catch { throw bad(); }
    } else if (method !== 0 && method !== 8) throw bad();
    total += out.length;
    if (out.length > MAX_UNPACKED_ENTRY || total > MAX_UNPACKED_TOTAL) throw bad();
    // exceljs makes a cell for every cell of a merged area, however large. Anything not written the usual way is refused.
    if (out.includes("<mergeCell")) for (const [tag] of out.toString("latin1").matchAll(/<mergeCell(?!s)[^>]*>?/g)) {
      const x = /^<mergeCell\s+ref=(["'])\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?\1\s*\/?>$/.exec(tag);
      if (!x) throw bad();
      merged += x[4] ? (Math.abs(column(x[4]) - column(x[2])) + 1) * (Math.abs(Number(x[5]) - Number(x[3])) + 1) : 1;
      if (merged > MAX_MERGED) throw bad();
    }
  }
  if (off !== e) throw bad(); // last record overran into the EOCD
}

const key = (s: string) => s.toLowerCase().replace(/[\s_]+/g, "");
const CANON = new Map<string, string>([...STUDENT_COLUMNS, ...QUESTION_COLUMNS].map((c) => [key(c), c]));
CANON.set("role", "roles"); // hiring-drives: a singular "Role" header still counts
const canonical = (h: string) => CANON.get(key(h)) ?? h.toLowerCase().replace(/\s+/g, " ").trim();

/** Spreadsheet formula-injection guard; the one copy, also used by the results CSV export. */
export const neutralise = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

function cellText(cell: ExcelJS.Cell): string {
  let v = cell.value as ExcelJS.CellValue;
  if (v && typeof v === "object" && !(v instanceof Date) && "result" in v) v = v.result as ExcelJS.CellValue; // formula: cached result
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    // To the second, because Excel keeps a time as a fraction. A time alone is on its first day, in 1899.
    const [day, time] = Number.isNaN(+v) ? ["", ""] : new Date(Math.round(+v / 1000) * 1000).toISOString().slice(0, 19).split("T");
    return day < "1900" ? time : time === "00:00:00" ? day : `${day} ${time}`;
  }
  if (typeof v === "number") {
    // shortcut: only all-zero formats like 00000 are honoured (roll numbers); other formats show the raw number
    const z = /^0+$/.test(cell.numFmt ?? "") ? cell.numFmt!.length : 0;
    return Number.isInteger(v) && z ? String(v).padStart(z, "0") : String(v);
  }
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((t) => t.text).join("").trim();
    if ("text" in v) return String(v.text ?? "").trim(); // hyperlink
    return ""; // error cells
  }
  return String(v).trim();
}

/** RFC 4180-style: quoted fields, "" escapes, commas/newlines inside quotes, CRLF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); rows.push(row); row = []; f = "";
    } else f += c;
  }
  if (q) throw new SheetError(`Unclosed quote in CSV near row ${rows.length + 1}.`);
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

async function bytesOf(file: File | Buffer, name: string) {
  const ext = name.toLowerCase().match(/\.(xlsx|csv)$/)?.[1];
  if (!ext) throw new SheetError("Upload an .xlsx or .csv file.");
  const buf = Buffer.isBuffer(file) ? file : Buffer.from(await file.arrayBuffer());
  if (buf.length === 0) throw new SheetError("The file is empty.");
  if (buf.length > MAX_SHEET_BYTES) throw new SheetError("The file is larger than 5 MB.");
  return { ext, buf };
}

async function loadBook(buf: Buffer) {
  if (buf.length < 4 || !buf.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4]))) throw new SheetError("This is not a valid .xlsx file.");
  checkUnpackedSize(buf);
  const wb = new ExcelJS.Workbook();
  // Drop-down rules are often set on whole columns, and exceljs makes an entry for every cell of them.
  try { await wb.xlsx.load(buf as unknown as ExcelJS.Buffer, { ignoreNodes: ["dataValidations"] }); } catch { throw new SheetError("This is not a valid .xlsx file."); }
  if (!wb.worksheets[0]) throw new SheetError("The workbook has no sheets.");
  return wb;
}

/** One row as it stands in the file: its row number there, and the text of each cell by position. */
export type SheetRow = { row: number; cells: string[] };
export type Sheets = { name: string; rows: SheetRow[] }[];
const MAX_CELL = 1_000; // longer than anything a record holds
const MAX_COLUMNS = 200;
const MAX_SHEETS = 20;

/** Every sheet that has anything in it, with no idea yet which row holds the headings. */
export async function readGrid(file: File | Buffer, name: string, { maxRows }: { maxRows: number }): Promise<Sheets> {
  const { ext, buf } = await bytesOf(file, name);
  const tooMany = () => new SheetError(`Too many rows (maximum ${maxRows}).`);
  const keep = (all: SheetRow[]) => {
    const rows = all.filter((r) => r.cells.some(Boolean));
    if (rows.length > maxRows) throw tooMany();
    return rows;
  };
  let sheets: Sheets;
  if (ext === "csv") {
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("windows-1252").decode(buf); } // an older Excel
    sheets = [{ name: "", rows: keep(parseCsv(text).map((r, i) => ({ row: i + 1, cells: r.slice(0, MAX_COLUMNS).map((c) => c.trim().slice(0, MAX_CELL)) }))) }];
  } else {
    const all = (await loadBook(buf)).worksheets;
    if (all.length > MAX_SHEETS) throw new SheetError(`Too many sheets (maximum ${MAX_SHEETS}).`);
    sheets = all.map((ws) => {
      if (ws.rowCount > maxRows + 1_000) throw tooMany(); // blank, formatted rows are work too
      const rows: SheetRow[] = [];
      ws.eachRow((r, row) => {
        const cells: string[] = [];
        r.eachCell({ includeEmpty: false }, (c, col) => { if (col <= MAX_COLUMNS) cells[col - 1] = cellText(c).slice(0, MAX_CELL); });
        rows.push({ row, cells: Array.from(cells, (c) => c ?? "") });
      });
      return { name: ws.name, rows: keep(rows) };
    });
  }
  sheets = sheets.filter((s) => s.rows.length);
  if (!sheets.length) throw new SheetError("The file is empty.");
  return sheets;
}

export type SheetData = { headers: string[]; rows: { row: number; cells: Record<string, string> }[] };

export async function readSheet(file: File | Buffer, name: string, opts: { maxRows?: number } = {}): Promise<SheetData> {
  const { ext, buf } = await bytesOf(file, name);

  const cap = opts.maxRows === undefined ? Infinity : opts.maxRows + 1; // +1 for the header
  const lines: { n: number; cells: string[] }[] = []; // non-blank rows only, n = sheet row number
  const add = (n: number, cells: string[]) => {
    if (cells.every((c) => !c)) return;
    if (lines.length >= cap) throw new SheetError(`Too many rows (maximum ${opts.maxRows}).`);
    lines.push({ n, cells });
  };
  if (ext === "csv") {
    parseCsv(buf.toString("utf8").replace(/^\uFEFF/, "")).forEach((r, i) => add(i + 1, r.map((c) => c.trim())));
  } else {
    const ws = (await loadBook(buf)).worksheets[0];
    // Bound rows visited (not just non-blank ones) so blank/formatted rows can't exhaust memory.
    // No caller reads without maxRows today; the 100k default keeps an unbounded call from exhausting memory.
    const ceiling = opts.maxRows === undefined ? 100_000 : opts.maxRows + 1_000;
    if (ws.rowCount > ceiling) throw new SheetError("The sheet has too many rows.");
    // Only read up to the header's last filled column, so a stray far-right cell can't create thousands of columns.
    let width = 0;
    ws.getRow(1).eachCell({ includeEmpty: false }, (c, col) => { if (cellText(c)) width = col; });
    let visited = 0;
    ws.eachRow((r, n) => {
      if (++visited > ceiling) throw new SheetError("The sheet has too many rows.");
      const cells: string[] = new Array(width).fill("");
      r.eachCell({ includeEmpty: false }, (c, col) => { if (col <= width) cells[col - 1] = cellText(c); });
      add(n, cells);
    });
  }

  if (!lines[0] || lines[0].n !== 1) throw new SheetError("The first row must contain column headers.");
  const headers = lines[0].cells.map(canonical);
  const seen = new Set<string>();
  for (const h of headers) {
    if (h && seen.has(h)) throw new SheetError(`Duplicate column "${h}".`);
    seen.add(h);
  }
  const rows: SheetData["rows"] = lines.slice(1).map(({ n, cells: r }) => {
    const cells: Record<string, string> = {};
    headers.forEach((h, j) => { if (h) cells[h] = r[j] ?? ""; });
    return { row: n, cells };
  });
  return { headers: headers.filter(Boolean), rows };
}

export const writeSheet = (columns: string[], rows: string[][]): Promise<Buffer> => writeBook([{ name: "Sheet1", columns, rows }]);

/** A number stays one, so it can be added up. */
export type Sheet = { name: string; columns: string[]; rows: (string | number)[][] };
export async function writeBook(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const { name, columns, rows } of sheets) {
    const ws = wb.addWorksheet(name);
    const safe = (c: string | number) => (typeof c === "number" ? c : neutralise(String(c ?? "")).slice(0, 32_767)); // Excel holds no more in a cell
    ws.addRow(columns.map(safe)).font = { bold: true }; // a column may be named in someone's own words
    for (const r of rows) ws.addRow(r.map(safe));
    ws.columns.forEach((c) => { c.width = 22; });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
