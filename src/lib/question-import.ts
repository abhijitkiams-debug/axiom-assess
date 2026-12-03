/** FR-018/FR-019: pure validation of question-sheet rows. */
const LETTERS = ["A", "B", "C", "D", "E"] as const;
export type Letter = (typeof LETTERS)[number];
export type QuestionRow = {
  stem: string;
  options: { id: Letter; text: string }[];
  answer: Letter;
  difficulty: 1 | 2 | 3 | 4 | 5 | null;
  explanation: string;
};

export const MAX_QUESTION_ROWS = 2000;
const MAX_STEM = 2000, MAX_OPTION = 500, MAX_EXPLANATION = 2000;

/** Case/space-insensitive comparison key. */
export const textKey = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function validateQuestionRows(
  rows: { row: number; cells: Record<string, string> }[],
  existingStems: Set<string>,
): { valid: (QuestionRow & { row: number })[]; rejected: { row: number; reason: string }[] } {
  const seen = new Set([...existingStems].map(textKey));
  const valid: (QuestionRow & { row: number })[] = [];
  const rejected: { row: number; reason: string }[] = [];
  for (const { row, cells } of rows) {
    const reason = check(cells, seen);
    if ("reason" in reason) { rejected.push({ row, reason: reason.reason }); continue; }
    seen.add(textKey(reason.q.stem));
    valid.push({ row, ...reason.q });
  }
  return { valid, rejected };
}

function check(c: Record<string, string>, seen: Set<string>): { q: QuestionRow } | { reason: string } {
  const no = (reason: string) => ({ reason });
  const stem = (c["question"] ?? "").trim();
  if (!stem) return no("The question is empty.");
  if (stem.length > MAX_STEM) return no(`The question is longer than ${MAX_STEM} characters.`);

  const texts = LETTERS.map((l) => (c[`option ${l.toLowerCase()}`] ?? "").trim());
  const filled = texts.filter(Boolean).length;
  if (texts.findIndex((t) => !t) !== -1 && texts.findIndex((t) => !t) < filled) return no("Options must be filled from A with no gaps.");
  if (filled < 2) return no("At least two options are needed.");
  if (texts.some((t) => t.length > MAX_OPTION)) return no(`An option is longer than ${MAX_OPTION} characters.`);
  const options = texts.slice(0, filled).map((text, i) => ({ id: LETTERS[i], text }));
  if (new Set(options.map((o) => textKey(o.text))).size !== filled) return no("Two options are the same.");

  const answer = (c["correct answer"] ?? "").trim().toUpperCase();
  const ai = LETTERS.indexOf(answer as Letter);
  if (ai < 0) return no("The correct answer must be a letter A to E.");
  if (ai >= filled) return no(`The correct answer ${answer} points to an empty option.`);

  const d = (c["difficulty"] ?? "").trim();
  if (d && !/^[1-5]$/.test(d)) return no("Difficulty must be a whole number from 1 to 5, or blank.");

  const explanation = (c["explanation"] ?? "").trim();
  if (explanation.length > MAX_EXPLANATION) return no(`The explanation is longer than ${MAX_EXPLANATION} characters.`);
  if (seen.has(textKey(stem))) return no("Duplicate question (already in this subject or earlier in the file).");

  return { q: { stem, options, answer: answer as Letter, difficulty: d ? (Number(d) as QuestionRow["difficulty"]) : null, explanation } };
}
