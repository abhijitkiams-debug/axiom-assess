/** Letter templates: plain text with {{blanks}} (offer-and-join FR-A3a). Pure, so the form can show which blanks it needs. */

/** Blanks the offer's own terms fill in. */
export const TERM_BLANKS = ["name", "job title", "legal entity", "location", "department", "grade", "designation", "manager", "employment type", "joining date", "last day to answer", "today"] as const;
export type TermBlank = (typeof TERM_BLANKS)[number];

const BLANK = /\{\{([^{}]*)\}\}/g;
const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** The blanks HR has to type, such as salary, in the order they appear. */
export const blanks = (body: string): string[] => [...new Set([...body.matchAll(BLANK)].map((m) => key(m[1])))].filter((k) => k && !(TERM_BLANKS as readonly string[]).includes(k));

/** The letter's text, and the blanks that are still empty. */
export function fill(body: string, terms: Partial<Record<TermBlank, string>>, typed: Record<string, string>): { text: string; empty: string[] } {
  const empty = new Set<string>();
  const text = body.replace(BLANK, (_, raw: string) => {
    const k = key(raw);
    const v = ((TERM_BLANKS as readonly string[]).includes(k) ? terms[k as TermBlank] : typed[k])?.trim();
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
