import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { buildStudentEmail, buildCollegeEmail, sendBatch, cleanHeader, dedupeKey, isValidRecipient, mailErrorCategory, type MailLog, type Message } from "../../src/lib/mail";
import { looksLikeUrl, splitResetEligible, validateStudentRows } from "../../src/lib/students";

const S = { userId: "u1", name: "Asha <b>Rao</b>\r\nBcc: x@evil.io", loginId: "NIT-101", email: "asha@x.io", collegeId: "c1", password: "Zk9mQw2xTp" };
const BASE = "https://iq.example.com";

test("student email has login id, password and login link; names are escaped and headers clean", () => {
  const m = buildStudentEmail(S, BASE, "IQ Round 1");
  assert.match(m.text, /NIT-101/);
  assert.match(m.text, /Zk9mQw2xTp/);
  assert.match(m.text, /https:\/\/iq\.example\.com\/login/);
  assert.match(m.text, /IQ Round 1/);
  assert.ok(!/[\r\n]/.test(m.subject));
  assert.ok(!m.html.includes("<b>Rao"));
  assert.match(m.html, /&lt;b&gt;/);
  assert.equal(cleanHeader("a\r\nb"), "a b");
});

test("college email has one xlsx attachment with one row per student", async () => {
  const m = await buildCollegeEmail({ name: "NIT", code: "NIT" }, [{ ...S, rollNumber: "101" }, { ...S, userId: "u2", loginId: "NIT-102", name: "B" }], BASE);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(m.attachment as unknown as ExcelJS.Buffer);
  assert.equal(wb.worksheets[0].rowCount, 3); // header + 2
  assert.deepEqual((wb.worksheets[0].getRow(1).values as string[]).slice(1), ["Name", "Roll number", "Login ID", "Email", "Temporary password"]);
  assert.ok(!/[\r\n]/.test(m.subject));
});

const memLog = () => {
  const rows: Record<string, unknown>[] = [];
  const log: MailLog = {
    sentTo: async (k) => new Set(rows.filter((r) => r.batchKey === k && r.status === "sent").map((r) => dedupeKey({ kind: r.kind as string, to: r.recipient as string, collegeId: r.collegeId as string | undefined }))),
    add: async (e) => void rows.push(e as unknown as Record<string, unknown>),
  };
  return { rows, log };
};
const msg = (to: string): Message => ({ kind: "credentials-student", to, ...buildStudentEmail(S, BASE) });

test("sendBatch records sent/failed, never the password, and retry skips already-sent", async () => {
  const { rows, log } = memLog();
  let bad = true;
  const calls: string[] = [];
  const transport = { sendMail: async (o: { to: string }) => { calls.push(o.to); if (o.to === "b@x.io" && bad) throw new Error("connect ECONNREFUSED"); } };
  const ms = ["a@x.io", "b@x.io"].map(msg);
  const r1 = await sendBatch(ms, { batchKey: "k1", actorId: "a" }, { transport, log });
  assert.deepEqual(r1.sent, ["a@x.io"]);
  assert.equal(r1.failed[0].recipient, "b@x.io");
  assert.ok(!JSON.stringify(rows).includes("Zk9mQw2xTp"));
  bad = false;
  const r2 = await sendBatch(ms, { batchKey: "k1", actorId: "a" }, { transport, log });
  assert.deepEqual(r2.sent, ["b@x.io"]);
  assert.deepEqual(calls, ["a@x.io", "b@x.io", "b@x.io"]);
});

test("college mails to a shared contact don't skip each other; student mails key on recipient only", () => {
  const k = (collegeId: string) => dedupeKey({ kind: "credentials-college", to: "p@x.io", collegeId });
  assert.notEqual(k("c1"), k("c2"));
  assert.equal(dedupeKey({ kind: "credentials-student", to: "a@x.io", collegeId: "c1" }), dedupeKey({ kind: "credentials-student", to: "a@x.io", collegeId: "c2" }));
});

test("sendBatch sends to two colleges sharing one contact, and rejects malformed recipients without sending", async () => {
  const { log, rows } = memLog();
  const calls: string[] = [];
  const transport = { sendMail: async (o: { to: string }) => void calls.push(o.to) };
  const base = { kind: "credentials-college" as const, subject: "s", text: "t", html: "h" };
  const r = await sendBatch([{ ...base, to: "p@x.io", collegeId: "c1" }, { ...base, to: "p@x.io", collegeId: "c2" }, { ...base, to: "a@x.io, b@evil.io", collegeId: "c1" }], { batchKey: "k", actorId: "a" }, { transport, log });
  assert.equal(r.sent.length, 2);
  assert.equal(r.failed.length, 1);
  assert.deepEqual(calls, ["p@x.io", "p@x.io"]);
  assert.equal(rows.length, 3);
});

test("recipient validation is strict", () => {
  assert.ok(isValidRecipient("asha@college.edu"));
  for (const bad of ["a@x.io,b@y.io", "a b@x.io", "<a@x.io>", "nope", "a@x.io\r\nBcc: z@z.io"]) assert.ok(!isValidRecipient(bad), bad);
});

test("names that look like URLs are detected and rejected at import", () => {
  assert.ok(looksLikeUrl("Visit HTTP://evil.io now") && looksLikeUrl("see WWW.evil.io") && !looksLikeUrl("Asha Rao"));
  const ctx = { actorRole: "SUPER_ADMIN" as const, colleges: new Map([["NIT", { id: "c", code: "NIT", departments: [] as string[] }]]), byCollegeRoll: new Map(), byLoginId: new Map(), emailsInUse: new Map<string, string>() };
  const o = validateStudentRows([{ row: 2, cells: { name: "Click www.evil.io", "roll number": "1", "college code": "NIT" } }], ctx);
  assert.equal(o.valid.length, 0);
  assert.match(o.rejected[0].reason, /web address/);
});

test("reset eligibility: skips in-progress, URL names, and no-email students unless the college is emailed", () => {
  const u = (name: string, email: string | null, inProgress = false) => ({ name, email, inProgress });
  const users = [u("A", "a@x.io"), u("B", null), u("C", "c@x.io", true), u("www.x.io", "d@x.io")];
  const s1 = splitResetEligible(users, { toCollege: false });
  assert.deepEqual(s1.eligible.map((x) => x.name), ["A"]);
  assert.deepEqual(s1.skipped, { inProgress: 1, noEmail: 1, badName: 1 });
  assert.deepEqual(splitResetEligible(users, { toCollege: true }).eligible.map((x) => x.name), ["A", "B"]);
});

test("mail errors map to generic categories without detail", () => {
  assert.match(mailErrorCategory("ECONNREFUSED: connect 10.0.0.5:587"), /connect/i);
  assert.match(mailErrorCategory("EAUTH: 535 bad credentials for bob"), /username or password/);
  assert.match(mailErrorCategory("ESOCKET: self signed certificate"), /secure connection/);
  assert.ok(!mailErrorCategory("ECONNREFUSED: connect 10.0.0.5:587").includes("10.0.0.5"));
});
