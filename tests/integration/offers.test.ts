// offer-and-join tasks 4 to 8 and 11: who sees an offer, and everything that may happen to one.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import { personOn, viewerFor, type Viewer } from "../../src/lib/people/access";
import { giveSignIns, linkSignIn } from "../../src/lib/people/signins";
import { behindOffer, findOffer, listOffers, mayChangeSignIn, otherApprovers, signInsKept, offersFor, offerHistory } from "../../src/lib/offers/access";
import { accept, approve, candidateOffer, createOffer, decline, extend, hireOutside, openFile, purgeOffers, recordPaper, revise, saveDraft, sendBack, submit, withdraw, type OfferInput } from "../../src/lib/offers/offers";
import { checked } from "../../src/lib/offers/files";
import { makeLetter } from "../../src/lib/offers/pdf";
import { saveTemplate } from "../../src/lib/offers/templates";
import { asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

process.env.AUTH_SECRET ??= "test-only-secret-0123456789-0123456789";
const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let asha: Viewer, omar: Viewer, pune: Viewer, none: Viewer;
let letter: Uint8Array, hash: string, template: string, manager: string;
const PASSWORD = "made-up-pass-1";
const actor = (v: Viewer) => ({ id: v.userId, today: TODAY });
const viewer = (id: string, role: "SUPER_ADMIN" | "HR" | "VIEWER") => asHome(() => viewerFor({ id, role, email: null }, TODAY));

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  hash = await bcrypt.hash(PASSWORD, 4);
  letter = await makeLetter("Acme India", "Yearly pay: UPLOADEDPAY");
  for (const [id, role] of [["omar", "HR"], ["pune", "HR"], ["nohr", "HR"], ["vic", "VIEWER"]]) await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('${id}', '${id}', '${role}', 'x', '${id}@example.test')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('omar', true, '{}', '{}', 'admin', now()), ('pune', false, '{}', '{pune}', 'admin', now())`);
  [asha, omar, pune, none] = [await viewer("admin", "SUPER_ADMIN"), await viewer("omar", "HR"), await viewer("pune", "HR"), await viewer("nohr", "HR")];
  template = await asHome(() => saveTemplate(actor(asha), null, { name: "Standard", body: "Dear {{name}},\n\n{{job title}} from {{joining date}}. Pay: {{salary}}." }));
  manager = await person("Meera Rao");
});
after(async () => { await d?.close(); });

let n = 0;
const candidate = async (name = `Priya Nair ${++n}`) => { const id = `cand${++n}`; await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId") VALUES ('${id}', '${name}', 'CANDIDATE', '${hash}', '${id.toUpperCase()}')`); return { id, name }; };
const input = (over: Partial<OfferInput> = {}): OfferInput => ({ name: "Priya Nair", title: "Analyst", entityId: "acme", locationId: "blr", departmentId: "risk", gradeId: null, designationId: null, costCentreId: null, managerId: manager,
  employmentType: "PERMANENT", joinOn: "2027-01-12", answerBy: "2027-01-05", letter: { file: checked(letter, "pdf", "Offer.pdf") }, ...over });
const row = async (id: string) => (await d.query<{ state: string; live: number; revision: number }>(`SELECT state, live, revision FROM "Offer" WHERE id = '${id}'`))[0];
const version = async (id: string) => (await d.query<Record<string, never>>(`SELECT v.* FROM "OfferVersion" v JOIN "Offer" o ON o.id = v."offerId" AND o.live = v.number WHERE o.id = '${id}'`))[0] as Record<string, any>;
const at = async (id: string) => (await row(id)).revision;
const logs = async (id: string) => (await d.query<{ action: string }>(`SELECT action FROM "AuditLog" WHERE entity = 'offer' AND "entityId" = '${id}' ORDER BY "createdAt", id`)).map((r) => r.action.replace("offer.", ""));
const make = async (over: Partial<OfferInput> = {}, v = omar, c?: { id: string }) => { const to = c ?? (await candidate()); const id = await asHome(() => createOffer(v, actor(v), { candidateId: to.id, driveId: null }, input(over))); return { id, to: to.id }; };
const sent = async (over: Partial<OfferInput> = {}) => { const o = await make(over); await asHome(async () => { await submit(omar, actor(omar), o.id, 1); await approve(asha, actor(asha), o.id, 2); }); return o; };
const self = (id: string): Viewer => ({ ...none, userId: id });
const yes = (typedName = "priya  NAIR", password = PASSWORD) => ({ typedName, password, drawn: undefined });

test("from draft to sent: the preparer cannot approve, a returned one says why, and a second editor is told (AC-A3)", opts, async () => {
  const { id, to } = await make();
  assert.equal(await asHome(() => candidateOffer(to, TODAY)), null, "AC-A2: nothing to see yet");
  await asHome(() => submit(omar, actor(omar), id, 1));
  await refused(asHome(() => approve(omar, actor(omar), id, 2)), /someone else/i);
  await asHome(() => sendBack(asha, actor(asha), id, 2, "Wrong grade"));
  assert.equal((await version(id)).returnReason, "Wrong grade");
  await refused(asHome(() => saveDraft(omar, actor(omar), id, 2, input({ gradeId: "g3" }))), /changed this offer/i);
  await asHome(() => saveDraft(asha, actor(asha), id, 3, input({ gradeId: "g3" })));
  await asHome(() => submit(omar, actor(omar), id, 4));
  await refused(asHome(() => approve(asha, actor(asha), id, 5)), /someone else/i); // she changed it, so it is hers too
  assert.equal(await asHome(() => candidateOffer(to, TODAY)), null, "still nothing");
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email) VALUES ('third', 'Third', 'SUPER_ADMIN', 'x', 'third@example.test')`);
  const third = await viewer("third", "SUPER_ADMIN");
  await asHome(() => approve(third, actor(third), id, 5));
  assert.equal((await row(id)).state, "SENT");
  const seen = await asHome(() => candidateOffer(to, TODAY));
  assert.deepEqual([seen?.state, seen?.version.title, seen?.updating], ["SENT", "Analyst", false]);
  assert.deepEqual(await logs(id), ["create", "submit", "return", "edit", "submit", "approve"]);
});

test("a draft may be half filled in; submitting names what is missing, and dates, places and structure are checked", opts, async () => {
  const { id } = await make({ title: "", joinOn: null, letter: null });
  await refused(asHome(() => submit(omar, actor(omar), id, 1)), /job title/i);
  await asHome(() => saveDraft(omar, actor(omar), id, 1, input({ letter: null })));
  await refused(asHome(() => submit(omar, actor(omar), id, 2)), /letter/i);
  await refused(asHome(() => saveDraft(omar, actor(omar), id, 2, input({ departmentId: "blr" }))), /department/i);
  await refused(asHome(() => saveDraft(omar, actor(omar), id, 2, input({ managerId: "nobody" }))), /manager/i);
  await refused(asHome(() => saveDraft(omar, actor(omar), id, 2, input({ name: " " }))), /name/i);
  await asHome(() => saveDraft(omar, actor(omar), id, 2, input({ answerBy: "2027-01-13" })));
  await refused(asHome(() => submit(omar, actor(omar), id, 3)), /after the joining date/); // BR-9
  await asHome(() => saveDraft(omar, actor(omar), id, 3, input({ gradeId: "g4" })));
  await d.query(`UPDATE "OrgItem" SET "retiredOn" = '2026-12-01' WHERE id = 'g4'`);
  await refused(asHome(() => submit(omar, actor(omar), id, 4)), /G4 is retired/);
  await d.query(`UPDATE "OrgItem" SET "retiredOn" = NULL WHERE id = 'g4'`);
});

test("a letter from a template follows the terms, asks for its blanks, and keeps the salary sealed (AC-A8, AC-A10)", opts, async () => {
  const { id } = await make({ letter: { templateId: template, typed: {} } });
  await refused(asHome(() => submit(omar, actor(omar), id, 1)), /salary/);
  await asHome(() => saveDraft(omar, actor(omar), id, 1, input({ letter: { templateId: template, typed: { salary: "SECRETPAY 12,00,000" } } })));
  const first = (await version(id)).letterId;
  await asHome(() => saveDraft(omar, actor(omar), id, 2, input({ title: "Senior Analyst", letter: "keep" })));
  const v = await version(id);
  assert.notEqual(v.letterId, first, "made again, because the title changed");
  assert.equal((await d.query(`SELECT 1 FROM "OfferFile" WHERE id = '${first}'`)).length, 0, "the unused one is gone");
  const file = await asHome(() => openFile(omar, v.letterId));
  const { extractText, getDocumentProxy } = await import("unpdf");
  const text = (await extractText(await getDocumentProxy(new Uint8Array(file!.bytes)), { mergePages: true })).text;
  assert.match(text, /Dear Priya Nair,[\s\S]*Senior Analyst from 12 Jan 2027\. Pay: SECRETPAY 12,00,000/);
  for (const t of ["Offer", "OfferVersion", "OfferFile", "AuditLog", "LetterTemplate"]) {
    const all = JSON.stringify(await d.query(`SELECT to_jsonb(t) - 'data' AS j, ${t === "OfferFile" ? "encode(data, 'escape')" : "''"} AS b FROM "${t}" t`));
    assert.ok(!/SECRETPAY|UPLOADEDPAY|%PDF/.test(all), t);
  }
  await refused(asHome(() => saveDraft(omar, actor(omar), id, 3, input({ letter: { templateId: template, typed: { salary: "बारह लाख" } } }))), /can't print/);
});

test("accepting stores the version, time, name and fingerprint, and a signed copy; pressed twice it counts once (AC-A4, AC-A11)", opts, async () => {
  const { id, to } = await sent();
  await refused(asHome(() => accept(to, id, 1, yes("Priya"), TODAY)), /name/i);
  await refused(asHome(() => accept(to, id, 1, yes(undefined, "wrong"), TODAY)), /password/i);
  const other = await candidate();
  await refused(asHome(() => accept(other.id, id, 1, yes(), TODAY)), /reload/i);
  await d.query(`UPDATE "User" SET "mustChangePassword" = true WHERE id = '${to}'`);
  await refused(asHome(() => accept(to, id, 1, yes(), TODAY)), /your own password/i);
  await d.query(`UPDATE "User" SET "mustChangePassword" = false, "passwordChangedAt" = '2026-12-24' WHERE id = '${to}'`);
  const both = await Promise.allSettled([1, 2].map(() => asHome(() => accept(to, id, 1, yes(), TODAY))));
  assert.ok(both.every((r) => r.status === "fulfilled"), JSON.stringify(both));
  const v = await version(id);
  assert.equal((await row(id)).state, "ACCEPTED");
  assert.deepEqual([v.answer, v.typedName, v.passwordSetAt.toISOString().slice(0, 10), v.letterSha], ["ACCEPTED", "priya  NAIR", "2026-12-24", createHash("sha256").update(letter).digest("hex")]);
  const stored = await asHome(() => openFile(self(to), v.letterId));
  assert.equal(createHash("sha256").update(stored!.bytes).digest("hex"), v.letterSha, "the stored letter still matches");
  assert.equal((await d.query(`SELECT 1 FROM "OfferFile" WHERE "offerId" = '${id}' AND kind = 'SIGNED'`)).length, 1);
  assert.ok((await asHome(() => openFile(self(to), v.signedId)))!.bytes.length > letter.length);
  assert.equal((await logs(id)).filter((a) => a === "accept").length, 1);
});

test("an expired, withdrawn or replaced version cannot be accepted, also from a page opened earlier (AC-A5)", opts, async () => {
  const a = await sent();
  await refused(asHome(() => accept(a.to, a.id, 1, yes(), "2027-01-06")), /last day/i);
  await refused(asHome(() => extend(omar, actor(omar), a.id, 3, "2027-01-13")), /after the joining date/);
  await asHome(() => extend(omar, { id: "omar", today: "2027-01-06" }, a.id, 3, "2027-01-08"));
  await asHome(() => revise(omar, { id: "omar", today: TODAY }, a.id, 4, input({ title: "Lead" })));
  assert.deepEqual(await row(a.id), { state: "DRAFT", live: 2, revision: 5 });
  assert.equal((await asHome(() => candidateOffer(a.to, TODAY)))?.updating, true, "they are told it is being updated");
  assert.equal((await asHome(() => candidateOffer(a.to, TODAY)))?.version.title, "Analyst", "and nothing of the new terms");
  const draftLetter = (await version(a.id)).letterId;
  assert.equal(await asHome(() => openFile(self(a.to), draftLetter)), null);
  await refused(asHome(() => accept(a.to, a.id, 1, yes(), TODAY)), /being updated|reload/i);
  await asHome(async () => { await submit(omar, actor(omar), a.id, 5); await approve(asha, actor(asha), a.id, 6); });
  await refused(asHome(() => accept(a.to, a.id, 1, yes(), TODAY)), /reload/i);
  await asHome(() => accept(a.to, a.id, 2, yes(), TODAY));
  await asHome(() => withdraw(omar, actor(omar), a.id, 8, "Role closed"));
  await refused(asHome(() => accept(a.to, a.id, 2, yes(), TODAY)), /withdrawn/i);
  await refused(asHome(() => withdraw(omar, actor(omar), a.id, 9, "again")), /can.t be withdrawn/i);
});

test("accept and withdraw at the same moment leave exactly one result (AC-A6)", opts, async () => {
  for (let i = 0; i < 4; i++) {
    const { id, to } = await sent();
    const first = new Promise((r) => setTimeout(r, i % 2 ? 400 : 0)); // signing takes a while, so give each a turn to win
    const r = await Promise.allSettled([asHome(() => accept(to, id, 1, yes(), TODAY)), first.then(() => asHome(() => withdraw(omar, actor(omar), id, 3, "Changed our mind")))]);
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 1, JSON.stringify(r));
    const [o, v] = [await row(id), await version(id)];
    assert.equal(o.state === "ACCEPTED", v.answer === "ACCEPTED");
    assert.equal(o.state, r[0].status === "fulfilled" ? "ACCEPTED" : "WITHDRAWN");
  }
});

test("declining keeps the reason; an acceptance on paper keeps the copy, the reason and who recorded it", opts, async () => {
  const a = await sent();
  await refused(asHome(() => decline(a.to, a.id, 1, { reason: "NOPE", note: "" }, TODAY)), /reason/i);
  await asHome(() => decline(a.to, a.id, 1, { reason: "PAY", note: "Sorry" }, TODAY));
  assert.deepEqual([(await row(a.id)).state, (await version(a.id)).declineReason, (await version(a.id)).answerNote], ["DECLINED", "PAY", "Sorry"]);
  const b = await sent();
  const copy = checked(letter, "pdf", "signed.pdf");
  await refused(asHome(() => recordPaper(omar, actor(omar), b.id, 3, { file: copy, note: "" })), /why/i);
  await asHome(() => recordPaper(omar, actor(omar), b.id, 3, { file: copy, note: "Signed at the office" }));
  const v = await version(b.id);
  assert.deepEqual([(await row(b.id)).state, v.answer, v.recordedById, v.typedName], ["ACCEPTED", "PAPER", "omar", null]);
});

test("one live offer per person, and the second is told about the first (BR-2)", opts, async () => {
  const { id, to } = await make();
  await refused(make({}, omar, { id: to }), /already has an offer/);
  await asHome(() => withdraw(omar, actor(omar), id, 1, "Wrong person"));
  await make({}, omar, { id: to });
});

test("each viewer sees and changes offers where they look after people, in pages, lists and counts alike (AC-A7, BR-6)", opts, async () => {
  const here = await sent({ locationId: "blr" });
  const there = await sent({ locationId: "pune" });
  const vic = await viewer("vic", "VIEWER");
  for (const [v, a, b] of [[asha, true, true], [omar, true, true], [pune, false, true], [none, false, false], [vic, false, false]] as const) {
    for (const [o, ok] of [[here, a], [there, b]] as const) {
      const name = `${v.userId} ${ok ? "sees" : "doesn't see"} ${o.id}`;
      assert.equal(!!(await asHome(() => findOffer(v, o.id))), ok, name);
      const file = (await version(o.id)).letterId;
      assert.equal(!!(await asHome(() => openFile(v, file))), ok, name);
      if (!ok) await assert.rejects(asHome(() => withdraw(v, actor(v), o.id, 3, "no")), /not found/i, name);
    }
    const list = await asHome(() => listOffers(v, { q: "", state: "all", page: 1 }));
    const all = await d.query<{ id: string; locationId: string }>(`SELECT o.id, v."locationId" FROM "Offer" o JOIN "OfferVersion" v ON v."offerId" = o.id AND v.number = o.live`);
    const expected = all.filter((o) => (o.locationId === "pune" ? b : a)).length;
    assert.equal(list.total, expected);
    assert.equal(Object.values(list.counts).reduce((x, y) => x + y, 0), expected);
  }
  await refused(make({ locationId: "blr" }, pune), /look after/);
  await refused(asHome(() => revise(pune, actor(pune), there.id, 3, input({ locationId: "blr" }))), /look after/);
  assert.equal(await asHome(() => openFile(self("cand0"), "nope")), null);
});

test("the list finds by name and title, filters by state, and an expired one counts as expired", opts, async () => {
  const { id } = await sent({ name: "Zoya Findme", title: "Rare Title" });
  const list = (q: string, state: Parameters<typeof listOffers>[1]["state"], today = TODAY) => asHome(() => listOffers({ ...omar, today }, { q, state, page: 1 }));
  assert.deepEqual((await list("zoya", "all")).rows.map((r) => [r.id, r.state]), [[id, "SENT"]]);
  assert.equal((await list("rare tit", "SENT")).total, 1);
  assert.equal((await list("100%", "all")).total, 0);
  const late = await list("zoya", "EXPIRED", "2027-01-06");
  assert.deepEqual([late.total, late.rows[0].state, late.counts.SENT, late.counts.EXPIRED], [1, "EXPIRED", 0, 1]);
});

test("HR is told when nobody else could approve", opts, async () => {
  assert.ok((await asHome(() => otherApprovers(omar))) >= 1);
  await d.query(`UPDATE "User" SET active = false WHERE id IN ('admin', 'pune', 'third')`);
  assert.equal(await asHome(() => otherApprovers(omar)), 0);
  await d.query(`UPDATE "User" SET active = true WHERE id IN ('admin', 'pune', 'third')`);
});

test("every opened letter is logged with who and whose; a file already cleared is not found (BR-7, AC-B8)", opts, async () => {
  const { id, to } = await sent();
  const file = (await version(id)).letterId;
  const count = async () => (await d.query<{ actorId: string; meta: { of: string } }>(`SELECT "actorId", meta FROM "AuditLog" WHERE action = 'offer.open' AND "entityId" = '${id}' ORDER BY "actorId" DESC`));
  await asHome(() => openFile(omar, file));
  await asHome(() => openFile(self(to), file));
  assert.deepEqual((await count()).map((l) => [l.actorId, l.meta.of]), [["omar", to], [to, to]]);
  await d.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT nolog CHECK (action <> 'offer.open') NOT VALID`);
  await assert.rejects(asHome(() => openFile(omar, file)), "no log entry, no file");
  await d.query(`ALTER TABLE "AuditLog" DROP CONSTRAINT nolog`);
});

test("from approval until the offer ends, only someone who may see it can touch that person's sign-in", opts, async () => {
  const { id, to } = await sent({ locationId: "blr" });
  const draft = await make();
  const behind = await asHome(() => behindOffer([to, draft.to, "nobody"]));
  assert.deepEqual([...behind.keys()], [to], "a draft says nothing, so nothing is hinted at");
  assert.deepEqual([omar, asha, pune, none].map((v) => mayChangeSignIn(v, behind.get(to))), [true, true, false, false]);
  assert.equal(mayChangeSignIn(none, undefined), true, "everyone else is as before");
  await asHome(() => revise(omar, actor(omar), id, 3, input()));
  assert.equal((await asHome(() => behindOffer([to]))).size, 1, "also while it is being updated");
  await asHome(() => withdraw(omar, actor(omar), id, 4, "x"));
  assert.equal((await asHome(() => behindOffer([to]))).size, 0);
});

test("someone hired outside a drive gets a candidate sign-in, or their own is used; a staff email is refused by kind", opts, async () => {
  const a = await asHome(() => hireOutside(actor(omar), { name: "Nia Out", who: "Nia.Out@Example.test", phone: "+91 90000 00000" }));
  const u = (await d.query<Record<string, any>>(`SELECT u.*, p.phone FROM "User" u JOIN "CandidateProfile" p ON p."userId" = u.id WHERE u.id = '${a.id}'`))[0];
  assert.deepEqual([u.role, u.email, u.collegeId, u.mustChangePassword, u.phone, a.existing], ["CANDIDATE", "nia.out@example.test", null, true, "+91 90000 00000", false]);
  assert.deepEqual(await asHome(() => hireOutside(actor(omar), { name: "x", who: "nia.out@example.test", phone: "" })), { id: a.id, existing: true });
  const c = await candidate();
  assert.deepEqual(await asHome(() => hireOutside(actor(omar), { name: "x", who: c.id, phone: "" })), { id: c.id, existing: true });
  await refused(asHome(() => hireOutside(actor(omar), { name: "x", who: "omar@example.test", phone: "" })), /HR/);
  await refused(asHome(() => hireOutside(actor(omar), { name: "x", who: "NO-SUCH-ID", phone: "" })), /login ID/i);
  await refused(asHome(() => hireOutside(actor(omar), { name: " ", who: "new@example.test", phone: "" })), /name/i);
});

test("files and typed pay go 30 days after an offer ends, the offer after a year; accepted and joined ones stay (BR-8)", opts, async () => {
  const [gone, fresh, kept, open] = [await sent({ letter: { templateId: template, typed: { salary: "1" } } }), await sent(), await sent(), await sent({ joinOn: "2027-09-01", answerBy: "2027-01-05" })];
  for (const [o, day] of [[gone, "2026-11-20"], [fresh, "2026-12-20"]] as const) await d.query(`UPDATE "Offer" SET state = 'WITHDRAWN', "endedAt" = '${day}' WHERE id = '${o.id}'`);
  await asHome(() => accept(kept.to, kept.id, 1, yes(), TODAY));
  const files = async (id: string) => (await d.query<{ n: number }>(`SELECT count(data)::int AS n FROM "OfferFile" WHERE "offerId" = '${id}'`))[0].n;
  await asHome(() => purgeOffers(TODAY));
  assert.deepEqual([await files(gone.id), (await version(gone.id)).letterInput, await files(fresh.id), await files(kept.id)], [0, null, 1, 2]);
  assert.equal(await asHome(async () => openFile(asha, (await version(gone.id)).letterId)), null, "cleared, so not found");
  await asHome(() => purgeOffers("2027-02-04"));
  assert.equal((await row(open.id)).state, "SENT", "expired for 29 days: it can still be extended");
  await asHome(() => purgeOffers("2027-02-05"));
  assert.deepEqual([(await row(open.id)).state, await files(open.id)], ["EXPIRED", 0]);
  const late = { id: "omar", today: "2027-02-05" };
  await refused(asHome(async () => extend(omar, late, open.id, await at(open.id), "2027-02-20")), /make a new one/i);
  await refused(asHome(async () => revise(omar, late, open.id, await at(open.id), input({ joinOn: "2027-09-01", answerBy: "2027-02-20" }))), /make a new one/i);
  await asHome(async () => withdraw(omar, late, open.id, await at(open.id), "Too late"));
  assert.ok((await make({ joinOn: "2027-09-01", answerBy: "2027-02-20" }, omar, { id: open.to })).id);
  await asHome(() => purgeOffers("2027-11-20"));
  assert.deepEqual([await row(gone.id), !!(await row(fresh.id)), !!(await row(kept.id))], [undefined, true, true]);
  assert.equal(await files(kept.id), 2);
});

test("linking or renewing a sign-in never opens a letter: their account is left alone until the offer has ended", opts, async () => {
  const { to, id } = await sent();
  await d.query(`UPDATE "User" SET email = 'linkme@example.test' WHERE id = '${to}'`);
  const e = await person("Link Me", {}, "2023-01-01", "linkme@example.test");
  await refused(asHome(() => linkSignIn(actor(asha), e, to)), /offer/i);
  await d.query(`UPDATE "Employee" SET "userId" = '${to}' WHERE id = '${e}'`);
  const them = () => asHome(async () => giveSignIns(actor(asha), [(await personOn(e, TODAY))], true));
  assert.deepEqual(await them(), [], "passed over");
  await asHome(() => withdraw(omar, actor(omar), id, 3, "x"));
  assert.equal((await them()).length, 1);
});

test("whose sign-in is kept from whom, asked as the console asks", opts, async () => {
  const { to } = await sent({ locationId: "blr" });
  const kept = (id: string, role: "SUPER_ADMIN" | "HR" | "COLLEGE_ADMIN") => asHome(async () => [...(await signInsKept({ id, role, email: null }, [to, "nobody"]))]);
  assert.deepEqual(await Promise.all([kept("admin", "SUPER_ADMIN"), kept("omar", "HR"), kept("pune", "HR"), kept("nohr", "HR"), kept("x", "COLLEGE_ADMIN")]), [[], [], [to], [to], [to]]);
});

test("a candidate's or a drive's offers show HR their status, and an offer tells what happened to it", opts, async () => {
  const { to, id } = await sent({ locationId: "blr" });
  const seen = (v: Viewer) => asHome(async () => (await offersFor(v, { candidateId: to })).map((o) => [o.id, o.state, o.mayOpen]));
  assert.deepEqual(await Promise.all([seen(asha), seen(omar), seen(pune), seen(none)]), [[[id, "SENT", true]], [[id, "SENT", true]], [[id, "SENT", false]], [[id, "SENT", false]]], "D6: other HR see its status, and cannot open it");
  await d.query(`INSERT INTO "AuditLog"(id, "actorId", action, entity, "entityId", "companyId", "createdAt") VALUES ('reset-1', 'omar', 'reset-password', 'user', '${to}', 'home', '${new Date().toISOString()}')`); // by this clock, like the rest: the database's may be a little behind
  await d.query(`INSERT INTO "AuditLog"(id, "actorId", action, entity, "entityId", "companyId", "createdAt") VALUES ('reset-0', 'omar', 'reset-password', 'user', '${to}', 'home', '2026-01-01')`);
  await asHome(() => withdraw(omar, actor(omar), id, 3, "Role closed"));
  const lines = await asHome(async () => offerHistory((await findOffer(asha, id))!));
  assert.deepEqual(lines.map((l) => l.text), ["Withdrawn", "Gave them a new password", "Approved and sent, version 1", "Submitted for approval", "Started, version 1", "Gave them a new password"], "one given before the offer counts too");
  await d.query(`INSERT INTO "AuditLog"(id, "actorId", action, entity, "entityId", "companyId") SELECT 'open-' || n, 'omar', 'offer.open', 'offer', '${id}', 'home' FROM generate_series(1, 300) n`);
  const busy = (await asHome(async () => offerHistory((await findOffer(asha, id))!))).map((l) => l.text);
  assert.equal(busy.filter((t) => t === "Gave them a new password").length, 2, "opening the letter often pushes nothing out");
  assert.ok(busy.includes("Approved and sent, version 1"));
  assert.equal(lines[0].note, "Role closed");
  assert.ok(lines.every((l) => l.who));
});

test("a temporary password handed out before approval opens nothing after it", opts, async () => {
  const [temp, own] = [await make(), await make()];
  await d.query(`UPDATE "User" SET "mustChangePassword" = true WHERE id = '${temp.to}'`);
  const users = () => d.query<{ passwordHash: string; mustChangePassword: boolean; passwordChangedAt: Date | null }>(`SELECT "passwordHash", "mustChangePassword", "passwordChangedAt" FROM "User" WHERE id IN ('${temp.to}', '${own.to}') ORDER BY id = '${own.to}'`);
  for (const o of [temp, own]) { await asHome(() => submit(omar, actor(omar), o.id, 1)); }
  assert.ok((await users()).every((u) => u.passwordHash === hash), "nothing changes before approval");
  for (const o of [temp, own]) await asHome(() => approve(asha, actor(asha), o.id, 2));
  const [a, b] = await users();
  assert.equal(await bcrypt.compare(PASSWORD, a.passwordHash), false);
  assert.ok(a.mustChangePassword && a.passwordChangedAt, "and whoever was signed in with it is out");
  assert.equal(b.passwordHash, hash, "a password they chose themselves is theirs");
});

test("someone whose account is switched off cannot be made an offer", opts, async () => {
  const c = await candidate();
  await d.query(`UPDATE "User" SET active = false WHERE id = '${c.id}'`);
  await refused(make({}, omar, c), /switched off/i);
});

test("letters are not kept on a live site that has no key of its own", opts, async () => {
  const env = process.env as Record<string, string | undefined>;
  const [mode, key] = [env.NODE_ENV, env.SETTINGS_KEY];
  const c = await candidate();
  env.NODE_ENV = "production"; delete env.SETTINGS_KEY;
  try { await refused(make({}, omar, c), /SETTINGS_KEY/); } finally { env.NODE_ENV = mode; if (mode === undefined) delete env.NODE_ENV; if (key) env.SETTINGS_KEY = key; }
});

test("someone who accepted keeps their signed copy while the offer is changed or after it is withdrawn, until it is cleared (FR-A6)", opts, async () => {
  const { id, to } = await sent();
  await asHome(() => accept(to, id, 1, yes(), TODAY));
  const { signedId } = await version(id);
  const mine = async () => (await asHome(() => candidateOffer(to, TODAY)))?.signedId;
  assert.equal(await mine(), signedId);
  await asHome(async () => revise(omar, actor(omar), id, await at(id), input()));
  assert.equal(await mine(), signedId);
  await asHome(async () => withdraw(omar, actor(omar), id, await at(id), "x"));
  assert.equal(await mine(), signedId);
  await asHome(() => purgeOffers("2027-06-01"));
  assert.equal(await mine(), null);
});

test("a candidate given a password as an employee has it in their record too", opts, async () => {
  const c = await candidate();
  await d.query(`UPDATE "User" SET email = 'staffcand@example.test' WHERE id = '${c.id}'`);
  const e = await person("Staff Cand", {}, "2023-01-01", "staffcand@example.test");
  await asHome(() => linkSignIn(actor(asha), e, c.id));
  await asHome(async () => giveSignIns(actor(asha), [(await personOn(e, TODAY))], true));
  assert.equal((await d.query(`SELECT 1 FROM "AuditLog" WHERE action = 'reset-password' AND "entityId" = '${c.id}'`)).length, 2);
});
