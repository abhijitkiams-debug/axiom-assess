import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { CATEGORY_LABEL, CATEGORY_BLURB, type Category } from "./bank/types";
import { iqBand } from "./engine/scoring";
import { DraftItem, filterDrafts, isValidDraft, completeOpenAI, extractJson, resolveAi, rateWith, draftSubjectWith, suggestProfileWith, type RateInput, type DraftQuestion, type CompleteArgs, type Resolved } from "./ai-provider";
import { getAiSettings } from "./settings";

export { PROVIDER_DEFAULTS, extractJson } from "./ai-provider";

async function active() {
  return resolveAi(await getAiSettings());
}

export async function aiEnabled() {
  return !!(await active());
}

/** Throws on provider errors; returns "" for a refusal. */
async function completeOrThrow(r: Resolved, a: CompleteArgs): Promise<string> {
  if (r.provider !== "claude") return completeOpenAI(r, a);
  // Fresh client per call so a newly saved provider/key takes effect immediately.
  const client = new Anthropic({ ...(r.apiKey ? { apiKey: r.apiKey } : {}), ...(r.baseUrl ? { baseURL: r.baseUrl } : {}) });
  const res = await client.messages.create({
    model: r.model,
    max_tokens: a.maxTokens,
    system: a.system,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: a.prompt }],
  }, { timeout: a.timeoutMs ?? 60_000, ...(a.maxRetries !== undefined ? { maxRetries: a.maxRetries } : {}) });
  if (res.stop_reason === "refusal") return "";
  return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
}

async function complete(a: CompleteArgs): Promise<string | null> {
  let r: Resolved | null = null;
  try {
    r = await active();
    if (!r) return null;
    return (await completeOrThrow(r, a)) || null;
  } catch (e) {
    console.error(`[ai] ${r?.provider ?? "settings"} request failed: ${(e as Error).message}`); // message only: never log prompts or keys
    return null;
  }
}

/** FR-020: null = fall back to the default. Never throws. */
export const rateDifficulty = (qs: RateInput[]) => rateWith(complete, qs);

/** FR-010: suggested profile fields from resume text; returned to the candidate, never stored. Never throws. */
export const suggestProfile = (text: string) => suggestProfileWith(complete, text);

/** Tiny request for the Settings "Test connection" button. */
export async function testConnection(): Promise<{ ok: true } | { ok: false; error: string }> {
  let r: Resolved | null = null;
  try {
    r = await active();
    if (!r) return { ok: false, error: "AI is off or missing a key/base URL. Save the settings first." };
    const out = await completeOrThrow(r, { system: "Reply with the single word: ok", prompt: "ping", maxTokens: 64 });
    return out ? { ok: true } : { ok: false, error: "The provider returned an empty response." };
  } catch (e) {
    const m = (e as Error).message;
    return { ok: false, error: r?.apiKey ? m.split(r.apiKey).join("***") : m };
  }
}

/* ------------------------------------------------------------------ */
/* Cognitive profile narrative                                          */
/* ------------------------------------------------------------------ */

type Breakdown = Record<string, { correct: number; total: number; accuracy: number }>;

export function fallbackProfile(name: string, iq: number, breakdown: Breakdown): string {
  const entries = Object.entries(breakdown).filter(([, v]) => v.total > 0).sort((a, b) => b[1].accuracy - a[1].accuracy);
  const top = entries.slice(0, 2).map(([c]) => CATEGORY_LABEL[c as Category]);
  const low = entries.slice(-2).reverse().map(([c]) => CATEGORY_LABEL[c as Category]);
  const band = iqBand(iq).label;
  return [
    `${name.split(" ")[0]}'s overall result falls in the ${band} range (estimated IQ ${iq}).`,
    top.length ? `Relative strengths showed up in ${top.join(" and ")}, where accuracy was highest.` : "",
    low.length ? `${low.join(" and ")} offer the most room for growth — timed practice with progressively harder items in these areas is the most efficient way to improve.` : "",
    "Scores reflect performance on this sitting only and carry a margin of error of roughly ±6 points.",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function cognitiveProfile(name: string, iq: number, accuracy: number, breakdown: Breakdown): Promise<string> {
  const lines = Object.entries(breakdown)
    .map(([c, v]) => `- ${CATEGORY_LABEL[c as Category]} (${CATEGORY_BLURB[c as Category]}): ${v.correct}/${v.total} correct`)
    .join("\n");
  const text = await complete({ maxTokens: 1200, system:
    "You write short, encouraging but honest cognitive-assessment feedback for students. Never diagnose. Never claim certainty: mention that one test sitting has measurement error. No headings, no bullet lists, no markdown — 3 to 5 plain sentences in second person.",
    prompt: `Candidate first name: ${name.split(" ")[0]}\nEstimated IQ (mean 100, SD 15): ${iq} (${iqBand(iq).label})\nOverall accuracy: ${Math.round(accuracy * 100)}%\nPer-domain results:\n${lines}\n\nWrite the feedback: name their clearest strength, the area with most room to grow, and one concrete practice suggestion.` });
  return text ?? fallbackProfile(name, iq, breakdown);
}

/* ------------------------------------------------------------------ */
/* Proctoring summary                                                   */
/* ------------------------------------------------------------------ */

export function fallbackProctorSummary(events: { type: string; severity: string; createdAt: Date }[], integrity: number): string {
  const serious = events.filter((e) => e.severity === "HIGH" || e.severity === "MEDIUM");
  if (!serious.length) return `No significant proctoring concerns. Integrity score ${integrity}/100.`;
  const counts: Record<string, number> = {};
  for (const e of serious) counts[e.type] = (counts[e.type] ?? 0) + 1;
  const parts = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t.replace(/_/g, " ").toLowerCase()} ×${n}`);
  const risk = integrity >= 80 ? "Low" : integrity >= 55 ? "Moderate" : "High";
  return `${risk} integrity risk (score ${integrity}/100). Flags: ${parts.join(", ")}. ${risk === "Low" ? "Likely incidental; no action needed." : "Review the snapshots before publishing this result."}`;
}

export async function proctorSummary(events: { type: string; severity: string; message: string; createdAt: Date }[], integrity: number, durationMin: number): Promise<string> {
  if (!events.some((e) => e.severity !== "INFO")) return fallbackProctorSummary(events, integrity);
  const timeline = events
    .filter((e) => e.severity !== "INFO")
    .slice(0, 150)
    .map((e) => `${e.createdAt.toISOString().slice(11, 19)} ${e.severity} ${e.type}: ${e.message}`)
    .join("\n");
  const text = await complete({ maxTokens: 800, system:
    "You assist human exam invigilators. Summarise automated proctoring flags neutrally in 2–4 sentences: the overall risk level (Low/Moderate/High), notable patterns (clusters, repetition, timing), and what a reviewer should check. Automated flags have false positives — never accuse the candidate. Plain text only.",
    prompt: `Test duration: ${durationMin} min. Integrity score: ${integrity}/100.\nFlag timeline (UTC):\n${timeline}` });
  return text ?? fallbackProctorSummary(events, integrity);
}

/* ------------------------------------------------------------------ */
/* AI question drafting (admin review required before activation)       */
/* ------------------------------------------------------------------ */

const DraftSchema = z.object({ questions: z.array(DraftItem) });
export type { DraftQuestion };

const DRAFT_SYSTEM =
  "You are a psychometrician writing original items for a professional reasoning/IQ assessment. Each item must be text-only, culturally fair, unambiguous, and have exactly one defensible correct answer among exactly 5 options. Distractors must be plausible (common reasoning errors), never trivially wrong. Do not copy items from published tests. Verify every answer by working it through before you output it.";

/** FR-023: drafts for a subject. Errors come back as `error`, never thrown. */
export async function draftSubjectQuestions(subject: { name: string; description: string }, count: number, difficulty: number, requirements: string) {
  const r = await active();
  if (!r) return { questions: [], dropped: 0, error: "AI is not configured. Choose a provider and key under Settings → AI." };
  const res = await draftSubjectWith((a) => completeOrThrow(r, a), subject, count, difficulty, requirements);
  return res;
}

export async function draftQuestions(category: Category, difficulty: number, count: number, guidance: string): Promise<{ questions: DraftQuestion[]; dropped?: number; error?: string }> {
  const r = await active();
  if (!r) return { questions: [], error: "AI is not configured. Choose a provider and key under Settings → AI provider." };
  const prompt = `Write ${count} new items.\nDomain: ${CATEGORY_LABEL[category]} — ${CATEGORY_BLURB[category]}.\nDifficulty: ${difficulty} on a 1–5 scale (1 = most adults succeed, 3 = about half of university students succeed, 5 = only the top ~10% succeed).\n${guidance ? `Additional guidance from the test author: ${guidance}\n` : ""}Each explanation should show the reasoning in one or two sentences.`;
  try {
    if (r.provider !== "claude") {
      const text = await completeOpenAI(r, {
        system: DRAFT_SYSTEM,
        prompt: `${prompt}\nRespond with only a JSON object of the form {"questions":[{"stem":string,"options":[5 strings],"correctIndex":0-4,"explanation":string}]}.`,
        maxTokens: 8000, // DeepSeek's deepseek-chat rejects > 8192
        timeoutMs: 180_000,
        json: true,
      });
      const items = (extractJson(text) as { questions?: unknown } | null)?.questions;
      if (!Array.isArray(items)) return { questions: [], error: "The model returned an unexpected format. Please try again." };
      return filterDrafts(items);
    }
    const client = new Anthropic({ ...(r.apiKey ? { apiKey: r.apiKey } : {}), ...(r.baseUrl ? { baseURL: r.baseUrl } : {}) });
    const res = await client.messages.parse({
      model: r.model,
      max_tokens: 16000,
      output_config: { effort: "high", format: zodOutputFormat(DraftSchema) },
      system: DRAFT_SYSTEM,
      messages: [{ role: "user", content: prompt }],
    }, { timeout: 180_000 });
    if (res.stop_reason === "refusal") return { questions: [], error: "The model declined this request." };
    const parsed = res.parsed_output;
    if (!parsed) return { questions: [], error: "The model returned an unexpected format. Please try again." };
    const questions = parsed.questions.filter((q) => isValidDraft(q));
    return { questions, dropped: parsed.questions.length - questions.length };
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `AI request failed (${e.status}).` : "AI request failed.";
    console.error(`[ai] draftQuestions failed: ${(e as Error).message}`);
    return { questions: [], error: msg };
  }
}
