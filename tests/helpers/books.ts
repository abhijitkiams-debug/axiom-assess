import ExcelJS from "exceljs";
/** Every sheet of a workbook by name, as rows of text, headings first. */
export async function readBook(b: Buffer): Promise<Record<string, string[][]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(b as unknown as ExcelJS.Buffer);
  return Object.fromEntries(wb.worksheets.map((ws) => { const rows: string[][] = []; ws.eachRow((r) => { rows.push((r.values as unknown[]).slice(1).map((x) => String(x ?? ""))); }); return [ws.name, rows]; }));
}
