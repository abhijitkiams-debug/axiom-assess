/** What HR sets for the application form: for the whole company, or for one job (apply-page FR-5 to FR-7). Reading it: told.ts and form.ts. */
import { randomUUID } from "node:crypto";
import { prisma } from "../db";
import { holdOpening } from "../openings/openings";
import { Refused, type Actor } from "../people/changes";
import { FIELDS, KINDS, offLimits, QUESTION_LABEL, QUESTIONS_MOST, RULE_LABEL, type Kind, type QuestionKind, type Rule } from "./form";
import { PROFILES } from "./site";

export type FormInput = {
  profiles: boolean; // whether people may leave a profile without a job; only the company's form says
  rules: Record<string, Rule | null>; // ready-made fields and, for a job, the company's questions. Null, for a job: as the company has it
  questions: { key: string | null; words: string; hint: string; kind: QuestionKind; choices: string[]; asks: Kind | null; rule: Rule }[]; // its own ones, in order; no key: new
  retire: string[];
};
const no = (why: string): never => { throw new Refused(why); };
const STALE = "The form changed meanwhile. Reload the page.";
const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const twice = (all: string[]) => new Set(all.map((s) => s.toLowerCase())).size < all.length;

function checkQuestion(x: FormInput["questions"][number]) {
  const words = tidy(x.words), hint = tidy(x.hint), picks = x.kind === "ONE" || x.kind === "MANY", choices = picks ? x.choices.map(tidy).filter(Boolean) : [];
  const say = (why: string) => no(`“${words}”: ${why}`);
  if (!words || words.length > 200) no("Give each question its words, up to 200 characters.");
  if (hint.length > 200) say("keep the hint to 200 characters.");
  if (!Object.hasOwn(QUESTION_LABEL, x.kind) || !Object.hasOwn(RULE_LABEL, x.rule) || (x.asks && !KINDS.includes(x.asks))) no(STALE);
  if (picks && (choices.length < 2 || choices.length > 20)) say("give it at least two choices, and 20 at most.");
  if (choices.some((c) => c.length > 100)) say("keep each choice to 100 characters.");
  if (twice(choices)) say("a choice is there twice.");
  const why = [words, hint, ...choices].map(offLimits).find(Boolean);
  if (why) say(why);
  return { ...x, words, hint: hint || null, choices };
}

/** What somebody else added while this page was open stays as it is: only what is named here changes. */
export async function saveForm(actor: Actor, openingId: string | null, x: FormInput): Promise<void> {
  const questions = x.questions.map(checkQuestion);
  if (twice(questions.map((q) => q.words))) no("The same question is there twice.");
  await prisma.$transaction(async (tx) => {
    if (openingId) await holdOpening(tx, openingId);
    const live = await tx.formField.findMany({ where: { retiredAt: null, OR: [{ openingId: null }, { openingId }] } });
    const own = new Map(live.filter((r) => r.openingId === openingId).map((r) => [r.key, r])), asked = (key: string) => !!own.get(key)?.words;
    if ([...x.retire, ...questions.flatMap((q) => q.key ?? [])].some((k) => !asked(k)) || x.retire.some((k) => questions.some((q) => q.key === k))) no(STALE);
    const most = QUESTIONS_MOST[openingId ? "job" : "company"];
    if ([...own.values()].filter((r) => r.words).length - x.retire.length + questions.filter((q) => !q.key).length > most) no(`${openingId ? "One job" : "The form"} can have ${most} questions of its own. Retire one first.`);

    const put = (key: string, data: { rule: string }) => { const was = own.get(key); return was ? tx.formField.update({ where: { id: was.id }, data }) : tx.formField.create({ data: { key, openingId, ...data } }); };
    const back = (key: string) => tx.formField.deleteMany({ where: { key, openingId, words: null } });
    for (const [key, rule] of Object.entries(x.rules)) {
      const field = FIELDS.find((f) => f.key === key && !(openingId && f.only)), company = live.some((r) => r.key === key && !r.openingId && r.words);
      if (!(field || (openingId && company)) || (rule ? !Object.hasOwn(RULE_LABEL, rule) : !openingId)) no(STALE);
      if (rule && (openingId || rule !== field!.starts.EXPERIENCED)) await put(key, { rule }); else await back(key); // as it starts: nothing to keep
    }
    if (!openingId) await (x.profiles ? back(PROFILES) : put(PROFILES, { rule: "OFF" }));
    await tx.formField.updateMany({ where: { openingId, key: { in: x.retire } }, data: { retiredAt: new Date() } });
    for (const [place, { key, ...q }] of questions.entries()) {
      const was = key ? own.get(key) : null;
      if (was && was.kind !== q.kind) no(`“${q.words}” already has answers of another kind. Retire it, and ask a new one.`);
      if (was) await tx.formField.update({ where: { id: was.id }, data: { ...q, place } });
      else await tx.formField.create({ data: { ...q, place, key: `q-${randomUUID()}`, openingId } });
    }
    await tx.auditLog.create({ data: { actorId: actor.id, action: "form.update", entity: openingId ? "opening" : "company", entityId: openingId, meta: { rules: x.rules, questions: questions.length, retired: x.retire.length } } });
  });
}
