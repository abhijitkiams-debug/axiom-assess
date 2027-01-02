/** Letter templates: plain text with {{blanks}} (offer-and-join FR-A3a). Pure, so the form can show which blanks it needs. */

/** Blanks the offer's own terms fill in. */
export const TERM_BLANKS = ["name", "job title", "legal entity", "location", "department", "grade", "designation", "manager", "employment type", "joining date", "last day to answer", "today"] as const;
/** Those an employee's record fills in, for letters to people who already work here (time-and-exit FR-B12). */
export const RECORD_BLANKS = ["name", "employee number", "job title", "legal entity", "location", "department", "grade", "designation", "manager", "employment type", "joining date", "last day", "today", "letter number"] as const;
/** The same for a letter to anyone who works here (run-the-day FR-A7): who it is for instead of a last day. */
export const GENERAL_BLANKS = [...RECORD_BLANKS.filter((b) => b !== "last day"), "for whom"] as const;
/** From the salary recorded beside an offer in a mandate (field-hiring FR-A9). Any other letter asks for them, like every blank it doesn't know. */
export const PAY_BLANKS = ["base pay", "variable pay", "provident fund"] as const;
export type PayBlank = (typeof PAY_BLANKS)[number];
/** From the promotion a letter is about (employee-timeline FR-C3). What didn't move has neither its old nor its new blank. */
const PROMOTED = ["promotion date", "old designation", "new designation", "old grade", "new grade"] as const;
const PROMOTION_BLANKS = [...RECORD_BLANKS.filter((b) => b !== "last day"), ...PROMOTED] as const;
export type TermBlank = (typeof TERM_BLANKS)[number] | (typeof RECORD_BLANKS)[number] | "for whom" | PayBlank | (typeof PROMOTED)[number];

/** What a template is for, and the blanks it doesn't have to ask for. */
export const PURPOSES = { OFFER: "Offers and appointments", CONFIRMATION: "Confirming probation", PROMOTION: "Promotions", LEAVING: "Leaving", GENERAL: "On request" } as const;
export type Purpose = keyof typeof PURPOSES;
export const knownBlanks = (p: Purpose): readonly string[] => (p === "OFFER" ? TERM_BLANKS : p === "GENERAL" ? GENERAL_BLANKS : p === "PROMOTION" ? PROMOTION_BLANKS : RECORD_BLANKS);

const BLANK = /\{\{([^{}]*)\}\}/g;
const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** The blanks HR has to type, such as salary, in the order they appear. */
export const blanks = (body: string, known: readonly string[] = TERM_BLANKS): string[] => [...new Set([...body.matchAll(BLANK)].map((m) => key(m[1])))].filter((k) => k && !known.includes(k));

/** A promotion may move only the job, or only the grade. A line about what didn't move is left out, never an empty blank. */
export const withoutGaps = (body: string, terms: Partial<Record<TermBlank, string>>): string =>
  body.split("\n").filter((line) => ![...line.matchAll(BLANK)].some((m) => PROMOTED.some((b) => b === key(m[1]) && !terms[b]))).join("\n").replace(/\n{3,}/g, "\n\n");
/** Does the letter say what is new? */
export const saysWhatIsNew = (body: string, terms: Partial<Record<TermBlank, string>>): boolean => {
  const said = blanks(body, []);
  return (!!terms["new designation"] && ["new designation", "designation", "job title"].some((b) => said.includes(b))) || (!!terms["new grade"] && ["new grade", "grade"].some((b) => said.includes(b)));
};

/** The letter's text, and the blanks that are still empty. */
export function fill(body: string, terms: Partial<Record<TermBlank, string>>, typed: Record<string, string>, known: readonly string[] = TERM_BLANKS): { text: string; empty: string[] } {
  const empty = new Set<string>();
  const text = body.replace(BLANK, (_, raw: string) => {
    const k = key(raw);
    const v = (known.includes(k) ? terms[k as TermBlank] : typed[k])?.trim();
    if (!v) empty.add(k);
    return v ?? "";
  });
  return { text, empty: [...empty] };
}

/** What a new template starts from. HR changes it before saving. */
export const STARTER = `# Offer of employment

{{today}}

Dear {{name}},

We are pleased to offer you the position of {{job title}} at {{legal entity}}, based in {{location}}.

You will join us on {{joining date}}. Your employment will be {{employment type}}.

Your yearly pay will be {{salary}}.

Please sign this offer by {{last day to answer}}. After that day it is no longer open.

We look forward to working with you.

For {{legal entity}}`;

export const STARTERS: Record<Purpose, string> = {
  OFFER: STARTER,
  CONFIRMATION: `# Confirmation of employment

{{today}}

Dear {{name}},

You joined {{legal entity}} on {{joining date}}. We are pleased to confirm your employment, as of {{today}}.

Thank you for your work.

For {{legal entity}}`,
  PROMOTION: `# Promotion

{{today}}

Dear {{name}},

We are pleased to promote you from {{promotion date}}.

Your new designation: {{new designation}}
Until then: {{old designation}}

Your new grade: {{new grade}}
Until then: {{old grade}}

Thank you for your work.

For {{legal entity}}`,
  LEAVING: `# Relieving and experience letter

{{today}}

To whom it may concern,

{{name}} (employee number {{employee number}}) worked with {{legal entity}} at {{location}} from {{joining date}} to {{last day}}, and was relieved at the end of that day.

We wish them well.

For {{legal entity}}`,
  GENERAL: `# Proof of employment

{{today}}

To {{for whom}}

{{name}} (employee number {{employee number}}) works with {{legal entity}} at {{location}}, and has done so since {{joining date}}.

This letter was made at their request.

For {{legal entity}}`,
};
