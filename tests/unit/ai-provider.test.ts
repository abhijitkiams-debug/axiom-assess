import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { extractJson, resolveAi, completeOpenAI, filterDrafts, PROVIDER_DEFAULTS } from "../../src/lib/ai-provider";

const noEnv = {};
const envKey = { ANTHROPIC_API_KEY: "sk-ant-env" };

test("extractJson: raw, fenced, embedded, garbage", () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('```json\n{"a":[1,2]}\n```'), { a: [1, 2] });
  assert.deepEqual(extractJson('Here you go:\n```\n{"a":2}\n```\nDone'), { a: 2 });
  assert.equal(extractJson("not json at all"), null);
  assert.equal(extractJson(""), null);
});

test("resolveAi: nothing saved + env key -> claude; no env -> disabled", () => {
  const r = resolveAi(null, envKey);
  assert.equal(r?.provider, "claude");
  assert.equal(r?.apiKey, "sk-ant-env");
  assert.equal(r?.model, "claude-opus-5-5");
  assert.equal(resolveAi(null, noEnv), null);
});

test("resolveAi: off disables even with env key", () => {
  assert.equal(resolveAi({ provider: "off", model: "" }, envKey), null);
});

test("resolveAi: selfhosted needs baseUrl, key optional", () => {
  assert.equal(resolveAi({ provider: "selfhosted", model: "llama3" }, noEnv), null);
  const r = resolveAi({ provider: "selfhosted", model: "llama3", baseUrl: "http://gpu:11434/v1" }, noEnv);
  assert.equal(r?.baseUrl, "http://gpu:11434/v1");
  assert.equal(r?.apiKey, undefined);
});

test("resolveAi: hosted providers need a key; defaults fill blanks; unreadable key = no key", () => {
  assert.equal(resolveAi({ provider: "openai", model: "" }, envKey), null);
  assert.equal(resolveAi({ provider: "openai", model: "", apiKey: "k", secretUnreadable: true }, noEnv), null);
  const r = resolveAi({ provider: "grok", model: "", apiKey: "k" }, noEnv);
  assert.equal(r?.baseUrl, PROVIDER_DEFAULTS.grok.baseUrl);
  assert.equal(r?.model, PROVIDER_DEFAULTS.grok.model);
  assert.equal(resolveAi({ provider: "openai", model: "gpt-x", apiKey: "k", baseUrl: "https://proxy/v1" }, noEnv)?.model, "gpt-x");
});

test("completeOpenAI against a stub /chat/completions", async () => {
  const seen: { url?: string; auth?: string; body?: any }[] = [];
  const srv = http.createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      const body = JSON.parse(b);
      seen.push({ url: req.url, auth: req.headers.authorization, body });
      res.setHeader("content-type", "application/json");
      if (body.model === "bad") {
        res.statusCode = 401;
        return res.end(JSON.stringify({ error: { message: "Incorrect API key provided: sekret-key" } }));
      }
      res.end(JSON.stringify({ choices: [{ message: { content: ' {"ok":true} ' } }] }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${(srv.address() as { port: number }).port}/v1/`;
  try {
    const out = await completeOpenAI({ provider: "openai", model: "m", apiKey: "sekret-key", baseUrl }, { system: "S", prompt: "P", maxTokens: 50, json: true });
    assert.equal(out, '{"ok":true}');
    assert.equal(seen[0].url, "/v1/chat/completions");
    assert.equal(seen[0].auth, "Bearer sekret-key");
    assert.deepEqual(seen[0].body.response_format, { type: "json_object" });
    assert.deepEqual(seen[0].body.messages, [{ role: "system", content: "S" }, { role: "user", content: "P" }]);

    await completeOpenAI({ provider: "selfhosted", model: "m", baseUrl }, { system: "S", prompt: "P", maxTokens: 50 });
    assert.equal(seen[1].auth, undefined);
    assert.equal(seen[1].body.response_format, undefined);

    await assert.rejects(
      completeOpenAI({ provider: "openai", model: "bad", apiKey: "sekret-key", baseUrl }, { system: "S", prompt: "P", maxTokens: 5 }),
      (e: Error) => /Incorrect API key/.test(e.message) && /401/.test(e.message) && !e.message.includes("sekret-key"),
    );
  } finally {
    srv.close();
  }
});

test("resolveAi: saved claude without a usable key falls back to env key; other providers do not", () => {
  assert.equal(resolveAi({ provider: "claude", model: "" }, envKey)?.apiKey, "sk-ant-env");
  assert.equal(resolveAi({ provider: "claude", model: "", secretUnreadable: true }, envKey)?.apiKey, "sk-ant-env");
  assert.equal(resolveAi({ provider: "claude", model: "" }, noEnv), null);
  assert.equal(resolveAi({ provider: "claude", model: "", apiKey: "saved" }, envKey)?.apiKey, "saved");
  assert.equal(resolveAi({ provider: "gemini", model: "" }, envKey), null);
});

test("filterDrafts drops malformed items and counts them", () => {
  const good = { stem: "s", options: ["a", "b", "c", "d", "e"], correctIndex: 2, explanation: "x" };
  const r = filterDrafts([
    good,
    { ...good, options: ["a", "b", "c", "d"] },
    { ...good, options: ["a", "a", "c", "d", "e"] },
    { ...good, correctIndex: 5 },
    { stem: "no options" },
    "junk",
  ]);
  assert.equal(r.questions.length, 1);
  assert.equal(r.dropped, 5);
});

test("completeOpenAI times out via timeoutMs", async () => {
  const srv = http.createServer(() => { /* never answers */ });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${(srv.address() as { port: number }).port}/v1`;
  try {
    await assert.rejects(
      completeOpenAI({ provider: "selfhosted", model: "m", baseUrl }, { system: "S", prompt: "P", maxTokens: 5, timeoutMs: 50 }),
      /timed out after 0 s|timed out/,
    );
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});

test("resolveAi: env key is not sent to a custom claude base URL", () => {
  assert.equal(resolveAi({ provider: "claude", model: "", baseUrl: "https://evil.example/v1" }, envKey), null);
  assert.equal(resolveAi({ provider: "claude", model: "", baseUrl: "https://api.anthropic.com" }, envKey)?.apiKey, "sk-ant-env");
  assert.equal(resolveAi({ provider: "claude", model: "", baseUrl: "https://proxy/v1", apiKey: "own" }, envKey)?.apiKey, "own");
});
