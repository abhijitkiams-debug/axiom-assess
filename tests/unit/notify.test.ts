// specs/features/notify-students
import test from "node:test";
import assert from "node:assert/strict";
import { mailjetTransport, mailErrorCategory } from "../../src/lib/mail";
import { buildInterviewEmail, buildNextRoundEmail, buildTestOpenEmail, notifyBatchKey } from "../../src/lib/notify";

const base = "https://axiom.example";

test("mailjetTransport posts one message with sender, recipient, bodies and attachment", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify({ Messages: [{ Status: "success" }] }), { status: 200 }); }) as unknown as typeof fetch;
  const t = mailjetTransport("key-1", "secret-1", { email: "hiring@acme.example", name: "Acme Hiring" }, f);
  await t.sendMail({ to: "a@b.example", subject: "Hi", text: "T", html: "<p>H</p>", attachments: [{ filename: "x.xlsx", content: Buffer.from("abc") }] });
  assert.equal(calls[0].url, "https://api.mailjet.com/v3.1/send");
  assert.equal((calls[0].init.headers as Record<string, string>).authorization, `Basic ${Buffer.from("key-1:secret-1").toString("base64")}`);
  const m = JSON.parse(String(calls[0].init.body)).Messages[0];
  assert.deepEqual(m.From, { Email: "hiring@acme.example", Name: "Acme Hiring" });
  assert.deepEqual(m.To, [{ Email: "a@b.example" }]);
  assert.equal(m.Subject, "Hi");
  assert.equal(m.TextPart, "T");
  assert.equal(m.HTMLPart, "<p>H</p>");
  assert.equal(m.Attachments[0].Filename, "x.xlsx");
  assert.equal(m.Attachments[0].Base64Content, Buffer.from("abc").toString("base64"));
});

test("mailjetTransport turns a rejection into an error HR can act on", async () => {
  const f401 = (async () => new Response(JSON.stringify({ ErrorMessage: "API key authentication/authorization failure" }), { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(mailjetTransport("bad", "bad", { email: "h@a.example" }, f401).sendMail({ to: "a@b.example", subject: "s", text: "t", html: "h" }), (e: Error) => /^Mailjet 401/.test(e.message));
  assert.match(mailErrorCategory("Mailjet 401: failure"), /Mailjet rejected the API key/);
  const f400 = (async () => new Response(JSON.stringify({ Messages: [{ Status: "error", Errors: [{ ErrorMessage: "The sender is not validated" }] }] }), { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(mailjetTransport("k", "s", { email: "h@a.example" }, f400).sendMail({ to: "a@b.example", subject: "s", text: "t", html: "h" }), (e: Error) => /Mailjet 400: The sender is not validated/.test(e.message));
  assert.match(mailErrorCategory("Mailjet 400: The sender is not validated"), /sender address is validated in Mailjet/);
});

test("test-open email: name, test, link, closing time, no password", () => {
  const m = buildTestOpenEmail({ name: "Asha" }, { id: "t1", title: "Aptitude Round" }, new Date("2026-12-20T12:30:00Z"), base);
  assert.match(m.subject, /Aptitude Round/);
  assert.match(m.text, /Asha/);
  assert.match(m.text, /https:\/\/axiom\.example\/me\/assessments\/t1/);
  assert.match(m.text, /20 Dec 2026/);
  assert.doesNotMatch(m.text + m.html, /password/i);
});

test("next-round email: test round carries the link, interview round says HR will book", () => {
  const t = buildNextRoundEmail({ name: "Asha" }, { driveTitle: "SDE 2026", order: 2, title: "DSA", assessmentId: "t2" }, base);
  assert.match(t.subject, /round 2/i);
  assert.match(t.text, /\/me\/assessments\/t2/);
  const i = buildNextRoundEmail({ name: "Asha" }, { driveTitle: "SDE 2026", order: 3, title: "Interview", assessmentId: null }, base);
  assert.match(i.text, /book/i);
  assert.doesNotMatch(i.text, /\/me\/assessments/);
});

test("interview email: booked and moved carry time and Meet link; cancelled says so", () => {
  const at = new Date("2026-12-20T10:00:00Z");
  const b = buildInterviewEmail({ name: "Asha" }, "booked", { driveTitle: "SDE 2026", startsAt: at, minutes: 45, meetUrl: "https://meet.google.com/abc" });
  assert.match(b.text, /3:30/);
  assert.match(b.text, /45 min/);
  assert.match(b.text, /meet\.google\.com\/abc/);
  const c = buildInterviewEmail({ name: "Asha" }, "cancelled", { driveTitle: "SDE 2026", startsAt: at, minutes: 45, meetUrl: null });
  assert.match(c.subject, /cancelled/i);
  assert.doesNotMatch(c.text, /meet\.google/);
});

test("notifyBatchKey: the same hour dedupes, the next hour sends again", () => {
  const k = (iso: string) => notifyBatchKey("test-open", "t1", new Date(iso));
  assert.equal(k("2026-12-15T10:05:00Z"), k("2026-12-15T10:55:00Z"));
  assert.notEqual(k("2026-12-15T10:55:00Z"), k("2026-12-15T11:05:00Z"));
});
