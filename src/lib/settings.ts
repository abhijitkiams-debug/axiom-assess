import { companyId, prisma } from "./db";
import { open, seal } from "./secrets";

export type SmtpSettings = { host: string; port: number; security: "tls" | "starttls" | "none"; user: string; password: string; fromName: string; fromAddress: string };
export const AI_PROVIDERS = ["off", "claude", "openai", "gemini", "grok", "deepseek", "kimi", "selfhosted"] as const;
export type AiSettings = { provider: (typeof AI_PROVIDERS)[number]; apiKey?: string; model: string; baseUrl?: string };

/** Key/value store over the Setting table; injectable for tests. */
export type Store = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> };
export const dbStore: Store = {
  get: async (key) => (await prisma.setting.findFirst({ where: { key } }))?.value ?? null,
  set: async (key, value) => void (await prisma.setting.upsert({ where: { companyId_key: { companyId: companyId(), key } }, update: { value: value as object }, create: { key, value: value as object } })),
};

type Raw = Record<string, unknown> & { password?: string; apiKey?: string };
const SECRET_FIELD = { "email.smtp": "password", "ai.provider": "apiKey" } as const;
const ENDPOINT_FIELDS = { "email.smtp": ["host", "port", "security", "user"], "ai.provider": ["provider", "baseUrl"] } as const;
const purpose = (key: keyof typeof SECRET_FIELD) => `settings:${key}`;

/** Secret fields are stored as sealed tokens; a blank secret keeps the stored one, but only if the endpoint is unchanged. */
async function save(key: keyof typeof SECRET_FIELD, input: Raw, store: Store) {
  const f = SECRET_FIELD[key];
  const prev = ((await store.get(key)) ?? {}) as Raw;
  const next = { ...input };
  if (!input[f] && prev[f] && ENDPOINT_FIELDS[key].some((k) => String(prev[k] ?? "") !== String(input[k] ?? ""))) {
    throw new Error(`Re-enter the ${key === "email.smtp" ? "password" : "API key"} when changing the server.`);
  }
  next[f] = input[f] ? seal(input[f], purpose(key)) : prev[f];
  if (next[f] === undefined) delete next[f];
  if (key === "email.smtp" && next[f] && next.security === "none") throw new Error("Use TLS or STARTTLS when a password is set.");
  await store.set(key, next);
}
async function load<T>(key: keyof typeof SECRET_FIELD, store: Store): Promise<(T & { secretUnreadable?: boolean }) | null> {
  const raw = (await store.get(key)) as Raw | null;
  if (!raw) return null;
  const f = SECRET_FIELD[key];
  const out: Record<string, unknown> = { ...raw };
  if (raw[f]) {
    try {
      out[f] = open<string>(raw[f] as string, purpose(key));
    } catch {
      console.warn(`Stored secret for ${key} can't be decrypted (key changed?); it must be re-entered.`);
      delete out[f];
      out.secretUnreadable = true;
    }
  }
  return out as T & { secretUnreadable?: boolean };
}

export const saveEmailSettings = (v: Omit<SmtpSettings, "password"> & { password?: string }, store: Store = dbStore) => save("email.smtp", v, store);
export const saveAiSettings = (v: AiSettings, store: Store = dbStore) => save("ai.provider", v, store);
export const getEmailSettings = (store: Store = dbStore) => load<SmtpSettings>("email.smtp", store);
export const getAiSettings = (store: Store = dbStore) => load<AiSettings>("ai.provider", store);

export async function getBaseUrl(store: Store = dbStore): Promise<string> {
  const p = (await store.get("platform")) as { baseUrl?: string } | null;
  return (p?.baseUrl || "http://localhost:3100").replace(/\/+$/, "");
}
