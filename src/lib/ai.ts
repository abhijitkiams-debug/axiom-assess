import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { CATEGORY_LABEL, CATEGORY_BLURB, type Category } from "./bank/types";
import { iqBand } from "./engine/scoring";

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";

export function aiEnabled() {
  return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let client: Anthropic | null = null;
function anthropic() {
  client ??= new Anthropic();
  return client;
}

async function complete(system: string, prompt: string, maxTokens = 4000): Promise<string | null> {
  if (!aiEnabled()) return null;
  try {
    const res = await anthropic().messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      system,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") return null;
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    return text || null;
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error(`[ai] API error ${e.status}: ${e.message}`);
    else console.error("[ai] request failed", e);
    return null;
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
  const text = await complete(
    "You write short, encouraging but honest cognitive-assessment feedback for students. Never diagnose. Never claim certainty: mention that one test sitting has measurement error. No headings, no bullet lists, no markdown — 3 to 5 plain sentences in second person.",
    `Candidate first name: ${name.split(" ")[0]}\nEstimated IQ (mean 100, SD 15): ${iq} (${iqBand(iq).label})\nOverall accuracy: ${Math.round(accuracy * 100)}%\nPer-domain results:\n${lines}\n\nWrite the feedback: name their clearest strength, the area with most room to grow, and one concrete practice suggestion.`,
    1200,
  );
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
  const text = await complete(
    "You assist human exam invigilators. Summarise automated proctoring flags neutrally in 2–4 sentences: the overall risk level (Low/Moderate/High), notable patterns (clusters, repetition, timing), and what a reviewer should check. Automated flags have false positives — never accuse the candidate. Plain text only.",
    `Test duration: ${durationMin} min. Integrity score: ${integrity}/100.\nFlag timeline (UTC):\n${timeline}`,
    800,
  );
  return text ?? fallbackProctorSummary(events, integrity);
}

/* ------------------------------------------------------------------ */
/* AI question drafting (admin review required before activation)       */
/* ------------------------------------------------------------------ */

const DraftSchema = z.object({
  questions: z.array(
    z.object({
      stem: z.string(),
      options: z.array(z.string()),
      correctIndex: z.number().int(),
      explanation: z.string(),
    }),
  ),
});
export type DraftQuestion = z.infer<typeof DraftSchema>["questions"][number];

export async function draftQuestions(category: Category, difficulty: number, count: number, guidance: string): Promise<{ questions: DraftQuestion[]; error?: string }> {
  if (!aiEnabled()) return { questions: [], error: "AI is not configured. Set ANTHROPIC_API_KEY to enable AI question drafting." };
  try {
    const res = await anthropic().messages.parse({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "high", format: zodOutputFormat(DraftSchema) },
      system:
        "You are a psychometrician writing original items for a professional reasoning/IQ assessment. Each item must be text-only, culturally fair, unambiguous, and have exactly one defensible correct answer among exactly 5 options. Distractors must be plausible (common reasoning errors), never trivially wrong. Do not copy items from published tests. Verify every answer by working it through before you output it.",
      messages: [
        {
          role: "user",
          content: `Write ${count} new items.\nDomain: ${CATEGORY_LABEL[category]} — ${CATEGORY_BLURB[category]}.\nDifficulty: ${difficulty} on a 1–5 scale (1 = most adults succeed, 3 = about half of university students succeed, 5 = only the top ~10% succeed).\n${guidance ? `Additional guidance from the test author: ${guidance}\n` : ""}Each explanation should show the reasoning in one or two sentences.`,
        },
      ],
    });
    if (res.stop_reason === "refusal") return { questions: [], error: "The model declined this request." };
    const parsed = res.parsed_output;
    if (!parsed) return { questions: [], error: "The model returned an unexpected format. Please try again." };
    const valid = parsed.questions.filter((q) => q.options.length === 5 && q.correctIndex >= 0 && q.correctIndex < 5 && new Set(q.options).size === 5);
    return { questions: valid };
  } catch (e) {
    const msg = e instanceof Anthropic.APIError ? `AI request failed (${e.status}).` : "AI request failed.";
    console.error("[ai] draftQuestions", e);
    return { questions: [], error: msg };
  }
}
