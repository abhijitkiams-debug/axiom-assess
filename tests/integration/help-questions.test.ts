// run-the-day tasks 16 to 18: asking a desk, who gets it, who reads it, and what is said. FR-C2 to FR-C9, AC-C1 to AC-C4, D8, BR-6.
process.env.SETTINGS_KEY ??= "k".repeat(32);
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { putMember, removeMember, saveDesk } from "../../src/lib/desks/desks";
import { saveHelpKind, setHelp } from "../../src/lib/desks/help-setup";
import { ask, askChoices, deskQuestions, figures, handChoices, handOn, helpWaits, hidesAsker, myQuestions, openHelpFile, privateWaiting, purgeQuestions, questionFor, questionsBook, say, unreadReplies, type Ask, type Say } from "../../src/lib/desks/questions";
import { checked } from "../../src/lib/offers/files";
import { purgeEveryCompany } from "../../src/lib/retention-server";
import { readBook } from "../helpers/books";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
const id: Record<string, string> = {}, v: Record<string, Viewer> = {};
let hr: string, it: string, empty: string, pay: string, secret: string, laptop: string, lost: string;
const view = (who: string, on = TODAY, role = "EMPLOYEE") => asHome(() => viewerFor({ id: who, role: role as "EMPLOYEE", email: null }, on));
let n = 0;
const asking = (x: Partial<Ask> = {}): Ask => ({ kindId: pay, subject: "Payslip for October", text: "Where do I find it?", private: false, formKey: `key-${++n}`, ...x });
const put = (x: Partial<Ask> = {}, who = v.kiran, files: Parameters<typeof ask>[2] = []) => asHome(() => ask(who, asking(x), files));
const see = (who: Viewer, q: string) => asHome(() => questionFor(who, q));
const at = async (q: string) => Number((await d.query<{ s: number }>(`SELECT max(seq) AS s FROM "HelpEntry" WHERE "questionId" = '${q}'`))[0].s);
const tell = async (who: Viewer, q: string, x: Partial<Say> = {}, files: Parameters<typeof say>[3] = []) => asHome(async () => say(who, q, { text: "Here it is.", note: false, seq: (await questionFor(who, q))?.seq ?? 0, ...x }, files));
const hand = async (who: Viewer, q: string, to: Parameters<typeof handOn>[2], why = "Not ours") => asHome(async () => handOn(who, q, to, why, (await questionFor(who, q))?.seq ?? 0));
const answerer = async (q: string) => (await d.query<{ n: string | null }>(`SELECT e.name AS n FROM "HelpQuestion" q LEFT JOIN "Employee" e ON e.id = q."answererId" WHERE q.id = '${q}'`))[0].n;
const list = (who: Viewer, x: Partial<Parameters<typeof deskQuestions>[1]> = {}) => asHome(() => deskQuestions(who, { show: "open", q: "", page: 1, ...x }));
const listed = async (who: Viewer, q: string, show: "open" | "closed" = "open") => (await list(who, { show })).rows.some((r) => r.id === q);
const away = async (who: string, on: string, halves = [1, 2]) => {
  await d.query(`INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "fromDay", "toDay", state, "createdById", "answeredById", "answeredAt") VALUES ('off-${who}-${on}', '${id[who]}', 'annual', '${on}', '${on}', 'APPROVED', 'admin', 'admin', now())`);
  for (const p of halves) await d.query(`INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('off-${who}-${on}-${p}', 'off-${who}-${on}', '${id[who]}', 'annual', '${on}', ${p})`);
};
const pdf = (name = "My complaint.pdf") => checked(new TextEncoder().encode("%PDF-1.4 secret words"), "pdf", name);

before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  id.lata = await person("Lata");
  for (const w of ["asha", "ravi", "meera", "dev"]) id[w] = await person(w[0].toUpperCase() + w.slice(1));
  id.kiran = await person("Kiran", { MANAGER: id.lata });
  for (const w of Object.keys(id)) {
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('${w}', '${w}', 'EMPLOYEE', 'x')`);
    await d.query(`UPDATE "Employee" SET "userId" = '${w}' WHERE id = '${id[w]}'`);
  }
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('hrall', 'HR all', 'HR', 'x'), ('hrblr', 'HR Bengaluru', 'HR', 'x')`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "entityIds", "locationIds", "grantedById", "updatedAt") VALUES ('hrall', true, '{}', '{}', 'admin', now()), ('hrblr', false, '{}', '{blr}', 'admin', now())`);
  await d.query(`INSERT INTO "LeaveType"(id, name, paid) VALUES ('annual', 'Annual', true)`);
  for (const w of Object.keys(id)) v[w] = await view(w);
  v.admin = await view("admin", TODAY, "SUPER_ADMIN");
  [v.hrall, v.hrblr] = [await view("hrall", TODAY, "HR"), await view("hrblr", TODAY, "HR")];
  await asHome(async () => {
    [hr, it, empty] = [await saveDesk(v.admin, null, { name: "HR", locationId: "blr", lettersWait: false }), await saveDesk(v.admin, null, { name: "IT", locationId: null, lettersWait: false }), await saveDesk(v.admin, null, { name: "Travel", locationId: null, lettersWait: false })];
    await putMember(v.admin, hr, id.asha, true);
    for (const w of ["ravi", "meera"]) await putMember(v.admin, hr, id[w], false);
    await putMember(v.admin, it, id.dev, true);
    pay = await saveHelpKind(v.admin, null, { deskId: hr, name: "Pay", days: 2, firstId: id.ravi, private: false });
    secret = await saveHelpKind(v.admin, null, { deskId: hr, name: "Grievance", days: 5, firstId: null, private: true });
    laptop = await saveHelpKind(v.admin, null, { deskId: it, name: "Laptop", days: 1, firstId: null, private: false });
    lost = await saveHelpKind(v.admin, null, { deskId: empty, name: "Tickets", days: 1, firstId: null, private: false });
  });
});
after(async () => { await d?.close(); });

test("asking: it goes to who is named for the kind, with the day an answer is due, and the words are sealed", opts, async () => {
  const q = await put({}, v.kiran, [pdf()]), x = (await see(v.kiran, q))!;
  assert.deepEqual([x.as, x.subject, x.kind, x.desk, x.state, x.due, x.late, x.answerer?.name], ["asker", "Payslip for October", "Pay", "HR", "OPEN", "2026-12-29", false, "Ravi"], "Friday and two working days");
  assert.deepEqual(x.entries.map((e) => [e.step, e.text, e.mine, e.files.map((f) => f.name)]), [["ASKED", "Where do I find it?", true, ["My complaint.pdf"]]]);
  const all = JSON.stringify(await d.query(`SELECT encode(q.subject, 'escape') AS a, encode(e.text, 'escape') AS b, encode(f.name, 'escape') AS c, encode(f.data, 'escape') AS d FROM "HelpQuestion" q JOIN "HelpEntry" e ON e."questionId" = q.id JOIN "HelpFile" f ON f."entryId" = e.id WHERE q.id = '${q}'`));
  assert.doesNotMatch(all, /Payslip|Where|complaint|secret/);
});

test("Ask pressed twice is one question, also at the same moment", opts, async () => {
  const x = asking(), both = await Promise.all([asHome(() => ask(v.kiran, x, [])), asHome(() => ask(v.kiran, x, []))]);
  assert.equal(both[0], both[1]);
  assert.equal(await asHome(() => ask(v.kiran, x, [])), both[0]);
});

test("what can't be asked", opts, async () => {
  await refused(put({ subject: " " }), /what it is about/);
  await refused(put({ text: "" }), /question/);
  await refused(put({ kindId: "nope" }), /from the list/);
  await refused(put({}, v.kiran, Array.from({ length: 6 }, () => pdf())), /five files|5 files/);
  await refused(put({}, v.admin), /own record/);
  await d.query(`UPDATE "HelpKind" SET offered = false WHERE id = '${laptop}'`);
  await refused(put({ kindId: laptop }), /from the list/);
  assert.ok(!(await asHome(() => askChoices(v.kiran))).some((k) => k.id === laptop));
  await d.query(`UPDATE "HelpKind" SET offered = true WHERE id = '${laptop}'`);
});

test("who gets it: the one named, else the lead, else another member; never who asks", opts, async () => {
  assert.equal(await answerer(await put({}, v.ravi)), "Asha", "Ravi is named for it and asks");
  const day = "2026-12-28", on = await Promise.all(["kiran", "ravi", "asha"].map((w) => view(w, day)));
  await away("ravi", day);
  assert.equal(await answerer(await put({}, on[0])), "Asha", "Ravi is away");
  await away("asha", day, [1]);
  assert.equal(await answerer(await put({}, on[0])), "Asha", "half a day is not away");
  await d.query(`INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part) VALUES ('half', 'off-asha-${day}', '${id.asha}', 'annual', '${day}', 2)`);
  assert.equal(await answerer(await put({}, on[0])), "Meera", "both are");
  assert.equal(await answerer(await put({ private: true }, on[0])), "Asha", "a private one waits with the lead");
  const choice = (await asHome(() => askChoices(on[0]))).find((k) => k.id === pay)!;
  assert.deepEqual([choice.ordinary, choice.priv], [{ name: "Meera", away: false }, { name: "Asha", away: true }], "and the page can say so before");
  await d.query(`UPDATE "User" SET active = false WHERE id = 'ravi'`);
  assert.equal(await answerer(await put()), "Asha", "who can't sign in doesn't count");
  await d.query(`UPDATE "User" SET active = true WHERE id = 'ravi'`);
});

test("a desk with nobody: the question waits where Admin and HR see it; a private one can't be asked there", opts, async () => {
  const q = await put({ kindId: lost });
  assert.equal(await answerer(q), null);
  for (const w of ["admin", "hrall"]) assert.ok(await listed(v[w], q));
  await refused(put({ kindId: lost, private: true }), /another desk/);
  await refused(put({ kindId: secret }, v.asha), /another desk/); // the lead asks, and nobody else may read it
  assert.equal((await asHome(() => askChoices(v.asha))).find((k) => k.id === secret)!.priv, null);
});

test("an ordinary question is for the desk, Admin and HR for everyone; to anyone else it isn't there (AC-C3)", opts, async () => {
  const q = await put();
  for (const w of ["asha", "ravi", "meera", "admin", "hrall"]) { assert.equal((await see(v[w], q))?.as, "desk", w); assert.ok(await listed(v[w], q), w); }
  for (const w of ["dev", "lata", "hrblr"]) {
    assert.equal(await see(v[w], q), null, w);
    assert.ok(!(await listed(v[w], q)), w);
    await refused(tell(v[w], q), /not found/);
    await refused(hand(v[w], q, { employeeId: id.ravi }), /not found/);
  }
  const gone = await view("ravi", TODAY); gone.employed = false;
  assert.equal(await see(gone, q), null);
});

test("a private question is for who answers it and the lead, by page, list, count, search and file (AC-C1)", opts, async () => {
  const before = await Promise.all(["meera", "admin", "hrall", "lata"].map(async (w) => (await list(v[w])).counts));
  const q = await put({ private: true, subject: "About my manager" }, v.kiran, [pdf()]), file = (await see(v.kiran, q))!.entries[0].files[0].id;
  assert.equal((await see(v.kiran, q))!.answerer?.name, "Ravi");
  for (const w of ["asha", "ravi"]) {
    assert.equal((await see(v[w], q))?.subject, "About my manager", w);
    const row = (await list(v[w], { q: "kir" })).rows.find((r) => r.id === q)!;
    assert.deepEqual([row.subject, row.private], [null, true], "the list doesn't say what it is about");
    assert.ok(await asHome(() => openHelpFile(v[w], file)));
  }
  for (const [i, w] of ["meera", "admin", "hrall", "lata"].entries()) {
    assert.equal(await see(v[w], q), null, w);
    assert.ok(!(await list(v[w], { q: "kir" })).rows.some((r) => r.id === q), w);
    assert.deepEqual((await list(v[w])).counts, before[i], w);
    assert.equal(await asHome(() => openHelpFile(v[w], file)), null, w);
    await refused(tell(v[w], q), /not found/);
    await refused(hand(v[w], q, { employeeId: id.meera }), /not found/);
  }
  assert.ok((await asHome(() => privateWaiting(v.admin))).some((x) => x.desk === "HR" && x.waiting >= 1), "only how many wait");
  assert.deepEqual(await asHome(() => privateWaiting(v.meera)), []);
  const opened = await d.query(`SELECT id FROM "AuditLog" WHERE action = 'question.open' AND "entityId" = '${q}'`);
  assert.equal(opened.length, 2, "each opening by the desk is logged; the person's own is not");
  assert.equal((await d.query(`SELECT id FROM "AuditLog" WHERE action = 'question.file' AND "entityId" = '${q}'`)).length, 2);
});

test("a kind that is always private makes its questions private", opts, async () => {
  const q = await put({ kindId: secret });
  assert.equal((await see(v.kiran, q))!.private, true);
  assert.equal(await see(v.meera, q), null);
});

test("no log holds a word of a question, nor who asked a private one", opts, async () => {
  const q = await put({ private: true, subject: "ZEBRA subject", text: "ZEBRA text" }, v.kiran, [pdf("ZEBRA.pdf")]);
  await tell(v.ravi, q, { text: "ZEBRA reply" }); await tell(v.ravi, q, { text: "ZEBRA note", note: true }); await hand(v.ravi, q, { employeeId: id.asha }, "ZEBRA why");
  await tell(v.asha, q, { text: "ZEBRA end", then: "CLOSE" });
  const logs = await d.query<{ action: string; meta: unknown }>(`SELECT action, meta FROM "AuditLog" WHERE entity = 'question' AND "entityId" = '${q}'`);
  assert.deepEqual([...new Set(logs.map((l) => l.action))].sort(), ["question.answer", "question.ask", "question.hand", "question.note", "question.open", "question.reply"]);
  assert.doesNotMatch(JSON.stringify(logs), new RegExp(`ZEBRA|${id.kiran}`));
  assert.ok(logs.every((l) => (l.meta as { private: boolean }).private));
});

test("someone on the desk who asks it sees the answer as anyone would, and can't work on it", opts, async () => {
  const q = await put({}, v.meera);
  await tell(v.ravi, q, { text: "Only for us", note: true });
  const x = (await see(v.meera, q))!;
  assert.deepEqual([x.as, x.entries.length], ["asker", 1]);
  assert.ok(!(await listed(v.meera, q)));
  await refused(tell(v.meera, q, { note: true }), /desk/);
  await refused(hand(v.meera, q, { employeeId: id.asha }), /not found/);
});

test("a note stays with the desk: not in the person's page, count, or in what makes their own reply too old (AC-C4)", opts, async () => {
  const q = await put(), x = (await see(v.kiran, q))!;
  await tell(v.ravi, q, { text: "Ask payroll", note: true }, [pdf()]);
  const file = (await see(v.ravi, q))!.entries.at(-1)!.files[0].id;
  assert.deepEqual((await see(v.kiran, q))!, x);
  assert.equal(await asHome(() => openHelpFile(v.kiran, file)), null);
  assert.equal((await asHome(() => myQuestions(v.kiran, 1))).rows.find((r) => r.id === q)!.unread, false);
  await asHome(() => say(v.kiran, q, { text: "One more thing", note: false, seq: x.seq }, []));
  // Nor do they learn that there is one: lines are counted as they see them, and files of notes don't use up theirs.
  await tell(v.ravi, q, { text: "Found it" });
  const lines = (await see(v.kiran, q))!;
  assert.deepEqual([lines.seq, lines.entries.map((e) => e.seq)], [3, [1, 2, 3]]);
  for (let i = 0; i < 3; i++) await tell(v.ravi, q, { text: "More", note: true }, Array.from({ length: 5 }, pdf));
  for (let i = 0; i < 4; i++) await tell(v.kiran, q, { text: "Mine" }, Array.from({ length: 5 }, pdf));
  await refused(tell(v.kiran, q, { text: "Mine" }, [pdf()]), /up to 20 files/);
  await hand(v.ravi, q, { kindId: laptop });
  const theirs = (await see(v.dev, q))!;
  assert.ok(!theirs.entries.some((e) => e.step === "NOTE"), "nor does the next desk see it");
  assert.equal(await asHome(() => openHelpFile(v.dev, file)), null);
});

test("answering: a reply is new to them until they look, waiting stops the clock, an answer closes it", opts, async () => {
  const was = (await asHome(() => unreadReplies(id.kiran))).length, q = await put();
  await tell(v.ravi, q);
  assert.equal((await asHome(() => unreadReplies(id.kiran))).length, was + 1);
  await see(v.kiran, q);
  assert.equal((await asHome(() => unreadReplies(id.kiran))).length, was);
  await tell(v.ravi, q, { text: "Which month?", then: "WAIT" });
  assert.deepEqual([(await see(v.ravi, q))!.state, (await see(v.ravi, q))!.due], ["WAITING", null]);
  const later = await view("kiran", "2026-12-30"), ravi = await view("ravi", "2026-12-30");
  await tell(later, q, { text: "October" });
  assert.deepEqual([(await see(ravi, q))!.state, (await see(ravi, q))!.due], ["OPEN", "2027-01-01"], "waited from the 25th to the 30th");
  await tell(ravi, q, { then: "CLOSE" });
  const x = (await see(later, q))!;
  assert.deepEqual([x.state, x.closedOn, x.late, x.reopenUntil], ["CLOSED", "2026-12-30", false, "2027-01-06"]);
  await refused(tell(ravi, q), /closed/);
  await refused(hand(ravi, q, { employeeId: id.meera }), /closed/);
  assert.ok(await listed(ravi, q, "closed"));
});

test("two answers at once: the second is told to look first", opts, async () => {
  const q = await put(), seq = await at(q), go = (who: Viewer) => asHome(() => say(who, q, { text: "Mine", note: false, then: "CLOSE", seq }, []));
  const r = await Promise.allSettled([go(v.ravi), go(v.asha)]);
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
  assert.match((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message, /since you opened/);
});

test("handing on: to a colleague, or to another desk with a reason; the person sees where it went", opts, async () => {
  const q = await put();
  await refused(hand(v.ravi, q, { employeeId: id.dev }), /on this desk/);
  await refused(hand(v.ravi, q, { employeeId: id.kiran }), /on this desk/);
  await hand(v.ravi, q, { employeeId: id.meera }, "");
  assert.equal(await answerer(q), "Meera");
  await refused(hand(v.meera, q, { kindId: laptop }, " "), /why/);
  await hand(v.meera, q, { kindId: laptop }, "It is about the laptop");
  const x = (await see(v.kiran, q))!, last = x.entries.at(-1)!;
  assert.deepEqual([x.desk, x.kind, x.answerer?.name, x.days, x.due], ["IT", "Laptop", "Dev", 1, "2026-12-28"], "the new kind's days, the same clock");
  assert.deepEqual([last.step, last.text, last.desk, last.to], ["HANDED", "It is about the laptop", "IT", "Dev"]);
  assert.equal(await see(v.meera, q), null, "it left the desk");
  const own = await put({}, v.dev);
  await refused(hand(v.ravi, own, { employeeId: id.dev }), /on this desk/);
  const theirs = await put({}, v.meera);
  await refused(hand(v.ravi, theirs, { employeeId: id.meera }), /asked it/);
});

test("a private question stays private at the next desk, and an ordinary one becomes private where the kind always is", opts, async () => {
  const q = await put({ private: true });
  await hand(v.ravi, q, { kindId: laptop });
  assert.equal((await see(v.dev, q))!.private, true);
  for (const w of ["asha", "ravi", "admin"]) assert.equal(await see(v[w], q), null, w);
  const o = await put({ kindId: laptop });
  await hand(v.dev, o, { kindId: secret });
  assert.deepEqual([(await see(v.kiran, o))!.private, await answerer(o)], [true, "Asha"]);
  await refused(hand(v.asha, o, { kindId: lost }), /nobody/);
  const c = await asHome(async () => handChoices(v.asha, (await questionFor(v.asha, o))!));
  assert.deepEqual([c.people.map((p) => p.name), c.kinds.map((k) => k.name).sort()], [["Meera", "Ravi"], ["Laptop", "Pay"]]);
});

test("closed by the person; opened again within seven days with a new clock; after that asked anew (FR-C5)", opts, async () => {
  const q = await put();
  await tell(v.kiran, q, { text: "", then: "CLOSE" });
  assert.equal((await see(v.kiran, q))!.entries.at(-1)!.step, "CLOSED");
  const last = await view("kiran", "2027-01-01"), ravi = await view("ravi", "2027-01-01");
  await refused(tell(last, q, { text: "" }), /what/i);
  await tell(last, q, { text: "Still not there" });
  assert.deepEqual([(await see(ravi, q))!.state, (await see(ravi, q))!.due, (await see(ravi, q))!.answerer?.name], ["OPEN", "2027-01-05", "Ravi"]);
  await tell(ravi, q, { then: "CLOSE" });
  const late = await view("kiran", "2027-01-09");
  assert.equal((await see(late, q))!.reopenUntil, null);
  await refused(tell(late, q, { text: "Again" }), /new question/);
});

test("late shows to who answers and to the lead; someone away or gone leaves it for the lead to hand on (FR-C6, FR-C7)", opts, async () => {
  const day = "2026-12-31", [asha, ravi, meera] = await Promise.all(["asha", "ravi", "meera"].map((w) => view(w, day)));
  const q = await put();
  assert.deepEqual([(await see(ravi, q))!.late, (await list(ravi, { show: "late" })).rows.some((r) => r.id === q), (await list(asha, { show: "late" })).rows.some((r) => r.id === q)], [true, true, true]);
  const menu = async (who: Viewer) => (await asHome(() => helpWaits(who))).length, was = await menu(asha), other = await menu(meera);
  await away("ravi", day);
  assert.ok((await list(asha, { show: "hand" })).rows.some((r) => r.id === q));
  assert.equal((await menu(asha)) >= was, true);
  assert.equal(await menu(meera), other, "not Meera's to do");
  await asHome(() => removeMember(v.admin, hr, id.ravi));
  assert.equal((await see(asha, q))!.answererAway, true);
  assert.equal(await see(ravi, q), null, "off the desk, off the question");
  await hand(asha, q, { employeeId: id.meera }, "");
  assert.ok((await list(meera, { show: "mine" })).rows.some((r) => r.id === q));
  await asHome(async () => { await putMember(v.admin, hr, id.ravi, false); await saveHelpKind(v.admin, pay, { deskId: hr, name: "Pay", days: 2, firstId: id.ravi, private: false }); });
});

test("the lead sees how many came, how long they took and how many were late, by kind; nobody else does (FR-C8)", opts, async () => {
  const travel = await asHome(() => saveHelpKind(v.admin, null, { deskId: it, name: "Phone", days: 1, firstId: null, private: false }));
  const [a, , c] = [await put({ kindId: travel }), await put({ kindId: travel }), await put({ kindId: travel })];
  await tell(v.dev, a, { then: "CLOSE" });
  const later = await view("dev", "2026-12-30");
  await tell(later, c, { then: "CLOSE" });
  assert.deepEqual((await asHome(() => figures(later)))[0].kinds.find((k) => k.name === "Phone"), { name: "Phone", came: 3, closed: 2, took: 1.5, late: 2 }, "one closed late, one open and late");
  for (const w of ["ravi", "admin", "hrall", "kiran"]) assert.deepEqual((await asHome(() => figures(v[w]))).filter((f) => f.desk === "IT"), [], w);
});

test("closed questions and their files go after the time the company set; open ones never (FR-C9)", opts, async () => {
  const [old, open, fresh] = [await put({}, v.kiran, [pdf()]), await put(), await put()];
  await tell(v.ravi, old, { then: "CLOSE" }); await tell(v.ravi, fresh, { then: "CLOSE" });
  await d.query(`UPDATE "HelpQuestion" SET "closedOn" = '2026-06-24', "askedOn" = '2026-06-20' WHERE id = '${old}'`);
  await d.query(`UPDATE "HelpQuestion" SET "closedOn" = '2026-06-25', "askedOn" = '2026-06-20' WHERE id = '${fresh}'`);
  await d.query(`UPDATE "HelpQuestion" SET "askedOn" = '2024-01-01' WHERE id = '${open}'`);
  assert.equal(await asHome(() => purgeQuestions(TODAY)), 0, "24 months unless set");
  await asHome(() => setHelp({ id: "admin" }, { contact: "", months: 6 }));
  assert.equal(await asHome(() => purgeQuestions(TODAY)), 1);
  assert.deepEqual((await d.query<{ id: string }>(`SELECT id FROM "HelpQuestion" WHERE id IN ('${old}', '${open}', '${fresh}')`)).map((r) => r.id).sort(), [open, fresh].sort());
  const [log] = await d.query<{ meta: unknown }>(`SELECT meta FROM "AuditLog" WHERE action = 'question.clear'`);
  assert.deepEqual(log.meta, { questions: 1 });
});

test("the hourly clean-up clears them too", opts, async () => {
  const q = await put();
  await tell(v.ravi, q, { then: "CLOSE" });
  await d.query(`UPDATE "HelpQuestion" SET "closedOn" = '2020-01-02', "askedOn" = '2020-01-01' WHERE id = '${q}'`);
  await purgeEveryCompany();
  assert.equal((await d.query(`SELECT id FROM "HelpQuestion" WHERE id = '${q}'`)).length, 0);
});

test("the download has the facts of ordinary questions, no words, and nothing of private ones", opts, async () => {
  const q = await put({ subject: "YAK subject", text: "YAK text" }), p = await put({ kindId: secret, subject: "YAK" });
  await tell(v.ravi, q, { text: "YAK reply", then: "CLOSE" });
  const rows = (await readBook(await asHome(() => questionsBook(v.admin))))["Ordinary questions"];
  await refused(asHome(() => questionsBook(v.asha)), /not found/);
  assert.deepEqual(rows[0], ["Employee number", "Name", "Desk", "Kind", "Asked on", "State", "Closed on", "Working days", "In time", "Answered by"]);
  const [{ all, priv }] = await d.query<{ all: number; priv: number }>(`SELECT count(*) FILTER (WHERE NOT private)::int AS all, count(*) FILTER (WHERE private)::int AS priv FROM "HelpQuestion"`);
  assert.ok(priv > 0 && p);
  assert.equal(rows.length - 1, all);
  assert.ok(rows.some((r) => r.join("|") === `E-6|Kiran|HR|Pay|${TODAY}|Closed|${TODAY}|0|Yes|Ravi`), JSON.stringify(rows.at(-1)));
  assert.doesNotMatch(JSON.stringify(rows), /YAK|Grievance/);
});

test("the desk may go on without the person's answer: the clock runs again", opts, async () => {
  const q = await put();
  await tell(v.ravi, q, { text: "Which month?", then: "WAIT" });
  assert.deepEqual([(await see(v.ravi, q))!.state, (await see(v.ravi, q))!.due], ["WAITING", null]);
  await tell(v.ravi, q, { text: "No need, I found it" });
  const x = (await see(v.ravi, q))!;
  assert.equal(x.state, "OPEN");
  assert.ok(x.due);
});

test("a line break counts as one character, as it does in the browser", opts, async () => {
  const q = await put({ text: "x\r\n".repeat(2500) });
  assert.equal((await see(v.kiran, q))!.entries[0].text!.length, 4999);
});

test("the log shows no name where it would tell who asked something private (D8)", () => {
  assert.ok(hidesAsker({ action: "question.asked", meta: { private: true, asker: true } }));
  for (const l of [{ action: "question.asked", meta: { private: false, asker: true } }, { action: "question.opened", meta: { private: true } }, { action: "policy.accepted", meta: { private: true, asker: true } }, { action: "question.asked", meta: null }]) assert.ok(!hidesAsker(l));
});
