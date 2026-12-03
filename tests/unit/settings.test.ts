import test from "node:test";
import assert from "node:assert/strict";
import { seal } from "../../src/lib/secrets";
import { saveEmailSettings, saveAiSettings, getEmailSettings, getAiSettings, getBaseUrl, type Store } from "../../src/lib/settings";

process.env.AUTH_SECRET = "test-secret-0123456789abcdef0123456789";

const mem = (): Store & { rows: Map<string, unknown> } => {
  const rows = new Map<string, unknown>();
  return { rows, get: async (k) => rows.get(k) ?? null, set: async (k, v) => void rows.set(k, v) };
};
const smtp = { host: "smtp.x.io", port: 587, security: "starttls" as const, user: "u", fromName: "A", fromAddress: "a@x.io" };

test("smtp password is encrypted at rest and decrypts on read", async () => {
  const s = mem();
  await saveEmailSettings({ ...smtp, password: "hunter2-secret" }, s);
  assert.ok(!JSON.stringify([...s.rows]).includes("hunter2-secret"));
  assert.equal((await getEmailSettings(s))?.password, "hunter2-secret");
});
test("blank secret keeps the stored one; new value replaces it", async () => {
  const s = mem();
  await saveEmailSettings({ ...smtp, password: "one" }, s);
  await saveEmailSettings({ ...smtp, fromName: "h2", password: "" }, s);
  const g = await getEmailSettings(s);
  assert.equal(g?.password, "one");
  assert.equal(g?.fromName, "h2");
  await saveEmailSettings({ ...smtp, password: "two" }, s);
  assert.equal((await getEmailSettings(s))?.password, "two");
});
test("ai key encrypted, blank keeps, null when unset", async () => {
  const s = mem();
  assert.equal(await getAiSettings(s), null);
  await saveAiSettings({ provider: "openai", apiKey: "sk-live-abcd1234", model: "m" }, s);
  assert.ok(!JSON.stringify([...s.rows]).includes("sk-live-abcd1234"));
  await saveAiSettings({ provider: "openai", apiKey: "", model: "m2" }, s);
  const g = await getAiSettings(s);
  assert.equal(g?.apiKey, "sk-live-abcd1234");
  assert.equal(g?.model, "m2");
});
test("baseUrl defaults and reads platform", async () => {
  const s = mem();
  assert.equal(await getBaseUrl(s), "http://localhost:3100");
  await s.set("platform", { baseUrl: "https://a.example.com/" });
  assert.equal(await getBaseUrl(s), "https://a.example.com");
});

test("unreadable secret: no throw, flagged, can be re-entered", async () => {
  const s = mem();
  process.env.SETTINGS_KEY = "other-key-0123456789abcdef0123456789";
  const stale = seal("old", "settings:email.smtp");
  delete process.env.SETTINGS_KEY;
  s.rows.set("email.smtp", { ...smtp, password: stale });
  const g = await getEmailSettings(s);
  assert.equal(g?.secretUnreadable, true);
  assert.equal(g?.password, undefined);
  await saveEmailSettings({ ...smtp, password: "fresh" }, s);
  const r = await getEmailSettings(s);
  assert.equal(r?.password, "fresh");
  assert.equal(r?.secretUnreadable, undefined);
});
test("blank secret + changed endpoint is rejected; unchanged is fine", async () => {
  const s = mem();
  await saveEmailSettings({ ...smtp, password: "pw" }, s);
  await assert.rejects(saveEmailSettings({ ...smtp, host: "evil.io", password: "" }, s), /Re-enter the password/);
  await assert.rejects(saveEmailSettings({ ...smtp, user: "x", password: "" }, s), /Re-enter/);
  await saveEmailSettings({ ...smtp, host: "evil.io", password: "new" }, s);
  const a = mem();
  await saveAiSettings({ provider: "openai", apiKey: "k", model: "m" }, a);
  await assert.rejects(saveAiSettings({ provider: "selfhosted", apiKey: "", model: "m", baseUrl: "http://x" }, a), /Re-enter the API key/);
  await saveAiSettings({ provider: "openai", apiKey: "", model: "m2" }, a);
});
test("smtp security none rejected when a password is set or kept", async () => {
  const s = mem();
  await assert.rejects(saveEmailSettings({ ...smtp, security: "none", password: "pw" }, s), /TLS or STARTTLS/);
  await saveEmailSettings({ ...smtp, password: "pw" }, s);
  await assert.rejects(saveEmailSettings({ ...smtp, security: "none", password: "" }, s), /Re-enter|TLS or STARTTLS/);
  await saveEmailSettings({ ...smtp, security: "none", user: "", password: "" }, mem());
});
