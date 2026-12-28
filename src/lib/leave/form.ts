/** Reading leave forms. Days are typed as "1.5" and kept as whole hundredths. */
import { refuse, text } from "../people/form";
import type { AskInput } from "./requests";

export const askFrom = (f: FormData): AskInput => ({
  typeId: text(f, "typeId", 64), fromDay: text(f, "fromDay", 10), toDay: text(f, "toDay", 10) || text(f, "fromDay", 10), fromHalf: f.get("fromHalf") === "1", toHalf: f.get("toHalf") === "1",
  restUnpaid: f.get("restUnpaid") === "1", note: text(f, "note", 500), formKey: text(f, "formKey", 64),
});

export function days(f: FormData, k: string, what: string): number | null {
  const s = text(f, k, 12);
  if (!s) return null;
  return /^-?\d{1,3}(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : refuse(`Enter ${what} as a number, such as 1.5.`);
}
export function whole(f: FormData, k: string, what: string): number | null {
  const s = text(f, k, 6);
  if (!s) return null;
  return /^\d{1,3}$/.test(s) ? Number(s) : refuse(`Enter ${what} as a whole number.`);
}
