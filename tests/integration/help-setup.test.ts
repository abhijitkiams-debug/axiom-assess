// run-the-day tasks 14 and 18: kinds of question, who to contact about harassment, and how long questions are kept. FR-C1, FR-C9, D9, BR-2.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { listDesks, putMember, removeDesk, removeMember, saveDesk } from "../../src/lib/desks/desks";
import { getHelp, removeHelpKind, saveHelpKind, setHelp, type HelpKindInput } from "../../src/lib/desks/help-setup";
import { viewerFor, type Viewer } from "../../src/lib/people/access";
import { asHome, peopleDb, person, refused, TODAY } from "../helpers/people";
import { hasTestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
let d: Awaited<ReturnType<typeof peopleDb>>;
let hr: string, it: string, asha: string, ravi: string, admin: Viewer, vAsha: Viewer;
const kind = (x: Partial<HelpKindInput> = {}): HelpKindInput => ({ deskId: hr, name: "Pay", days: 2, firstId: null, private: false, ...x });
const kinds = async (desk = hr) => (await asHome(() => listDesks(admin))).find((x) => x.id === desk)!.helpKinds;
before(async () => {
  if (!hasTestDb) return;
  d = await peopleDb();
  [asha, ravi] = [await person("Asha"), await person("Ravi")];
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash") VALUES ('asha', 'asha', 'EMPLOYEE', 'x')`);
  await d.query(`UPDATE "Employee" SET "userId" = 'asha' WHERE id = '${asha}'`);
  admin = await asHome(() => viewerFor({ id: "admin", role: "SUPER_ADMIN", email: null }, TODAY));
  vAsha = await asHome(() => viewerFor({ id: "asha", role: "EMPLOYEE", email: null }, TODAY));
  [hr, it] = await asHome(async () => [await saveDesk(admin, null, { name: "HR", locationId: null, lettersWait: false }), await saveDesk(admin, null, { name: "IT", locationId: null, lettersWait: false })]);
  await asHome(() => putMember(admin, hr, asha, true));
});
after(async () => { await d?.close(); });

test("a kind has a time to answer, who gets it first and whether it is always private; only whoever sets desks up changes it", opts, async () => {
  const id = await asHome(() => saveHelpKind(admin, null, kind({ name: " Pay ", firstId: asha, private: true })));
  assert.deepEqual(await kinds(), [{ id, name: "Pay", days: 2, firstId: asha, first: "Asha", private: true, offered: true, questions: 0 }]);
  await refused(asHome(() => saveHelpKind(admin, null, kind({ name: "PAY" }))), /already/);
  await asHome(() => saveHelpKind(admin, null, kind({ deskId: it }))); // the same name at another desk is fine
  for (const days of [0, 31, 1.5, NaN]) await refused(asHome(() => saveHelpKind(admin, null, kind({ name: "Other", days }))), /1 to 30/);
  await refused(asHome(() => saveHelpKind(admin, null, kind({ name: "Other", firstId: ravi }))), /on this desk/);
  await refused(asHome(() => saveHelpKind(admin, null, kind({ name: "" }))), /name/);
  await refused(asHome(() => saveHelpKind(vAsha, null, kind({ name: "Mine" }))), /not found/);
  await refused(asHome(() => removeHelpKind(vAsha, id)), /not found/);
  await asHome(() => saveHelpKind(admin, id, kind({ deskId: it, name: "Pay and leave", days: 3 })));
  assert.deepEqual((await kinds()).map((k) => [k.name, k.days, k.first]), [["Pay and leave", 3, null]], "it stays at its desk");
  const [log] = await d.query<{ meta: { to: object } }>(`SELECT meta FROM "AuditLog" WHERE action = 'desk.help' ORDER BY "createdAt" DESC LIMIT 1`);
  assert.deepEqual(log.meta.to, { name: "Pay and leave", days: 3, firstId: null, private: false });
});

test("no kind carries the name of harassment (D9)", opts, async () => {
  for (const name of ["Harassment", "POSH", "Sexual misconduct", "harrassment at work", "PoSH complaint"]) await refused(asHome(() => saveHelpKind(admin, null, kind({ name }))), /Settings/);
  await asHome(() => removeHelpKind(admin, "x").catch(() => {}));
});

test("one nobody has used goes; one with questions is no longer offered, and can be again", opts, async () => {
  const id = await asHome(() => saveHelpKind(admin, null, kind({ name: "Letters" })));
  await d.query(`INSERT INTO "HelpQuestion"(id, "askerId", "kindId", subject, "askedOn", days, "formKey") VALUES ('q', '${ravi}', '${id}', 'x', '${TODAY}', 2, 'k')`);
  await asHome(() => removeHelpKind(admin, id));
  assert.deepEqual((await kinds()).filter((k) => k.id === id).map((k) => [k.offered, k.questions]), [[false, 1]]);
  await asHome(() => saveHelpKind(admin, id, kind({ name: "Letters" })));
  assert.equal((await kinds()).find((k) => k.id === id)!.offered, true);
  const other = await asHome(() => saveHelpKind(admin, null, kind({ name: "Unused" })));
  await asHome(() => removeHelpKind(admin, other));
  assert.ok(!(await kinds()).some((k) => k.id === other));
});

test("a desk with kinds of question stays, and who leaves it is no longer first", opts, async () => {
  await refused(asHome(() => removeDesk(admin, it)), /kinds of question/);
  await asHome(() => saveHelpKind(admin, null, kind({ name: "Policies", firstId: asha })));
  await asHome(() => removeMember(admin, hr, asha));
  assert.ok((await kinds()).every((k) => k.first === null));
});

test("who to contact about harassment and how long questions are kept", opts, async () => {
  assert.deepEqual(await asHome(getHelp), { contact: "", months: 24 });
  await asHome(() => setHelp({ id: "admin" }, { contact: " Internal Committee, Meera Rao ", months: 12 }));
  assert.deepEqual(await asHome(getHelp), { contact: "Internal Committee, Meera Rao", months: 12 });
  await refused(asHome(() => setHelp({ id: "admin" }, { contact: "", months: 5 })), /list/);
  await refused(asHome(() => setHelp({ id: "admin" }, { contact: "x".repeat(501), months: 12 })), /500/);
});
