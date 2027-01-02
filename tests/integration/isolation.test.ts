// hrms-foundation release 3, task 16 (AC-A4, AC-A5): the built site on the limited login, with two companies in one database.
// Every page, route and action runs as every role with the other company's ids. Nothing of theirs may come back or change.
// Then the same calls run with our own ids and must work, so a call that was simply malformed can't pass for a refusal.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import bcrypt from "bcryptjs";
import JSZip from "jszip";
import { weekOf } from "../../src/lib/attendance/limits";
import { LIMITS } from "../../src/lib/home/limits";
import { MODULE_KEYS, MODULES, TICKS } from "../../src/lib/modules";
import { matchColumns, type Target } from "../../src/lib/people/import-read";
import { makeLetter } from "../../src/lib/offers/pdf";
import { seal, sealBytes } from "../../src/lib/secrets";
import { signSession, type Role } from "../../src/lib/session";
import { companyRows, MARK, type CompanyKey } from "../fixtures/company-rows";
import { JPEG } from "../fixtures/photo";
import { appUrl, hasTestDb, run, testDb, type TestDb } from "../helpers/test-db";

const opts = { skip: hasTestDb ? false : "set TEST_DATABASE_URL to run database tests" };
const PASSWORD = "test-only-pass-1";
const ENV = {
  AUTH_SECRET: "test-only-auth-secret-0123456789abcdef",
  SETTINGS_KEY: "test-only-settings-key-0123456789abcdef",
  // Set, so a developer's .env can't lend this server a real key. Mail and AI point at a closed port on this machine.
  MAILJET_API_KEY: "", MAILJET_SECRET_KEY: "", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", COOKIE_SECURE: "false",
  GOOGLE_CLIENT_ID: "test", GOOGLE_CLIENT_SECRET: "test", GOOGLE_REDIRECT_URI: "http://localhost/test",
  WORKER_INDEX: "2", // no background work
};
Object.assign(process.env, { AUTH_SECRET: ENV.AUTH_SECRET, SETTINGS_KEY: ENV.SETTINGS_KEY });

const ROLES = { admin: "SUPER_ADMIN", hr: "HR", "college-admin": "COLLEGE_ADMIN", interviewer: "INTERVIEWER", viewer: "VIEWER", student: "CANDIDATE", employee: "EMPLOYEE", recruiter: "RECRUITER" } as const satisfies Record<string, Role>;
type Who = keyof typeof ROLES;
const EVERYONE = Object.keys(ROLES) as Who[];

let d: TestDb;
let server: ChildProcess;
let base = "";
let log = "";
const cookie = {} as Record<CompanyKey, Record<Who, string>>;

/** Employee imports at each step, sealed as the app seals them. */
const HEAD: Target[] = ["number", "name", "joinedOn", "LEGAL_ENTITY", "LOCATION", "EMPLOYMENT_TYPE"];
const imports = (c: CompanyKey) => {
  const m = MARK[c];
  const rows = [HEAD, ["900", `${m} newcomer`, "2024-01-01", `${m} entity`, `${m} elsewhere`, "Permanent"]].map((cells, i) => ({ row: i + 1, cells }));
  const payload = { own: false, people: matchColumns(rows, 1, { kind: "PEOPLE", columns: HEAD, order: null, same: {}, today: "2026-01-01" }).rows, history: [], earlier: [], structure: [] };
  const undo = { versions: [], created: [], items: [], rows: [], corrected: [], periods: [], before: [], remembered: [] };
  const bytes = (x: unknown, purpose: string) => `decode('${Buffer.from(seal(x, purpose)).toString("hex")}', 'hex')`;
  const at = (step: string, status: string, file: unknown) =>
    `INSERT INTO "ImportBatch"(id, status, state, file, "createdById", "companyId") VALUES ('${c}-import-${step}', '${status}', '{"kind":"PEOPLE","name":"${m} ${step}.csv"}', ${bytes(file, `import:${c}-import-${step}`)}, '${c}-hr', '${c}')`;
  return [
    at("match", "MATCH", [{ name: "Sheet1", rows }]), at("words", "WORDS", payload), at("preview", "PREVIEW", payload),
    `UPDATE "ImportBatch" SET undo = ${bytes(undo, `undo:${c}-import`)} WHERE id = '${c}-import'`,
  ];
};

/** Letters the app can open, and offers it can act on: one out for the student, one for a person whose signed copy comes on paper, and someone with none. */
let letter: Uint8Array;
const offers = (c: CompanyKey) => {
  const m = MARK[c];
  const bytes = (id: string) => `decode('${sealBytes(letter, `offer-file:${c}-${id}`).toString("hex")}', 'hex')`;
  const sha = createHash("sha256").update(letter).digest("hex");
  const sent = (n: number, to: string) => [
    `INSERT INTO "Offer"(id, "candidateId", state, "answerBy", "companyId") VALUES ('${c}-offer${n}', '${c}-${to}', 'SENT', current_date + 7, '${c}')`,
    `INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById", "companyId") VALUES ('${c}-letter${n}', '${c}-offer${n}', 'LETTER', '${m} letter${n}.pdf', 'pdf', ${letter.length}, '${sha}', ${bytes(`letter${n}`)}, '${c}-admin', '${c}')`,
    `INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", "companyId") VALUES
      ('${c}-version${n}', '${c}-offer${n}', 1, '${m} ${to}', '${m} title${n}', '${c}-entity', '${c}-location', 'PERMANENT', current_date + 30, '${c}-letter${n}', '{${c}-admin}', now(), '${c}-hr', now(), '${c}')`,
  ];
  const file = (id: string, n: number, kind: string) => `INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById", "documentId", review, "companyId") VALUES
    ('${c}-${id}', '${c}-offer${n}', '${kind}', '${m} ${id}.pdf', 'pdf', ${letter.length}, '${sha}', ${bytes(id)}, '${c}-admin', ${kind === "DOCUMENT" ? "'photo-id', 'WAITING'" : "NULL, NULL"}, '${c}')`;
  const signed = (n: number, state: string, employee?: string) => [
    `INSERT INTO "Offer"(id, "candidateId", state, "answerBy", "employeeId", "endedAt", "companyId") VALUES ('${c}-offer${n}', '${c}-student${n}', '${state}', current_date + 7, ${employee ? `'${c}-${employee}', now()` : "NULL, NULL"}, '${c}')`,
    file(`letter${n}`, n, "LETTER"), file(`signed${n}`, n, "SIGNED"),
    `INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", answer, "answeredAt", "typedName", "letterSha", "signedId", "companyId") VALUES
      ('${c}-version${n}', '${c}-offer${n}', 1, '${m} student${n}', '${m} title${n}', '${c}-entity', '${c}-location', 'PERMANENT', current_date - 1, '${c}-letter${n}', '{${c}-admin}', now(), '${c}-hr', now(), 'ACCEPTED', now(), '${m}', '${sha}', '${c}-signed${n}', '${c}')`,
    `INSERT INTO "Joining"(id, "offerId", "joinOn", documents, "companyId") VALUES ('${c}-joining${n}', '${c}-offer${n}', current_date - 1, '[{"id":"photo-id","name":"${m} Photo ID","why":"","required":true}]', '${c}')`,
  ];
  const person = (key: string) => `INSERT INTO "User" SELECT (jsonb_populate_record(u, '{"id":"${c}-${key}","name":"${m} ${key}","email":"${c}-${key}@example.test","loginId":"${c.toUpperCase()}-${key.toUpperCase()}"}')).* FROM "User" u WHERE id = '${c}-student2'`;
  return [
    `UPDATE "ApplicationFile" SET data = decode('${sealBytes(letter, `application-file:${c}-application`).toString("hex")}', 'hex') WHERE "applicationId" = '${c}-application'`,
    `UPDATE "Prospect" SET "statusHash" = encode(sha256('${c}-profile-link'::bytea), 'hex') WHERE id = '${c}-prospect'`,
    `UPDATE "ProspectFile" SET data = decode('${sealBytes(letter, `prospect-file:${c}-prospect`).toString("hex")}', 'hex') WHERE "prospectId" = '${c}-prospect'`,
    ...[2, 3].map((n) => `INSERT INTO "Prospect"(id, name, phone, source, "consentText", "consentAt", "deleteOn", "addedById", "companyId") VALUES ('${c}-prospect${n}', '${m} waiting ${n}', '+91 92222 ${n}000${c === "home" ? 1 : 2}', 'x', 'x', now(), current_date + 365, '${c}-hr', '${c}')`),
    ...[["people-file", "PREVIEW"], ["people-gone", "PREVIEW"], ["people-done", "DONE"]].map(([id, status]) => `INSERT INTO "ImportBatch"(id, status, state, file, "createdById", "companyId") VALUES ('${c}-${id}', '${status}', '${JSON.stringify({ kind: "CANDIDATES", name: `${m} ${id}.csv`, openingId: `${c}-opening`, source: "An agency", agreedOn: "2026-12-01", agreedAt: "2026-12-01T00:00:00Z", made: 1, left: 0, refused: 0 })}', ${status === "DONE" ? "NULL" : `decode('${Buffer.from(seal([{ row: 2, cells: { name: `${m} sheet person`, email: `${c}-sheet@example.test` } }, { row: 3, cells: { name: `${m} waiting person`, email: `${c}-waiting@example.test` } }], `import:${c}-${id}`)).toString("hex")}', 'hex')`}, '${c}-hr', '${c}')`),
    `ALTER TABLE "OfferFile" DISABLE TRIGGER USER`, // a stored file can't be changed, and the shared fixture's can't be opened
    ...["letter", "letter2", "signed"].map((id) => `UPDATE "OfferFile" SET data = ${bytes(id)}, sha256 = '${sha}', size = ${letter.length} WHERE id = '${c}-${id}'`),
    `ALTER TABLE "OfferFile" ENABLE TRIGGER USER`,
    person("student4"), person("student5"), ...sent(3, "student"), ...sent(4, "student4"),
    // Joining: two due (one comes, one doesn't), and two who joined, one of them the employee who signs in here.
    ...[6, 7, 8, 9].map((n) => person(`student${n}`)), file("doc3", 3, "DOCUMENT"),
    ...signed(6, "ACCEPTED"), ...signed(7, "ACCEPTED"), ...signed(8, "JOINED", "next"), ...signed(9, "JOINED", "fresh"),
    file("doc6", 6, "DOCUMENT"), file("appointment8", 8, "APPOINTMENT"), `UPDATE "Joining" SET "letterId" = '${c}-appointment8' WHERE id = '${c}-joining8'`,
    ...["task6", "task6b"].map((t) => `INSERT INTO "JoiningTask"(id, "joiningId", name, owner, "ownerId", days, "companyId") VALUES ('${c}-${t}', '${c}-joining6', '${m} ${t}', 'PERSON', '${c}-boss', -3, '${c}')`),
    // Until release 4 a setting's key is unique across companies, so only ours can hold this one.
    ...(c === "home" ? [`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('joining.tasks', '[{"id":"home-ask","name":"${m} ask","owner":"PERSON","ownerId":"home-boss","days":-2}]', now(), 'home')`] : []),
  ];
};

/** Leave: a year that has ended, someone who asks, someone who gives days back, a document that opens, and opening balances at each step. */
const leave = (c: CompanyKey) => {
  const m = MARK[c];
  const bytes = (b: Buffer) => `decode('${b.toString("hex")}', 'hex')`;
  const batch = (step: string, status: string, state: object, file?: unknown) =>
    `INSERT INTO "ImportBatch"(id, status, state, file, "createdById", "companyId") VALUES ('${c}-opening-${step}', '${status}', '${JSON.stringify({ kind: "LEAVE", name: `${m} balances ${step}.csv`, ...state })}', ${file ? bytes(Buffer.from(seal(file, `import:${c}-opening-${step}`))) : "NULL"}, '${c}-hr', '${c}')`;
  const request = (id: string, who: string, from: number, state: string, more = "NULL, NULL, NULL") => [
    `INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "ruleId", "fromDay", "toDay", state, note, "createdById", "answeredById", "answeredAt", "cancelFrom", "companyId") VALUES ('${c}-${id}', '${c}-${who}', '${c}-leave-type2', '${c}-rule2', current_date + ${from}, current_date + ${from + 6}, '${state}', '${m} ${id}', '${c}-admin', ${more}, '${c}')`,
    `INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part, "companyId") VALUES ('${c}-${id}-day', '${c}-${id}', '${c}-${who}', '${c}-leave-type2', current_date + ${from + 1}, 1, '${c}')`,
  ];
  const type = `${c}-leave-type`;
  return [
    `UPDATE "LeavePolicy" SET "startsOn" = '2025-01-01' WHERE id = '${c}-policy'`, `UPDATE "LeaveRule" SET "startsOn" = '2025-01-01' WHERE id = '${c}-rule'`,
    `INSERT INTO "LeaveEntry"(id, "employeeId", "typeId", year, amount, kind, "on", note, "createdById", "companyId") VALUES ('${c}-last-year', '${c}-person', '${type}', '2025-01-01', 300, 'GIVEN', '2025-01-01', '${m} last year', '${c}-hr', '${c}')`,
    `INSERT INTO "LeaveType"(id, name, position, "companyId") VALUES ('${c}-leave-type2', '${m} free kind', 1, '${c}')`,
    `INSERT INTO "LeaveRule"(id, "policyId", "typeId", "startsOn", give, "companyId") VALUES ('${c}-rule2', '${c}-policy', '${c}-leave-type2', '2025-01-01', 'NONE', '${c}')`,
    `INSERT INTO "Holiday"(id, "locationId", day, name, optional, "companyId") VALUES ('${c}-holiday2', '${c}-location', current_date + 60, '${m} chosen day', true, '${c}')`,
    ...request("leave3", "next", 20, "WAITING"), ...request("leave4", "person", -2, "APPROVED", `'${c}-hr', now(), current_date`),
    `INSERT INTO "LeavePolicy"(id, name, "groupId", position, "companyId") VALUES ('${c}-policy2', '${m} policy2', '${c}-group', 1, '${c}')`,
    `INSERT INTO "WorkPattern"(id, name, position, "startsOn", days, "companyId") VALUES ('${c}-pattern2', '${m} pattern2', 1, '2026-01-05', '{2,2,2,2,2,1,0}', '${c}')`,
    `INSERT INTO "PeopleGroup"(id, name, rules, "companyId") VALUES ('${c}-group2', '${m} group2', '{}', '${c}')`, // one that leave doesn't go by
    `UPDATE "LeaveFile" SET data = ${bytes(Buffer.from(sealBytes(letter, `leave-file:${c}-leave-file`)))}, size = ${letter.length} WHERE id = '${c}-leave-file'`,
    batch("match", "MATCH", {}, { headings: ["Employee Number", `${m} column`], rows: [{ row: 2, cells: [`${c}-003`, "5"] }] }),
    batch("preview", "PREVIEW", { on: "2026-06-30", types: [type] }, { rows: [{ row: 2, number: `${c}-003`, cells: { [type]: "5" } }, { row: 3, number: "none", cells: {} }] }),
    batch("done", "DONE", { on: "2026-06-30", types: [type], people: 1, skipped: [], totals: [{ typeId: type, name: `${m} leave type`, people: 1, file: 100, here: 100 }] }),
    `INSERT INTO "LeaveEntry"(id, "employeeId", "typeId", year, amount, kind, "on", "importId", "createdById", "companyId") VALUES ('${c}-opened', '${c}-fresh', '${type}', '2026-01-01', 100, 'OPENING', '2026-06-30', '${c}-opening-done', '${c}-hr', '${c}')`,
  ];
};

/** Probation and exit: people at each step, so nobody else's record changes on the way. The boss, who signs in here, has asked to leave. */
const exits = (c: CompanyKey) => {
  const m = MARK[c];
  const sha = createHash("sha256").update(letter).digest("hex");
  const account = (id: string, email: string) => `INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('${c}-${id}', '${m} ${id}', 'EMPLOYEE', 'x', '${email}', '${c}')`;
  const person = (id: string, last = "NULL", user = "NULL") => [
    `INSERT INTO "Employee"(id, number, name, "workEmail", "userId", "updatedAt", "companyId") VALUES ('${c}-${id}', '${c}-${id}', '${m} ${id}', '${c}-${id}@example.test', ${user}, now(), '${c}')`,
    `INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn", "lastDay", "companyId") VALUES ('${c}-${id}-period', '${c}-${id}', '2026-01-01', ${last}, '${c}')`,
    ...([["LEGAL_ENTITY", "itemId", "entity"], ["LOCATION", "itemId", "location"], ["MANAGER", "managerId", "boss"]] as const).map(([field, column, to]) => `INSERT INTO "EmploymentChange"(id, "employeeId", field, "${column}", "startsOn", reason, "createdById", "companyId") VALUES ('${c}-${id}-${field}', '${c}-${id}', '${field}', '${c}-${to}', '2026-01-01', 'Joined', '${c}-hr', '${c}')`),
    `INSERT INTO "EmploymentChange"(id, "employeeId", field, "employmentType", "startsOn", reason, "createdById", "companyId") VALUES ('${c}-${id}-type', '${c}-${id}', 'EMPLOYMENT_TYPE', 'PERMANENT', '2026-01-01', 'Joined', '${c}-hr', '${c}')`,
  ];
  const probation = (id: string, decided = false) => `INSERT INTO "Probation"(id, "periodId", "endsOn", decision, "decidedById", "decidedAt", "companyId") VALUES ('${c}-probation-${id}', '${c}-${id}-period', current_date + 5, ${decided ? `'CONFIRMED', '${c}-hr', now()` : "NULL, NULL, NULL"}, '${c}')`;
  const exit = (id: string, period: string, confirmed = false) => `INSERT INTO "Exit"(id, "periodId", kind, state, "askedLastDay", reason, note, "createdById", "confirmedById", "confirmedAt", "companyId") VALUES
    ('${c}-${id}', '${c}-${period}-period', 'RESIGNED', '${confirmed ? "CONFIRMED" : "ASKED"}', current_date + 20, 'MOVE', '${m} ${id} note', '${c}-hr', ${confirmed ? `'${c}-hr', now()` : "NULL, NULL"}, '${c}')`;
  const file = (id: string, of: string, purpose: string, released = false) => `INSERT INTO "EmployeeFile"(id, "employeeId", "exitId", purpose, name, type, size, sha256, data, "releasedAt", "createdById", "companyId") VALUES
    ('${c}-${id}', '${c}-${of}', ${purpose === "LEAVING" ? `'${c}-exit2'` : "NULL"}, '${purpose}', '${m} ${id}.pdf', 'pdf', ${letter.length}, '${sha}', decode('${sealBytes(letter, `employee-file:${c}-${id}`).toString("hex")}', 'hex'), ${released ? "now()" : "NULL"}, '${c}-hr', '${c}')`;
  const task = (id: string, owner: string) => `INSERT INTO "ExitTask"(id, "exitId", name, owner, "ownerId", days, needed, "companyId") VALUES ('${c}-${id}', '${c}-exit2', '${m} ${id}', ${owner}, 0, true, '${c}')`;
  return [
    account("leaver-user", `${c}-leaver-own@example.test`), account("leaver-other", `${c}-leaver@example.test`),
    ...person("trial"), ...person("trial2"), ...person("trial3"), ...person("settled"), ...person("asker"), ...person("leaver", "current_date + 20", `'${c}-leaver-user'`),
    probation("trial"), probation("trial2"), probation("settled", true),
    `UPDATE "EmploymentPeriod" SET "joinedOn" = current_date - 30 WHERE id = '${c}-trial-period'`, // "joined in the last 12 months" has to stay true
    exit("exit-boss", "boss"), exit("exit3", "asker"), exit("exit2", "leaver", true),
    task("exit-task2", `'PERSON', '${c}-boss'`), task("exit-task2b", "'HR', NULL"), task("exit-task2c", "'HR', NULL"),
    file("own-letter", "next", "CONFIRMATION", true), file("draft-letter", "settled", "CONFIRMATION"), file("draft-letter2", "settled", "CONFIRMATION"), file("leaving-letter", "leaver", "LEAVING"),
    `INSERT INTO "LetterTemplate"(id, name, body, purpose, "updatedById", "updatedAt", "companyId") VALUES ('${c}-leaving-template', '${m} relieving', 'To {{name}}, whose last day was {{last day}}.', 'LEAVING', '${c}-admin', now(), '${c}')`,
    // As with joining.tasks: one company's settings only, until release 4.
    ...(c === "home" ? [
      `INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('exit.tasks', '[{"id":"home-exit-ask","name":"${m} collect","owner":"PERSON","ownerId":"home-boss","days":0,"needed":true,"kinds":[]}]', now(), 'home')`,
      `INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('exit.terms', '[{"id":"home-term","entityId":"home-entity","employmentType":null,"months":3,"noticeDuring":15,"noticeAfter":45},{"id":"rest","entityId":null,"employmentType":null,"months":6,"noticeDuring":30,"noticeAfter":60}]', now(), 'home')`,
    ] : []),
  ];
};

/** Attendance: someone who marks here and worked on a holiday, someone whose marks come from a device, things to edit and remove, and device files at each step. */
const attendance = (c: CompanyKey) => {
  const m = MARK[c];
  const batch = (step: string, status: string, state: object, file?: unknown) =>
    `INSERT INTO "ImportBatch"(id, status, state, file, "createdById", "companyId") VALUES ('${c}-marks-${step}', '${status}', '${JSON.stringify({ kind: "MARKS", name: `${m} marks ${step}.csv`, ...state })}', ${file ? `decode('${Buffer.from(seal(file, `import:${c}-marks-${step}`)).toString("hex")}', 'hex')` : "NULL"}, '${c}-hr', '${c}')`;
  return [
    `INSERT INTO "OrgItem"(id, kind, name, "companyId") VALUES ('${c}-floor', 'DEPARTMENT', '${m} floor', '${c}')`,
    `INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "startsOn", reason, "createdById", "companyId") VALUES ('${c}-trial3-floor', '${c}-trial3', 'DEPARTMENT', '${c}-floor', '2026-01-01', 'Joined', '${c}-hr', '${c}')`,
    `INSERT INTO "PeopleGroup"(id, name, rules, "companyId") VALUES ('${c}-floor-group', '${m} floor group', '{"DEPARTMENT":["${c}-floor"]}', '${c}')`,
    `INSERT INTO "AttendanceRule"(id, "groupId", way, "shiftId", position, "startsOn", "companyId") VALUES ('${c}-by-device', '${c}-floor-group', 'FILE', '${c}-shift', -1, '2026-01-01', '${c}'), ('${c}-attendance2', '${c}-group', 'APP', '${c}-shift', 1, current_date + 30, '${c}')`,
    `INSERT INTO "Shift"(id, name, "startsAt", "endsAt", "breakMinutes", grace, "companyId") VALUES ('${c}-shift2', '${m} shift2', 1320, 360, 0, 0, '${c}'), ('${c}-shift3', '${m} shift3', 600, 900, 0, 0, '${c}')`,
    `INSERT INTO "Site"(id, name, lat, lng, metres, "companyId") VALUES ('${c}-site2', '${m} site2', 19, 73, 300, '${c}')`,
    `INSERT INTO "LeaveType"(id, name, position, "companyId") VALUES ('${c}-day-back', '${m} day back', 2, '${c}')`,
    `INSERT INTO "LeaveRule"(id, "policyId", "typeId", "startsOn", give, days, "forWorking", "companyId") VALUES ('${c}-rule3', '${c}-policy', '${c}-day-back', '2025-01-01', 'HAND', 0, true, '${c}')`,
    `INSERT INTO "Holiday"(id, "locationId", day, name, optional, "companyId") VALUES ('${c}-holiday3', '${c}-location', current_date - 3, '${m} worked day', false, '${c}')`,
    ...(["IN", "OUT"] as const).map((way, i) => `INSERT INTO "Mark"(id, "employeeId", at, way, source, place, key, "companyId") VALUES ('${c}-worked-${way}', '${c}-next', (current_date - 3) + time '${i ? "12:30" : "03:30"}', '${way}', 'APP', 'OUTSIDE', 'worked-${way}', '${c}')`),
    `INSERT INTO "DayFix"(id, "employeeId", day, kind, "inAt", "outAt", reason, "createdById", "companyId") VALUES ('${c}-fix2', '${c}-next', current_date - 6, 'TIMES', 540, 1080, '${m} own fix', '${c}-employee', '${c}')`,
    // Rosters: two people under one manager with a swap at each step, a draft, and a day that went past its shift.
    `INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "startsOn", reason, promotion, "createdById", "companyId") VALUES ('${c}-settled-up', '${c}-settled', 'GRADE', '${c}-grade', '2026-03-01', 'x', true, '${c}-hr', '${c}')`,
    `INSERT INTO "EmploymentChange"(id, "employeeId", field, "managerId", "startsOn", reason, "createdById", "companyId") VALUES ('${c}-next-manager', '${c}-next', 'MANAGER', '${c}-boss', '2026-01-01', 'Joined', '${c}-hr', '${c}')`,
    `INSERT INTO "RosterDay"("employeeId", day, work, "shiftId", "publishedAt", "companyId") SELECT '${c}-' || who, current_date + n, 2, '${c}-' || shift, CASE WHEN who <> 'person' THEN now() END, '${c}' FROM (VALUES ('next', 'shift'), ('trial3', 'shift2'), ('person', 'shift2')) x(who, shift), generate_series(8, 11) n`,
    ...([["mate", "trial3", "next", 8, "ASKED"], ["mine", "next", "trial3", 9, "ASKED"], ["ready", "next", "trial3", 10, "AGREED"]] as const).map(([id, from, to, n, state]) => `INSERT INTO "Swap"(id, "fromId", "toId", day, state, "companyId") VALUES ('${c}-swap-${id}', '${c}-${from}', '${c}-${to}', current_date + ${n}, '${state}', '${c}')`),
    ...(["03:30", "14:30"] as const).map((at, i) => `INSERT INTO "Mark"(id, "employeeId", at, way, source, key, "companyId") VALUES ('${c}-long-${i}', '${c}-person', timestamp '2026-06-03 ${at}', '${i ? "OUT" : "IN"}', 'APP', 'long-${i}', '${c}')`),
    batch("match", "MATCH", {}, { headings: ["Employee Number", `${m} column`, "Punch Time"], rows: [{ row: 2, cells: [`${c}-trial3`, "x", "2026-07-01 09:00"] }] }),
    batch("preview", "PREVIEW", {}, [{ number: `${c}-trial3`, at: Date.parse("2026-07-02T09:00:00Z") / 1000, way: "IN" }]),
    batch("done", "DONE", { add: 2, known: 0, unsaid: 0, people: 1, from: "2026-07-03", to: "2026-07-03", left: [{ number: "x", name: `${m} left`, rows: 1, why: "No employee has this number." }] }),
  ];
};

/** Policies and letters: a policy that is a PDF, one accepted on paper, drafts to publish and to throw away, and letters people asked for. */
const policies = (c: CompanyKey) => {
  const m = MARK[c];
  const sha = createHash("sha256").update(letter).digest("hex");
  const bytes = (purpose: string) => `decode('${sealBytes(letter, purpose).toString("hex")}', 'hex')`;
  const draft = (n: number) => [
    `INSERT INTO "CompanyPolicy"(id, name, "groupId", "companyId") VALUES ('${c}-company-policy${n}', '${m} hidden policy${n}', '${c}-group', '${c}')`,
    `INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", "createdById", "updatedAt", "companyId") VALUES ('${c}-policy-version${n}', '${c}-company-policy${n}', 1, '${m} hidden text${n}', '${c}-sha${n}', current_date + 2, '${c}-admin', '2026-01-02', '${c}')`,
  ];
  const ask = (n: number, who: string) => `INSERT INTO "LetterRequest"(id, "employeeId", "templateId", "forWhom", "companyId") VALUES ('${c}-letter-request${n}', '${c}-${who}', '${c}-general-template2', '${m} landlord${n}', '${c}')`;
  return [
    `INSERT INTO "CompanyPolicy"(id, name, "companyId") VALUES ('${c}-company-policy2', '${m} handbook', '${c}')`,
    `INSERT INTO "PolicyVersion"(id, "policyId", number, body, "fileName", size, data, sha256, "startsOn", "publishedAt", "publishedById", "createdById", "updatedAt", "companyId") VALUES
      ('${c}-policy-version2', '${c}-company-policy2', 1, '${m} handbook words', '${m} handbook.pdf', ${letter.length}, ${bytes(`policy:${c}-policy-version2`)}, '${sha}', '2026-01-01', now(), '${c}-hr', '${c}-hr', now(), '${c}')`,
    `INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way, "recordedById", "fileName", "fileType", data, "companyId") VALUES
      ('${c}-acceptance2', '${c}-policy-version2', '${c}-person', '${c}-person-period', '${sha}', '2026-01-06', 'PAPER', '${c}-hr', '${m} signed.pdf', 'pdf', ${bytes(`policy-paper:${c}-acceptance2`)}, '${c}')`,
    ...draft(3), ...draft(4),
    `INSERT INTO "LetterTemplate"(id, name, body, purpose, askable, "updatedById", "updatedAt", "companyId") VALUES ('${c}-general-template2', '${m} address letter', '${m} address of {{name}}', 'GENERAL', true, '${c}-admin', now(), '${c}')`,
    ask(2, "next"), ask(3, "settled"),
    `UPDATE "LetterCount" SET last = 2 WHERE "companyId" = '${c}'`, // the draft below has number 2
    `INSERT INTO "EmployeeFile"(id, "employeeId", purpose, name, number, type, size, sha256, data, "createdById", "companyId") VALUES
      ('${c}-general-draft', '${c}-settled', 'GENERAL', '${m} general-draft.pdf', '2026-00002', 'pdf', ${letter.length}, '${sha}', ${bytes(`employee-file:${c}-general-draft`)}, '${c}-hr', '${c}')`,
  ];
};

/** Desks and items: one to confirm, one to report, one in stock, a kind and a desk to remove, and files of items at each step. */
const assets = (c: CompanyKey) => {
  const m = MARK[c];
  const item = (n: number, kind: string, steps: [string, string, string | null][], from = "NULL") => [
    `INSERT INTO "Asset"(id, "kindId", tag, details, "importId", "createdAt", "companyId") VALUES ('${c}-asset${n}', '${c}-${kind}', '${m}-TAG-${n}', '{}', ${from}, '2026-03-09', '${c}')`,
    ...steps.map(([step, state, who], i) => `INSERT INTO "AssetEntry"(id, "assetId", seq, step, state, "holderId", "on", "createdById", "createdAt", "companyId") VALUES ('${c}-asset${n}-${i}', '${c}-asset${n}', ${i + 1}, '${step}', '${state}', ${who ? `'${c}-${who}'` : "NULL"}, '2026-03-0${i + 1}', '${c}-hr', '2026-03-09', '${c}')`),
  ];
  const batch = (step: string, status: string, state: object, file?: unknown) =>
    `INSERT INTO "ImportBatch"(id, status, state, file, "createdById", "companyId") VALUES ('${c}-assets-${step}', '${status}', '${JSON.stringify({ kind: "ASSETS", name: `${m} assets ${step}.csv`, ...state })}', ${file ? `decode('${Buffer.from(seal(file, `import:${c}-assets-${step}`)).toString("hex")}', 'hex')` : "NULL"}, '${c}-hr', '${c}')`;
  const given = (who: string): [string, string, string | null][] => [["ADDED", "STOCK", null], ["GIVEN", "WITH", who]];
  return [
    `INSERT INTO "Desk"(id, name, "companyId") VALUES ('${c}-desk2', '${m} desk2', '${c}')`,
    `INSERT INTO "AssetKind"(id, "deskId", name, details, "companyId") VALUES ('${c}-asset-kind2', '${c}-desk', '${m} phone', '[]', '${c}')`,
    batch("match", "MATCH", {}, { headings: ["Asset tag", `${m} column`], rows: [{ row: 2, cells: ["N-1", "x"] }] }),
    batch("preview", "PREVIEW", { kindId: `${c}-asset-kind`, on: "2026-03-01", order: "dmy" }, { rows: [{ row: 2, cells: { tag: `${m}-NEW`, holder: `${c}-002` } }, { row: 3, cells: { tag: "" } }] }),
    batch("done", "DONE", { kindId: `${c}-asset-kind`, items: 1, given: 0, skipped: [] }),
    ...item(2, "asset-kind", given("next")), ...item(3, "asset-kind", [...given("next"), ["CONFIRMED", "WITH", "next"]]), ...item(4, "asset-kind", [["ADDED", "STOCK", null]]),
    ...item(5, "asset-kind", [["ADDED", "STOCK", null]], `'${c}-assets-done'`),
  ];
};

/** The agent: a message on the boss's list, one nobody sent, and one thing each that wasn't answered and was said to be wrong. All of them items the employee has. */
const agent = (c: CompanyKey) => {
  const ask = (n: number, why: string, times = 0) => [
    `INSERT INTO "Asset"(id, "kindId", tag, details, "createdAt", "companyId") VALUES ('${c}-asset${n}', '${c}-asset-kind', '${MARK[c]}-TAG-${n}', '{}', '2026-03-09', '${c}')`,
    ...["ADDED", "GIVEN"].map((step, i) => `INSERT INTO "AssetEntry"(id, "assetId", seq, step, state, "holderId", "on", "createdById", "createdAt", "companyId") VALUES ('${c}-asset${n}-${i}', '${c}-asset${n}', ${i + 1}, '${step}', '${i ? "WITH" : "STOCK"}', ${i ? `'${c}-next'` : "NULL"}, '2026-03-0${i + 1}', '${c}-hr', '2026-03-09', '${c}')`),
    `INSERT INTO "AgentAsk"(id, kind, ref, "userId", since, times, why, "companyId") VALUES ('${c}-ask${n}', 'items', '${c}-asset${n}', '${c}-employee', current_date - 20, ${times}, ${why}, '${c}')`,
  ];
  const message = (n: number, sender: string) => `INSERT INTO "AgentMessage"(id, "toId", "senderId", "firstSenderId", "askIds", "writtenOn", since, "companyId") VALUES ('${c}-message${n}', '${c}-employee', '${c}-${sender}', '${c}-interviewer', '{${c}-ask${n}}', current_date - 9, current_date - 9, '${c}')`;
  return [
    ...ask(11, "NULL"), ...ask(12, "NULL"), ...ask(13, "'THREE'", 3), ...ask(14, "'WRONG'"), message(11, "interviewer"), message(12, "admin"),
    `INSERT INTO "WorkReminder"("userId", number, "consentText", "consentAt", "companyId") VALUES ('${c}-employee', '${c === "home" ? "919000000011" : "919000000022"}', 'yes', now(), '${c}')`,
    ...(c === "home" ? [`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('agent', '{"on":true,"since":"2026-12-01","kinds":["items"],"accountable":"home-admin","standIn":"home-hr","words":null}', now(), 'home')`] : []),
  ];
};

/** Questions for a desk: one of the employee's that the desk has, one to hand on, one closed today, and a kind to take off. The shared fixture has a private one. */
const help = (c: CompanyKey) => {
  const m = MARK[c];
  const sealed = (words: string | Uint8Array, purpose: string) => `decode('${sealBytes(Buffer.from(words), purpose).toString("hex")}', 'hex')`;
  const question = (n: number, more: string) => [
    `INSERT INTO "HelpQuestion"(id, "askerId", "kindId", "answererId", subject, "askedOn", days, "formKey", state, "closedOn", took, late, "companyId") VALUES
      ('${c}-help${n}', '${c}-next', '${c}-help-kind', '${c}-boss', ${sealed(`${m} payslip${n}`, `help-subject:${c}-help${n}`)}, current_date - 1, 2, 'key${n}', ${more}, '${c}')`,
    ...([["asked", 1, "ASKED", "NULL", "employee"], ["note", 2, "NOTE", `'${c}-desk'`, "interviewer"]] as const).map(([k, seq, step, desk, by]) =>
      `INSERT INTO "HelpEntry"(id, "questionId", seq, step, text, "deskId", "on", "createdById", "companyId") VALUES ('${c}-help${n}-${k}', '${c}-help${n}', ${seq}, '${step}', ${sealed(`${m} ${k === "note" ? "desk only" : "words"}${n}`, `help-entry:${c}-help${n}-${k}`)}, ${desk}, current_date - 1, '${c}-${by}', '${c}')`),
  ];
  const file = (id: string, entry: string) => `INSERT INTO "HelpFile"(id, "entryId", n, name, type, size, data, "companyId") VALUES ('${c}-${id}', '${c}-${entry}', 1, ${sealed(`${m} ${id}.pdf`, `help-file-name:${c}-${id}`)}, 'pdf', ${letter.length}, ${sealed(letter, `help-file:${c}-${id}`)}, '${c}')`;
  return [
    `INSERT INTO "HelpKind"(id, "deskId", name, days, "companyId") VALUES ('${c}-help-kind2', '${c}-desk', '${m} other question', 3, '${c}'), ('${c}-help-kind3', '${c}-desk', '${m} unused question', 3, '${c}')`,
    ...question(2, "'OPEN', NULL, NULL, NULL"), ...question(3, "'OPEN', NULL, NULL, NULL"), ...question(4, "'CLOSED', current_date, 1, false"),
    file("help-file2", "help2-asked"), file("help-file3", "help2-note"),
  ];
};

/** More rows than the shared fixture has: things the working calls below use up. */
/** What is asked for while papers are on: enough for each list to name someone. */
const paperAsk = (id: string, name: string, when: string) => ({ id, name, why: `Why ${id}`, when });
const PAPERS = { on: true, since: "2026-01-01T00:00:00.000Z", text: "Home words to agree to", months: 12, list: [paperAsk("aadhaar-front", "Aadhaar card, front", "ALWAYS"), paperAsk("pan", "PAN card", "ALWAYS"), paperAsk("education", "Highest education", "ALWAYS"), paperAsk("marksheet", "Marksheet", "NO"), paperAsk("licence", "Driving licence", "FIELD"), paperAsk("police", "Police verification", "MANDATE")] };
/** Field hiring, beside the shared fixture's mandate: one nobody has and past its date (from a sheet), someone late in sourcing, someone to pass, and three sheets. */
const field = (c: CompanyKey) => {
  const m = MARK[c];
  const batch = (step: string, status: string, state: object, file?: unknown) =>
    `INSERT INTO "ImportBatch"(id, status, state, file, "createdById", "companyId") VALUES ('${c}-mandates-${step}', '${status}', '${JSON.stringify({ kind: "MANDATES", name: `${m} mandates ${step}.csv`, ...state })}', ${file ? `decode('${Buffer.from(seal(file, `import:${c}-mandates-${step}`)).toString("hex")}', 'hex')` : "NULL"}, '${c}-hr', '${c}')`;
  const someone = (id: string, user: string, days: number) => [
    `INSERT INTO "Application"(id, "openingId", name, phone, email, source, "consentText", "consentAt", "createdAt", "addedById", "userId", "movedAt", "movedById", "accountMade", "companyId") VALUES ('${c}-${id}', '${c}-field-opening', '${m} ${id}', '+91 92222 ${c === "home" ? 1 : 2}000${days % 10}', '${c}-${id}@example.test', 'Recruiter', 'x', now(), now() - interval '${days} days', '${c}-recruiter', ${user}, ${user === "NULL" ? "NULL, NULL, false" : `now(), '${c}-hr', true`}, '${c}')`,
    `INSERT INTO "FieldDetail"("applicationId", city, salary, "broughtById", "companyId") VALUES ('${c}-${id}', '${m} town', '${seal("18500", `field-salary:${c}-${id}`)}', '${c}-recruiter', '${c}')`,
  ];
  /** Someone further on, with an offer, and a record of their own once they came. On the agency's payroll. */
  const further = (id: string, days: number, state: string, came?: { on: number; left?: number }) => [
    `INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('${c}-${id}-user', '${m} ${id}', 'CANDIDATE', 'x', '${c}-${id}-user@example.test', '${c}')`,
    ...someone(id, `'${c}-${id}-user'`, days),
    ...(came ? [
      `INSERT INTO "Employee"(id, number, name, "updatedAt", "companyId") VALUES ('${c}-${id}-record', '${c}-${id}', '${m} ${id}', now(), '${c}')`,
      `INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn", "lastDay", reason, "employerId", "companyId") VALUES ('${c}-${id}-period', '${c}-${id}-record', current_date - ${came.on}, ${came.left ? `current_date - ${came.left}` : "NULL"}, ${came.left ? `'${m} left early'` : "NULL"}, '${c}-agency', '${c}')`,
      `INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "startsOn", reason, "createdById", "companyId") VALUES ('${c}-${id}-e', '${c}-${id}-record', 'LEGAL_ENTITY', '${c}-entity', current_date - ${came.on}, 'Joined', '${c}-hr', '${c}'), ('${c}-${id}-l', '${c}-${id}-record', 'LOCATION', '${c}-location', current_date - ${came.on}, 'Joined', '${c}-hr', '${c}')`,
    ] : []),
    `INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy", "employeeId", "endedAt", "companyId") VALUES ('${c}-${id}-offer', '${c}-${id}-user', '${c}-field-drive', '${state}', current_date + 7, ${came ? `'${c}-${id}-record', now()` : "NULL, NULL"}, '${c}')`,
    `INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById", "companyId") VALUES ('${c}-${id}-letter', '${c}-${id}-offer', 'LETTER', 'x.pdf', 'pdf', 1, 'x', 'x', '${c}-admin', '${c}'), ('${c}-${id}-signed', '${c}-${id}-offer', 'SIGNED', 'y.pdf', 'pdf', 1, 'x', 'x', '${c}-admin', '${c}')`,
    `INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "employerId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", answer, "answeredAt", "typedName", "letterSha", "signedId", "companyId")
      VALUES ('${c}-${id}-version', '${c}-${id}-offer', 1, '${m} ${id}', '${m} field title', '${c}-entity', '${c}-location', '${c}-agency', 'PERMANENT', current_date - ${came?.on ?? -9}, '${c}-${id}-letter', ARRAY['${c}-admin'], ${came ? `now() - interval '9 days', '${c}-hr', now() - interval '9 days', 'ACCEPTED', now() - interval '9 days', '${m} ${id}', 'x', '${c}-${id}-signed'` : "NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL"}, '${c}')`,
    ...(came ? [
      `INSERT INTO "Joining"(id, "offerId", "joinOn", "companyId") VALUES ('${c}-${id}-joining', '${c}-${id}-offer', current_date - ${came.on}, '${c}')`,
      `INSERT INTO "OfferPay"("versionId", terms, apart, "savedAt", "companyId") VALUES ('${c}-${id}-version', '${seal({ base: 18700, variable: 0, pf: null }, `offer-terms:${c}-${id}-version`)}', '${seal({ tds: 187, fee: null }, `offer-apart:${c}-${id}-version`)}', now() - interval '1 day', '${c}')`,
    ] : []),
  ];
  return [
    batch("match", "MATCH", {}, { headings: ["Lender", "City", "People", "By", `${m} column`], rows: [{ row: 2, cells: ["x", "y", "2", "31/12/2030", "z"] }] }),
    batch("preview", "PREVIEW", { all: "FIELD", entityId: `${c}-entity`, locationId: `${c}-location`, openOn: "2026-01-01", order: "dmy" }, { rows: [{ row: 2, cells: { lender: `${m} new lender`, city: `${m} new city`, state: `${m} state`, places: "2", targetOn: "31/12/2030" } }] }),
    batch("done", "DONE", { made: 1, skipped: [{ row: 3, what: `${m} left out`, why: "x" }] }),
    `INSERT INTO "Drive"(id, title, "roleId", status, "createdById", "companyId") VALUES ('${c}-field-drive2', '${m} mandate2', '${c}-role', 'RUNNING', '${c}-hr', '${c}')`,
    `INSERT INTO "Opening"(id, "driveId", description, "entityId", "locationId", "employmentType", places, state, "openedAt", "createdById", "companyId") VALUES ('${c}-field-opening2', '${c}-field-drive2', 'x', '${c}-entity', '${c}-location', 'PERMANENT', 2, 'OPEN', now(), '${c}-hr', '${c}')`,
    `INSERT INTO "FieldItem"(id, kind, name, "companyId") VALUES ('${c}-lender2', 'LENDER', '${m} second lender', '${c}')`,
    `INSERT INTO "Mandate"(id, number, "openingId", kind, "cityId", "lenderId", "targetOn", "openOn", "importId", "companyId") VALUES ('${c}-mandate2', 2, '${c}-field-opening2', 'FIELD', '${c}-city', '${c}-lender2', '2026-01-31', '2026-01-01', '${c}-mandates-done', '${c}')`,
    `INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('${c}-field-user', '${m} field-in', 'CANDIDATE', 'x', '${c}-field-in@example.test', '${c}')`,
    ...someone("field-late", "NULL", 60), ...someone("field-in", `'${c}-field-user'`, 3),
    `INSERT INTO "FieldException"(id, "applicationId", rule, why, "askedById", "answeredById", "answeredAt", yes, until, answer, "companyId") VALUES ('${c}-exception2', '${c}-field-in', 'PICTURE:${c}-field-round', '${m} no phone', '${c}-recruiter', '${c}-hr', now(), true, current_date + 30, '${m} fine', '${c}')`,
    // Papers: someone the student is, asked for theirs; and who came, with one to check, a licence that runs out, no verification yet, and a pack for a lender.
    ...(c === "home" ? [`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('field.papers', '${JSON.stringify(PAPERS)}', now(), 'home')`] : []),
    `UPDATE "Mandate" SET verification = true WHERE id = '${c}-mandate'`,
    ...someone("field-papers", `'${c}-student'`, 8),
    `INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById", "decidedAt", "companyId") VALUES ('${c}-field-round', '${c}-student', 'SHORTLISTED', '${c}-hr', now(), '${c}')`,
    ...further("field-came", 5, "JOINED", { on: 3 }),
    `INSERT INTO "FieldIdentity"("applicationId", "consentText", "consentAt", pan, "panPrint", aadhaar, "companyId") VALUES ('${c}-field-came', '${m} came consent', now(), '${seal("ABCPE1234F", `field-pan:${c}-field-came`)}', '${c}', '${seal("7391", `field-aadhaar:${c}-field-came`)}', '${c}')`,
    ...([["education", "WAITING", "NULL"], ["marksheet", "WAITING", "NULL"], ["aadhaar-front", "WAITING", "NULL"], ["licence", "ACCEPTED", "current_date + 5"]] as const).map(([ask, state, until]) =>
      `INSERT INTO "Paper"(id, "applicationId", "askId", name, type, size, sha256, data, state, "expiresOn", "addedById", "companyId") VALUES ('${c}-paper-${ask}', '${c}-field-came', '${ask}', '${m} ${ask}.pdf', 'pdf', 10, 'x', decode('${Buffer.from(sealBytes(Buffer.from(`%PDF ${m} ${ask}`), `paper:${c}-paper-${ask}`)).toString("hex")}', 'hex'), '${state}', ${until}, '${c}-hr', '${c}')`),
    `INSERT INTO "Pack"(id, "forWhom", picked, files, parts, "byId", "companyId") VALUES ('${c}-pack2', '${m} yearly audit', '${JSON.stringify({ by: { lenderId: `${c}-lender` }, onlyComplete: false, people: [{ applicationId: `${c}-field-came`, missing: ["PAN card"] }] })}', '${JSON.stringify([{ part: 1, applicationId: `${c}-field-came`, paperId: `${c}-paper-licence`, sha256: "x", size: 10 }])}', 1, '${c}-hr', '${c}')`,
    ...further("field-gone", 6, "JOINED", { on: 20, left: 10 }), ...further("field-offered", 7, "DRAFT"),
  ];
};
const extras = (c: CompanyKey) => {
  const m = MARK[c];
  const paper = (ask: string, state: string, type: string) => `INSERT INTO "EmployeePaper"(id, "employeeId", "askId", name, type, size, sha256, data, state, "addedById", "companyId") VALUES ('${c}-staff-${ask}', '${c}-person', '${ask}', '${m} ${ask}.${type}', '${type}', 10, 'x', decode('${Buffer.from(sealBytes(Buffer.from(`%PDF ${m} staff ${ask}`), `employee-paper:${c}-staff-${ask}`)).toString("hex")}', 'hex'), '${state}', '${c}-hr', '${c}')`;
  const fresh = (field: string, column: string, value: string) => `INSERT INTO "EmploymentChange"(id, "employeeId", field, "${column}", "startsOn", reason, "createdById", "companyId") VALUES ('${c}-fresh-${field}', '${c}-fresh', '${field}', '${value}', '2020-01-01', 'Joined', '${c}-hr', '${c}')`;
  const copy = (id: string, title: string) => `INSERT INTO "Assessment" SELECT (jsonb_populate_record(a, '{"id":"${c}-${id}","title":"${m} ${title}","iqWeight":50}')).* FROM "Assessment" a WHERE id = '${c}-test2'`;
  const attempt = (id: string, from: string, over: string) => `INSERT INTO "Attempt" SELECT (jsonb_populate_record(a, '{"id":"${c}-${id}","candidateId":"${c}-student3","certificateCode":null${over}}')).* FROM "Attempt" a WHERE id = '${c}-${from}'`;
  return [
    // Papers of employees: switched on for us, one accepted and two to check, and both numbers.
    ...(c === "home" ? [`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('people.papers', '{"on":true,"text":"Home staff words to agree to","months":24,"more":["gender"]}', now(), 'home')`] : []),
    paper("pan", "ACCEPTED", "pdf"), paper("aadhaar-front", "WAITING", "jpg"),
    `UPDATE "EmployeeIdentity" SET pan = '${seal("ABCPE5678K", `employee-pan:${c}-person`)}', "panPrint" = '${c}-staff', aadhaar = '${seal("8462", `employee-aadhaar:${c}-person`)}' WHERE "employeeId" = '${c}-person'`,
    `INSERT INTO "Employee"(id, number, name, "workEmail", "updatedAt", "companyId") VALUES ('${c}-fresh', '${c}-004', '${m} fresh', '${c}-fresh@example.test', now(), '${c}')`,
    `INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn", "companyId") VALUES ('${c}-fresh-period', '${c}-fresh', '2020-01-01', '${c}')`,
    fresh("LEGAL_ENTITY", "itemId", `${c}-entity`), fresh("LOCATION", "itemId", `${c}-location`), fresh("EMPLOYMENT_TYPE", "employmentType", "PERMANENT"),
    `INSERT INTO "User" SELECT (jsonb_populate_record(u, '{"id":"${c}-student3","name":"${m} student3","email":"${c}-student3@example.test","loginId":"${c.toUpperCase()}-STUDENT3"}')).* FROM "User" u WHERE id = '${c}-student2'`,
    copy("test3", "test3"), copy("test4", "test4"),
    attempt("old", "attempt", `,"submittedAt":"2020-01-01","deadlineAt":"2020-01-01"`), attempt("live2", "live", `,"candidateId":"${c}-student2"`),
    `INSERT INTO "AssessmentCandidate"(id, "assessmentId", "userId", "companyId") VALUES ('${c}-named3', '${c}-test3', '${c}-student', '${c}')`,
    `INSERT INTO "ProctorEvent"(id, "attemptId", type, severity, message, "companyId") VALUES ('${c}-old-event', '${c}-old', 'TAB', 'HIGH', '${m} old flag', '${c}')`,
    `INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, "createdById", "eventId", "companyId") VALUES ('${c}-booking2', '${c}-round2', '${c}-student2', '${c}-interviewer', now(), 30, '${c}-hr', 'ev', '${c}')`,
    // A time the hiring plan holds for the student, who also has the link from applying.
    `INSERT INTO "Drive"(id, title, "roleId", status, "createdById", "movesPausedAt", "companyId") VALUES ('${c}-talk-drive', '${m} talk job', '${c}-role', 'RUNNING', '${c}-hr', now(), '${c}')`,
    `INSERT INTO "Opening"(id, "driveId", description, "entityId", "locationId", "departmentId", "employmentType", places, state, "openedAt", "createdById", "companyId") VALUES ('${c}-talk-opening', '${c}-talk-drive', 'x', '${c}-entity', '${c}-location', '${c}-department', 'PERMANENT', 2, 'PAUSED', now(), '${c}-hr', '${c}')`,
    `INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, moves, "interviewerIds", minutes, "companyId") VALUES ('${c}-talk-round', '${c}-talk-drive', 1, '${m} held talk', 'INTERVIEW', 'PLAN', ARRAY['${c}-interviewer'], 30, '${c}')`,
    `INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "movedAt", "movedById", "userId", "statusHash", "accountMade", "createdAt", "companyId") VALUES ('${c}-talk-application', '${c}-talk-opening', '${m} student', '${c}-talk@example.test', 'x', 'x', now(), now(), '${c}-hr', '${c}-student', encode(sha256('${c}-talk-link'::bytea), 'hex'), true, '2000-01-01', '${c}')`,
    `INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, status, "askedAt", changes, "createdById", "companyId") VALUES ('${c}-talk', '${c}-talk-round', '${c}-student', '${c}-interviewer', now() + interval '5 days', 30, 'HELD', now(), 0, 'plan', '${c}')`,
  ];
};

before(async () => {
  if (!hasTestDb) return;
  // An old build would test old code.
  const newest = (dir: string): number => Math.max(...readdirSync(dir, { withFileTypes: true }).map((f) => (f.isDirectory() ? newest(join(dir, f.name)) : statSync(join(dir, f.name)).mtimeMs)));
  assert.ok(existsSync(".next/BUILD_ID") && statSync(".next/BUILD_ID").mtimeMs > newest("src"), "run `npm run build` first: this test needs a build of the current code");

  d = await testDb();
  const r = run("node", ["scripts/migrate.mjs"], d.url);
  assert.equal(r.code, 0, r.out);
  await d.query(`INSERT INTO "Company"(id, name, slug) VALUES ('other', 'Other Pvt Ltd', 'other')`);
  await d.query(`UPDATE "Company" SET name = '${H} company', slug = 'home-co' WHERE id = 'home'`);
  const hash = await bcrypt.hash(PASSWORD, 10);
  letter = await makeLetter("Company", "An offer letter.");
  for (const c of ["home", "other"] as const) {
    for (const sql of [...companyRows(c, hash), ...extras(c), ...imports(c), ...offers(c), ...leave(c), ...exits(c), ...attendance(c), ...policies(c), ...assets(c), ...help(c), ...agent(c), ...field(c)]) await d.query(sql);
    cookie[c] = {} as Record<Who, string>;
    for (const w of EVERYONE) {
      cookie[c][w] = `iqp_session=${await signSession({ id: `${c}-${w}`, role: ROLES[w], name: `${MARK[c]} ${w}`, email: null, collegeId: null, companyId: c })}`;
    }
  }
  const dead = { "email.smtp": { host: "127.0.0.1", port: 1, security: "none", user: "", fromName: "", fromAddress: "a@example.test" }, "ai.provider": { provider: "selfhosted", model: "x", baseUrl: "http://127.0.0.1:1" } };
  for (const [k, v] of Object.entries(dead)) await d.query(`INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('${k}', '${JSON.stringify(v)}', now(), 'home')`);

  const port = await new Promise<number>((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { env: { ...process.env, ...ENV, NODE_ENV: "production", DATABASE_URL: await appUrl(d, null) } });
  for (const s of [server.stdout, server.stderr]) s!.on("data", (x) => { log += x; });
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/login`).then((x) => x.ok, () => false)) break;
    assert.ok(i < 100 && server.exitCode === null, `the site did not start:\n${log}`);
    await new Promise((ok) => setTimeout(ok, 200));
  }
});
after(async () => { server?.kill(); await d?.drop(); });

/* ---------------------------------- Asking and watching ---------------------------------- */

type Reply = { status: number; text: string; location: string };
async function ask(path: string, init: RequestInit & { as?: string } = {}): Promise<Reply> {
  const { as, ...rest } = init;
  const r = await fetch(base + path, { redirect: "manual", ...rest, headers: { ...(as && { cookie: as }), ...rest.headers } });
  const bytes = Buffer.from(await r.arrayBuffer());
  let text = bytes.toString("utf8");
  if (r.headers.get("content-type")?.includes("spreadsheetml")) { // a workbook is a zip: read inside it
    const files = Object.values((await JSZip.loadAsync(bytes)).files);
    text = (await Promise.all(files.map((f) => f.async("string")))).join("\n");
  }
  return { status: r.status, text, location: r.headers.get("x-action-redirect") ?? r.headers.get("location") ?? "" };
}

/** Anything a person at another company would recognise as theirs: a name, an address, a login ID. */
const leaked = (r: Reply, c: CompanyKey = "other") => new RegExp(`${MARK[c]}|${c}-[\\w-]+@example|${c.toUpperCase()}-(STUDENT|ADMIN)`)
  .test(r.text.replace(/No candidate with login ID or email \\"[^"]+\\"/g, "")); // repeats what was typed

let tables: string[] | undefined;
async function companyTables() {
  return (tables ??= (await d.query<{ t: string }>(`SELECT table_name AS t FROM information_schema.columns WHERE column_name = 'companyId' AND table_schema = 'public' ORDER BY 1`)).map((x) => x.t));
}
/** A fingerprint of every row a company has. */
async function rowsOf(c: CompanyKey, skip: string[] = []): Promise<Record<string, string>> {
  const q = (await companyTables()).filter((t) => !skip.includes(t)).map((t) => `SELECT '${t}' AS t, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM "${t}" x WHERE "companyId" = '${c}'`);
  return Object.fromEntries((await d.query<{ t: string; h: string }>(q.join(" UNION ALL "))).map((r) => [r.t, r.h]));
}
/** Our rows that mention one of their ids (a JSON field has no link the database could check). The audit log records what was asked. */
async function strays() {
  const q = (await companyTables()).filter((t) => t !== "AuditLog").map((t) => `SELECT '${t}' AS t FROM "${t}" x WHERE "companyId" = 'home' AND x::text ~ 'other-[a-z]'`);
  return (await d.query<{ t: string }>(q.join(" UNION ALL "))).map((r) => r.t);
}

/* ---------------------------------- Pages ---------------------------------- */

type Id = (thing: string) => string;
/** `see` must appear for `by` with our own ids (the menu shows a name on every page, so it names something in the page itself). */
type Page = { url: (b: Id, a: Id) => string; by: Who | null; see: string | RegExp };
const H = MARK.home;
/** What each list of the dashboard names. */
const WAITS: Record<string, string> = {
  applicants: `${H} applicant`,
  mandates: `${H} second lender`,
  ungiven: `${H} second lender`,
  stages: `${H} field-late`,
  exceptions: `${H} field person`,
  papers: `${H} field-came`,
  verifications: `${H} field-came`,
  expiring: `${H} field-came`,
  takenback: "Nothing is waiting",
  jobs: `${H} job`,
  times: `${H} talk job`,
  nobody: "Nothing is waiting",
  rounds: `${H} drive, ${H} interview: an interview to decide`,
  approvals: `${H} student2`,
  unanswered: `${H} title3`,
  documents: `${H} student7`,
  joining: `${H} task6`,
  leave: `${H} person`,
  fixes: `${H} next`,
  probation: `${H} trial2`,
  letters: `${H} proof of employment`,
  policies: `${H} handbook`,
  items: `${H} laptop`,
  questions: `${H} pay question`,
  resignations: `${H} person`,
  exits: `${H} exit-task2`,
  open: `${H} job`,
  hired: `${H} title8`,
  accepted: `${H} title2`,
  headcount: `${H} person`,
  joined: `${H} trial`,
  scorecards: "Nothing is waiting", holds: "Nothing is waiting", signins: "Nothing is waiting", days: `${H} field`, left: "Nothing to count", attrition: "Nothing to count",
};
const PAGES: Record<string, Page[]> = {
  "/": [{ url: () => "/", by: null, see: "pilot" }],
  "/login": [{ url: () => "/login", by: null, see: "Sign in" }],
  "/verify/[code]": [{ url: (b) => `/verify/${b("x") === "home-x" ? "AAAA1111" : "NOPE0000"}`, by: null, see: `${H} student` }],
  "/c/[slug]/jobs": [{ url: (b) => `/c/${b("x") === "home-x" ? "home-co" : "nobody"}/jobs`, by: null, see: `${H} job` }],
  "/c/[slug]/jobs/[id]": [{ url: (b) => `/c/home-co/jobs/${b("opening")}`, by: null, see: `${H} description` }, { url: (b) => `/c/home-co/jobs/home-opening?ref=${b("referral-code").padEnd(22, "0")}`, by: null, see: /HOMEMARK boss(<!-- -->)? referred you/ }],
  "/c/[slug]/profile": [{ url: (b) => `/c/${b("x") === "home-x" ? "home-co" : "nobody"}/profile`, by: null, see: `${H} company question` }],
  "/c/[slug]/application/[code]": [{ url: (b) => `/c/home-co/application/${b("x").replace("-x", "")}-profile-link`, by: null, see: `${H} company` }, { url: (b) => `/c/home-co/application/${b("x").replace("-x", "")}-status-link`, by: null, see: `${H} job` }, { url: (b) => `/c/home-co/application/${b("x").replace("-x", "")}-talk-link`, by: null, see: "Your interview" }],
  "/s/[token]": [{ url: (b) => `/s/${b("x") === "home-x" ? "home" : "nope"}-share-token-000000000000`, by: null, see: `${H} student` }],
  "/account/password": [{ url: () => "/account/password", by: "admin", see: /password/i }],
  "/account/calendar": [{ url: () => "/account/calendar", by: "interviewer", see: "is disconnected" }],
  "/me": [{ url: () => "/me", by: "student", see: `${H} test2` }, { url: () => "/me", by: "student", see: `${H} talk job` }],
  "/me/offer": [{ url: () => "/me/offer", by: "student", see: `${H} title3` }],
  "/me/papers": [{ url: () => "/me/papers", by: "student", see: "Home words to agree to" }],
  "/me/profile": [{ url: () => "/me/profile", by: "student", see: `${H} summary` }],
  "/me/assessments/[id]": [{ url: (b) => `/me/assessments/${b("test3")}`, by: "student", see: /home-test3|HOMEMARK test3/ }],
  "/me/attempt/[id]": [{ url: (b) => `/me/attempt/${b("live")}`, by: "student", see: `${H} stem` }],
  "/me/results/[id]": [{ url: (b) => `/me/results/${b("attempt")}`, by: "student", see: `${H} test` }],
  "/me/certificate/[id]": [{ url: (b) => `/me/certificate/${b("attempt")}`, by: "student", see: `${H} test` }],
  "/console": [
    { url: () => "/console", by: "admin", see: "/console/waiting/" }, { url: (b) => `/console?entity=${b("entity")}&location=${b("location")}&department=${b("department")}`, by: "hr", see: "Attrition" },
    { url: (b) => `/console?job=${b("opening")}&source=LinkedIn&createdBy=${b("hr")}`, by: "hr", see: `${H} job</option>` }, { url: () => "/console", by: "college-admin", see: `${H} test` },
  ],
  "/console/waiting/[line]": ["mandates", "ungiven", "stages", "exceptions", "papers", "verifications", "expiring", "takenback", "applicants", "rounds", "nobody", "times", "scorecards", "jobs", "approvals", "unanswered", "documents", "joining", "holds", "leave", "fixes", "probation", "letters", "policies", "items", "questions", "resignations", "exits", "signins"]
    .flatMap((line) => [{ url: () => `/console/waiting/${line}`, by: "hr" as const, see: WAITS[line] }, { url: (b: Id) => `/console/waiting/${line}?entity=${b("entity")}`, by: "admin" as const, see: "Clear" }]),
  "/console/figures/[figure]": [
    ...["open", "hired", "days", "accepted", "headcount", "joined", "left", "attrition"].flatMap((f) => [{ url: () => `/console/figures/${f}`, by: "hr" as const, see: WAITS[f] }, { url: (b: Id) => `/console/figures/${f}?entity=${b("entity")}&department=${b("department")}`, by: "admin" as const, see: "Clear" }]),
    { url: (b) => `/console/figures/funnel?job=${b("opening")}`, by: "hr", see: `${H} applicant` },
  ],
  "/console/admins": [{ url: () => "/console/admins", by: "admin", see: `${H} viewer` }],
  "/console/admins/[id]": [{ url: () => "/console/admins/new", by: "admin", see: `${H} own role` }, { url: (b) => `/console/admins/${b("staffer")}`, by: "admin", see: `${H} staffer` }],
  "/console/admins/roles": [{ url: () => "/console/admins/roles", by: "admin", see: `${H} own role` }],
  "/console/admins/roles/[id]": [
    { url: (b) => `/console/admins/roles/new?from=made:${b("staff-role")}`, by: "admin", see: `A copy of ${H} own role` }, { url: () => "/console/admins/roles/HR", by: "admin", see: /stays as it is/ },
    { url: (b) => `/console/admins/roles/${b("staff-role")}`, by: "admin", see: `${H} staffer` },
  ],
  "/console/analytics": [{ url: (b) => `/console/analytics?college=${b("college")}`, by: "admin", see: `${H} college` }, { url: () => "/console/analytics", by: "admin", see: `${H} college` }],
  "/console/assessments": [{ url: () => "/console/assessments", by: "admin", see: `${H} test2` }, { url: () => "/console/assessments?archived=1", by: "admin", see: /archived/i }],
  "/console/assessments/new": [{ url: () => "/console/assessments/new", by: "admin", see: `${H} subject` }],
  "/console/assessments/[id]": ["", "?tab=assignments", "?tab=results", "?tab=team", "?tab=settings"].map((q) => ({ url: (b: Id) => `/console/assessments/${b("test")}${q}`, by: "admin" as const, see: `${H} test` })),
  "/console/attempts/[id]": [{ url: (b) => `/console/attempts/${b("attempt")}`, by: "admin", see: `${H} flag` }],
  "/console/candidates": [{ url: () => "/console/candidates", by: "admin", see: `${H} student2` }, { url: (b) => `/console/candidates?q=${b("student2")}`, by: "admin", see: `${H} student2` }, { url: (b) => `/console/candidates?college=${b("college")}&role=${b("role")}`, by: "admin", see: `${H} student` }, { url: () => "/console/candidates?tab=experienced", by: "hr", see: `${H} waiting person` }, { url: () => "/console/candidates?tab=students", by: "admin", see: `${H} student2` }],
  "/console/candidates/[id]": [{ url: (b) => `/console/candidates/${b("student")}`, by: "admin", see: `${H} comment` }],
  "/console/candidates/new": [{ url: () => "/console/candidates/new", by: "admin", see: `${H} college` }, { url: () => "/console/candidates/new?kind=experienced", by: "hr", see: `${H} job` }, { url: () => "/console/candidates/new", by: "college-admin", see: "Roll number" }],
  "/console/candidates/upload": [
    { url: () => "/console/candidates/upload", by: "admin", see: `${H} college` }, { url: () => "/console/candidates/upload?kind=experienced", by: "hr", see: `${H} job` },
    { url: (b) => `/console/candidates/upload?id=${b("people-file")}`, by: "hr", see: `${H} sheet person` }, { url: (b) => `/console/candidates/upload?id=${b("people-done")}`, by: "hr", see: `${H} people-done.csv` },
  ],
  "/console/candidates/waiting/[id]": [{ url: (b) => `/console/candidates/waiting/${b("prospect")}`, by: "hr", see: `${H} waiting note` }, { url: (b) => `/console/candidates/waiting/${b("prospect")}`, by: "hr", see: `${H} Prospect answer` }, { url: (b) => `/console/candidates/waiting/${b("prospect")}?do=edit`, by: "admin", see: `${H} employer` }],
  "/console/candidates/roles": [{ url: () => "/console/candidates/roles", by: "admin", see: `${H} role` }],
  "/console/candidates/roles/[id]": [{ url: (b) => `/console/candidates/roles/${b("role")}`, by: "hr", see: `${H} plan round` }],
  "/console/colleges": [{ url: () => "/console/colleges", by: "admin", see: `${H} college` }],
  "/console/drives": [{ url: () => "/console/drives", by: "admin", see: `${H} drive` }],
  "/console/drives/[id]": [{ url: (b) => `/console/drives/${b("drive")}`, by: "admin", see: `${H} round` }, { url: (b, a) => `/console/drives/${a("drive")}?tab=leaderboard&college=${b("college")}`, by: "admin", see: `${H} student` }, { url: (b) => `/console/drives/${b("drive")}?tab=colleges`, by: "admin", see: `${H} college` }],
  "/console/drives/[id]/rounds/[roundId]": [{ url: (b) => `/console/drives/${b("drive")}/rounds/${b("round")}`, by: "admin", see: `${H} student` }, { url: (b, a) => `/console/drives/${a("drive")}/rounds/${b("round2")}`, by: "admin", see: `${H} interviewer` }],
  "/console/to-send": [{ url: () => "/console/to-send", by: "interviewer", see: "Open WhatsApp" }, { url: () => "/console/to-send", by: "recruiter", see: "Nothing to send" }],
  "/my/to-send": [{ url: () => "/my/to-send", by: "interviewer", see: "Open WhatsApp" }],
  "/console/agent": [
    { url: () => "/console/agent", by: "admin", see: `${H}-TAG-13` }, { url: () => "/console/agent", by: "hr", see: `${H}-TAG-14` }, { url: () => "/console/agent?page=99&said=gone", by: "admin", see: /didn’t send it/ },
  ],
  "/console/mandates": [
    { url: () => "/console/mandates", by: "recruiter", see: `${H} field-late` }, { url: () => "/console/mandates", by: "hr", see: `${H} second lender` },
    { url: (b) => `/console/mandates?status=all&lender=${b("lender")}&state=${b("state")}&assignee=${b("recruiter")}`, by: "admin", see: `${H} lender<!-- -->, <!-- -->${H} city` },
  ],
  "/console/mandates/new": [{ url: () => "/console/mandates/new", by: "hr", see: `${H} lender` }],
  "/console/mandates/exceptions": [{ url: () => "/console/mandates/exceptions", by: "hr", see: `${H} why not` }, { url: () => "/console/mandates/exceptions", by: "recruiter", see: `${H} no phone` }],
  "/console/mandates/figures": [
    { url: () => "/console/mandates/figures", by: "recruiter", see: `${H} lender` }, { url: (b) => `/console/mandates/figures?list=lender:added:${b("lender")}`, by: "hr", see: `${H} field-late` },
    { url: () => "/console/mandates/figures?list=stage:FIRST_VISIT", by: "admin", see: `${H} field-came` }, { url: () => "/console/mandates/figures?list=late", by: "hr", see: `${H} second lender` },
  ],
  "/console/mandates/backed-out": [{ url: () => "/console/mandates/backed-out", by: "recruiter", see: `${H} field-gone` }, { url: () => "/console/mandates/backed-out", by: "hr", see: `${H} left early` }],
  "/console/mandates/setup": [{ url: () => "/console/mandates/setup", by: "hr", see: `${H} agency` }],
  "/console/mandates/papers": [{ url: () => "/console/mandates/papers", by: "hr", see: `${H} field-came` }, { url: () => "/console/mandates/papers", by: "recruiter", see: "Police verification owed" }],
  "/console/packs": [
    { url: () => "/console/packs", by: "hr", see: `${H} yearly audit` }, { url: (b) => `/console/packs?pick=lender:${b("lender")}`, by: "admin", see: `${H} field-came` },
    { url: (b) => `/console/packs?pick=state:${b("state")}`, by: "hr", see: "Missing:" }, { url: (b) => `/console/packs?pick=person:${b("field-came")}`, by: "hr", see: `${H} field-came` },
  ],
  "/console/mandates/import": [
    { url: () => "/console/mandates/import", by: "hr", see: `${H} mandates done.csv` }, { url: (b) => `/console/mandates/import?id=${b("mandates-match")}`, by: "admin", see: `${H} column` },
    { url: (b) => `/console/mandates/import?id=${b("mandates-preview")}`, by: "admin", see: `${H} new lender` }, { url: (b) => `/console/mandates/import?id=${b("mandates-done")}`, by: "hr", see: `${H} left out` },
  ],
  "/console/mandates/[id]": [{ url: (b) => `/console/mandates/${b("mandate")}`, by: "recruiter", see: `${H} field person` }, { url: (b) => `/console/mandates/${b("mandate")}?tab=details`, by: "hr", see: `${H} recruiter` }],
  "/console/mandates/[id]/new": [{ url: (b) => `/console/mandates/${b("mandate")}/new`, by: "recruiter", see: `${H} agency` }],
  "/console/mandates/[id]/[person]": [
    { url: (b) => `/console/mandates/${b("mandate")}/${b("field-came")}`, by: "hr", see: "Record first visit" }, { url: (b) => `/console/mandates/${b("mandate")}/${b("field-came")}`, by: "hr", see: `/api/papers/${"home"}-paper-education` }, { url: (b, a) => `/console/mandates/${a("mandate")}/${b("field-gone")}`, by: "admin", see: "Replace them" },
    { url: (b, a) => `/console/mandates/${a("mandate")}/${b("field-application")}`, by: "recruiter", see: `${H} last organisation` }, { url: (b) => `/console/mandates/${b("mandate")}/${b("field-in")}`, by: "hr", see: `${H} field round` },
  ],
  "/console/openings": [{ url: () => "/console/openings", by: "hr", see: `${H} job` }, { url: () => "/console/openings?q=job&state=OPEN", by: "admin", see: `${H} location` }],
  "/console/openings/new": [{ url: () => "/console/openings/new", by: "hr", see: `${H} role` }],
  "/console/openings/[id]": [
    { url: (b) => `/console/openings/${b("opening")}?tab=details`, by: "hr", see: `${H} description` }, { url: (b) => `/console/openings/${b("opening")}`, by: "admin", see: `Possible duplicate of <!-- -->${H} twice` },
    { url: (b) => `/console/openings/${b("opening")}?q=caller&stage=RECEIVED&source=${H}%20source`, by: "hr", see: `${H} caller` },
    { url: (b) => `/console/openings/${b("opening")}?skill=Application&kind=EXPERIENCED`, by: "hr", see: `${H} applicant` },
  ],
  "/console/openings/form": [{ url: () => "/console/openings/form", by: "hr", see: `${H} company question` }],
  "/console/openings/[id]/form": [{ url: (b) => `/console/openings/${b("opening")}/form`, by: "hr", see: `${H} company question` }],
  "/console/openings/[id]/add": [{ url: (b) => `/console/openings/${b("opening")}/add`, by: "hr", see: `${H} job` }],
  "/console/openings/[id]/close": [{ url: (b) => `/console/openings/${b("opening")}/close`, by: "hr", see: `${H} applicant` }],
  "/console/openings/[id]/move": [{ url: (b, a) => `/console/openings/${a("opening")}/move?a=${b("application")}&a=${b("application2")}`, by: "hr", see: `${H} applicant` }],
  "/console/openings/[id]/[applicationId]": [{ url: (b, a) => `/console/openings/${a("opening")}/${b("application")}`, by: "hr", see: `${H} remark` }, { url: (b) => `/console/openings/${b("opening")}/${b("application")}`, by: "hr", see: `${H} Application answer` }, { url: (b) => `/console/openings/${b("opening")}/${b("application3")}`, by: "admin", see: "Same person: keep this one" }],
  "/console/offers": [{ url: () => "/console/offers", by: "hr", see: `${H} title2` }, { url: () => "/console/offers?state=WAITING&q=title", by: "admin", see: `${H} title` }],
  "/console/offers/new": [
    { url: () => "/console/offers/new", by: "hr", see: "outside a drive" },
    { url: (b) => `/console/offers/new?candidate=${b("student5")}&drive=${b("drive")}&found=1`, by: "admin", see: `${H} student5` },
    { url: (b, a) => `/console/offers/new?candidate=${a("student5")}&drive=${b("drive")}`, by: "admin", see: `${H} entity` },
    { url: (b) => `/console/offers/new?candidate=${b("student2")}`, by: "admin", see: "already have an offer" },
  ],
  "/console/offers/templates": [{ url: () => "/console/offers/templates", by: "admin", see: `${H} template` }, { url: (b) => `/console/offers/templates?edit=${b("template")}`, by: "admin", see: `Edit ${H} template` }, { url: (b) => `/console/offers/templates?edit=${b("general-template")}`, by: "admin", see: "People may ask for it" }],
  "/console/policies": [{ url: () => "/console/policies", by: "hr", see: `${H} company policy` }, { url: () => "/console/policies", by: "admin", see: `${H} hidden policy3` }],
  "/console/policies/new": [{ url: () => "/console/policies/new", by: "hr", see: `${H} floor group` }],
  "/console/policies/[id]": [
    { url: (b) => `/console/policies/${b("company-policy")}?tab=accepted`, by: "hr", see: `${H} person` }, { url: (b) => `/console/policies/${b("company-policy2")}?tab=accepted`, by: "admin", see: "Signed copy" },
    { url: (b, a) => `/console/policies/${a("company-policy")}?version=${b("policy-version")}`, by: "hr", see: `${H} policy text` }, { url: (b, a) => `/console/policies/${a("company-policy")}?paper=${b("trial2")}`, by: "hr", see: `${H} trial2 signed on paper` },
    { url: (b) => `/console/policies/${b("company-policy3")}`, by: "admin", see: `${H} hidden text3` }, { url: (b) => `/console/policies/${b("company-policy3")}?do=draft`, by: "admin", see: "Edit the draft of version" },
  ],
  "/console/letters": [
    { url: () => "/console/letters", by: "hr", see: `${H} bank` }, { url: (b) => `/console/letters?ask=${b("letter-request")}`, by: "hr", see: `They need it for` }, { url: (b) => `/console/letters?no=${b("letter-request")}`, by: "admin", see: `Turn down ${H} proof of employment for ${H} person` },
    { url: () => "/console/letters?tab=release", by: "hr", see: `${H} general-draft.pdf` }, { url: (b) => `/console/letters?tab=several&LOCATION=${b("location")}`, by: "admin", see: `${H} trial2` }, { url: () => "/console/letters?tab=check&number=2026-00001", by: "hr", see: `${H} proof.pdf` },
  ],
  "/console/offers/[id]": [
    { url: (b) => `/console/offers/${b("field-offered-offer")}?do=pay`, by: "hr", see: "Base pay" }, { url: (b) => `/console/offers/${b("field-offered-offer")}?do=edit`, by: "admin", see: "On whose payroll" }, { url: (b) => `/console/offers/${b("field-came-offer")}`, by: "hr", see: "Show the salary" },
    ...["", "?do=back", "?do=withdraw"].map((q) => ({ url: (b: Id) => `/console/offers/${b("offer")}${q}`, by: "hr" as const, see: `${H} title` })),
    { url: (b) => `/console/offers/${b("offer2")}?do=edit`, by: "admin", see: "Save version 2" },
    ...["", "?do=paper", "?do=extend"].map((q) => ({ url: (b: Id) => `/console/offers/${b("offer3")}${q}`, by: "admin" as const, see: `${H} title3` })),
    ...([["6", "Still needed"], ["6?do=move", "Task dates move along"], ["6?do=check", "Only HR sees this"], ["6?do=hold", "until the hold is lifted"], ["6?do=joined", "Have they worked here before?"], ["6?do=noshow", "This closes the offer for good"],
      ["8", "Waiting for them to sign"], ["8?do=letter", "Give letter"], ["8?do=signed", "It stays marked as signed on paper"]] as const).map(([q, see]) => ({ url: (b: Id) => `/console/offers/${b(`offer${q}`)}`, by: "hr" as const, see })),
    { url: (b, a) => `/console/offers/${a("offer6")}?do=again&file=${b("doc6")}`, by: "admin", see: `What is wrong with ${H} doc6` },
    { url: (b, a) => `/console/offers/${a("offer6")}?do=task&task=${b("task6")}`, by: "admin", see: "Edit task" },
  ],
  "/console/joining": [{ url: () => "/console/joining", by: "hr", see: `${H} title6` }, { url: () => "/console/joining?q=title2", by: "admin", see: `${H} hired` }, { url: () => "/console/joining?show=letters", by: "admin", see: `${H} fresh` }],
  "/console/joining/setup": [{ url: () => "/console/joining/setup", by: "hr", see: `${H} ask` }, { url: (b) => `/console/joining/setup?task=${b("ask")}`, by: "admin", see: `Edit ${H} ask` }, { url: () => "/console/joining/setup?document=photo-id", by: "admin", see: "Edit Photo ID" }],
  "/console/employees": [
    { url: () => "/console/employees", by: "hr", see: `${H} person` },
    { url: (b) => `/console/employees?LOCATION=${b("location")}&status=all&on=2022-01-01`, by: "admin", see: `${H} person` },
    { url: (b) => `/console/employees?q=${b("002")}`, by: "admin", see: `${H} person` },
  ],
  "/console/employees/new": [{ url: () => "/console/employees/new", by: "admin", see: `${H} entity` }],
  "/console/employees/import": [
    { url: () => "/console/employees/import", by: "admin", see: `${H} import.csv` },
    { url: (b) => `/console/employees/import?id=${b("import")}`, by: "admin", see: `${H} skipped` },
    ...["match", "words", "preview"].map((step) => ({ url: (b: Id) => `/console/employees/import?id=${b(`import-${step}`)}`, by: "admin" as const, see: step === "words" ? `${H} elsewhere` : `${H} newcomer` })),
    { url: (b) => `/console/employees/import?id=${b("import-preview")}&step=words`, by: "admin", see: `${H} elsewhere` },
  ],
  "/console/employees/sign-ins": [{ url: () => "/console/employees/sign-ins", by: "admin", see: `${H} fresh` }],
  "/console/employees/papers": [{ url: () => "/console/employees/papers", by: "hr", see: `${H} next` }, { url: (b) => `/console/employees/papers?what=check&LOCATION=${b("location")}`, by: "admin", see: `${H} person` }],
  "/console/employees/papers/setup": [{ url: () => "/console/employees/papers/setup", by: "admin", see: "Home staff words to agree to" }],
  "/console/employees/[id]": [
    { url: (b) => `/console/employees/${b("field-came-record")}`, by: "hr", see: "an agency (off-role)" }, { url: (b) => `/console/employees/${b("field-came-record")}`, by: "hr", see: "Papers from their mandate" },
    { url: (b) => `/console/employees/${b("person")}`, by: "hr", see: `${H} interview` },
    ...["", "?on=2022-01-01", "?do=change", "?do=details", "?do=exit", "?do=probation", "?do=rehire"].map((q) => ({ url: (b: Id) => `/console/employees/${b("person")}${q}`, by: "admin" as const, see: `${H} why moved` })),
    { url: (b) => `/console/employees/${b("boss")}?do=team`, by: "admin", see: `${H} person` },
    { url: (b, a) => `/console/employees/${a("person")}?do=correct&entry=${b("person-location")}`, by: "admin", see: "Save correction" },
    { url: (b) => `/console/employees/${b("next")}`, by: "admin", see: "Open offer" }, { url: (b) => `/console/employees/${b("person")}?show=letters`, by: "admin", see: `${H} old offer.pdf` },
    { url: (b) => `/console/employees/${b("person")}?do=add`, by: "admin", see: "Add a document" }, { url: (b) => `/console/employees/${b("person")}?do=off&file=${b("added-file")}`, by: "hr", see: `${H} old offer.pdf` },
    { url: (b) => `/console/employees/${b("settled")}?do=promotion&on=2026-03-01`, by: "hr", see: `${H} promotion` },
    { url: (b) => `/console/employees/${b("settled")}?do=letter`, by: "hr", see: `${H} draft-letter.pdf` },
    { url: (b) => `/console/employees/${b("settled")}?do=write`, by: "hr", see: `<option value="home-general-template2">${H} address letter` }, { url: (b) => `/console/employees/${b("settled")}`, by: "hr", see: `${H} general-draft.pdf` },
    { url: (b) => `/console/employees/${b("person")}`, by: "hr", see: "/api/employee-papers/home-employee-paper" }, ...["about", "photo"].map((q) => ({ url: (b: Id) => `/console/employees/${b("person")}?do=${q}`, by: "admin" as const, see: `${H} employee headline` })),
  ],
  "/console/probation": [{ url: () => "/console/probation", by: "hr", see: `${H} trial2` }],
  "/console/exits": [
    { url: () => "/console/exits", by: "hr", see: `${H} person` }, { url: (b) => `/console/exits?tab=open&q=${b("leaver")}`, by: "admin", see: `${H} leaver` },
    { url: () => "/console/exits?tab=left", by: "admin", see: "Left" }, { url: () => "/console/exits?tab=none", by: "admin", see: "No exit started" },
    { url: (b) => `/console/exits?tab=numbers&list=joined&entity=${b("entity")}`, by: "hr", see: `${H} trial` }, { url: (b) => `/console/exits?tab=numbers&list=end&department=${b("department")}`, by: "admin", see: "Here at the end" },
  ],
  "/console/exits/[id]": [
    ...["", "?do=confirm", "?do=kind", "?do=cancel"].map((q) => ({ url: (b: Id) => `/console/exits/${b("exit")}${q}`, by: "hr" as const, see: `${H} exit note` })),
    ...([["", "leaving-letter.pdf"], ["?do=letter", "relieving"], ["?do=release", "Why the letters go out before that"], ["?do=task", "Add a task"]] as const).map(([q, see]) => ({ url: (b: Id) => `/console/exits/${b("exit2")}${q}`, by: "admin" as const, see })),
    { url: (b, a) => `/console/exits/${a("exit2")}?do=task&task=${b("exit-task2")}`, by: "admin", see: "Edit task" },
  ],
  "/console/exits/setup": [{ url: () => "/console/exits/setup", by: "hr", see: `${H} collect` }, { url: (b) => `/console/exits/setup?term=${b("term")}`, by: "admin", see: `Edit ${H} entity` }, { url: (b) => `/console/exits/setup?task=${b("exit-ask")}`, by: "admin", see: `Edit ${H} collect` }],
  "/my/leaving": [{ url: () => "/my/leaving", by: "interviewer", see: `${H} exit-boss note` }, { url: () => "/my/leaving", by: "employee", see: "The last day you would like" }],
  "/console/attendance": [
    { url: () => "/console/attendance?on=2026-06-02", by: "hr", see: `${H} person` }, { url: () => "/console/attendance?tab=settle", by: "admin", see: `${H} fix reason` },
    { url: (b) => `/console/attendance?tab=months&entity=${b("entity")}`, by: "hr", see: /May 2026[\s\S]*Closed/ }, { url: (b) => `/console/attendance?tab=months&entity=${b("entity")}&month=2026-05`, by: "admin", see: "Download for payroll" },
    { url: (b) => `/console/attendance?tab=months&entity=${b("entity")}&month=2026-06`, by: "hr", see: /In 09:00, and no Out/ },
    { url: () => "/console/attendance?tab=hours&on=2026-06-03", by: "hr", see: /past the shift[\s\S]*HOMEMARK person|HOMEMARK person[\s\S]*past the shift/ },
  ],
  "/console/attendance/[id]": [{ url: (b) => `/console/attendance/${b("person")}?month=2026-06`, by: "hr", see: `${H} fix reason` }, { url: (b) => `/console/attendance/${b("person")}?month=2026-06`, by: "admin", see: `${H} site` }],
  "/console/attendance/setup": [
    { url: () => "/console/attendance/setup", by: "hr", see: `${H} floor group` }, { url: (b) => `/console/attendance/setup?edit=${b("attendance")}`, by: "admin", see: `End the rule for ${H} group` }, { url: (b) => `/console/attendance/setup?edit=${b("attendance2")}`, by: "admin", see: `Edit the rule for ${H} group` },
    { url: (b) => `/console/attendance/setup?tab=shifts&edit=${b("shift")}`, by: "admin", see: `Edit ${H} shift` }, { url: (b) => `/console/attendance/setup?tab=sites&edit=${b("site")}`, by: "admin", see: `Edit ${H} site` },
  ],
  "/console/attendance/files": [
    { url: () => "/console/attendance/files", by: "hr", see: `${H} marks done.csv` }, { url: (b) => `/console/attendance/files?id=${b("marks-match")}`, by: "admin", see: `${H} column` },
    { url: (b) => `/console/attendance/files?id=${b("marks-preview")}`, by: "admin", see: `${H} trial3` }, { url: (b) => `/console/attendance/files?id=${b("marks-done")}`, by: "admin", see: `${H} left` },
  ],
  "/console/attendance/roster": [{ url: (b) => `/console/attendance/roster?team=${b("boss")}&week=${inDays(8).slice(0, 10)}`, by: "hr", see: `${H} shift2` }],
  "/my/roster": [{ url: () => "/my/roster", by: "employee", see: `${H} trial3` }],
  "/my/roster/team": [{ url: (b) => `/my/roster/team?team=${b("boss")}&week=${inDays(8).slice(0, 10)}`, by: "interviewer", see: `${H} next` }],
  "/my/attendance": [{ url: () => "/my/attendance", by: "employee", see: `${H} own fix` }, { url: () => `/my/attendance?day=${inDays(-2).slice(0, 10)}`, by: "employee", see: `${H} day back` }],
  "/my/attendance/team": [{ url: () => "/my/attendance/team?on=2026-06-02", by: "interviewer", see: `${H} person` }, { url: (b) => `/my/attendance/team?id=${b("person")}&month=2026-06`, by: "interviewer", see: "In 09:00, and no Out" }],
  "/console/groups": [{ url: () => "/console/groups", by: "hr", see: `${H} group` }, { url: (b) => `/console/groups?edit=${b("group")}`, by: "admin", see: `Edit ${H} group` }],
  "/console/leave": [
    { url: () => "/console/leave", by: "hr", see: `${H} leave note` }, { url: (b) => `/console/leave?tab=requests&from=2026-01-01&to=2099-12-31&q=${b("002")}`, by: "admin", see: `${H} leave type` },
    { url: (b) => `/console/leave?tab=balances&q=${b("002")}`, by: "admin", see: `${H} person` }, { url: (b) => `/console/leave?tab=year&q=${b("002")}`, by: "hr", see: `${H} leave type<!-- -->, year to` },
  ],
  "/console/leave/[id]": [{ url: (b) => `/console/leave/${b("person")}`, by: "hr", see: `${H} leave note` }, { url: (b) => `/console/leave/${b("person")}`, by: "admin", see: "Give or correct days" }],
  "/console/leave/setup": [
    { url: () => "/console/leave/setup", by: "hr", see: `${H} policy2` }, { url: (b) => `/console/leave/setup?policy=${b("policy")}`, by: "admin", see: "Parts of this may be below" },
    { url: (b, a) => `/console/leave/setup?policy=${a("policy")}&rule=${b("leave-type")}`, by: "admin", see: `${H} leave type in this policy` }, { url: (b) => `/console/leave/setup?tab=types&edit=${b("leave-type")}`, by: "admin", see: `Edit ${H} leave type` },
    { url: (b) => `/console/leave/setup?tab=patterns&edit=${b("pattern")}`, by: "admin", see: `Edit ${H} pattern` }, { url: (b) => `/console/leave/setup?tab=holidays&at=${b("location")}&year=2026&edit=${b("holiday")}`, by: "admin", see: `Edit ${H} holiday` },
  ],
  "/console/leave/opening": [
    { url: () => "/console/leave/opening", by: "hr", see: `${H} balances done.csv` }, { url: (b) => `/console/leave/opening?id=${b("opening-match")}`, by: "admin", see: `${H} column` },
    { url: (b) => `/console/leave/opening?id=${b("opening-preview")}`, by: "admin", see: "Set these balances on" }, { url: (b) => `/console/leave/opening?id=${b("opening-done")}`, by: "admin", see: "Undo this import" },
  ],
  "/my/leave": [{ url: () => "/my/leave", by: "employee", see: `${H} chosen day` }],
  "/my/inbox": [{ url: () => "/my/inbox", by: "interviewer", see: `${H} person` }],
  "/my/approvals": [{ url: () => "/my/approvals", by: "interviewer", see: `${H} person` }, { url: () => "/my/approvals", by: "interviewer", see: `${H} exit note` }, { url: () => "/my/approvals", by: "interviewer", see: `${H} trial2` }],
  "/my/calendar": [{ url: () => "/my/calendar", by: "employee", see: `title="${H} next"` }, { url: () => "/my/calendar?who=reports", by: "interviewer", see: `title="${H} person"` }],
  "/my": [{ url: () => "/my", by: "employee", see: `${H}-TAG-3` }, { url: () => "/my", by: "employee", see: `${H} next` }, { url: () => "/my", by: "interviewer", see: `${H} boss` }, { url: () => "/my?edit=about", by: "employee", see: "Save" }, { url: () => "/my?edit=photo", by: "employee", see: "photo" }],
  "/my/documents": [{ url: () => "/my/documents", by: "employee", see: `${H} own-letter.pdf` }, { url: () => "/my/documents", by: "employee", see: `${H} landlord2` }, { url: () => "/my/documents?q=handbook+words", by: "interviewer", see: `${H} handbook` }, { url: () => "/my/documents?ask=1", by: "employee", see: `<option value="home-general-template">${H} proof of employment` }],
  "/my/documents/[policy]": [{ url: (b) => `/my/documents/${b("company-policy")}`, by: "employee", see: `${H} policy text` }, { url: (b) => `/my/documents/${b("company-policy2")}?version=${b("policy-version2")}`, by: "employee", see: `${H} handbook.pdf` }],
  "/my/refer": [{ url: () => "/my/refer", by: "employee", see: `${H} job` }, { url: () => "/my/refer", by: "interviewer", see: `${H} applicant` }],
  "/my/tasks": [{ url: () => "/my/tasks", by: "employee", see: `${H}-TAG-2` }, { url: () => "/my/tasks", by: "interviewer", see: `${H} task6b` }, { url: () => "/my/tasks", by: "interviewer", see: `${H} exit-task2` }],
  "/my/team": [{ url: () => "/my/team", by: "interviewer", see: `${H} person` }, { url: (b) => `/my/team?q=${b("002")}`, by: "interviewer", see: `${H} person` }, { url: () => "/my/team", by: "interviewer", see: "Policies not accepted yet" }],
  "/my/directory": [{ url: () => "/my/directory", by: "employee", see: `${H} person` }, { url: (b) => `/my/directory?q=${b("person")}`, by: "employee", see: `${H} person` }],
  "/console/assets": [{ url: () => "/console/assets", by: "hr", see: `${H}-LAP-1` }, { url: (b) => `/console/assets?desk=${b("desk")}&show=WITH&q=LAP&do=add`, by: "admin", see: `${H} person` }],
  "/console/assets/[id]": [{ url: (b) => `/console/assets/${b("asset")}?do=back`, by: "hr", see: `${H}-SN1` }, { url: (b) => `/console/assets/${b("asset4")}?do=give`, by: "admin", see: `${H} fresh` }, { url: (b) => `/console/assets/${b("asset")}?do=edit`, by: "admin", see: `${H} serial` }],
  "/console/assets/import": [
    { url: () => "/console/assets/import", by: "hr", see: `${H} assets done.csv` }, { url: (b) => `/console/assets/import?id=${b("assets-match")}`, by: "admin", see: `${H} column` },
    { url: (b) => `/console/assets/import?id=${b("assets-preview")}`, by: "admin", see: `${H}-NEW` }, { url: (b) => `/console/assets/import?id=${b("assets-done")}`, by: "admin", see: "Undo this import" },
  ],
  "/console/desks": [
    { url: () => "/console/desks", by: "hr", see: `${H} laptop` }, { url: (b) => `/console/desks?do=desk&desk=${b("desk")}`, by: "admin", see: `Edit ${H} desk` },
    { url: (b) => `/console/desks?do=kind&kind=${b("asset-kind")}`, by: "admin", see: `Edit ${H} laptop` }, { url: (b) => `/console/desks?do=person&desk=${b("desk")}`, by: "admin", see: `Add a person to ${H} desk` },
    { url: (b) => `/console/desks?do=question&kind=${b("help-kind")}`, by: "admin", see: `Edit: ${H} pay question` },
  ],
  "/my/desk": [{ url: () => "/my/desk", by: "interviewer", see: `${H}-LAP-1` }, { url: (b) => `/my/desk?desk=${b("desk")}&do=add`, by: "interviewer", see: `${H} laptop` }],
  "/my/desk/items/[id]": [{ url: (b) => `/my/desk/items/${b("asset")}`, by: "interviewer", see: `${H}-SN1` }, { url: (b) => `/my/desk/items/${b("asset4")}?do=give`, by: "interviewer", see: "Who gets it" }],
  "/my/desk/questions": [{ url: () => "/my/desk/questions", by: "interviewer", see: `${H} payslip2` }, { url: () => "/my/desk/questions?show=waiting&q=person", by: "interviewer", see: "Private question" }],
  "/my/desk/questions/[id]": [{ url: (b) => `/my/desk/questions/${b("help2")}`, by: "interviewer", see: `${H} desk only2` }, { url: (b) => `/my/desk/questions/${b("help")}`, by: "interviewer", see: `${H} secret subject` }, { url: (b) => `/my/desk/questions/${b("help2")}?do=hand`, by: "interviewer", see: `${H} other question` }],
  "/my/help": [{ url: () => "/my/help", by: "employee", see: `${H} payslip2` }],
  "/my/help/[id]": [{ url: (b) => `/my/help/${b("help2")}`, by: "employee", see: `${H} words2` }, { url: (b) => `/my/help/${b("help4")}`, by: "employee", see: "Not solved?" }],
  "/console/desks/questions": [{ url: () => "/console/desks/questions", by: "hr", see: `${H} payslip2` }, { url: () => "/console/desks/questions?show=closed&q=next", by: "admin", see: `${H} payslip4` }],
  "/console/desks/questions/[id]": [{ url: (b) => `/console/desks/questions/${b("help2")}`, by: "hr", see: `${H} words2` }, { url: (b) => `/console/desks/questions/${b("help2")}?do=note`, by: "admin", see: "A note for the desk" }],
  "/console/chart": [{ url: () => "/console/chart?open=all", by: "hr", see: `${H} person` }, { url: (b) => `/console/chart?who=${b("person")}`, by: "admin", see: `${H} person` }, { url: () => "/console/chart?view=department", by: "admin", see: `${H} boss` }, { url: () => "/console/chart?open=all&on=2024-01-01", by: "hr", see: `${H}` }],
  "/console/chart/people/[id]": [{ url: (b) => `/console/chart/people/${b("person")}`, by: "hr", see: `${H} boss` }],
  "/console/chart/departments/[id]": [{ url: (b) => `/console/chart/departments/${b("department")}`, by: "hr", see: `${H} boss` }],
  "/console/chart/gaps": [{ url: () => "/console/chart/gaps", by: "hr", see: `${H} boss` }, { url: () => "/console/chart/gaps", by: "admin", see: `${H} team` }],
  "/my/chart": [{ url: () => "/my/chart?open=all", by: "employee", see: `${H} person` }, { url: (b) => `/my/chart?who=${b("person")}`, by: "employee", see: `${H} person` }, { url: () => "/my/chart?view=department", by: "interviewer", see: `${H} boss` }],
  "/my/chart/people/[id]": [{ url: (b) => `/my/chart/people/${b("person")}`, by: "employee", see: `${H} boss` }],
  "/my/chart/departments/[id]": [{ url: (b) => `/my/chart/departments/${b("department")}`, by: "employee", see: `${H} boss` }],
  "/console/structure": [
    { url: (b) => `/console/structure?kind=DEPARTMENT&edit=${b("department")}`, by: "admin", see: `${H} boss` },
    { url: () => "/console/structure?kind=DEPARTMENT", by: "hr", see: `${H} team` },
    { url: (b) => `/console/structure?kind=GRADE&edit=${b("grade")}`, by: "admin", see: `Edit ${H} grade` },
  ],
  "/console/interviews": [{ url: () => "/console/interviews", by: "interviewer", see: `${H} student` }, { url: () => "/console/interviews", by: "interviewer", see: `${H} held talk` }],
  "/console/interviews/[bookingId]": [{ url: (b) => `/console/interviews/${b("booking")}`, by: "interviewer", see: `${H} scorecard` }],
  "/console/monitor": [{ url: () => "/console/monitor", by: "admin", see: `${H} student` }],
  "/console/pilots": [{ url: () => "/console/pilots", by: "admin", see: /pilot/i }],
  "/console/questions": [{ url: () => "/console/questions", by: "admin", see: `${H} stem` }, { url: (b) => `/console/questions?subject=${b("subject")}`, by: "admin", see: `${H} stem` }],
  "/console/questions/ai": [{ url: () => "/console/questions/ai", by: "admin", see: `${H} subject` }],
  "/console/questions/dsa": [{ url: () => "/console/questions/dsa", by: "admin", see: /DSA/ }],
  "/console/questions/new": [{ url: () => "/console/questions/new", by: "admin", see: /question/i }],
  "/console/questions/[id]": [{ url: (b) => `/console/questions/${b("question")}`, by: "admin", see: `${H} why` }],
  "/console/results": [{ url: () => "/console/results", by: "admin", see: `${H} test` }, { url: (b) => `/console/results?tests=${b("test")},${b("test2")}&college=${b("college")}`, by: "admin", see: `${H} test` }],
  "/console/settings": [{ url: () => "/console/settings", by: "admin", see: "Find a setting" }],
  "/console/settings/company": [{ url: () => "/console/settings/company", by: "admin", see: "home-co" }],
  ...Object.fromEntries(Object.entries({ branding: "Support email", email: /SMTP|Mailjet/, ai: /provider/i, proctoring: /proctor/i, help: /harassment/i, late: /working days/i, log: /log/i }).map(([p, see]) => [`/console/settings/${p}`, [{ url: () => `/console/settings/${p}`, by: "admin" as const, see }]])),
  "/console/inbox": [{ url: () => "/console/inbox", by: "admin", see: `${H} ` }, { url: () => "/console/inbox?view=all", by: "admin", see: `${H} ` }],
  "/console/subjects": [{ url: () => "/console/subjects", by: "admin", see: `${H} subject` }],
  "/console/subjects/[id]": [{ url: (b) => `/console/subjects/${b("subject")}`, by: "admin", see: `${H} subject` }],
  "/console/violations": ["", "?all=1"].map((q) => ({ url: () => `/console/violations${q}`, by: "admin" as const, see: `${H} student` })),
};

/* ---------------------------------- Routes ---------------------------------- */

type Route = { method?: "POST"; url: (b: Id) => string; body?: (b: Id, me: string) => BodyInit; by: Who | null; status: number; see?: string | RegExp };
const json = (v: unknown) => JSON.stringify(v);
const pdf = () => { const f = new FormData(); f.set("file", new File(["%PDF-1.4 test"], "cv.pdf")); return f; };
const credentials = (b: Id, me: string) => seal({ students: [{ userId: b("student3"), name: "x", loginId: "x", collegeId: b("college"), password: "x" }] }, "credentials", { ttlSec: 600, actorId: me });
const parts = (o: Record<string, string | number | File>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v instanceof File ? v : String(v)); return f; };
const offerParts = (b: Id) => ({ name: "New Joiner", title: "Engineer", LEGAL_ENTITY: b("entity"), LOCATION: b("location"), EMPLOYMENT_TYPE: "PERMANENT", MANAGER: b("001"), joinOn: inDays(30).slice(0, 10), answerBy: inDays(7).slice(0, 10) });
const signedPdf = () => new File([new Uint8Array(letter)], "letter.pdf");
const ROUTES: Record<string, Route[]> = {
  "/api/search": [{ method: "POST", url: () => "/api/search", body: (b) => json({ q: `${b("x") === "home-x" ? MARK.home : MARK.other} person` }), by: "admin", status: 200, see: `${H} person` }],
  "/api/offers": [
    { method: "POST", url: () => "/api/offers", body: (b) => parts({ candidate: b("student5"), ...offerParts(b), letter: "template", templateId: b("template"), "blank salary": "1" }), by: "hr", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/offers", body: (b) => parts({ id: b("offer2"), revision: 1, ...offerParts(b), letter: "file", file: signedPdf() }), by: "admin", status: 200, see: /"id":"home-offer2"/ },
  ],
  "/api/offers/[id]/paper": [{ method: "POST", url: (b) => `/api/offers/${b("offer4")}/paper`, body: () => parts({ revision: 1, note: "Sent by post", file: signedPdf() }), by: "admin", status: 200, see: /"id":"home-offer4"/ }],
  "/api/offers/[id]/appointment": [
    { method: "POST", url: (b) => `/api/offers/${b("offer9")}/appointment`, body: (b) => parts({ revision: 1, letter: "template", templateId: b("template"), "blank salary": "1" }), by: "hr", status: 200, see: /"id":"home-offer9"/ },
    { method: "POST", url: (b) => `/api/offers/${b("offer9")}/appointment`, body: () => parts({ revision: 2, signed: "1", file: signedPdf() }), by: "admin", status: 200, see: /"id":"home-offer9"/ },
  ],
  "/api/me/documents": [{ method: "POST", url: () => "/api/me/documents", body: (b) => parts({ ask: b("x") === "home-x" ? "photo-id" : "none", file: signedPdf() }), by: "employee", status: 200, see: /"id":"home-offer8"/ }],
  "/api/offer-files/[id]": [{ url: (b) => `/api/offer-files/${b("appointment8")}`, by: "employee", status: 200, see: "%PDF" }, { url: (b) => `/api/offer-files/${b("doc6")}`, by: "hr", status: 200, see: "%PDF" }, { url: (b) => `/api/offer-files/${b("letter")}`, by: "hr", status: 200, see: "%PDF" }, { url: (b) => `/api/offer-files/${b("letter3")}`, by: "student", status: 200, see: "%PDF" }],
  "/api/apply/[slug]/[id]": [{ method: "POST", url: (b) => `/api/apply/home-co/${b("opening")}`, body: () => parts({ name: "New", email: "new@example.test", phone: "+91 90000 00009", consent: "yes", key: "k".repeat(43), file: signedPdf(), form: json({ kind: "EXPERIENCED", city: "Pune", years: "3", months: "0", notice: "30", headline: "Books", jobs: [{ title: "Accountant", company: "Old Co", from: "2020-04" }], skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] }) }), by: null, status: 200, see: "/c/home-co/application/" }],
  "/api/apply/[slug]": [{ method: "POST", url: (b) => `/api/apply/${b("x") === "home-x" ? "home-co" : "nobody"}`, body: () => parts({ name: "New", email: "new@example.test", phone: "+91 90000 00009", consent: "yes", key: "p".repeat(43), file: signedPdf(), form: json({ kind: "FRESHER", city: "Pune", skills: ["Excel"], education: [{ level: "Graduate", institute: "Some Institute" }] }) }), by: null, status: 200, see: "/c/home-co/application/" }],
  "/api/questions": [
    { method: "POST", url: () => "/api/questions", body: (b) => parts({ kindId: b("help-kind"), subject: "Payslip", text: "Where is it?", formKey: "k1", file: signedPdf() }), by: "employee", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/questions", body: (b) => parts({ id: b("help2"), seq: 2, text: "It is on its way.", file: signedPdf() }), by: "interviewer", status: 200, see: /"id":"home-help2"/ },
    { method: "POST", url: () => "/api/questions", body: (b) => parts({ id: b("help4"), seq: 1, text: "Still not there." }), by: "employee", status: 200, see: /"id":"home-help4"/ },
  ],
  "/api/question-files/[id]": [{ url: (b) => `/api/question-files/${b("help-file2")}`, by: "employee", status: 200, see: "%PDF" }, { url: (b) => `/api/question-files/${b("help-file3")}`, by: "interviewer", status: 200, see: "%PDF" }],
  "/api/papers": [{ method: "POST", url: () => "/api/papers", body: (b) => parts({ id: b("field-came"), ask: "education", file: new File([new Uint8Array(JPEG)], "x.jpg") }), by: "hr", status: 200, see: /"id":/ }],
  "/api/papers/[id]": [{ url: (b) => `/api/papers/${b("paper-licence")}`, by: "hr", status: 200, see: `%PDF ${H} licence` }, { url: (b) => `/api/papers/${b("paper-licence")}`, by: "recruiter", status: 404 }],
  "/api/employee-papers": [{ method: "POST", url: () => "/api/employee-papers", body: (b) => parts({ id: b("person"), ask: "aadhaar-back", file: new File([new Uint8Array(JPEG)], "x.jpg") }), by: "hr", status: 200, see: /"id":/ }],
  "/api/employee-papers/[id]": [{ url: (b) => `/api/employee-papers/${b("employee-paper")}`, by: "hr", status: 200, see: `${H} employee paper` }, { url: (b) => `/api/employee-papers/${b("staff-pan")}`, by: "employee", status: 404 }],
  "/api/reminders/[id]/open": [{ url: (b) => `/api/reminders/${b("message12")}/open`, by: "admin", status: 303 }, { url: (b) => `/api/reminders/${b("message11")}/open`, by: "interviewer", status: 303 }, { url: (b) => `/api/reminders/${b("message11")}/open?from=agent`, by: null, status: 401 }],
  "/api/packs/[id]": [{ url: (b) => `/api/packs/${b("pack2")}?part=1`, by: "hr", status: 200, see: `%PDF ${H} licence` }, { url: (b) => `/api/packs/${b("pack2")}?part=1`, by: "admin", status: 404 }],
  "/api/photos": [{ method: "POST", url: () => "/api/photos", body: () => parts({ file: new File([new Uint8Array(JPEG)], "me.jpg") }), by: "employee", status: 200, see: /"id":"home-next"/ }, { method: "POST", url: (b) => `/api/photos?of=${b("boss")}`, body: () => parts({ file: new File([new Uint8Array(JPEG)], "me.jpg") }), by: "hr", status: 200, see: /"id":"home-boss"/ }],
  "/api/photos/[id]": [{ url: (b) => `/api/photos/${b("person")}`, by: "employee", status: 200, see: `${H} face` }, { url: (b) => `/api/photos/${b("person")}`, by: "hr", status: 200, see: `${H} face` }],
  "/api/interview-proof/[id]": [
    { url: (b) => `/api/interview-proof/${b("booking")}`, by: "interviewer", status: 200, see: `${H} proof` }, { url: (b) => `/api/interview-proof/${b("booking")}`, by: "hr", status: 200, see: `${H} proof` },
    { method: "POST", url: (b) => `/api/interview-proof/${b("booking")}`, body: () => parts({ file: new File([new Uint8Array(JPEG)], "x.jpg") }), by: "interviewer", status: 200, see: /"id":"home-booking"/ },
  ],
  "/api/export/chart": [{ url: () => "/api/export/chart", by: "hr", status: 200, see: `${H} person` }, { url: () => "/api/export/chart?on=2024-01-01", by: "employee", status: 200, see: `${H} person` }],
  "/api/leave-files": [{ method: "POST", url: () => "/api/leave-files", body: (b) => parts({ ask: b("leave3"), file: signedPdf() }), by: "employee", status: 200, see: /"id":/ }],
  "/api/leave-files/[id]": [{ url: (b) => `/api/leave-files/${b("leave-file")}`, by: "hr", status: 200, see: "%PDF" }],
  "/api/export/leave": ["leave", "waiting", "balances", "entries"].map((what) => ({ url: () => `/api/export/leave?what=${what}&from=2025-01-01&to=${what === "balances" ? week(1).toDay : "2099-12-31"}`, by: "hr" as const, status: 200, see: `${H} person` })),
  "/api/employee-files": [
    { method: "POST", url: () => "/api/employee-files", body: (b) => parts({ employeeId: b("trial"), what: "OFFER", day: "2020-01-01", seen: "1", file: signedPdf() }), by: "hr", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/employee-files", body: (b) => parts({ employeeId: b("settled"), purpose: "PROMOTION", promotedOn: "2026-03-01", letter: "template", templateId: b("promotion-template") }), by: "hr", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/employee-files", body: (b) => parts({ employeeId: b("leaver"), purpose: "LEAVING", letter: "template", templateId: b("leaving-template") }), by: "hr", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/employee-files", body: (b) => parts({ employeeId: b("settled"), purpose: "CONFIRMATION", letter: "file", file: signedPdf() }), by: "admin", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/employee-files", body: (b) => parts({ ask: b("letter-request"), purpose: "GENERAL", letter: "template", templateId: b("general-template") }), by: "hr", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/employee-files", body: (b) => parts({ employeeId: b("trial"), purpose: "GENERAL", forWhom: "A bank", letter: "template", templateId: b("general-template2") }), by: "admin", status: 200, see: /"id":/ },
  ],
  "/api/policy-files": [
    { method: "POST", url: () => "/api/policy-files", body: (b) => parts({ what: "draft", name: "New one", groupId: b("group"), from: "text", body: "Be kind.", startsOn: inDays(3).slice(0, 10), mustAccept: 1, days: 7, again: 1 }), by: "hr", status: 200, see: /"id":/ },
    { method: "POST", url: () => "/api/policy-files", body: (b) => parts({ what: "draft", id: b("company-policy3"), from: "file", file: signedPdf(), startsOn: inDays(3).slice(0, 10) }), by: "admin", status: 200, see: /"id":"home-company-policy3"/ },
    { method: "POST", url: () => "/api/policy-files", body: (b) => parts({ what: "paper", employeeId: b("trial2"), versionId: b("policy-version"), on: "2026-02-02", file: signedPdf() }), by: "hr", status: 200, see: /"id":"recorded"/ },
  ],
  "/api/policy-files/[id]": [{ url: (b) => `/api/policy-files/${b("policy-version2")}`, by: "employee", status: 200, see: "%PDF" }, { url: (b) => `/api/policy-files/${b("acceptance2")}`, by: "hr", status: 200, see: "%PDF" }],
  "/api/export/policies": [{ url: () => "/api/export/policies", by: "hr", status: 200, see: `${H} person` }, { url: (b) => `/api/export/policies?policy=${b("company-policy2")}`, by: "admin", status: 200, see: "On paper" }],
  "/api/export/questions": [{ url: () => "/api/export/questions", by: "hr", status: 200, see: `${H} pay question` }],
  "/api/export/assets": [{ url: () => "/api/export/assets", by: "hr", status: 200, see: `${H} person` }, { url: () => "/api/export/assets?mine=1", by: "interviewer", status: 200, see: `${H}-SN1` }],
  "/api/employee-files/[id]": [{ url: (b) => `/api/employee-files/${b("leaving-letter")}`, by: "hr", status: 200, see: "%PDF" }, { url: (b) => `/api/employee-files/${b("own-letter")}`, by: "employee", status: 200, see: "%PDF" }],
  "/api/export/home": [{ url: () => "/api/export/home", by: "hr", status: 200, see: `${H} person` }, { url: (b) => `/api/export/home?entity=${b("entity")}&job=${b("opening")}`, by: "admin", status: 200, see: "Open items" }],
  "/api/export/exits": [{ url: () => "/api/export/exits?from=2026-01-01&to=2026-12-31", by: "hr", status: 200, see: `${H} leaver` }],
  "/api/attendance/mark": [{ method: "POST", url: () => "/api/attendance/mark", body: (b) => json({ marks: [{ who: b("next"), key: "isolation-1", way: "IN", waitedSince: null, place: { lat: 18.5201, lng: 73.8501, accuracy: 10 } }] }), by: "employee", status: 200, see: /"ok":true/ }],
  "/api/export/attendance": [{ url: (b) => `/api/export/attendance?entity=${b("entity")}&month=2026-05`, by: "hr", status: 200, see: `${H} person` }],
  "/api/ping": [{ url: () => "/api/ping", by: "student", status: 200 }],
  "/api/templates/[kind]": [{ url: () => "/api/templates/students.xlsx", by: "admin", status: 200, see: "Roll Number" }, { url: () => "/api/templates/experienced.xlsx", by: "hr", status: 200, see: "Notice Period" }, { url: () => "/api/templates/employees.xlsx", by: "admin", status: 200, see: "Joining Date" }],
  "/api/auth/login": [{ method: "POST", url: () => "/api/auth/login", body: (b) => json({ identifier: b("hr") + "@example.test", password: PASSWORD }), by: null, status: 200 }],
  "/api/auth/logout": [{ url: () => "/api/auth/logout", by: "admin", status: 303 }, { method: "POST", url: () => "/api/auth/logout", by: "admin", status: 303 }],
  "/api/google/oauth/start": [{ url: () => "/api/google/oauth/start", by: "interviewer", status: 303 }],
  "/api/google/oauth/callback": [{ url: () => "/api/google/oauth/callback?error=1", by: "interviewer", status: 303 }], // no code: nothing is sent to Google
  "/api/export/assessment/[id]": [{ url: (b) => `/api/export/assessment/${b("test")}?college=${b("college")}`, by: "admin", status: 200, see: `${H} student` }],
  "/api/export/combined": [{ url: (b) => `/api/export/combined?tests=${b("test")},${b("test2")}`, by: "admin", status: 200, see: `${H} student` }],
  "/api/application-files/[id]": [{ url: (b) => `/api/application-files/${b("application")}`, by: "hr", status: 200, see: "%PDF" }],
  "/api/prospect-files/[id]": [{ url: (b) => `/api/prospect-files/${b("prospect")}`, by: "hr", status: 200, see: "%PDF" }],
  "/api/export/applicants/[id]": [{ url: (b) => `/api/export/applicants/${b("opening")}?q=applicant`, by: "hr", status: 200, see: `${H} applicant` }],
  "/api/export/employees": [{ url: () => "/api/export/employees", by: "admin", status: 200, see: `${H} person` }],
  "/api/export/drive/[id]": [{ url: (b) => `/api/export/drive/${b("drive")}`, by: "admin", status: 200, see: `${H} student` }],
  "/api/credentials/download": [{ method: "POST", url: () => "/api/credentials/download", body: (b, me) => json({ token: credentials(b, me) }), by: "admin", status: 200, see: `${H} college` }],
  "/api/resume/[userId]": [{ url: (b) => `/api/resume/${b("student")}`, by: "admin", status: 200, see: /resume|%PDF/ }, { method: "POST", url: (b) => `/api/resume/${b("student2")}`, body: pdf, by: "admin", status: 200 }],
  "/api/me/resume": [{ method: "POST", url: () => "/api/me/resume", body: pdf, by: "student", status: 200 }],
  "/api/attempts/start": [{ method: "POST", url: () => "/api/attempts/start", body: (b) => json({ assessmentId: b("test2") }), by: "student", status: 200, see: "home-live" }],
  "/api/attempts/[id]/heartbeat": [{ method: "POST", url: (b) => `/api/attempts/${b("live")}/heartbeat`, by: "student", status: 200 }],
  "/api/attempts/[id]/answer": [{ method: "POST", url: (b) => `/api/attempts/${b("live")}/answer`, body: (b) => json({ qid: b("question"), optionId: "a" }), by: "student", status: 200 }],
  "/api/attempts/[id]/event": [{ method: "POST", url: (b) => `/api/attempts/${b("live")}/event`, body: () => json({ type: "TAB_HIDDEN" }), by: "student", status: 200 }],
  "/api/attempts/[id]/profile": [{ method: "POST", url: (b) => `/api/attempts/${b("attempt")}/profile`, by: "student", status: 200 }],
  "/api/attempts/[id]/submit": [{ method: "POST", url: (b) => `/api/attempts/${b("live")}/submit`, by: "student", status: 200 }],
};

/* ---------------------------------- Actions ---------------------------------- */

type Fields = Record<string, string | number | File | string[]>;
const form = (o: Fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x instanceof File ? x : String(x));
  return [null, f];
};
/**
 * `b` makes the id being reached for, `a` the thing it is attached to, `t` a fresh name, `me` the caller.
 * `by`: who the working call runs as. `want`: its answer, when that isn't a change to our rows.
 * `page`: where it is called from, when not every page that has it is open to `by`.
 * `never`: ids that must not come back (the rest of the answer may repeat what was asked).
 */
type Action = { name: string; args: (x: { a: Id; b: Id; t: string; me: string }) => unknown[]; by?: Who; want?: RegExp; never?: RegExp; page?: string };
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const monday = (n: number) => weekOf(inDays(n).slice(0, 10));
/** Seven days hold five working ones, whichever day this runs. */
const week = (n: number) => ({ fromDay: inDays(n).slice(0, 10), toDay: inDays(n + 6).slice(0, 10) });
const draft = { stem: "Which letter comes first in the alphabet?", options: ["A", "B", "C", "D"], correctIndex: 0, explanation: "A is first." };
const C = "src/app/console/";
/** In the order the working calls run: what uses a thing comes before what removes it. */
/** An answer for a time that isn't the one held: it finds the interview, and saves nothing. */
const OLD = { say: "yes", startsAt: "2020-01-01T00:00:00.000Z", asked: "" };
const ACTIONS: Record<string, Action[]> = {
  "src/app/pilot-actions.ts": [{ name: "submitPilotRequest", args: ({ t }) => form({ name: t, email: "p@example.test", organisation: t, orgType: "COMPANY" }), want: /"ok":true/ }],
  "src/app/c/actions.ts": [
    { name: "setApplicantPassword", args: ({ b }) => form({ slug: "home-co", code: `${b("x").replace("-x", "")}-status-link`, next: "a password 9", confirm: "a password 9" }), want: /can.t be used/ },
    { name: "keepMyDetails", args: ({ b }) => form({ slug: "home-co", code: `${b("x").replace("-x", "")}-status-link`, answer: "yes" }), want: /can.t be done/ },
    { name: "timesByLink", args: ({ b }) => ["home-co", `${b("x").replace("-x", "")}-talk-link`, b("talk")], want: /"times":\[/ },
    { name: "answerByLink", args: ({ b }) => ["home-co", `${b("x").replace("-x", "")}-talk-link`, b("talk"), OLD], want: /has changed since/ },
    { name: "withdrawApplication", args: ({ b }) => form({ slug: "home-co", code: `${b("x").replace("-x", "")}-status-link` }) },
  ],
  "src/app/me/actions.ts": [{ name: "answerKept", by: "student", args: ({ b }) => form({ id: b("application"), answer: "yes" }), want: /has changed since/ },
    { name: "myOtherTimes", by: "student", args: ({ b }) => [b("talk")], want: /"times":\[/ }, { name: "answerMyInterview", by: "student", args: ({ b }) => [b("talk"), OLD], want: /has changed since/ }],
  "src/app/me/profile/actions.ts": [{ name: "saveProfile", by: "student", args: ({ t }) => form({ profile: json({ phone: "", links: [], education: [], experience: [], skills: [], summary: t }) }) }],
  "src/app/account/actions.ts": [{ name: "changePassword", by: "viewer", args: ({ t }) => form({ current: t.startsWith("own") ? PASSWORD : "wrong", next: "test-only-pass-2", confirm: "test-only-pass-2" }) }],
  "src/app/my/actions.ts": [
    { name: "showMine", by: "employee", page: "/my", args: () => [], want: /"details":/ },
    { name: "removeMyPhoto", by: "employee", page: "/my", args: () => [] },
    { name: "saveMine", by: "employee", page: "/my", args: ({ t }) => form({ version: t.startsWith("own") ? 1 : 0, phone: t, birthDate: "1990-01-01" }) },
  ],
  "src/app/my/profile-actions.ts": [
    { name: "agreeToStaffPapers", by: "employee", page: "/my/documents", args: ({ b }) => [b("next"), "Home staff words to agree to"] },
    { name: "agreedToThemOnPaper", by: "hr", args: ({ b }) => [b("boss")] },
    { name: "acceptStaffPaper", by: "hr", args: ({ b }) => [b("staff-aadhaar-front")] },
    { name: "askStaffPaperAgain", by: "hr", args: ({ b, t }) => form({ id: b("employee-paper"), why: t }) },
    { name: "staffPaperNotCovered", by: "hr", args: ({ b }) => [b("staff-aadhaar-front")] },
    { name: "showStaffNumbers", by: "hr", args: ({ b }) => [b("person")], want: /ABCPE5678K.*8462/, never: /ABCPE5678K|8462/ },
    { name: "keepStaffNumbers", by: "hr", args: ({ b }) => form({ id: b("person"), last4: "1212" }) },
    { name: "takeOffStaffPaper", by: "hr", args: ({ b, t }) => form({ id: b("staff-pan"), why: t }) },
    { name: "takeBackPapers", by: "hr", args: ({ b, t }) => form({ id: b("person"), why: t }) },
    { name: "keepAbout", by: "employee", page: "/my", args: ({ b, t }) => [b("next"), 0, { headline: t }] },
    { name: "fillAboutFromHiring", by: "hr", args: ({ b }) => [b("person")], want: /something here already, or nothing to copy/ },
  ],
  [`${C}paper-setup-actions.ts`]: [
    { name: "saveStaffPaperWords", args: ({ t }) => form({ words: t.startsWith("own") ? "Home staff words, changed" : "Home staff words to agree to", months: 24 }) },
    { name: "saveStaffPaperAsk", args: ({ t }) => form({ id: "", name: t, why: "x", need: "OPTIONAL", group: "identity" }) },
    { name: "saveFurtherDetails", args: () => form({ gender: "on" }), want: /"ok":true/ },
    { name: "switchStaffPapers", args: ({ t }) => form({ on: t.startsWith("own") ? "no" : "yes" }) },
  ],
  [`${C}offer-actions.ts`]: [ // revisions follow on from the call before; the offer ends, so its drive and person can change again
    { name: "sendOfferBack", by: "hr", args: ({ b, t }) => form({ id: b("offer"), revision: 1, reason: t }) },
    { name: "submitOffer", args: ({ b }) => form({ id: b("offer"), revision: 2 }) },
    { name: "approveOffer", by: "hr", args: ({ b }) => form({ id: b("offer"), revision: 3 }) },
    { name: "extendOffer", args: ({ b }) => form({ id: b("offer"), revision: 4, answerBy: inDays(12).slice(0, 10) }) },
    { name: "withdrawOffer", args: ({ b, t }) => form({ id: b("offer"), revision: 5, reason: t }) },
    { name: "addOutside", by: "hr", args: ({ t }) => form({ who: `${t}@example.test`, name: t, phone: "1" }) },
    { name: "saveLetterTemplate", args: ({ t }) => form({ name: t, body: "Dear {{name}}" }) },
    { name: "saveLetterTemplate", args: ({ b, t }) => form({ id: b("template"), name: t, body: "Dear {{name}}" }) },
    { name: "retireLetterTemplate", args: ({ b }) => form({ id: b("template"), retired: "1" }) },
    { name: "moveJoining", by: "hr", args: ({ b, t }) => form({ id: b("offer6"), revision: 1, joinOn: inDays(-2).slice(0, 10), reason: t }) },
    { name: "saveCheck", args: ({ b, t }) => form({ id: b("offer6"), revision: 2, check: "CONCERN", note: t }) },
    { name: "holdJoining", args: ({ b, t }) => form({ id: b("offer6"), revision: 3, reason: t }) },
    { name: "liftHold", by: "hr", args: ({ b }) => [b("offer6"), 4] },
    { name: "acceptDocument", by: "hr", args: ({ b }) => [b("offer6"), 5, b("doc6")] },
    { name: "askAgain", args: ({ b, t }) => form({ id: b("offer6"), revision: 6, file: b("doc6"), reason: t }) },
    { name: "saveJoiningTask", args: ({ b, t }) => form({ id: b("offer6"), revision: 7, task: b("task6b"), name: t, owner: "PERSON", person: b("001"), days: 2, when: "after" }) },
    { name: "saveJoiningTask", by: "hr", args: ({ b, t }) => form({ id: b("offer6"), revision: 8, name: t, owner: "HR", days: 0, when: "before" }) },
    { name: "removeJoiningTask", args: ({ b }) => [b("offer6"), 9, b("task6b")] },
    { name: "recordJoined", by: "hr", args: ({ b, t }) => form({ id: b("offer6"), revision: 10, number: t, rehire: "" }) },
    { name: "recordNoShow", args: ({ b, t }) => form({ id: b("offer7"), revision: 1, reason: t }) },
    { name: "saveJoiningDocument", args: ({ t }) => form({ name: t, why: t, required: "1", types: ["INTERN"] }) },
    { name: "saveSetupTask", args: ({ b, t }) => form({ id: b("ask"), name: t, owner: "PERSON", person: b("001"), days: 1, when: "before" }) },
    { name: "showPay", by: "hr", args: ({ a, b }) => [a("field-came-offer"), b("field-came-version")], want: /18700/, never: /18700/ },
    { name: "savePayment", by: "hr", args: ({ b }) => form({ id: b("field-offered-offer"), revision: 1, base: 19000, variable: 0, tds: 100, fee: 8.33 }) },
    { name: "withdrawOffer", by: "hr", args: ({ b, t }) => form({ id: b("field-offered-offer"), revision: 2, reason: t }) }, // or their mandate can't be cancelled below
    { name: "removeFromSetup", args: ({ b }) => ["tasks", b("ask")] },
  ],
  "src/app/me/offer/actions.ts": [
    { name: "acceptOffer", by: "student", args: ({ b }) => form({ id: b("offer3"), version: 1, typedName: `${MARK[b("x") === "home-x" ? "home" : "other"]} student`, password: PASSWORD }) },
    { name: "declineOffer", by: "student", args: ({ b }) => form({ id: b("offer3"), version: 1, reason: "PAY" }), want: /This offer has changed/ }, // they accepted it just above
  ],
  "src/app/my/attendance-actions.ts": [
    { name: "askCorrection", by: "employee", page: "/my/attendance", args: ({ t }) => form({ day: inDays(t.startsWith("own") ? -2 : -5).slice(0, 10), inAt: "09:00", outAt: "18:00", reason: t }) },
    { name: "askDayBack", by: "employee", page: "/my/attendance", args: ({ b, t }) => form({ day: inDays(-3).slice(0, 10), amount: 100, typeId: b("day-back"), reason: t }) },
    { name: "cancelCorrection", by: "employee", page: "/my/attendance", args: ({ b }) => [b("fix2")] },
    { name: "answerCorrections", by: "interviewer", page: "/my/approvals", args: ({ b }) => [[b("fix")], true, ""] },
    { name: "agreeToSwap", by: "employee", page: "/my/roster", args: ({ b }) => [b("swap-mate"), true] },
    { name: "dropSwap", by: "employee", page: "/my/roster", args: ({ b }) => [b("swap-mine")] },
    { name: "askToSwap", by: "employee", page: "/my/roster", args: ({ b }) => form({ day: inDays(11).slice(0, 10), with: b("trial3") }) },
    { name: "answerSwapped", by: "interviewer", page: "/my/approvals", args: ({ b }) => [[b("swap-ready")], true, ""] },
    { name: "answerExtra", by: "interviewer", page: "/my/attendance/team", args: ({ b }) => [[`${b("person")} 2026-06-03 120 -`], true] },
    { name: "fillRoster", by: "interviewer", page: "/my/roster/team", args: ({ b }) => [b("boss"), monday(15)] },
    { name: "saveRoster", by: "interviewer", page: "/my/roster/team", args: ({ a, b }) => [a("boss"), monday(8), [{ employeeId: b("person"), day: inDays(8).slice(0, 10), was: `2:${b("shift2")}:0`, to: { work: 0, shiftId: null } }]] },
    { name: "saveRoster", by: "interviewer", page: "/my/roster/team", args: ({ a, b }) => [a("boss"), monday(9), [{ employeeId: a("person"), day: inDays(9).slice(0, 10), was: `2:${a("shift2")}:0`, to: { work: 1, shiftId: b("shift") } }]] },
    { name: "publishRoster", by: "interviewer", page: "/my/roster/team", args: ({ b }) => [b("boss"), monday(15)] },
  ],
  "src/app/my/joining-actions.ts": [
    { name: "saveMyDetails", by: "student", page: "/me/offer", args: ({ b, t }) => form({ id: b("offer3"), address: t }) },
    { name: "removeMyDocument", by: "student", page: "/me/offer", args: ({ b }) => [b("doc3")] },
    { name: "signMyAppointment", by: "employee", page: "/my", args: ({ b }) => form({ id: b("offer8"), letter: b("appointment8"), typedName: `${H} next`, password: PASSWORD }) },
    { name: "tickJoiningTask", by: "interviewer", page: "/my/tasks", args: ({ b }) => [b("task6"), true] },
  ],
  [`${C}interview-actions.ts`]: [
    { name: "setRoundCriteria", args: ({ b }) => [b("round2"), ["Clarity"]], want: /"ok":true/ },
    { name: "bookInterview", args: ({ a, b }) => [{ roundId: a("round2"), studentId: b("student"), interviewerId: b("interviewer"), date: inDays(2).slice(0, 10), time: "11:00", minutes: 30, notify: false }], want: /already|disconnected|connected Google/ },
    { name: "setInterviewByHand", args: ({ a, b }) => [{ roundId: b("round2"), studentId: b("student"), interviewerId: a("interviewer"), date: inDays(2).slice(0, 10), time: "11:00", minutes: 30, link: "" }], want: /already sent a scorecard/ },
    { name: "submitScorecard", by: "interviewer", args: ({ b, t }) => [{ bookingId: b("booking"), ratings: { Clarity: 5 }, recommendation: "HOLD", notes: t }] },
    { name: "rescheduleInterview", args: ({ a, b }) => [{ bookingId: a("booking2"), interviewerId: b("interviewer"), date: inDays(3).slice(0, 10), time: "11:00", minutes: 30, notify: false }], want: /disconnected|connected Google/ },
    { name: "cancelInterview", args: ({ b }) => [b("booking2"), false] },
    { name: "saveInterviewHours", by: "interviewer", args: () => [{ hours: [{ day: 2, from: "14:00", to: "17:00" }], most: 2, link: "" }], want: /"ok":true/ },
    { name: "otherTimes", by: "interviewer", args: ({ b }) => [b("talk")], want: /"times":\[/ },
    { name: "answerInterview", by: "interviewer", args: ({ b }) => [b("talk"), OLD], want: /has changed since/ },
    { name: "interviewMissed", by: "interviewer", args: ({ b }) => [b("talk")], want: /not found/ },
    { name: "disconnectCalendar", by: "interviewer", args: () => [], want: /"ok":true/ },
  ],
  [`${C}notify-actions.ts`]: [
    { name: "notifyTestOpen", args: ({ b }) => [b("test")], want: /mail/i },
    { name: "notifyNextRound", args: ({ b }) => [b("round2")], want: /mail/i },
  ],
  [`${C}drive-actions.ts`]: [
    { name: "createDrive", args: ({ a, b, t }) => form({ title: t, roleId: a("role"), colleges: [b("college")] }) },
    { name: "updateDrive", args: ({ a, b, t }) => form({ id: a("drive"), title: t, colleges: [b("college")] }) },
    { name: "updateDrive", args: ({ b }) => form({ id: b("job-drive"), title: "x", colleges: [b("college")] }), want: /belongs to a job/ },
    { name: "setDriveStatus", args: ({ b }) => [b("job-drive"), "CLOSED"], want: /belongs to a job/ },
    { name: "roundLink", args: ({ b }) => [b("round"), "new"] },
    { name: "decideRound", args: ({ a, b }) => [{ roundId: a("round2"), userIds: [b("student")], decision: "PASS" }] },
    { name: "decideRound", args: ({ a, b }) => [{ roundId: a("round2"), userIds: [b("student")], decision: "PENDING" }] },
    { name: "addRound", args: ({ a, b, t }) => form({ driveId: a("drive"), kind: "TEST", assessmentId: b("test4"), title: t }) },
    { name: "moveRound", args: ({ b }) => [b("round2"), "down"] },
    { name: "setDriveStatus", args: ({ b }) => [b("drive"), "CLOSED"] },
    { name: "removeRound", args: ({ b }) => [b("round2")] },
  ],
  [`${C}plan-actions.ts`]: [
    { name: "saveHiringPlan", by: "hr", args: ({ a, b, t }) => [{ roleId: a("role"), rounds: [{ kind: "TEST", title: t, assessmentId: b("test4"), criteria: [], mark: null, minutes: null, interviewerIds: [], proof: false, days: null, moves: null }] }] },
    { name: "takeRolePlan", by: "hr", args: ({ b }) => form({ driveId: b("job-drive") }), want: /already has rounds/ },
    { name: "pauseMoves", by: "hr", args: ({ b }) => [b("job-drive"), true] },
    { name: "pauseMoves", by: "hr", args: ({ b }) => [b("job-drive"), false] },
    { name: "pausePlanFor", by: "hr", args: ({ b }) => [b("application3"), true] },
    { name: "pausePlanFor", by: "hr", args: ({ b }) => [b("application3"), false] },
    { name: "saveRoundSettings", by: "hr", args: ({ b }) => [{ roundId: b("round"), mark: null, minutes: null, interviewerIds: [], proof: false, days: 4, moves: null }], want: /"ok":true/ },
  ],
  [`${C}role-actions.ts`]: [
    { name: "saveMadeRole", args: ({ t }) => form({ name: t, CAMPUS: "SEE", tick: "DOWNLOADS" }) },
    { name: "saveMadeRole", args: ({ b }) => form({ id: b("staff-role"), revision: 0, name: `${H} own role`, OPENINGS: "SEE", CANDIDATES: "SEE" }), want: /"ok":true|changed this role while/ }, // the revision is used up by whoever came first
    { name: "removeMadeRole", args: ({ b }) => form({ id: b("staff-role") }), want: /has this role/ },
    { name: "saveStaffUser", args: ({ b, t }) => form({ email: `${t}@example.test`, name: t, role: "COLLEGE_ADMIN", collegeId: b("college") }), want: /"ok":true/ },
    { name: "saveStaffUser", args: ({ a, b }) => form({ id: a("staffer"), email: `${a("staffer")}@example.test`, name: `${H} staffer`, role: `made:${b("staff-role")}`, organisations: "chosen", organisation: b("college") }), want: /"ok":true/ },
    { name: "saveStaffUser", args: ({ b }) => form({ id: b("viewer"), email: `${b("viewer")}@example.test`, name: `${H} viewer`, role: "VIEWER" }), want: /"ok":true/ },
    { name: "saveOpeningPeople", args: ({ a, b }) => form({ id: a("opening"), person: b("staffer") }), want: /"ok":true/ },
    { name: "saveOpeningPeople", args: ({ b }) => form({ id: b("opening"), person: b("staffer") }), want: /"ok":true/ },
  ],
  [`${C}people-actions.ts`]: [
    { name: "addTeamMember", args: ({ a, b }) => [a("test3"), b("viewer")] },
    { name: "addTeamMemberForm", args: ({ a, b }) => form({ assessmentId: a("test2"), userId: b("viewer") }) },
    { name: "removeTeamMember", args: ({ b }) => [b("test"), b("viewer")] },
    { name: "addComment", args: ({ a, b, t }) => form({ candidateId: a("student"), text: t, attemptId: b("attempt") }) },
    { name: "addComment", by: "hr", args: ({ b, t }) => form({ applicationId: b("application3"), text: t }) },
    { name: "editComment", by: "hr", args: ({ b, t }) => [b("comment"), t] },
    { name: "deleteComment", by: "hr", args: ({ b }) => [b("comment")] },
    { name: "setUserActive", args: ({ b }) => [b("viewer"), false] },
  ],
  "src/app/my/leave-actions.ts": [
    { name: "planMyLeave", by: "employee", page: "/my/leave", args: ({ b }) => [form({ typeId: b("leave-type2"), ...week(40) })[1]], want: /"days":5/ },
    { name: "askForLeave", by: "employee", page: "/my/leave", args: ({ b, t }) => form({ typeId: b("leave-type2"), ...week(40), formKey: t, note: t }) },
    { name: "takeHoliday", by: "employee", page: "/my/leave", args: ({ b }) => [b("holiday2"), true] },
    { name: "cancelLeaveRequest", by: "employee", page: "/my/leave", args: ({ b }) => form({ id: b("leave3") }) },
    { name: "answerLeave", by: "interviewer", page: "/my/approvals", args: ({ b }) => [[b("leave")], true, ""] },
    { name: "answerLeaveCancel", by: "hr", page: "/console/leave", args: ({ b }) => [b("leave4"), true] },
  ],
  "src/app/my/exit-actions.ts": [
    { name: "sendResignation", by: "employee", page: "/my/leaving", args: ({ t }) => form({ lastDay: inDays(40).slice(0, 10), reason: "STUDY", note: t, password: t.startsWith("own") ? PASSWORD : "wrong" }) },
    { name: "withdrawResignation", by: "interviewer", page: "/my/leaving", args: ({ b }) => [b("exit-boss")] },
    { name: "sendView", by: "interviewer", page: "/my/approvals", args: ({ b, t }) => form({ id: b("probation-trial"), view: "EXTEND", note: t }) },
    { name: "tickLeavingTask", by: "interviewer", page: "/my/tasks", args: ({ b }) => [b("exit-task2"), true] },
  ],
  "src/app/my/document-actions.ts": [
    { name: "acceptPolicy", by: "employee", page: "/my/documents/home-company-policy", args: ({ b, t }) => form({ versionId: b("policy-version"), password: t.startsWith("own") ? PASSWORD : "wrong" }) },
    { name: "askForLetter", by: "employee", page: "/my/documents", args: ({ b, t }) => form({ templateId: b("general-template"), forWhom: t }) },
    { name: "takeBackAsk", by: "employee", page: "/my/documents", args: ({ b }) => [b("letter-request2")] },
  ],
  "src/app/my/desk-actions.ts": [
    { name: "answerItem", by: "employee", page: "/my/tasks", args: ({ b }) => [b("asset2"), 2, true] },
    { name: "reportItem", by: "employee", page: "/my", args: ({ b, t }) => form({ id: b("asset3"), seq: 3, what: "DAMAGED", note: t }) },
    { name: "moveItem", by: "interviewer", page: "/my/desk", args: ({ b }) => form({ id: b("asset4"), seq: 1, step: "GIVEN", person: b("003"), on: inDays(0).slice(0, 10) }) },
    { name: "moveItem", page: "/console/assets", args: ({ a, b }) => form({ id: a("asset4"), seq: 2, step: "RETURNED", condition: "GOOD", on: inDays(0).slice(0, 10), person: b("002") }) },
    { name: "moveItem", page: "/console/assets", args: ({ a, b }) => form({ id: a("asset4"), seq: 3, step: "GIVEN", person: b("002"), on: inDays(0).slice(0, 10) }) },
    { name: "keepItem", by: "interviewer", page: "/my/desk", args: ({ b, t }) => form({ id: b("asset4"), tag: t, locationId: b("location") }) },
    { name: "keepItem", page: "/console/assets", args: ({ b, t }) => form({ kindId: b("asset-kind"), tag: `${t}-2`, "detail serial": t, on: "2026-04-01" }) },
    { name: "keepItem", by: "hr", page: "/console/assets", args: ({ a, b, t }) => form({ kindId: a("asset-kind"), tag: `${t}-3`, locationId: b("location"), on: "2026-04-01" }) },
  ],
  "src/app/my/help-actions.ts": [
    { name: "policiesOn", by: "employee", page: "/my/help", args: ({ b }) => [`${MARK[b("x") === "home-x" ? "home" : "other"]} handbook`], want: /home-company-policy2/, never: /other-company-policy/ },
    { name: "handQuestion", by: "interviewer", page: "/my/desk", args: ({ b, t }) => form({ id: b("help3"), seq: 2, to: `k:${b("help-kind2")}`, why: t }) },
  ],
  "src/app/agent-actions.ts": [ // stopped last
    { name: "sayWhat", by: "interviewer", page: "/my/to-send", args: ({ b }) => [b("message11"), "SENT", [b("ask11")]] },
    { name: "giveMessageBack", page: "/console/agent", args: ({ b }) => [b("message12")] },
    { name: "askOnceMore", by: "hr", page: "/console/agent", args: ({ b }) => [b("ask13")] },
    { name: "sayWhat", by: "interviewer", page: "/my/to-send", args: ({ a, b }) => [a("message12"), "WRONG", [b("ask12")]] },
    { name: "saveAnswerers", page: "/console/agent", args: ({ a, b }) => form({ accountable: b("admin"), standIn: a("hr") }) },
    { name: "saveAgentWords", page: "/console/agent", args: () => form({ yes: "yes" }) },
    { name: "saveAgentWords", page: "/console/agent", args: () => form({ yes: "no" }) }, // or the words below to agree to aren't the ones shown
    { name: "switchAgentKind", by: "hr", page: "/console/agent", args: ({ t }) => form({ kind: "policies", on: t.startsWith("own") ? "no" : "yes" }) },
    { name: "saveMyNumber", by: "employee", page: "/my", args: () => form({ number: "+91 90000 00011", yes: "on" }) },
    { name: "removeMyNumber", by: "employee", page: "/my", args: () => [] },
    { name: "saveMyReminders", by: "student", page: "/me/profile", args: ({ t }) => form({ on: t.startsWith("own") ? "yes" : "no" }) },
    { name: "switchAgent", page: "/console/agent", args: ({ t }) => form({ on: t.startsWith("own") ? "no" : "yes" }) },
  ],
  "src/app/my/paper-actions.ts": [
    { name: "agreeToPapers", by: "student", page: "/me/papers", args: ({ b }) => [b("field-papers"), "Home words to agree to"] },
    { name: "takeBackPapers", by: "student", page: "/me/papers", args: ({ b }) => [b("field-papers")] },
  ],
  [`${C}mandate-actions.ts`]: [ // the two job roles were made when the pages above were opened
    { name: "keepPaperWords", args: () => form({ words: "Home words to agree to", months: 6 }) },
    { name: "switchAskingPapers", args: () => form({ on: "yes" }) },
    { name: "keepPaperAsk", by: "hr", args: ({ t }) => form({ name: t, why: "x", when: "NO" }) },
    { name: "acceptPaper", by: "hr", args: ({ b }) => [b("paper-marksheet")] },
    { name: "askPaperAgain", by: "hr", args: ({ b, t }) => form({ id: b("paper-licence"), why: t }) },
    { name: "paperNotCovered", by: "hr", args: ({ b }) => [b("paper-aadhaar-front")] },
    { name: "showNumbers", by: "hr", args: ({ b }) => [b("field-came")], want: /ABCPE1234F.*7391/, never: /ABCPE1234F|7391/ },
    { name: "keepNumbers", by: "hr", args: ({ b }) => form({ id: b("field-came"), last4: "1212" }) },
    { name: "makeAuditPack", by: "hr", args: ({ b, t }) => form({ id: `${t}-pack`, pick: `person:${b("field-came")}`, forWhom: t, which: "all" }) },
    { name: "keepItem", args: ({ b, t }) => form({ kind: "CITY", name: t, parentId: b("state") }) },
    { name: "keepItem", by: "hr", args: ({ b, t }) => form({ id: b("agency"), kind: "AGENCY", name: t }) },
    { name: "takeOffItem", by: "hr", args: ({ b }) => [b("agency"), true] },
    { name: "keepRequired", by: "hr", args: () => form({ "need city": "yes", "need education": "yes" }) },
    { name: "keepStageDays", args: () => form({ SOURCING: 4, ROUND: 3, OFFER: 3, FIRST_VISIT: 3 }) },
    { name: "keepMandate", by: "hr", args: ({ a, b }) => form({ kind: "FIELD", cityId: a("city"), lenderId: b("lender"), places: 2, assigneeId: b("recruiter"), openOn: "2026-01-01", targetOn: "2030-01-01", priority: "HIGH", entityId: a("entity"), locationId: b("location") }) },
    { name: "keepMandate", args: ({ a, b }) => form({ id: a("mandate"), kind: "FIELD", cityId: b("city"), lenderId: a("lender"), places: 3, assigneeId: a("recruiter"), openOn: "2026-01-01", targetOn: "2030-01-01", priority: "LOW", entityId: b("entity"), locationId: a("location") }) },
    { name: "giveMandates", by: "hr", args: ({ a, b }) => form({ mandate: [a("mandate2")], to: b("recruiter") }) },
    { name: "keepPerson", by: "recruiter", page: "/console/mandates/exceptions", args: ({ a, b, t }) => form({ mandateId: a("mandate"), key: `${t}-0123456789abcdef`, agreed: "yes", name: "New Person", phone: "9333300001", stateId: b("state") }) },
    { name: "keepPerson", by: "recruiter", page: "/console/mandates/exceptions", args: ({ a, b, t }) => form({ mandateId: a("mandate"), id: b("field-application"), name: t, phone: "9333300002", city: t }) },
    { name: "askFor", by: "recruiter", page: "/console/mandates/exceptions", args: ({ a, b, t }) => form({ mandateId: a("mandate"), id: b("field-application"), rule: "FIELD:education", why: t }) },
    { name: "answerAsked", by: "hr", args: ({ b, t }) => form({ id: b("exception"), says: "yes", until: inDays(5).slice(0, 10), note: t }) },
    { name: "showSalary", by: "hr", args: ({ a, b }) => [a("mandate"), b("field-in")], want: /18500/, never: /18500/ },
    { name: "passPerson", by: "recruiter", page: "/console/mandates/exceptions", args: ({ a, b }) => [a("mandate"), b("field-in")] },
    { name: "refusePerson", by: "recruiter", page: "/console/mandates/exceptions", args: ({ a, b, t }) => form({ mandateId: a("mandate"), id: b("field-application"), reason: "SKILLS", note: t }) },
    { name: "pauseMandate", by: "hr", args: ({ b }) => [b("mandate"), true] },
    { name: "uploadMandates", args: ({ t }) => form({ file: new File([`Lender,City\n${t},x`], "mandates.csv") }) },
    { name: "matchMandateColumns", args: ({ a, b }) => form({ id: b("mandates-match"), "column 0": "lender", "column 1": "city", "column 2": "places", "column 3": "targetOn", kind: "FIELD", entityId: a("entity"), locationId: a("location"), openOn: "2026-01-01" }) },
    { name: "addUnknownNames", args: ({ b }) => [b("mandates-preview")] },
    { name: "bringInMandates", args: ({ b }) => form({ id: b("mandates-preview"), digest: "x" }), want: /Something has changed since this preview/ },
    { name: "cancelMandateImport", args: ({ b }) => [b("mandates-preview")] },
    { name: "undoMandateImport", args: ({ b }) => [b("mandates-done")] },
    { name: "keepVisit", by: "hr", args: ({ b, t }) => form({ id: b("field-came"), on: inDays(-1).slice(0, 10), caseNumber: t }) },
    { name: "dropVisit", args: ({ b }) => [b("field-came")] },
    { name: "replacePerson", by: "hr", args: ({ b }) => [b("field-gone")] },
    { name: "endMandate", by: "hr", args: ({ b, t }) => form({ id: b("mandate"), why: t, everyone: "yes" }) },
  ],
  [`${C}asset-actions.ts`]: [
    { name: "keepHelpKind", args: ({ b, t }) => form({ id: b("help-kind3"), deskId: b("desk"), name: t, days: 4, firstId: b("boss") }) },
    { name: "keepHelpKind", by: "hr", args: ({ a, b, t }) => form({ deskId: a("desk"), name: `${t} more`, days: 4, firstId: b("boss") }) },
    { name: "dropHelpKind", args: ({ b }) => [b("help-kind3")] },
    { name: "keepDesk", args: ({ b, t }) => form({ id: b("desk2"), name: t, locationId: b("location") }) },
    { name: "keepDesk", by: "hr", args: ({ b, t }) => form({ name: `${t} more`, locationId: b("location"), lettersWait: "1" }) },
    { name: "addMember", args: ({ a, b }) => form({ deskId: a("desk2"), person: b("001") }) },
    { name: "addMember", by: "hr", args: ({ a, b }) => form({ deskId: b("desk2"), person: a("002") }) },
    { name: "makeLead", args: ({ b }) => [b("desk2"), b("person")] },
    { name: "dropMember", args: ({ b }) => [b("desk2"), b("boss")] },
    { name: "keepKind", args: ({ a, b, t }) => form({ id: a("asset-kind2"), deskId: b("desk"), name: t, "detail name 0": t }) },
    { name: "keepKind", by: "hr", args: ({ b, t }) => form({ deskId: b("desk2"), name: `${t} more` }) },
    { name: "dropKind", args: ({ b }) => [b("asset-kind2")] },
    { name: "dropDesk", args: ({ b }) => [b("desk2")], want: /kind/i },
    { name: "uploadAssets", args: ({ t }) => form({ file: new File([`Asset tag,Kind\n${t},x`], "items.csv") }) },
    { name: "matchAssetColumns", args: ({ a, b }) => form({ id: b("assets-match"), "column 0": "tag", kindId: a("asset-kind"), order: "dmy", on: "2026-03-01" }) },
    { name: "bringInAssets", args: ({ b }) => form({ id: b("assets-preview"), digest: "x" }), want: /Something has changed since this preview/ },
    { name: "cancelAssetImport", args: ({ b }) => [b("assets-preview")] },
    { name: "undoAssetImport", args: ({ b }) => [b("assets-done")] },
  ],
  [`${C}policy-actions.ts`]: [
    { name: "publishPolicy", by: "hr", args: ({ b }) => form({ id: b("company-policy4"), draftId: b("policy-version4"), seen: "2026-01-02T00:00:00.000Z" }) },
    { name: "savePolicyDetails", args: ({ a, b, t }) => form({ id: b("company-policy2"), name: t, groupId: a("group") }) },
    { name: "setPolicyRetired", by: "hr", args: ({ b }) => [b("company-policy2"), true] },
    { name: "throwAwayDraft", args: ({ b }) => [b("company-policy3")] },
  ],
  [`${C}letter-actions.ts`]: [
    { name: "turnDownAsk", by: "hr", args: ({ b, t }) => form({ id: b("letter-request3"), reason: t }) },
    { name: "checkLetters", by: "hr", args: ({ a, b }) => [{ templateId: a("general-template2"), ids: [b("trial2")], typed: {}, forWhom: "" }], want: /"ready":\["home-trial2"\].*HOMEMARK address of HOMEMARK trial2/ },
    { name: "makeLetters", by: "hr", args: ({ a, b }) => [{ templateId: a("general-template2"), ids: [b("trial2")], typed: {}, forWhom: "" }] },
    { name: "releaseSeveral", args: ({ b }) => [[b("general-draft")]] },
  ],
  [`${C}exit-actions.ts`]: [ // the leaver's exit is cancelled last
    { name: "decideProbation", by: "hr", args: ({ b, t }) => form({ id: b("probation-trial"), employeeId: b("trial"), decision: "EXTEND", endsOn: inDays(90).slice(0, 10), reason: t }) },
    { name: "decideProbation", args: ({ b }) => form({ id: b("probation-trial"), employeeId: b("trial"), decision: "CONFIRM" }) },
    { name: "decideProbation", by: "hr", args: ({ b, t }) => form({ id: b("probation-trial2"), employeeId: b("trial2"), decision: "END", kind: "DISMISSED", reason: t }) },
    { name: "startProbation", by: "hr", args: ({ b, t }) => form({ employeeId: b("trial3"), endsOn: inDays(50).slice(0, 10), reason: t }) },
    { name: "startExit", by: "hr", args: ({ b, t }) => form({ employeeId: b("trial3"), kind: "CONTRACT_END", note: t }) },
    { name: "changeExitKind", by: "hr", args: ({ b, t }) => form({ id: b("exit3"), kind: "RETIRED", reason: t }) },
    { name: "confirmLastDay", args: ({ b }) => form({ id: b("exit3"), version: 1, lastDay: inDays(30).slice(0, 10) }) },
    { name: "keepExitTask", by: "hr", args: ({ b, t }) => form({ id: b("exit2"), name: t, owner: "PERSON", person: b("001"), days: 1, when: "after" }) },
    { name: "keepExitTask", args: ({ a, b, t }) => form({ id: a("exit2"), task: b("exit-task2b"), name: t, owner: "HR", days: 2, when: "before", needed: "1" }) },
    { name: "dropExitTask", args: ({ a, b }) => [a("exit2"), b("exit-task2c")] },
    { name: "releaseLetter", by: "hr", args: ({ b }) => [b("draft-letter")] },
    { name: "removeLetter", args: ({ b }) => [b("draft-letter2")] },
    { name: "removeDocument", by: "hr", args: ({ b, t }) => form({ id: b("added-file"), employeeId: b("person"), reason: t }) },
    { name: "releaseLeaving", by: "hr", args: ({ b, t }) => form({ id: b("exit2"), reason: t }) },
    { name: "closeSignIn", by: "hr", args: ({ b }) => form({ id: b("exit2") }), want: /Closed\. They are signed out.*Still open/ },
    { name: "closeSignIn", args: ({ a, b }) => form({ id: a("exit2"), userId: b("leaver-other") }) },
    { name: "cancelLeaving", by: "hr", args: ({ b, t }) => form({ id: b("exit2"), reason: t }) },
    { name: "saveProbationStart", args: ({ t }) => form({ on: t.startsWith("own") ? "2026-02-01" : "2026-01-01" }) },
    { name: "saveExitTerm", args: ({ b }) => form({ entityId: b("entity"), employmentType: "INTERN", months: 0, noticeDuring: 0, noticeAfter: 7 }) },
    { name: "saveExitTerm", args: ({ a, b }) => form({ id: a("term"), entityId: b("entity"), months: 4, noticeDuring: 10, noticeAfter: 40 }) },
    { name: "dropExitTerm", args: ({ b }) => [b("term")] },
    { name: "saveExitAskTask", args: ({ b, t }) => form({ name: t, owner: "PERSON", person: b("001"), days: 1, when: "before", kinds: ["RESIGNED"] }) },
    { name: "saveExitAskTask", args: ({ b, t }) => form({ id: b("exit-ask"), name: t, owner: "HR", days: 0, when: "before" }) },
    { name: "dropExitAskTask", args: ({ b }) => [b("exit-ask")] },
  ],
  [`${C}leave-actions.ts`]: [
    { name: "planLeaveFor", by: "hr", args: ({ a, b }) => [form({ employeeId: b("person"), typeId: a("leave-type2"), ...week(50) })[1]], want: /"days":5/ },
    { name: "recordLeave", by: "hr", args: ({ a, b, t }) => form({ employeeId: b("person"), typeId: a("leave-type2"), ...week(50), formKey: t, note: t }) },
    { name: "changeBalance", by: "hr", args: ({ a, b, t }) => form({ employeeId: b("person"), typeId: a("leave-type"), what: "give", days: "1", reason: t }) },
    { name: "changeBalance", args: ({ a, b, t }) => form({ employeeId: a("person"), typeId: b("leave-type"), what: "correct", days: "-0.5", reason: t }) },
    { name: "confirmYearEnd", args: ({ b }) => form({ id: [b("person")] }) },
    { name: "giveOwnPattern", args: ({ a, b }) => form({ employeeId: a("person"), patternId: b("pattern"), startsOn: "2026-02-02" }) },
    { name: "saveWorkPattern", args: ({ b, t }) => form({ name: t, groupId: b("group"), startsOn: "2026-01-05", weeks: 1, "day 0": 2, "day 1": 2 }) },
    { name: "saveWorkPattern", args: ({ a, b, t }) => form({ id: b("pattern2"), name: t, groupId: a("group"), startsOn: "2026-01-05", weeks: 1, "day 0": 2, "day 1": 2, "day 2": 2, "day 3": 2, "day 4": 2 }) },
    { name: "moveInOrder", args: ({ b }) => ["pattern", b("pattern2"), -1] },
    { name: "dropPattern", args: ({ b }) => [b("pattern2")] },
    { name: "saveHolidayDay", args: ({ b, t }) => form({ locationId: b("location"), day: "2026-01-26", name: t }) },
    { name: "saveHolidayDay", args: ({ a, b, t }) => form({ id: b("holiday2"), locationId: a("location"), day: inDays(61).slice(0, 10), name: t, optional: "1" }) },
    { name: "copyHolidayYear", args: ({ b }) => [b("location"), 2026, 2098] },
    { name: "dropHoliday", args: ({ b }) => [b("holiday2")] },
    { name: "saveLeaveType", args: ({ t }) => form({ name: t, paid: "1" }) },
    { name: "saveLeaveType", args: ({ b, t }) => form({ id: b("leave-type2"), name: t, paid: "1" }) },
    { name: "saveLeavePolicy", args: ({ b, t }) => form({ name: t, groupId: b("group"), yearMonth: 4, optionalHolidays: 1 }) },
    { name: "saveLeavePolicy", args: ({ a, b, t }) => form({ id: b("policy2"), name: t, groupId: a("group"), yearMonth: 1, optionalHolidays: 1 }) },
    { name: "saveLeaveRule", args: ({ a, b }) => form({ policyId: b("policy2"), typeId: a("leave-type2"), offered: "1", give: "NONE", rest: "LAPSE", canAsk: "1" }) },
    { name: "switchLeavePolicy", args: ({ b }) => form({ id: b("policy2"), startsOn: inDays(5).slice(0, 10) }) },
    { name: "endLeavePolicy", args: ({ b }) => form({ id: b("policy"), endsOn: inDays(300).slice(0, 10) }) },
    { name: "copyLeavePolicy", args: ({ b }) => [b("policy")] },
    { name: "dropPolicy", args: ({ b }) => [b("policy2")] },
    { name: "addStartingPolicy", args: () => [] },
    { name: "uploadBalances", args: ({ t }) => form({ file: new File([`Employee Number,Earned\n1,${t}`], "balances.csv") }) },
    { name: "matchBalances", args: ({ a, b }) => form({ id: b("opening-match"), "column 0": "number", "column 1": a("leave-type"), on: "2026-06-30" }) },
    { name: "confirmBalances", args: ({ b }) => form({ id: b("opening-preview"), digest: "x" }), want: /Something has changed since this preview/ },
    { name: "cancelBalances", args: ({ b }) => [b("opening-preview")] },
    { name: "undoBalances", args: ({ b }) => [b("opening-done")] },
  ],
  [`${C}import-actions.ts`]: [
    { name: "uploadPeople", args: ({ t }) => form({ kind: "PEOPLE", file: new File([`number,name\n901,${t}`], "people.csv") }) },
    { name: "matchPeople", args: ({ b }) => form({ id: b("import-match"), sheet: 0, row: 1, ...Object.fromEntries(HEAD.map((h, i) => [`column ${i}`, h])) }) },
    { name: "matchWords", args: ({ a, b }) => form({ id: a("import-words"), [`word LOCATION ${MARK[a("x") === "home-x" ? "home" : "other"].toLowerCase()} elsewhere`]: b("location") }) },
    { name: "confirmPeople", args: ({ b }) => form({ id: b("import-preview"), digest: "x" }), want: /changed since this preview/ },
    { name: "cancelPeople", args: ({ b }) => [b("import-preview")] },
    { name: "checkPeople", args: ({ b }) => [b("import")] },
    { name: "undoPeople", args: ({ b }) => [b("import")] },
  ],
  [`${C}employee-actions.ts`]: [ // versions follow on from the call before
    { name: "saveStructureItem", args: ({ b, t }) => form({ kind: "DEPARTMENT", name: t, parentId: b("team") }) },
    { name: "saveStructureItem", args: ({ b, t }) => form({ kind: "GRADE", id: b("grade"), name: t }) },
    { name: "retireStructureItem", args: ({ b }) => form({ id: b("unused"), retired: "1" }) },
    { name: "createEmployee", args: ({ b, t }) => form({ number: t, name: t, joinedOn: "2022-01-01", LEGAL_ENTITY: b("entity"), LOCATION: b("location"), EMPLOYMENT_TYPE: "PERMANENT", MANAGER: b("001") }) },
    { name: "showPrivate", args: ({ b }) => [b("person")], want: /HOMEMARK home address/ },
    { name: "savePrivateDetails", args: ({ b, t }) => form({ id: b("person"), version: 1, address: t }) },
    { name: "saveEmployeeDetails", args: ({ b, t }) => form({ id: b("person"), version: 2, name: t, joinedOn: "2021-01-01" }) },
    { name: "changeEmployee", args: ({ a, b }) => form({ id: a("person"), version: 3, LOCATION: b("location2"), DEPARTMENT: b("team"), startsOn: "2099-01-01", reason: "x" }) },
    { name: "changeEmployee", args: ({ a, b }) => form({ id: a("person"), version: 4, MANAGER: "none", GRADE: b("grade"), startsOn: "2098-01-01", reason: "x" }) },
    { name: "correctEntry", args: ({ a, b }) => form({ id: a("person"), version: 5, entry: b("person-type"), field: "EMPLOYMENT_TYPE", value: "INTERN", startsOn: "2021-01-01", reason: "x" }) },
    { name: "correctEntry", args: ({ a, b }) => form({ id: a("person"), version: 6, entry: b("person-location"), field: "DEPARTMENT", value: "none", startsOn: "2021-01-01", reason: "x" }), want: /Everyone needs a location/ },
    { name: "undoEntry", args: ({ a, b }) => [a("person"), 6, b("person-location")], want: /already started/ },
    { name: "moveTeam", args: ({ a, b }) => form({ id: a("boss"), person: [`${b("person")} 6`], MANAGER: b("003"), startsOn: "2097-01-01", reason: "x" }) },
    { name: "saveStructureItem", args: ({ a, b, t }) => form({ kind: "DEPARTMENT", id: a("department"), name: t, head: b("001") }) },
    { name: "giveNewManager", args: ({ a, b }) => form({ person: [`${a("person")} 7`], MANAGER: b("003"), startsOn: "2095-01-01", reason: "x" }) },
    { name: "giveNewManager", args: ({ a, b }) => form({ person: [`${b("person")} 8`], MANAGER: a("001"), startsOn: "2096-01-01", reason: "x" }) },
    { name: "setPromotion", args: ({ b }) => [b("person"), 9, "2098-01-01", true] },
    { name: "rehireEmployee", args: ({ b }) => form({ id: b("boss"), version: 1, joinedOn: "2030-01-01" }), want: /no last day/ },
    { name: "saveHiredFrom", args: ({ a, b }) => form({ id: a("next"), version: 2, who: `${b("student2")}@example.test` }) },
    { name: "clearHiredFrom", args: ({ b }) => [b("next"), 3] },
    { name: "giveSignIn", args: ({ b }) => form({ id: b("next"), again: 1 }), want: /One-time password/ },
    { name: "giveSignIn", args: ({ a, b }) => form({ id: a("fresh"), link: b("viewer") }), want: /That account has changed/ },
    { name: "giveManySignIns", args: ({ b }) => form({ person: [b("fresh")] }), want: /1 person has a sign-in/ },
    { name: "endSignIn", args: ({ b }) => [b("fresh")] },
    { name: "savePeopleGroup", args: ({ b, t }) => form({ name: t, DEPARTMENT: [b("team")] }) },
    { name: "savePeopleGroup", args: ({ b, t }) => form({ id: b("group2"), name: t, LOCATION: [b("location")] }) },
    { name: "previewGroup", args: ({ b }) => [form({ LOCATION: [b("location")] })[1]], want: /HOMEMARK boss/ },
    { name: "removePeopleGroup", args: ({ b }) => [b("group")], want: /used|leave/i },
    { name: "removePeopleGroup", args: ({ b }) => [b("group2")] },
    { name: "removeTheirPhoto", by: "hr", args: ({ b }) => [b("person")] },
  ],
  [`${C}attendance-actions.ts`]: [ // the correction approved above clears the one unclear day, so the month can close
    { name: "settle", by: "hr", args: ({ a, b, t }) => form({ row: [`${a("fresh")} 2026-06-03`, `${b("person")} 2026-06-03`], as: 100, reason: t }) },
    { name: "closeAttendance", by: "hr", args: ({ b }) => [b("entity"), "2026-06"] },
    { name: "saveAttendanceRule", args: ({ a, b }) => form({ groupId: b("floor-group"), way: "APP", shiftId: a("shift"), startsOn: inDays(9).slice(0, 10) }) },
    { name: "saveAttendanceRule", args: ({ a, b }) => form({ id: b("attendance2"), groupId: a("group"), way: "PLACE", shiftId: b("shift2"), startsOn: inDays(20).slice(0, 10) }) },
    { name: "endAttendanceRule", args: ({ b }) => form({ id: b("attendance"), endsOn: inDays(40).slice(0, 10) }) },
    { name: "moveAttendanceRule", args: ({ b }) => [b("attendance2"), -1] },
    { name: "dropAttendanceRule", args: ({ b }) => [b("attendance2")] },
    { name: "saveWorkShift", args: ({ b, t }) => form({ id: b("shift"), name: t, startsAt: "09:00", endsAt: "18:00", breakMinutes: 60, grace: 10 }) },
    { name: "dropShift", args: ({ b }) => [b("shift3")] },
    { name: "saveWorkSite", args: ({ b, t }) => form({ id: b("site"), name: t, place: "18.52, 73.85", metres: 250 }) },
    { name: "dropSite", args: ({ b }) => [b("site2")] },
    { name: "uploadMarks", args: ({ b, t }) => form({ file: new File([`Employee Number,Punch Time\n${b("trial3")},2026-07-05 09:00`], `${t}.csv`) }) },
    { name: "matchMarks", args: ({ b }) => form({ id: b("marks-match"), "column 0": "number", "column 2": "at", order: "dmy" }) },
    { name: "confirmMarks", args: ({ b }) => form({ id: b("marks-preview"), digest: "x" }), want: /Something has changed since this preview/ },
    { name: "cancelMarks", args: ({ b }) => [b("marks-preview")] },
  ],
  [`${C}candidate-actions.ts`]: [
    { name: "addCandidate", by: "hr", args: ({ b, t }) => form({ openingId: b("opening"), name: t, phone: "+91 90000 00099", source: t, agreed: "yes", key: t, anyway: "yes" }) },
    { name: "addCandidate", args: ({ t }) => form({ openingId: "none", name: t, phone: "+91 90000 00098", source: t, agreed: "yes", key: t, anyway: "yes" }) },
    { name: "changeWaiting", by: "hr", args: ({ b, t }) => form({ id: b("prospect"), name: t, phone: "+91 90000 00097", source: t }) },
    { name: "putWaitingInJob", by: "hr", args: ({ a, b }) => form({ id: b("prospect"), openingId: a("opening") }) },
    { name: "putWaitingInJob", args: ({ a, b }) => form({ id: a("prospect2"), openingId: b("opening") }) },
    { name: "deleteWaiting", args: ({ b }) => [b("prospect3")] },
    { name: "uploadCandidates", by: "hr", args: ({ b, t }) => form({ openingId: b("opening"), source: t, agreed: "yes", file: new File([`Name,Email\n${t},u@example.test`], "people.csv") }) },
    { name: "saveUpload", by: "hr", args: ({ b }) => form({ id: b("people-file"), digest: "x" }), want: /Something has changed since this check/ },
    { name: "cancelUpload", by: "hr", args: ({ b }) => [b("people-gone")] },
  ],
  [`${C}opening-actions.ts`]: [
    { name: "keepOpening", by: "hr", args: ({ a, b, t }) => form({ id: b("opening"), title: t, roleId: a("role"), description: t, LOCATION: a("location"), places: "3" }) },
    { name: "keepOpening", args: ({ b, t }) => form({ title: t, roleId: b("role"), LOCATION: b("location"), places: "1" }) },
    { name: "moveOpening", by: "hr", args: ({ b }) => form({ id: b("opening"), to: "PAUSED" }) },
    { name: "decideApplicants", by: "hr", args: ({ a, b }) => [{ openingId: a("opening"), ids: [b("application2")], to: "down", reason: "SKILLS" }] },
    { name: "decideApplicants", args: ({ a, b }) => [{ openingId: a("opening"), ids: [b("application2")], to: "back" }] },
    { name: "addApplicantEmail", args: ({ b, t }) => form({ id: b("application2"), email: `${t}@example.test` }) },
    { name: "moveApplicants", by: "hr", args: ({ a, b }) => form({ id: a("opening"), person: [b("application2")] }) },
    { name: "markSame", args: ({ a, b }) => [a("application3"), b("application4")] },
    { name: "markSame", args: ({ b }) => [b("application4"), null] },
    { name: "saveReferrer", args: ({ b, t }) => form({ id: b("application4"), who: "home-001", reason: t }) },
    { name: "saveReferrer", args: ({ a, b, t }) => form({ id: a("application4"), who: b("002"), reason: t }) },
    { name: "giveStatusLink", args: ({ b }) => form({ id: b("application4") }) },
    { name: "addKeptPerson", by: "hr", args: ({ a, b }) => form({ id: b("application4"), openingId: a("opening") }), want: /said yes/ },
    { name: "decideApplicants", args: ({ a, b }) => [{ openingId: a("opening"), ids: [b("application4")], to: "delete" }] },
    { name: "moveOpening", args: ({ b }) => form({ id: b("opening"), to: "CLOSED" }) },
    { name: "answerEveryone", args: ({ b }) => form({ id: b("opening") }) },
    { name: "moveOpening", args: ({ b }) => form({ id: b("opening"), to: "OPEN" }) },
    { name: "keepForm", by: "hr", args: ({ b, t }) => form({ id: b("opening"), form: json({ profiles: true, rules: { headline: "REQUIRED" }, questions: [{ key: null, words: t, hint: "", kind: "YESNO", choices: [], asks: null, rule: "OPTIONAL" }], retire: [] }) }) },
    { name: "keepForm", args: ({ b, t }) => form({ form: json({ profiles: true, rules: {}, questions: [{ key: b("question"), words: t, hint: "", kind: "TEXT", choices: [], asks: null, rule: "OPTIONAL" }], retire: [] }) }) },
  ],
  [`${C}actions.ts`]: [
    { name: "matchingCandidateIds", args: () => [{}], want: /home-student/, never: /other-student/ },
    { name: "saveMyCollegeContact", by: "college-admin", args: ({ t }) => form({ placementContactName: t, placementContactEmail: "c@example.test" }) },
    { name: "saveCollege", args: ({ b, t }) => form({ id: b("college"), name: `${t} college`, code: "NEWCODE" }) },
    { name: "addStudent", by: "hr", args: ({ b, t }) => form({ collegeId: b("college"), name: t, "roll number": t }), want: /"created":1/ },
    { name: "importStudents", args: ({ b }) => form({ collegeId: b("college"), csv: "name,roll number\nNew Person,R1" }), want: /"(created|updated)":1/ },
    { name: "resetPassword", args: ({ b }) => [b("student3")] },
    { name: "resetForDownload", args: ({ b }) => [{ userIds: [b("student3")] }] },
    { name: "sendCredentials", args: ({ b }) => [{ userIds: [b("student3")], toStudents: true, toCollege: false }], want: /Nothing was reset/ },
    { name: "retryCredentials", args: ({ b, me }) => [{ token: credentials(b, me), toStudents: true, toCollege: false }], want: /"failed":\[\{/ },
    { name: "sendTestEmail", args: () => [], want: /Test email failed/ },
    { name: "saveSubject", args: ({ b, t }) => form({ id: b("subject"), name: `${t} subject`, marksCorrect: 1, marksWrong: 0 }) },
    { name: "saveQuestion", args: ({ b, t }) => form({ id: b("question"), stem: `${t} stem, long enough?`, opt_a: "1", opt_b: "2", opt_c: "3", opt_d: "4", answer: "a", difficulty: 2, active: "on" }) },
    { name: "importQuestions", args: ({ b, t }) => form({ subjectId: b("subject"), file: new File([`question,option a,option b,option c,option d,correct answer,difficulty\n${t} what is it?,1,2,3,4,A,2`], "q.csv") }) },
    { name: "aiDraft", args: () => form({ category: "NUMERICAL_SERIES", difficulty: 3, count: 1 }), want: /"error":/ },
    { name: "saveAiDrafts", args: () => [{ category: "NUMERICAL_SERIES", difficulty: 3, questions: [draft] }] },
    { name: "aiDraftSubject", args: ({ b }) => form({ subjectId: b("subject"), count: 1, difficulty: 3, requirements: "x" }), want: /"error":"(?!This subject is missing)/ },
    { name: "saveSubjectDrafts", args: ({ b }) => [{ subjectId: b("subject"), difficulty: 3, questions: [draft] }] },
    { name: "saveAssessment", args: ({ a, b }) => form({ id: a("test3"), title: `${a("x") === "home-x" ? H : MARK.other} test3`, durationMinutes: 45, questionCount: 0, diff_3: 100, startsAt: "2026-01-01T10:00", endsAt: "2030-01-01T10:00", [`subj_${b("subject")}`]: 1, groupsChanged: 1, colleges: [b("college")], confirmRemoval: "on" }) },
    { name: "saveAssessment", args: ({ b, t }) => form({ title: t, durationMinutes: 45, questionCount: 0, diff_3: 100, startsAt: "2026-01-01T10:00", endsAt: "2030-01-01T10:00", [`subj_${b("subject")}`]: 1, colleges: [b("college")] }) },
    { name: "setAssessmentFlag", args: ({ b }) => [b("test3"), "resultsPublished", true] },
    { name: "removeAssignment", args: ({ b }) => [b("assignment2")] },
    { name: "toggleQuestion", args: ({ b }) => [b("question")] },
    { name: "toggleSubject", args: ({ b }) => [b("subject")] },
    { name: "reviewEvent", args: ({ b }) => [b("event"), "CONFIRMED"] },
    { name: "invalidateAttempt", args: ({ b }) => [b("attempt"), true] },
    { name: "generateProctorSummary", args: ({ b }) => [b("attempt")] },
    { name: "extendAttempt", args: ({ b }) => [b("live2"), 5] },
    { name: "terminateAttempt", args: ({ b }) => [b("live2")] },
    { name: "saveCompanyName", args: () => form({ name: `${H} company`, slug: "home-co" }), want: /"ok":true/ },
    { name: "saveSettings", args: ({ t }) => form({ name: t, baseUrl: "http://localhost:3100" }) },
    { name: "saveEmailSettings", args: ({ t }) => form({ host: "127.0.0.1", port: 1, security: "none", user: "", fromName: t, fromAddress: "a@example.test", password: "" }) },
    { name: "saveAiSettings", args: ({ t }) => form({ provider: "selfhosted", apiKey: "", model: t, baseUrl: "http://127.0.0.1:1" }) },
    { name: "testAiConnection", args: () => [], want: /"ok":false/ },
    { name: "saveHelp", args: ({ t }) => form({ contact: t, months: 12 }), want: /"ok":true/ },
    { name: "saveLimits", args: () => form(Object.fromEntries(Object.keys(LIMITS).map((k) => [k, 4]))), want: /"ok":true/ },
    { name: "saveRetention", args: () => form({ days: 30 }), want: /"ok":true/ },
    { name: "purgeNow", args: () => [], want: /Deleted proctoring data/ },
    { name: "addAssessmentCandidate", args: ({ a, b }) => form({ assessmentId: a("test3"), who: `${b("student2")}@example.test` }) },
    { name: "removeAssessmentCandidate", args: ({ a, b }) => [a("test3"), b("student2")] },
    { name: "addJobRole", args: ({ t }) => form({ name: t }) },
    { name: "setStudentJobRoles", args: ({ a, b }) => [a("student2"), [b("role")]] },
    { name: "setJobRoleActive", args: ({ b }) => [b("role"), false] },
    { name: "saveResumeUrl", args: ({ b, t }) => form({ userId: b("student"), url: `https://example.test/${t}` }) },
    { name: "toggleUser", args: ({ b }) => [b("student3")] },
    { name: "deleteAssessment", args: ({ b }) => form({ id: b("test3"), confirm: `${b("x") === "home-x" ? H : MARK.other} test3` }) },
    { name: "deleteCandidates", args: ({ b }) => [{ userIds: [b("student3")], confirm: "DELETE 1" }] },
    { name: "deleteCandidate", args: ({ b }) => form({ id: b("student2"), confirm: b("student2").toUpperCase() }) },
    { name: "toggleCollege", args: ({ b }) => [b("college")] },
  ],
  [`${C}retest-actions.ts`]: [{ name: "allowRetest", args: ({ a, b }) => [{ assessmentId: a("test"), userIds: [b("student")], openUntil: inDays(2) }] }],
};

/** Next names an action by its file and function (checked against the build below). */
const actionId = (file: string, name: string) => createHash("sha1").update(`${resolve(file)}:${name}`).digest("hex");
const manifest = () => JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as { node: Record<string, { workers: Record<string, unknown> }>; edge: Record<string, unknown> };

/** Calls an action as the browser does. Form data travels as numbered parts, plain values as JSON. */
function call(file: string, a: Action, x: Parameters<Action["args"]>[0], as: string, page?: string) {
  const args = a.args(x);
  const id = actionId(file, a.name);
  // A build lists the pages that use it in no fixed order. One about a record is a 404 by itself here, whatever the action says.
  const pages = Object.keys(manifest().node[id].workers);
  const worker = page ?? a.page ?? (pages.find((w) => !w.includes("[")) ?? pages[0]).replace(/^app/, "").replace(/\/?page$/, "").replace(/\[\w+\]/g, "x") ;
  let body: BodyInit = json(args);
  const at = args.findIndex((v) => v instanceof FormData);
  if (at >= 0) {
    const f = new FormData();
    for (const [k, v] of args[at] as FormData) f.append(`1_${k}`, v);
    f.append("0", json(args.map((v, i) => (i === at ? "$K1" : v))));
    body = f;
  }
  return ask(worker || "/", { method: "POST", as, body, headers: { "next-action": id, accept: "text/x-component", ...(typeof body === "string" && { "content-type": "text/plain;charset=UTF-8" }) } });
}

const ids = (c: CompanyKey): Id => (thing) => `${c}-${thing}`;
const [home, other] = [ids("home"), ids("other")];
const failures: string[] = [];
const report = (what: string) => { assert.deepEqual(failures.splice(0), [], what); };

/**
 * What each role opens (roles-and-users AC-2). Whether a place is open or shut is held to tests/fixtures/role-access.json: a difference there is someone
 * gaining or losing access, and is changed by hand, knowingly. With RECORD_ACCESS=<file> what they see is written down too, to compare two builds.
 */
const opened: Record<string, Partial<Record<Who, string>>> = {}, seenBy: Record<string, Partial<Record<Who, string>>> = {};
const shut = (r: Reply) => r.status === 404 || /NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK;404/.test(r.text);
// An action answers 404 itself; what its text says can be the page Next draws again around it, and which page that is differs from build to build.
const note = (place: string, w: Who, r: Reply, detail = true) => {
  (opened[place] ??= {})[w] = (detail ? shut(r) : r.status === 404) ? "shut" : r.status >= 300 && r.status < 400 ? `to ${r.location.replace(/^http:\/\/(localhost|127\.0\.0\.1):\d+/, "").split("?")[0].replace(/\/[0-9a-f]{8}-[0-9a-f-]{27}$/, "/new id")}` : "open";
  if (!detail) return;
  const day = (x: string) => x.replace(/\d{4}-\d\d(-\d\d)?/g, "D"), all = (x: RegExp) => [...new Set([...r.text.matchAll(x)].map((m) => day(m[1])))].sort();
  (seenBy[place] ??= {})[w] = json([r.status, all(/(HOMEMARK(?: [a-z]+\d*)?)/g), all(/href="(\/(?:console|my|me|api)[^"]*)"/g)]);
};

/* ---------------------------------- The tests, in order ---------------------------------- */

test("every page, route and action in the build is listed here", opts, () => {
  const built = (Object.values(JSON.parse(readFileSync(".next/app-path-routes-manifest.json", "utf8"))) as string[]).filter((r) => r !== "/_not-found");
  assert.deepEqual([...Object.keys(PAGES), ...Object.keys(ROUTES)].sort(), built.sort());
  const m = manifest();
  const listed = new Map(Object.entries(ACTIONS).flatMap(([file, as]) => as.map((a) => [actionId(file, a.name), `${file} ${a.name}`])));
  assert.deepEqual([...listed].filter(([id]) => !m.node[id]).map(([, n]) => n), [], "listed but not built");
  assert.deepEqual(Object.keys(m.node).filter((id) => !listed.has(id)).map((id) => Object.keys(m.node[id].workers)), [], "built but not listed: add it to ACTIONS");
  assert.deepEqual(Object.keys(m.edge), []);
});

/** The interview and the job on a plan, for the pages that only then show something. The job is paused, so nobody moves meanwhile. */
const plans = async (on: boolean) => {
  await d.query(`UPDATE "Drive" SET "movesPausedAt" = ${on ? "now()" : "NULL"} WHERE id LIKE '%-job-drive'`);
  await d.query(`UPDATE "DriveRound" SET moves = ${on ? "'PLAN'" : "NULL"} WHERE id LIKE '%-round2' OR id LIKE '%-job-round'`);
};

test("pages show nothing of the other company, to any role", opts, async () => {
  await plans(true);
  const was = await rowsOf("other");
  for (const p of Object.values(PAGES).flat()) {
    await Promise.all(EVERYONE.map(async (w) => {
      for (const url of new Set([p.url(other, other), p.url(other, home)])) {
        const r = await ask(url, { as: cookie.home[w] });
        if (r.status >= 500 || leaked(r)) failures.push(`${w} ${url} → ${r.status}${leaked(r) ? " LEAK" : ""}`);
      }
    }));
  }
  report("pages");
  assert.deepEqual(await rowsOf("other"), was);
});

test("the same pages work with our own ids", opts, async () => {
  for (const p of Object.values(PAGES).flat()) {
    const r = await ask(p.url(home, home), p.by ? { as: cookie.home[p.by] } : {});
    const seen = typeof p.see === "string" ? r.text.includes(p.see) : p.see.test(r.text);
    const broken = /E\{\\?"digest/.test(r.text); // a part that failed after the page had started still answers 200
    if (r.status !== 200 || !seen || broken) failures.push(`${p.by} ${p.url(home, home)} → ${r.status} ${r.location}${seen ? "" : ` without ${p.see}`}${broken ? ` with a broken part\n${log.slice(-800)}` : ""}`);
  }
  report("own pages");
});

test("every role opens what it opened before, and nothing else (roles-and-users AC-2)", opts, async () => {
  const old: string[] = []; // organisations-not-colleges AC-1: also words put together while it runs
  for (const [name, ps] of Object.entries(PAGES)) for (const [i, p] of ps.entries()) await Promise.all(EVERYONE.map(async (w) => {
    const r = await ask(p.url(home, home), { as: cookie.home[w] });
    note(`page ${name} ${i}`, w, r);
    const said = r.text.replace(/<(style|head|script)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "|").replaceAll(`${H} college`, "").replace(/[\w-]+@example\.test/g, "");
    if (name !== "/") old.push(...(said.match(/.{0,40}\bcolleges?\b.{0,40}/gi) ?? []).map((x) => `${name} ${i} for ${w}: ${x}`));
  }));
  await plans(false);
  assert.deepEqual(old, [], "a page says college");
  // Reading only: what changes something is asked with their ids, further down.
  for (const [name, rs] of Object.entries(ROUTES)) for (const [i, x] of rs.entries()) if ((x.method ?? "GET") === "GET") await Promise.all(EVERYONE.map(async (w) => note(`route ${name} ${i}`, w, await ask(x.url(home), { as: cookie.home[w] }))));
});

test("a message opens for its sender alone, the number is on no page, and the Agent page is for who answers for it (agent-chases AC-6, AC-10)", opts, async () => {
  const opens = async (w: Who, id: string) => (await ask(`/api/reminders/home-${id}/open`, { as: cookie.home[w] })).location;
  assert.match(await opens("interviewer", "message11"), /^https:\/\/wa\.me\/919000000011\?text=.*item%20to%20confirm/);
  assert.match(await opens("admin", "message12"), /^https:\/\/wa\.me\/\?text=.*item%20to%20confirm/, "theirs to send, but the number was given to the manager");
  for (const w of EVERYONE.filter((x) => x !== "interviewer")) assert.match(await opens(w, "message11"), /^\/(console|my)\/to-send\?said=gone$/, w);
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) assert.match(await opens(w, "message12"), /said=gone$/, w);
  for (const w of EVERYONE) for (const url of ["/console/to-send", "/my/to-send", "/console/agent"]) {
    const r = await ask(url, { as: cookie.home[w] });
    assert.doesNotMatch(r.text, /9190000000|wa\.me/, `${w} ${url}`);
    if (w !== "interviewer" && url !== "/console/agent") assert.doesNotMatch(r.text, /Open WhatsApp/, `${w} ${url}`);
    if (w !== "admin" && w !== "hr" && url === "/console/agent") assert.doesNotMatch(r.text, /What it chases|TAG-1/, w);
  }
});

test("a manager sees the dates of private leave, not the kind, the note or the document (time-and-exit AC-A8, BR-9)", opts, async () => {
  const seen = await ask("/my/approvals", { as: cookie.home.interviewer });
  assert.match(seen.text, /HOMEMARK person/);
  assert.doesNotMatch(seen.text, /HOMEMARK (leave (type|note)|note\.pdf)/);
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) {
    assert.equal((await ask("/api/leave-files/home-leave-file", { as: cookie.home[w] })).status, 404, w);
    assert.equal((await ask("/api/export/leave?what=leave&from=2026-01-01&to=2026-12-31", { as: cookie.home[w] })).status, 404, w);
    for (const url of ["/console/leave", "/console/leave/home-person", "/console/leave/setup", "/console/leave/opening"]) assert.doesNotMatch((await ask(url, { as: cookie.home[w] })).text, /HOMEMARK (person|leave\b|policy|balances)/, `${w} ${url}`);
  }
  for (const w of ["viewer", "college-admin", "student"] as const) for (const url of ["/my/leave", "/my/approvals", "/my/calendar"]) assert.doesNotMatch((await ask(url, { as: cookie.home[w] })).text, /HOMEMARK (person|next|boss|chosen)/, `${w} ${url}`);
  assert.doesNotMatch((await ask("/my/calendar?who=reports", { as: cookie.home.interviewer })).text, /HOMEMARK (leave\b|free)/);
});

test("days, places and months reach HR and managers only, and location is allowed on one page (time-and-exit release 14, AC-C5)", opts, async () => {
  const closed = ["/console/attendance?on=2026-06-02", "/console/attendance?tab=settle", "/console/attendance?tab=months&entity=home-entity&month=2026-05", "/console/attendance/home-person?month=2026-06", "/console/attendance/setup", "/console/attendance/files", "/console/attendance?tab=hours&on=2026-06-03", `/console/attendance/roster?team=home-boss&week=${inDays(8).slice(0, 10)}`];
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) {
    for (const url of closed) assert.doesNotMatch((await ask(url, { as: cookie.home[w] })).text, /HOMEMARK (person|shift|site|floor|marks|fix)/, `${w} ${url}`);
    assert.equal((await ask("/api/export/attendance?entity=home-entity&month=2026-05", { as: cookie.home[w] })).status, 404, w);
    if (w !== "interviewer") for (const url of ["/my/attendance/team?on=2026-06-02", "/my/attendance/team?id=home-person&month=2026-06", "/my/approvals"]) assert.doesNotMatch((await ask(url, { as: cookie.home[w] })).text, /HOMEMARK (person|fix)/, `${w} ${url}`);
    if (w !== "interviewer") assert.doesNotMatch((await ask(`/my/roster/team?team=home-boss&week=${inDays(8).slice(0, 10)}`, { as: cookie.home[w] })).text, /HOMEMARK (person|next|shift)/, `${w} the team roster`);
  }
  assert.doesNotMatch((await ask("/my/attendance/team?id=home-person&month=2026-06", { as: cookie.home.interviewer })).text, /HOMEMARK site/, "a manager isn't told where, when it was at a site");
  const allows = async (path: string) => (await fetch(base + path, { redirect: "manual", headers: { cookie: cookie.home.employee } })).headers.get("permissions-policy") ?? "";
  for (const path of ["/my/attendance", "/attendance-offline.html"]) assert.match(await allows(path), /geolocation=\(self\)/, path);
  for (const path of ["/", "/login", "/my", "/my/attendance/team", "/my/roster", "/my/leave", "/console", "/me", "/api/ping"]) assert.match(await allows(path), /geolocation=\(\)/, path);
});

test("the other company's people see their own pages and nothing of ours", opts, async () => {
  for (const [who, url, see] of [["admin", "/console/candidates", "student2"], ["admin", "/console/assessments", "test2"], ["hr", "/console/drives", "drive"], ["interviewer", "/console/interviews", "student"], ["student", "/me", "test2"]] as const) {
    const r = await ask(url, { as: cookie.other[who] });
    if (r.status !== 200 || !r.text.includes(`${MARK.other} ${see}`) || leaked(r, "home")) failures.push(`${who} ${url} → ${r.status}`);
  }
  report("their pages");
});

test("a job's rounds carry nothing of colleges, and the drives list leaves the job out (openings D5)", opts, async () => {
  const seen = async (u: string, as: Who) => { const r = await ask(u, { as: cookie.home[as] }); return { status: r.status, text: r.text.replace(/<nav[\s\S]*?<\/nav>/g, "").replace(/<script[\s\S]*?<\/script>/g, "") }; };
  assert.ok(!(await seen("/console/drives", "hr")).text.includes(`${H} job`));
  for (const u of ["/console/drives/home-job-drive", "/console/drives/home-job-drive?tab=leaderboard", "/console/drives/home-job-drive?tab=colleges", "/console/drives/home-job-drive/rounds/home-job-round", "/api/export/drive/home-job-drive"]) {
    const r = await seen(u, "hr");
    assert.equal(r.status, 200, u);
    const said = r.text.slice(Math.max(0, r.text.indexOf("<main"))).replace(/<(style|head|aside)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "|").replaceAll(`${H} student`, "");
    assert.deepEqual(said.match(/.{0,60}(college|branch|roll no|student).{0,40}/gi), null, u);
    assert.equal((await seen(u, "college-admin" as Who)).status, 404, `${u} for a College Admin`);
  }
});

test("routes, exports and downloads give and change nothing of the other company, for any role", opts, async () => {
  const was = await rowsOf("other");
  for (const [name, rs] of Object.entries(ROUTES)) for (const x of rs) {
    await Promise.all(EVERYONE.map(async (w) => {
      const r = await ask(x.url(other), { method: x.method, as: cookie.home[w], body: x.body?.(other, home(w)) });
      if (r.status >= 500 || leaked(r)) failures.push(`${w} ${name} → ${r.status}${leaked(r) ? " LEAK" : ""}`);
    }));
  }
  report("routes");
  assert.deepEqual(await rowsOf("other"), was);
  assert.deepEqual(await strays(), []);
});

test("actions give and change nothing of the other company, for any role", opts, async () => {
  const was = await rowsOf("other");
  let n = 0;
  for (const [file, as] of Object.entries(ACTIONS)) for (const a of as) {
    // Their thing on its own; their thing attached to ours; ours attached to theirs.
    const pairs = /\ba\b/.test(a.args.toString().split("=>")[0]) ? [[other, other], [home, other], [other, home]] : [[other, other]];
    await Promise.all(EVERYONE.flatMap((w) => pairs.map(async ([x, y]) => {
      const r = await call(file, a, { a: x, b: y, t: `try${++n}`, me: home(w) }, cookie.home[w]);
      if (leaked(r) || a.never?.test(r.text)) failures.push(`${w} ${a.name} LEAK`);
      if (x === pairs[0][0] && y === pairs[0][1]) note(`action ${file.replace("src/app/", "")} ${a.name} ${as.indexOf(a)}`, w, r, false);
    })));
    const now = await rowsOf("other");
    for (const t of Object.keys(now)) if (now[t] !== was[t]) failures.push(`${a.name} changed their ${t}`);
    const s = await strays();
    if (s.length) failures.push(`${a.name} left their id in our ${s}`);
  }
  report("actions");
});

test("who opens what is as written down (roles-and-users AC-2)", opts, () => {
  if (process.env.RECORD_ACCESS) writeFileSync(process.env.RECORD_ACCESS, JSON.stringify({ opened, seenBy }, null, 1));
  const file = "tests/fixtures/role-access.json";
  if (!existsSync(file)) return void assert.ok(process.env.RECORD_ACCESS, `${file} is missing`);
  const was = JSON.parse(readFileSync(file, "utf8")) as typeof opened; // whoever isn't named there finds it shut
  const places = [...new Set([...Object.keys(was), ...Object.keys(opened)])];
  assert.deepEqual(places.flatMap((x) => EVERYONE.map((w) => [w, was[x]?.[w] ?? "shut", opened[x]?.[w] ?? "gone"]).filter(([, a, b]) => a !== b).map(([w, a, b]) => `${w}, ${x}: was ${a}, is ${b}`)), []);
});

/**
 * What each module of a company-made role opens (roles-and-users AC-1): with no module, with each one alone at See and at Manage, with all of them, and with all
 * but no tick. Held to tests/fixtures/module-access.json; RECORD_MODULES=<file> writes what it is now. A new place isn't there, so it fails until someone says whose it is.
 */
test("a company-made role opens what its modules give and nothing else (roles-and-users AC-1)", opts, async () => {
  const every = (level: string) => Object.fromEntries(MODULE_KEYS.map((m) => [m, level])), ticks = Object.keys(TICKS);
  const roles: [string, Record<string, string>, string[]][] = [
    ["none", {}, ticks], ...MODULE_KEYS.flatMap((m) => ["SEE", "MANAGE"].map((l): [string, Record<string, string>, string[]] => [`${m} ${l}`, { [m]: l }, ticks])),
    ["all SEE", every("SEE"), ticks], ["all MANAGE", every("MANAGE"), ticks], ["no tick", every("MANAGE"), []],
  ];
  const as: Record<string, string> = {};
  for (const [i, [name, levels, t]] of roles.entries()) {
    const id = `home-made${i}`;
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('${id}', '${H} made', 'STAFF', 'x', '${id}@example.test', 'home')`);
    await d.query(`INSERT INTO "StaffRole"(id, name, levels, ticks, "companyId") VALUES ('${id}-role', 'made ${i}', '${json(levels)}', ARRAY[${t.map((x) => `'${x}'`).join(",")}]::text[], 'home')`);
    await d.query(`INSERT INTO "StaffAccess"("userId", "roleId", "allOrganisations", "allOpenings", "allMandates", "companyId") VALUES ('${id}', '${id}-role', true, true, true, 'home')`);
    await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt", "companyId") VALUES ('${id}', true, 'home-admin', now(), 'home')`);
    as[name] = `iqp_session=${await signSession({ id, role: "STAFF", name: `${H} made`, email: null, collegeId: null, companyId: "home" })}`;
  }
  const now: Record<string, string> = {};
  const look = async (place: string, get: (cookie: string, me: string) => Promise<Reply>) => {
    const r = Object.fromEntries(await Promise.all(roles.map(async ([name], i) => {
      const x = await get(as[name], `home-made${i}`);
      // An action that stops with an error has answered. The page drawn again after it is not its answer, so for an action only the status says shut.
      const acts = place.startsWith("action");
      if (!acts && (x.status >= 500 || /E\{\\?"digest\\?":\\?"\d/.test(x.text))) failures.push(`${name}, ${place}: broken, ${x.status}`);
      if (leaked(x)) failures.push(`${name}, ${place}: LEAK`);
      return [name, (acts ? x.status === 404 : shut(x)) ? "shut" : x.location || "open"];
    })));
    const gives = (x: string) => r[x] !== r.none, one = MODULE_KEYS.flatMap((m) => (gives(`${m} SEE`) ? [`${m} SEE`] : gives(`${m} MANAGE`) ? [`${m} MANAGE`] : []));
    now[place] = r.none === "open" ? "anyone" : [...(one.length ? one : gives("all MANAGE") ? ["together"] : ["none"]), ...(gives("all MANAGE") && !gives("no tick") ? ["with a tick"] : [])].join(", ");
  };
  let asked = 0;
  await plans(true);
  for (const [name, ps] of Object.entries(PAGES)) for (const [i, p] of ps.entries()) await look(`page ${name} ${i}`, (c) => ask(p.url(home, home), { as: c, headers: { "x-real-ip": `made-${++asked}` } })); // each from its own address, or a public page's limit of 60 a minute shuts it
  await plans(false);
  // What changes something is asked with their ids, so that it changes nothing: as an action it answers, as a route it is then a 404 either way.
  for (const [name, rs] of Object.entries(ROUTES)) for (const [i, x] of rs.entries()) if ((x.method ?? "GET") === "GET") await look(`route ${name} ${i}`, (c) => ask(x.url(home), { as: c }));
  let n = 0;
  for (const [file, list] of Object.entries(ACTIONS)) for (const a of list) {
    await look(`action ${file.replace("src/app/", "")} ${a.name} ${list.indexOf(a)}`, (c, me) => call(file, a, { a: other, b: other, t: `made${++n}`, me }, c));
  }
  if (process.env.RECORD_MODULES) return void writeFileSync(process.env.RECORD_MODULES, JSON.stringify({ now, failures: failures.splice(0) }, null, 1));
  report("company-made roles");
  assert.deepEqual(now, JSON.parse(readFileSync("tests/fixtures/module-access.json", "utf8")));
});

/** Signs in someone with a role made here. */
async function madeUser(id: string, levels: Record<string, string>, ticks: string[], organisations: string[] | null) {
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES ('${id}', '${H} made', 'STAFF', 'x', '${id}@example.test', 'home')`);
  await d.query(`INSERT INTO "StaffRole"(id, name, levels, ticks, "companyId") VALUES ('${id}-role', '${id}', '${json(levels)}', '{${ticks.join(",")}}', 'home')`);
  await d.query(`INSERT INTO "StaffAccess"("userId", "roleId", "allOrganisations", "organisationIds", "allOpenings", "allMandates", "companyId") VALUES ('${id}', '${id}-role', ${!organisations}, '{${(organisations ?? []).join(",")}}', ${!organisations}, ${!organisations}, 'home')`);
  if (!organisations) await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt", "companyId") VALUES ('${id}', true, 'home-admin', now(), 'home')`);
  return `iqp_session=${await signSession({ id, role: "STAFF", name: "x", email: null, collegeId: null, companyId: "home" })}`;
}
const MANAGES = Object.fromEntries(MODULE_KEYS.map((m) => [m, "MANAGE"]));

test("a recruiter of one organisation reads nobody of another, and loses a module at the next click (roles-and-users AC-3, AC-4)", opts, async () => {
  await d.query(`INSERT INTO "College"(id, name, code, "companyId") VALUES ('home-far', 'Far organisation', 'FAR', 'home')`);
  await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId", "collegeId", "companyId") VALUES ('home-far-student', 'Farah Far', 'CANDIDATE', 'x', 'FAR-1', 'home-far', 'home')`);
  const as = await madeUser("home-one", MANAGES, Object.keys(TICKS), ["home-far"]), get = (url: string) => ask(url, { as });
  assert.match((await get("/console/candidates")).text, /Farah Far/);
  assert.match((await get("/console/candidates?q=Farah")).text, /Farah Far/);
  assert.ok(!shut(await get("/console/candidates/home-far-student")));
  const theirs = /HOMEMARK (student|comment|applicant|college)/;
  for (const url of ["/console/candidates", "/console/candidates?q=HOMEMARK", "/console/candidates?college=home-college", "/console/results", "/console/assessments", "/console/monitor", "/console/violations", "/console/analytics", "/console/drives", "/console/openings", "/console/interviews", "/console"])
    if (theirs.test((await get(url)).text)) failures.push(`${url} shows someone of another organisation`);
  for (const url of ["/console/candidates/home-student", "/console/attempts/home-attempt", "/console/openings/home-opening", "/api/resume/home-student", "/api/export/applicants/home-opening"]) if (!shut(await get(url))) failures.push(`${url} opens`);
  for (const url of ["/api/export/assessment/home-test", "/api/export/drive/home-drive", "/console/assessments/home-test", "/console/drives/home-drive"]) if (theirs.test((await get(url)).text)) failures.push(`${url} holds someone of another organisation`);
  const was = await rowsOf("home"), reset = await call(`${C}actions.ts`, { name: "resetPassword", args: () => ["home-student"] }, { a: home, b: home, t: "", me: "" }, as);
  assert.doesNotMatch(reset.text, /"ok":true/);
  assert.equal((await rowsOf("home")).User, was.User);
  report("one organisation");

  await d.query(`UPDATE "StaffRole" SET levels = levels - 'CANDIDATES' WHERE id = 'home-one-role'`);
  assert.ok(shut(await get("/console/candidates")));
  assert.equal((await call(`${C}actions.ts`, { name: "resetPassword", args: () => ["home-far-student"] }, { a: home, b: home, t: "", me: "" }, as)).status, 404);
  assert.doesNotMatch((await get("/console")).text, /href="\/console\/candidates"/);
});

test("a resignation is for HR or a Company Admin to decide, whatever a role opens (roles-and-users D2)", opts, async () => {
  const as = await madeUser("home-exits", MANAGES, Object.keys(TICKS), null);
  await d.query(`UPDATE "Exit" SET kind = 'RESIGNED', state = 'ASKED', "confirmedAt" = NULL, "confirmedById" = NULL WHERE id = 'home-exit-boss'`);
  const was = (await rowsOf("home")).Exit;
  for (const [name, more] of [["changeExitKind", { kind: "RETIRED", reason: "Other" }], ["confirmLastDay", { version: 0, lastDay: inDays(30).slice(0, 10) }], ["cancelLeaving", { reason: "Other" }]] as const)
    assert.match((await call(`${C}exit-actions.ts`, { name, args: () => form({ id: "home-exit-boss", ...more }), page: "/console/exits" }, { a: home, b: home, t: "", me: "" }, as)).text, /for HR or a Company Admin to decide/, name);
  assert.equal((await rowsOf("home")).Exit, was);
});

test("where a role only looks, nothing on the page changes anything, and every link opens", opts, async () => {
  const roles = MODULE_KEYS.map((m): [string, Record<string, string>] => [m, { [m]: "SEE", ...(MODULES[m].needs && { [MODULES[m].needs]: "SEE" }) }]);
  for (const [name, levels] of roles) for (const ticks of [[], Object.keys(TICKS)]) {
    const as = await madeUser(`home-looks-${name}-${ticks.length}`, levels, ticks, null), links = new Map<string, string>();
    const urls = ["/console", ...Object.entries(PAGES).filter(([p]) => p.startsWith("/console/")).flatMap(([, ps]) => ps.map((p) => p.url(home, home)))];
    await Promise.all(urls.map(async (url) => {
      const r = await ask(url, { as });
      if (r.status !== 200 || shut(r)) return;
      if (/\$ACTION_/.test(r.text)) failures.push(`${name}, ${ticks.length} ticks: ${url} has a form that changes something`);
      for (const [, to] of r.text.matchAll(/<a [^>]*href="(\/(?:console|api)[^"]*)"/g)) links.set(to.replaceAll("&amp;", "&"), url);
    }));
    await Promise.all([...links].map(async ([to, from]) => { if (shut(await ask(to, { as }))) failures.push(`${name}, ${ticks.length} ticks: ${from} links to ${to}, which is shut`); }));
  }
  report("See only");
});

test("clearing old proctoring data cleared ours and not theirs", opts, async () => {
  assert.deepEqual(await d.query(`SELECT id FROM "ProctorEvent" WHERE id LIKE '%old-event'`), [{ id: "other-old-event" }]);
});

test("the same routes work with our own ids", opts, async () => {
  await d.query(`DELETE FROM "RateLimit"`);
  await d.query(`UPDATE "User" SET "mustChangePassword" = true WHERE id = 'home-student3'`); // an unused password, so it may be downloaded
  for (const [name, rs] of Object.entries(ROUTES)) for (const x of rs) {
    const r = await ask(x.url(home), { method: x.method, as: x.by ? cookie.home[x.by] : undefined, body: x.body?.(home, home(x.by ?? "admin")) });
    const seen = !x.see || (typeof x.see === "string" ? r.text.includes(x.see) : x.see.test(r.text));
    if (r.status !== x.status || !seen) failures.push(`${name} → ${r.status} ${r.text.slice(0, 200)}`);
  }
  report("own routes");
});

test("a suspended company's people are signed out at once (AC-A6)", opts, async () => {
  await d.query(`UPDATE "Company" SET status = 'SUSPENDED' WHERE id = 'other'`);
  const page = await ask("/console/candidates", { as: cookie.other.admin });
  const file = await ask("/api/export/assessment/other-test", { as: cookie.other.admin });
  await d.query(`UPDATE "Company" SET status = 'ACTIVE' WHERE id = 'other'`);
  assert.ok(!leaked(page) && !leaked(file));
  assert.equal(file.status, 404);
  assert.equal((await ask("/api/export/assessment/other-test", { as: cookie.other.admin })).status, 200, "and back once active");
});

test("employee pages exist for Company Admin and allowed HR only, and access ends with the HR role", opts, async () => {
  const pages = ["/console/chart?open=all", "/console/chart/people/home-person", "/console/chart/departments/home-department", "/console/chart/gaps", "/console/employees", "/console/employees/home-person", "/console/employees/new", "/console/structure", "/console/employees/import", "/console/employees/sign-ins", "/console/groups", "/console/attendance", "/console/attendance/home-person", "/console/attendance/setup", "/console/attendance/files", "/console/exits", "/console/exits/home-exit", "/console/exits/setup", "/console/offers", "/console/offers/home-offer", "/console/offers/new?candidate=home-student5", "/console/joining", "/console/joining/setup", "/console/policies", "/console/policies/new", "/console/policies/home-company-policy", "/console/letters", "/console/letters?tab=several", "/console/assets", "/console/assets/home-asset", "/console/assets/import", "/console/desks", "/console/letters?tab=check&number=2026-00001", "/console/probation", "/console/waiting/leave", "/console/waiting/unanswered", "/console/figures/headcount", "/console/figures/hired"];
  const reply = async (w: Who) => Promise.all(pages.map((u) => ask(u, { as: cookie.home[w] })));
  const closed = async (w: Who, status = false) => { for (const r of await reply(w)) if (r.status === 200 && /HOMEMARK (person|team|entity|import|fresh|group|title|ask|company policy|bank|proof|desk|laptop|assets)/.test(r.text)) failures.push(`${w} saw an employee page`);
    // Nothing says that there is an offer, and its letter doesn't open (BR-10). HR who only run tests see its status, and no way in (D6).
    for (const u of ["/console/candidates/home-student2", "/console/drives/home-drive?tab=leaderboard", "/console"]) if ((status ? /console\/offers|HOMEMARK (title|hired)/ : /console\/offers|with an offer|>Offers</).test((await ask(u, { as: cookie.home[w] })).text)) failures.push(`${w} ${u} mentions offers`);
    for (const f of ["home-letter", "home-signed", "home-doc6"]) if ((await ask(`/api/offer-files/${f}`, { as: cookie.home[w] })).status !== 404) failures.push(`${w} opened ${f}`);
  };
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) await closed(w);
  assert.ok((await reply("hr")).every((r) => r.status === 200));
  const role = (to: string) => call(`${C}role-actions.ts`, { name: "saveStaffUser", args: () => form({ id: "home-hr", name: `${H} hr`, email: "home-hr@example.test", role: to }) }, { a: home, b: home, t: "", me: "" }, cookie.home.admin);
  assert.match((await role("VIEWER")).text, /"ok":true/);
  await closed("hr");
  assert.match((await role("HR")).text, /"ok":true/);
  await closed("hr", true);
  assert.match((await ask("/console/drives/home-drive?tab=leaderboard", { as: cookie.home.hr })).text, /with an offer/);
  assert.match((await ask("/console/candidates/home-student2", { as: cookie.home.hr })).text, />Offers</);
  const menu = await ask("/console", { as: cookie.home.hr });
  assert.ok(menu.status === 200 && !menu.text.includes('href="/console/employees"'));
  // HR for some places can work there, but moving in and the full export are for those who may see everyone.
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "locationIds", "grantedById", "updatedAt", "companyId") VALUES ('home-hr', false, '{home-location}', 'home-admin', now(), 'home')`);
  const [list, ...set] = await Promise.all(["/console/leave?tab=balances", "/console/leave/setup", "/console/leave/opening"].map((u) => ask(u, { as: cookie.home.hr })));
  assert.match(list.text, /HOMEMARK person/);
  assert.doesNotMatch(list.text, /leave\/(setup|opening)/, "one policy for the company is set by those who see everyone (time-and-exit BR-2)");
  for (const x of set) assert.doesNotMatch(x.text, /HOMEMARK (policy|balances)|Upload a file|Add an empty policy/);
  const marks = await Promise.all(["/console/attendance?on=2026-06-02", "/console/attendance/setup", "/console/attendance/files"].map((u) => ask(u, { as: cookie.home.hr })));
  assert.match(marks[0].text, /HOMEMARK person/);
  assert.doesNotMatch(marks[0].text, /attendance\/(setup|files)/, "nor who marks, nor a device's file");
  for (const x of marks.slice(1)) assert.doesNotMatch(x.text, /HOMEMARK (floor|marks)|Add a rule|Upload a file/);
  for (const u of ["/console/assets", "/console/assets/home-asset", "/console/assets/import", "/console/desks"]) assert.doesNotMatch((await ask(u, { as: cookie.home.hr })).text, /HOMEMARK (desk|laptop|assets)|HOMEMARK-LAP|console\/(assets|desks)"/, "desks are set up by those who see everyone (run-the-day BR-2)");
  assert.match((await ask("/console/employees/home-person", { as: cookie.home.hr })).text, /HOMEMARK-LAP-1/, "what their people hold is theirs to see");
  const texts = await Promise.all(["/console/policies", "/console/policies/home-company-policy", "/console/policies/new", "/console/policies/home-company-policy3"].map((u) => ask(u, { as: cookie.home.hr })));
  assert.match(texts[0].text, /HOMEMARK company policy/);
  assert.match(texts[1].text, /HOMEMARK policy text|Who has accepted/);
  for (const x of texts) assert.doesNotMatch(x.text, /HOMEMARK hidden|policies\/new"|New version|Save draft|Retire this policy/, "a policy is written by those who see everyone (run-the-day BR-2)");
  assert.equal((await ask("/api/policy-files", { method: "POST", as: cookie.home.hr, body: parts({ what: "draft", name: "Mine", from: "text", body: "x", startsOn: inDays(3).slice(0, 10) }) })).status, 400);
  const group = () => d.query(`SELECT name, rules FROM "PeopleGroup" WHERE id = 'home-group'`), before = await group();
  assert.match((await act("employee-actions.ts", "savePeopleGroup", form({ id: "home-group", name: "Mine now", LOCATION: ["home-location"] }), "hr")).text, /Leave, attendance or a policy goes by this group/);
  assert.deepEqual(await group(), before, "changing the group would change other people's leave");
  const parent = () => d.query(`SELECT "parentId" FROM "OrgItem" WHERE id = 'home-team'`), under = await parent();
  await d.query(`UPDATE "PeopleGroup" SET rules = '{"DEPARTMENT":["home-team"]}' WHERE id = 'home-group'`);
  const tree = (parentId: string) => act("employee-actions.ts", "saveStructureItem", form({ id: "home-team", kind: "DEPARTMENT", name: "HOMEMARK team", parentId }), "hr");
  assert.match((await tree(under[0].parentId ? "" : "home-department")).text, /a policy goes by departments/);
  assert.deepEqual(await parent(), under, "nor can moving a department");
  await d.query(`UPDATE "PeopleGroup" SET rules = $r$${JSON.stringify(before[0].rules)}$r$ WHERE id = 'home-group'`);
  const some = await Promise.all(["/console/employees", "/console/employees/import", "/api/export/employees"].map((u) => ask(u, { as: cookie.home.hr })));
  assert.match(some[0].text, /HOMEMARK person/);
  assert.doesNotMatch(some[0].text, /employees\/import|export\/employees/);
  assert.doesNotMatch(some[1].text, /Upload a file|HOMEMARK import/);
  assert.equal(some[2].status, 404);
  await d.query(`DELETE FROM "EmployeeAccess" WHERE "userId" = 'home-hr'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt", "companyId") VALUES ('home-hr', true, 'home-admin', now(), 'home')`);
  assert.ok((await ask("/console", { as: cookie.home.hr })).text.includes('href="/console/employees"'));
  // The full export is Company Admin's (FR-B24), also when HR may see everyone.
  assert.equal((await ask("/api/export/employees", { as: cookie.home.hr })).status, 404);
  const all = (await ask("/console/employees", { as: cookie.home.hr })).text;
  assert.ok(all.includes("employees/import") && !all.includes("export/employees"));
  report("employee pages");
});

const act = (file: string, name: string, args: unknown[], w: Who, page?: string) => call(`${C}${file}`, { name, args: () => args, page }, { a: home, b: home, t: "", me: "" }, cookie.home[w]);

test("employees and managers see only what is theirs to see (AC-B7, FR-B9 to B12)", opts, async () => {
  const [mine, directory, team] = await Promise.all([ask("/my", { as: cookie.home.employee }), ask("/my/directory", { as: cookie.home.employee }), ask("/my/team", { as: cookie.home.interviewer })]);
  for (const [where, r] of Object.entries({ mine, directory, team })) assert.doesNotMatch(r.text, /home address|why moved|scorecard(?!s times)|HOMEMARK (test|student|comment)/, where);
  assert.match(directory.text, /home-person@example\.test/);
  assert.doesNotMatch(directory.text, /home-00[123]|2021/, "what hr-home D8 lists about each person, and no more");
  assert.doesNotMatch(mine.text, /href="\/my\/team"/, "nobody reports to them");
  assert.match(team.text, /href="\/my\/team"/);
  for (const w of ["viewer", "college-admin", "student"] as const) for (const url of ["/my", "/my/team", "/my/directory", "/my/refer", "/my/chart?open=all", "/my/chart/people/home-person", "/my/chart/departments/home-department", "/api/photos/home-person", "/api/export/chart"]) assert.doesNotMatch((await ask(url, { as: cookie.home[w] })).text, /HOMEMARK (person|next|boss|job)/, `${w} ${url}`);
  // Nobody opens another's private details but HR, and nobody at all without a record of their own.
  for (const w of ["employee", "interviewer", "viewer", "student"] as const) assert.doesNotMatch((await act("employee-actions.ts", "showPrivate", ["home-person"], w, w === "employee" ? "/my" : undefined)).text, /home address/, w);
  const landed = await ask("/console", { as: cookie.home.employee });
  assert.doesNotMatch(landed.text, /HOMEMARK (test|student|flag|college)/);
});

test("a recruiter sees their own mandates and nothing else, never a rating, an amount or another's mandate, and is out when the role is taken away (field-hiring AC-1, AC-6)", opts, async () => {
  const get = (url: string) => ask(url, { as: cookie.home.recruiter }), at = "/console/mandates";
  const pages = await Promise.all([at, `${at}/home-mandate`, `${at}/home-mandate/home-field-in`, `${at}/exceptions`, `${at}/figures`, `${at}/backed-out`, `${at}/home-mandate/home-field-came`, `${at}/home-mandate/home-field-gone`].map(get));
  for (const r of pages) { assert.equal(r.status, 200); assert.equal(r.text.match(/.{60}(18500|18700|second lender|left early|Last salary<|Replace them|Record first visit|console\/o(penings|ffers)).{60}/)?.[0], undefined); }
  assert.match(pages[1].text, /HOMEMARK field-in/);
  const nobodys = (await get(`${at}/home-mandate2`)).text; // the loading state goes first, so the status is 200
  assert.match(nobodys, /NEXT_NOT_FOUND/, "given to nobody");
  assert.doesNotMatch(nobodys, /second lender/);
  for (const [url, page] of Object.entries(PAGES).filter(([p]) => p.startsWith("/console") && (!p.startsWith(at) || /new$|setup|import/.test(p)) && ![`${at}/[id]/new`, "/console/to-send", "/console/inbox"].includes(p))) for (const p of page) {
    const r = await get(p.url(home, home));
    if (r.status === 200 && !/NEXT_REDIRECT|NEXT_NOT_FOUND/.test(r.text)) failures.push(`${url} opened`);
  }
  report("what a recruiter must not open");
  assert.doesNotMatch((await act("mandate-actions.ts", "showSalary", ["home-mandate", "home-field-in"], "recruiter")).text, /18500/);
  assert.doesNotMatch((await get(`${at}/figures?list=late`)).text, /second lender/);
  // They see which papers are there, and open none (FR-B3).
  assert.match(pages[6].text, /Highest education/);
  assert.doesNotMatch(pages[6].text, /api\/papers\/home|Accept<|Show PAN|Audit pack/);
  assert.doesNotMatch((await act("mandate-actions.ts", "showNumbers", ["home-field-came"], "recruiter")).text, /ABCPE1234F|7391/);
  await act("mandate-actions.ts", "acceptPaper", ["home-paper-marksheet"], "recruiter");
  assert.equal((await d.query(`SELECT state FROM "Paper" WHERE id = 'home-paper-marksheet'`))[0].state, "WAITING");
  assert.doesNotMatch((await act("offer-actions.ts", "showPay", ["home-field-came-offer", "home-field-came-version"], "recruiter")).text, /18700/);
  const replaced = `SELECT count(*)::int AS n FROM "Replacement" WHERE "companyId" = 'home'`, [was] = await d.query(replaced);
  await act("mandate-actions.ts", "replacePerson", ["home-field-gone"], "recruiter");
  assert.deepEqual((await d.query(replaced))[0], was, "a recruiter doesn't open a place again");
  await d.query(`UPDATE "User" SET role = 'EMPLOYEE' WHERE id = 'home-recruiter'`);
  const out = await Promise.all([get(at), get(`${at}/home-mandate/home-field-in`), act("mandate-actions.ts", "passPerson", ["home-mandate", "home-field-in"], "recruiter")]);
  await d.query(`UPDATE "User" SET role = 'RECRUITER' WHERE id = 'home-recruiter'`);
  for (const r of out) assert.doesNotMatch(r.text, /HOMEMARK (field|lender)/);
  assert.equal((await d.query(`SELECT 1 FROM "RoundDecision" WHERE "userId" = 'home-field-user'`)).length, 0);
});

test("a resignation, and what is said about someone's probation, reach their managers and HR and nobody else (time-and-exit AC-B5, BR-8)", opts, async () => {
  const said = /HOMEMARK (exit|exit2|exit3|view|exit-boss) note|HOMEMARK (leaving|draft)-letter/;
  const menus = ["/console/exits", "/console/exits/home-exit", "/console/exits/home-exit2", "/console/exits/setup", "/console/exits?tab=numbers&list=end", "/console/employees/home-person"];
  const everyones = ["/console", "/console/employees?q=home-person", "/console/candidates/home-student", "/my", "/my/team", "/my/team?q=person", "/my/directory?q=home-person", "/my/calendar?who=reports", "/my/tasks", "/my/leaving", "/my/approvals", "/me"];
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) {
    for (const url of [...menus, ...everyones]) {
      const { text } = await ask(url, { as: cookie.home[w] });
      const own = w === "interviewer" && (url === "/my/approvals" || url === "/my/leaving"); // the boss: their team's, and their own
      if (!own && said.test(text)) failures.push(`${w} ${url} ${text.match(said)?.[0]}`);
      if (/href="\/console\/exits/.test(text)) failures.push(`${w} ${url} has a way to Exits`);
    }
    for (const f of ["employee-files/home-leaving-letter", "employee-files/home-draft-letter", "employee-files/home-employee-file", "export/exits?from=2026-01-01&to=2026-12-31", ...(w === "employee" ? [] : ["employee-files/home-own-letter"])])
      if ((await ask(`/api/${f}`, { as: cookie.home[w] })).status !== 404) failures.push(`${w} opened ${f}`);
  }
  const team = await ask("/my/approvals", { as: cookie.home.interviewer });
  assert.match(team.text, /HOMEMARK exit note/);
  assert.doesNotMatch(team.text, /exit-boss note|view note/, "not their own, and what was already sent isn't asked again");
  assert.doesNotMatch((await ask("/my/tasks", { as: cookie.home.interviewer })).text, /Moving away|Resigned/, "whoever helps isn't told why");
  report("who sees a resignation");
});

test("who accepted what, drafts of policies and letters on request reach HR and the person, and a manager sees only their team's policies (run-the-day AC-A3, BR-2)", opts, async () => {
  await d.query(`INSERT INTO "LetterRequest"(id, "employeeId", "templateId", "forWhom", "companyId") VALUES ('home-letter-late', 'home-fresh', 'home-general-template', 'HOMEMARK late bank', 'home')`);
  const mine = ["/my", "/my/team", "/my/documents", "/my/documents?q=hidden", "/my/documents/home-company-policy", "/my/documents/home-company-policy3", "/my/approvals"];
  const closed = ["/console", "/console/policies", "/console/policies/home-company-policy", "/console/policies/new", "/console/letters", "/console/letters?tab=release", "/console/letters?tab=check&number=2026-00001"];
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) {
    for (const url of [...mine, ...closed]) {
      const { text } = await ask(url, { as: cookie.home[w] });
      const said = text.match(/HOMEMARK (hidden|late bank|proof\.pdf|general-draft)|href="\/console\/(policies|letters)/);
      if (said) failures.push(`${w} ${url} ${said[0]}`);
      if (w !== "employee" && w !== "interviewer" && /HOMEMARK (company policy|policy text|handbook)/.test(text)) failures.push(`${w} ${url} shows a policy to someone without a record`);
      if (w === "employee" && /HOMEMARK (person|trial)/.test(text)) failures.push(`employee ${url} shows someone else`);
    }
    for (const f of ["policy-files/home-policy-version3", "policy-files/home-acceptance2", "employee-files/home-general-draft", "employee-files/home-general-letter", "export/policies"])
      if ((await ask(`/api/${f}`, { as: cookie.home[w] })).status !== 404) failures.push(`${w} opened ${f}`);
  }
  report("policies and letters");
});

test("a desk sees its own items and a few work facts, and nobody else sees either (run-the-day AC-B1, BR-1, BR-2)", opts, async () => {
  const desk = ["/my/desk", "/my/desk/items/home-asset", "/console/assets/home-asset"];
  for (const w of EVERYONE.filter((x) => !["admin", "hr", "interviewer"].includes(x))) {
    for (const url of desk) if (/HOMEMARK(-LAP|-SN| person)/.test((await ask(url, { as: cookie.home[w] })).text)) failures.push(`${w} ${url}`);
    for (const f of ["assets", "assets?mine=1"]) if ((await ask(`/api/export/${f}`, { as: cookie.home[w] })).status !== 404) failures.push(`${w} downloaded ${f}`);
    if (/My desk|console\/(assets|desks)/.test((await ask("/my", { as: cookie.home[w] })).text)) failures.push(`${w} has the menu`);
  }
  const member = cookie.home.interviewer, item = await ask("/my/desk/items/home-asset", { as: member });
  assert.match(item.text, /HOMEMARK person/);
  for (const url of ["/my/desk", "/my/desk?q=person", "/my/desk/items/home-asset"]) assert.doesNotMatch((await ask(url, { as: member })).text, /home address|exit note|HOMEMARK (grade|leave|team)/, url);
  assert.equal((await ask("/api/export/assets", { as: member })).status, 200, "their own desk's");
  assert.doesNotMatch((await ask("/console/assets", { as: member })).text, /HOMEMARK-LAP/, "the console is for whoever looks after everyone");
  const act = async (name: string, args: unknown[], w: Who) => (await call("src/app/my/desk-actions.ts", { name, args: () => args, page: "/my/desk" }, { a: home, b: home, t: "", me: "" }, cookie.home[w])).text;
  const was = (await rowsOf("home")).AssetEntry;
  for (const w of ["employee", "student", "viewer", "college-admin"] as const) await act("moveItem", form({ id: "home-asset", seq: 3, step: "RETURNED", condition: "GOOD", on: inDays(0).slice(0, 10) }), w);
  assert.equal((await rowsOf("home")).AssetEntry, was, "only the desk moves an item");
  const guess = (person: string) => act("moveItem", form({ id: "home-asset4", seq: 1, step: "GIVEN", person, on: inDays(0).slice(0, 10) }), "employee");
  for (const text of [await guess("001"), await guess("no such number")]) assert.match(text, /That item was not found/, "nor learns whose number it is");
  report("desks");
});

test("a private question is nowhere but with who answers it, and a desk's notes never reach who asked (run-the-day AC-C1, AC-C3, AC-C4)", opts, async () => {
  const id: Id = (x) => `home-${x}`, pages = [...new Set([...Object.values(PAGES).flat().map((p) => p.url(id, id)), "/my/desk/questions/home-help", "/console/desks/questions/home-help", "/my/help/home-help"])];
  const gets = [...Object.values(ROUTES).flat().filter((r) => !r.method && r.status === 200).map((r) => r.url(id)), "/api/question-files/home-help-file"];
  const secret = /HOMEMARK secret/, note = /HOMEMARK desk only/;
  for (const w of EVERYONE) {
    const urls = [...pages, ...gets];
    for (let i = 0; i < urls.length; i += 8) await Promise.all(urls.slice(i, i + 8).map(async (url) => {
      const { text } = await ask(url, { as: cookie.home[w] });
      if (secret.test(text) && !(w === "interviewer" && /help/.test(url))) failures.push(`${w} ${url} shows a private question`);
      if (note.test(text) && !["interviewer", "admin", "hr"].includes(w)) failures.push(`${w} ${url} shows a note`);
    }));
  }
  assert.match((await ask("/my/desk/questions/home-help", { as: cookie.home.interviewer })).text, secret);
  assert.match((await ask("/console/desks/questions", { as: cookie.home.hr })).text, /HOMEMARK desk(<!-- -->)?: (<!-- -->)?1/, "only how many wait");
  for (const w of ["student", "viewer", "college-admin", "employee"] as const) for (const f of ["help-file", "help-file3"]) if ((await ask(`/api/question-files/home-${f}`, { as: cookie.home[w] })).status !== 404) failures.push(`${w} opened ${f}`);
  for (const w of EVERYONE.filter((x) => x !== "admin" && x !== "hr")) if ((await ask("/api/export/questions", { as: cookie.home[w] })).status !== 404) failures.push(`${w} downloaded the questions`);
  // Nor in the log, whose every line stays: neither its words nor who asked.
  const logged = await d.query<{ x: string }>(`SELECT meta::text AS x FROM "AuditLog" WHERE action LIKE 'question.%'`);
  assert.ok(logged.length > 3);
  assert.ok(logged.every(({ x }) => !/HOMEMARK|Payslip|Where is it|on its way/.test(x)));
  assert.equal((await d.query(`SELECT id FROM "AuditLog" WHERE action LIKE 'question.%' AND "entityId" = 'home-help' AND meta::text LIKE '%home-person%'`)).length, 0);
  report("questions");
});

test("closing a leaver's sign-in ends the session they have at its next click (time-and-exit FR-B10, AC-B3)", opts, async () => {
  const theirs = `iqp_session=${await signSession({ id: "home-leaver-user", role: "EMPLOYEE", name: "x", email: null, collegeId: null, companyId: "home" })}`;
  assert.match((await ask("/my/leaving", { as: theirs })).text, /Your last day is/);
  assert.equal((await ask("/api/employee-files/home-leaving-letter", { as: theirs })).status, 404, "a letter HR hasn't released");
  assert.match((await act("exit-actions.ts", "closeSignIn", form({ id: "home-exit2" }), "hr")).text, /Closed/);
  assert.doesNotMatch((await ask("/my/leaving", { as: theirs })).text, /HOMEMARK|last day/i);
  await d.query(`UPDATE "User" SET active = true WHERE id = 'home-leaver-user'`);
  assert.match((await ask("/my", { as: theirs })).text, /HOMEMARK leaver/);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = current_date - 2 WHERE id = 'home-leaver-period'`);
  assert.doesNotMatch((await ask("/my", { as: theirs })).text, /HOMEMARK leaver/, "nor after the last day");
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = current_date + 20 WHERE id = 'home-leaver-period'`);
});

test("while an offer is live its candidate stays selected, can't be deleted, and HR without employee access can't reset them (BR-5, BR-6)", opts, async () => {
  await d.query(`UPDATE "Offer" SET "driveId" = 'home-drive' WHERE id = 'home-offer3'`);
  await d.query(`DELETE FROM "EmployeeAccess" WHERE "userId" = 'home-hr'`);
  const was = await rowsOf("home", ["AuditLog", "RateLimit"]);
  assert.match((await act("drive-actions.ts", "decideRound", [{ roundId: "home-round2", userIds: ["home-student"], decision: "FAIL" }], "admin")).text, /1 have an offer/);
  assert.match((await act("drive-actions.ts", "addRound", form({ driveId: "home-drive", kind: "TEST", assessmentId: "home-test4", title: "One more" }), "admin")).text, /can't get another round/);
  assert.match((await act("actions.ts", "deleteCandidate", form({ id: "home-student4", confirm: "HOME-STUDENT4" }), "admin")).text, /They have an offer/);
  await act("actions.ts", "deleteCandidates", [{ userIds: ["home-student4"], confirm: "DELETE 1" }], "admin");
  for (const id of ["home-student", "home-student4"]) {
    await act("actions.ts", "resetPassword", [id], "hr");
    await act("actions.ts", "toggleUser", [id], "hr");
    await act("actions.ts", "resetForDownload", [{ userIds: [id] }], "hr");
  }
  assert.deepEqual(await rowsOf("home", ["AuditLog", "RateLimit"]), was);
  await d.query(`UPDATE "Offer" SET "driveId" = NULL WHERE id = 'home-offer3'`);
  await d.query(`INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt", "companyId") VALUES ('home-hr', true, 'home-admin', now(), 'home')`);
});

test("what the plan decided can be confirmed by HR also once the next round has begun; anything else there stays locked (hiring-plan FR-A5)", opts, async () => {
  const at = `"roundId" = 'home-round' AND "userId" = 'home-student'`, by = async () => (await d.query<{ by: string; d: string }>(`SELECT "decidedById" AS by, decision AS d FROM "RoundDecision" WHERE ${at}`))[0];
  const was = await by();
  await d.query(`INSERT INTO "RoundDecision"("roundId", "userId", decision, "decidedById", "companyId") VALUES ('home-round2', 'home-student', 'FAIL', 'home-admin', 'home') ON CONFLICT DO NOTHING`);
  const press = (decision: string) => act("drive-actions.ts", "decideRound", [{ roundId: "home-round", userIds: ["home-student"], decision }], "admin");
  await d.query(`UPDATE "RoundDecision" SET decision = 'SHORTLISTED', "decidedById" = 'home-hr' WHERE ${at}`);
  assert.match((await press("SHORTLISTED")).text, /1 already moved on/, "a person's decision");
  await d.query(`UPDATE "RoundDecision" SET "decidedById" = 'plan' WHERE ${at}`);
  assert.match((await press("NOT_SHORTLISTED")).text, /1 already moved on/, "another decision");
  assert.equal((await by()).by, "plan");
  assert.match((await press("SHORTLISTED")).text, /Updated 1/);
  assert.equal((await by()).by, "home-admin");
  await d.query(`UPDATE "RoundDecision" SET decision = '${was.d}', "decidedById" = '${was.by}' WHERE ${at}`);
});

test("deleting a candidate takes their applications and resumes along", opts, async () => {
  for (const [id, action, args] of [["gone1", "deleteCandidate", form({ id: "gone1", confirm: "GONE1" })], ["gone2", "deleteCandidates", [{ userIds: ["gone2"], confirm: "DELETE 1" }]]] as const) {
    await d.query(`INSERT INTO "User"(id, name, role, "passwordHash", "loginId", "companyId") VALUES ('${id}', 'Gone', 'CANDIDATE', 'x', '${id.toUpperCase()}', 'home')`);
    await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "movedAt", "movedById", "userId", "accountMade", "companyId") SELECT 'app-${id}', id, 'Gone', '${id}@example.test', 'x', 'x', now(), now(), 'home-admin', '${id}', true, 'home' FROM "Opening" WHERE "companyId" = 'home' LIMIT 1`);
    await act("actions.ts", action, args as never, "admin");
    assert.deepEqual(await d.query(`SELECT id FROM "User" WHERE id = '${id}' UNION ALL SELECT id FROM "Application" WHERE id = 'app-${id}'`), [], action);
  }
});

test("whoever referred someone can't decide on them by any action that does, also outside a job; another HR can (openings AC-B2)", opts, async () => {
  await d.query(`INSERT INTO "Employee"(id, number, name, "workEmail", "updatedAt", "companyId") VALUES ('home-hrs', 'home-009', 'Hr Themself', (SELECT email FROM "User" WHERE id = 'home-hr'), now(), 'home')`);
  await d.query(`INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn", "companyId") VALUES ('home-hrs-period', 'home-hrs', '2020-01-01', 'home')`);
  await d.query(`INSERT INTO "Application"(id, "openingId", name, email, source, "consentText", "consentAt", "referredById", "companyId") VALUES ('home-ref', 'home-opening', 'Friend', (SELECT email FROM "User" WHERE id = 'home-student'), 'Referral', 'yes', now(), 'home-hrs', 'home')`);
  await d.query(`INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, "createdById", "companyId") VALUES ('home-ref-talk', 'home-round2', 'home-student', 'home-hr', now() - interval '1 hour', 30, 'home-admin', 'home') ON CONFLICT DO NOTHING`);
  const [{ id: talk }] = await d.query<{ id: string }>(`SELECT id FROM "InterviewBooking" WHERE "roundId" = 'home-round2' AND "studentId" = 'home-student'`);
  await d.query(`UPDATE "InterviewBooking" SET status = 'BOOKED', "startsAt" = now() - interval '1 hour' WHERE id = '${talk}'`);
  await d.query(`DELETE FROM "RoundDecision" WHERE "roundId" = 'home-round2' AND "userId" = 'home-student'`);
  await d.query(`UPDATE "Attempt" SET status = 'SUBMITTED' WHERE id = 'home-attempt'`);
  await d.query(`UPDATE "Attempt" SET status = 'IN_PROGRESS', "deadlineAt" = now() + interval '1 hour' WHERE id = 'home-live'`);
  const state = () => d.query(`SELECT u."passwordHash", u.active, (SELECT array_agg(concat(a.status, a."deadlineAt", a."replacedAt") ORDER BY a.id) FROM "Attempt" a WHERE a."candidateId" = u.id) AS attempts, (SELECT "reviewStatus" FROM "ProctorEvent" WHERE id = 'home-event') AS flag,
    (SELECT count(*)::int FROM "RoundDecision" r WHERE r."userId" = u.id) AS decisions, (SELECT concat(b.status, b."startsAt", b."interviewerId") FROM "InterviewBooking" b WHERE b.id = '${talk}') AS talk, (SELECT array_agg(concat(s."authorId", s.recommendation, s.notes)) FROM "Scorecard" s WHERE s."bookingId" = '${talk}') AS scores, (SELECT max("openUntil") FROM "Retest" t WHERE t."userId" = u.id) AS retest FROM "User" u WHERE id = 'home-student'`);
  const [was] = await state();
  const tries: [string, string, unknown[]][] = [
    ["drive-actions.ts", "decideRound", [{ roundId: "home-round2", userIds: ["home-student"], decision: "FAIL" }]],
    ["interview-actions.ts", "setInterviewByHand", [{ roundId: "home-round2", studentId: "home-student", interviewerId: "home-interviewer", date: inDays(2).slice(0, 10), time: "10:00", minutes: 30, link: "" }]],
    ["interview-actions.ts", "cancelInterview", [talk]],
    ["interview-actions.ts", "submitScorecard", [{ bookingId: talk, ratings: { Clarity: 1 }, recommendation: "NO", notes: "mine" }]],
    ["actions.ts", "reviewEvent", ["home-event", was.flag === "DISMISSED" ? "CONFIRMED" : "DISMISSED"]],
    ["actions.ts", "invalidateAttempt", ["home-attempt", true]], ["actions.ts", "extendAttempt", ["home-live", 5]], ["actions.ts", "terminateAttempt", ["home-live"]],
    ["retest-actions.ts", "allowRetest", [{ assessmentId: "home-test", userIds: ["home-student"], openUntil: inDays(9) }]],
    ["actions.ts", "resetPassword", ["home-student"]], ["actions.ts", "toggleUser", ["home-student"]],
    ["actions.ts", "deleteCandidates", [{ userIds: ["home-student"], confirm: "DELETE 1" }]],
  ];
  const through: string[] = []; // every action that got past the rule, not only the first
  for (const [file, name, args] of tries) {
    const [before] = await state(), r = await act(file, name, args, "hr");
    if (JSON.stringify((await state())[0]) !== JSON.stringify(before) || !/referred|skipped/i.test(r.text)) through.push(name);
  }
  assert.deepEqual(through, []);
  assert.deepEqual((await state())[0], was);
  await d.query(`UPDATE "Application" SET "referredById" = 'home-boss' WHERE id = 'home-ref'`); // someone else's referral: the same calls work
  for (const [file, name, args] of tries.filter(([, name]) => !/resetPassword|toggleUser|deleteCandidates|submitScorecard|cancelInterview|setInterviewByHand/.test(name))) {
    const [before] = await state(), r = await act(file, name, args, "hr");
    assert.notDeepEqual((await state())[0], before, `${name} ${r.text.slice(-300)}`);
  }
  await d.query(`DELETE FROM "RoundDecision" WHERE "roundId" = 'home-round2' AND "userId" = 'home-student'`); await d.query(`DELETE FROM "Retest" WHERE "userId" = 'home-student'`);
  await d.query(`UPDATE "Attempt" SET status = CASE WHEN id = 'home-live' THEN 'IN_PROGRESS' ELSE 'SUBMITTED' END::"AttemptStatus", "replacedAt" = NULL WHERE "candidateId" = 'home-student'`);
  await d.query(`DELETE FROM "Application" WHERE id = 'home-ref'`); await d.query(`DELETE FROM "Employee" WHERE id = 'home-hrs'`);
});

test("the sign-in ends on the last day, for the next click and the next login (AC-B7)", opts, async () => {
  const login = () => ask("/api/auth/login", { method: "POST", body: json({ identifier: "home-employee@example.test", password: PASSWORD }) });
  await d.query(`DELETE FROM "RateLimit"`);
  assert.equal((await login()).status, 200);
  assert.match((await login()).text, /"\/my"/);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = current_date - 2 WHERE id = 'home-next-period'`);
  assert.equal((await login()).status, 401);
  for (const url of ["/my", "/my/directory", "/my/refer", "/account/password"]) assert.doesNotMatch((await ask(url, { as: cookie.home.employee })).text, /HOMEMARK|new password/i, url);
  await d.query(`UPDATE "EmploymentPeriod" SET "lastDay" = NULL WHERE id = 'home-next-period'`);
  assert.match((await ask("/my", { as: cookie.home.employee })).text, /HOMEMARK next/);
});

test("the account behind an employee record is out of reach of those who look after students", opts, async () => {
  await d.query(`UPDATE "Employee" SET "userId" = 'home-student' WHERE id = 'home-person'`);
  await d.query(`UPDATE "User" SET "rollNumber" = 'LINKED-1' WHERE id = 'home-student'`);
  const was = await d.query(`SELECT "passwordHash", active, name, email FROM "User" WHERE id = 'home-student'`);
  for (const w of ["hr", "college-admin"] as const) {
    await act("actions.ts", "resetPassword", ["home-student"], w);
    await act("actions.ts", "toggleUser", ["home-student"], w);
    await act("actions.ts", "resetForDownload", [{ userIds: ["home-student"] }], w);
    await act("actions.ts", "deleteCandidates", [{ userIds: ["home-student"], confirm: "DELETE 1" }], w);
    const r = await act("actions.ts", "importStudents", form({ collegeId: "home-college", csv: "name,roll number,email\nTaken Over,LINKED-1,taken@example.test" }), w);
    assert.match(r.text, /The company looks after this account/, w);
  }
  assert.deepEqual(await d.query(`SELECT "passwordHash", active, name, email FROM "User" WHERE id = 'home-student'`), was);
  assert.match((await ask("/me", { as: cookie.home.student })).text, /href="\/my"/);
  await d.query(`UPDATE "Employee" SET "userId" = NULL WHERE id = 'home-person'`);
});

test("one student from the form is the same as a file with one row, and one already here is pointed to, not changed (experienced-candidates AC-2)", opts, async () => {
  const kept = async (roll: string) => (await d.query(`SELECT name, department, batch, active, "mustChangePassword", "collegeId", replace("loginId", '${roll}', '') AS code, (SELECT array_agg("roleId") FROM "StudentJobRole" r WHERE r."userId" = u.id) AS roles FROM "User" u WHERE "rollNumber" = '${roll}'`))[0];
  const role = (await d.query<{ name: string }>(`SELECT name FROM "JobRole" WHERE id = 'home-role'`))[0].name;
  const one = await act("actions.ts", "addStudent", form({ collegeId: "home-college", name: "Same Person", "roll number": "FORM-1", department: "Civil", batch: "2027", roles: [role] }), "hr");
  const file = await act("actions.ts", "importStudents", form({ collegeId: "home-college", csv: `name,roll number,department,batch,roles\nSame Person,FILE-1,Civil,2027,${role}` }), "admin");
  for (const r of [one, file]) assert.match(r.text, /"created":1.*"credentials":"[^"]{20,}/, r.text.slice(0, 300));
  assert.ok(await kept("FORM-1"));
  assert.deepEqual(await kept("FORM-1"), await kept("FILE-1"));
  const again = await act("actions.ts", "addStudent", form({ collegeId: "home-college", name: "Somebody Else", "roll number": "form-1" }), "hr");
  assert.match(again.text, /already here/);
  assert.deepEqual(await kept("FORM-1"), await kept("FILE-1"));
  assert.match((await act("actions.ts", "addStudent", form({ collegeId: "home-college", name: "", "roll number": "FORM-2" }), "hr")).text, /Name is required/);
  assert.match((await act("actions.ts", "addStudent", form({ collegeId: "other-college", name: "Same Person", "roll number": "FORM-3" }), "hr")).text, /Choose an organisation/);
  assert.match((await act("actions.ts", "importStudents", form({ collegeId: "home-college", csv: "name,email,total experience\nA B,a@example.test,4" }), "admin")).text, /Upload it under Experienced/);
});

test("someone who may be here already is pointed out before anything is saved, and added when HR says so (experienced-candidates AC-3)", opts, async () => {
  const count = async () => Number((await d.query<{ n: string }>(`SELECT count(*) AS n FROM "Prospect" WHERE "companyId" = 'home'`))[0].n), was = await count();
  const add = (x: Fields) => act("candidate-actions.ts", "addCandidate", form({ openingId: "none", name: "Twin Person", email: "home-student2@example.test", source: "x", agreed: "yes", key: "twin", ...x }), "hr");
  const first = await add({});
  assert.match(first.text, /"told":\[\{"n":0,"text":"HOMEMARK student2","href":"\/console\/candidates\/home-student2"/, first.text.slice(0, 300));
  assert.equal(await count(), was);
  await add({ anyway: "yes" }); await add({ anyway: "yes" });
  assert.equal(await count(), was + 1, "and pressing twice adds one");
  assert.match((await add({ openingId: "" })).text, /Choose a job/);
});

test("one person, one account: an employee is given a staff role and goes back to being an employee", opts, async () => {
  const role = async (id: string) => (await d.query<{ role: string }>(`SELECT role FROM "User" WHERE id = '${id}'`))[0].role;
  const given = await act("role-actions.ts", "saveStaffUser", form({ email: "home-employee@example.test", name: "Someone", role: "VIEWER" }), "admin");
  assert.match(given.text, /already sign in as an employee/);
  assert.equal(await role("home-employee"), "VIEWER");
  // HR handed out the old password, so it must not open an account that can now do more.
  const old = await d.query<{ passwordHash: string; mustChangePassword: boolean }>(`SELECT "passwordHash", "mustChangePassword" FROM "User" WHERE id = 'home-employee'`);
  assert.ok(!(await bcrypt.compare(PASSWORD, old[0].passwordHash)) && old[0].mustChangePassword);
  assert.ok(await bcrypt.compare(given.text.match(/"password":"(\w+)"/)?.[1] ?? "", old[0].passwordHash), "the admin is shown the new one");
  assert.doesNotMatch((await ask("/my", { as: cookie.home.employee })).text, /HOMEMARK next/, "and whoever was signed in is signed out");
  await d.query(`UPDATE "User" SET "mustChangePassword" = false WHERE id = 'home-employee'`);
  const again = `iqp_session=${await signSession({ id: "home-employee", role: "VIEWER", name: "x", email: null, collegeId: null, companyId: "home" })}`;
  assert.match((await ask("/console", { as: again })).text, /href="\/my"/);
  assert.match((await ask("/console/admins/home-employee", { as: cookie.home.admin })).text, /Employee only/);
  const give = (id: string, to: string, w: Who = "admin") => act("role-actions.ts", "saveStaffUser", form({ id, name: "Someone", email: `${id}@example.test`, role: to }), w);
  assert.match((await give("home-employee", "EMPLOYEE")).location, /\/console\/admins\?saved=1/, "their page is gone, so to the list");
  assert.equal(await role("home-employee"), "EMPLOYEE");
  assert.doesNotMatch((await ask("/console/admins", { as: cookie.home.admin })).text, /HOMEMARK employee/);
  assert.match((await give("home-viewer", "EMPLOYEE")).text, /linked to an employee record/);
  assert.equal(await role("home-viewer"), "VIEWER");
  assert.match((await ask("/my", { as: again })).text, /HOMEMARK next/, "going back keeps them signed in");
  await d.query(`UPDATE "User" SET "passwordChangedAt" = NULL, "mustChangePassword" = false, "passwordHash" = (SELECT "passwordHash" FROM "User" WHERE id = 'home-interviewer') WHERE id = 'home-employee'`);
  await give("home-employee", "SUPER_ADMIN", "hr");
  assert.equal(await role("home-employee"), "EMPLOYEE");
});

test("if one table's lock is off, these checks notice", opts, async () => {
  for (const [table, url] of [["User", "/console/candidates/other-student"], ["Assessment", "/console/assessments"], ["College", "/console/colleges"], ["Question", "/console/questions"]]) {
    await d.query(`ALTER TABLE "${table}" DISABLE ROW LEVEL SECURITY`);
    const r = await ask(url, { as: cookie.home.admin });
    await d.query(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    assert.ok(leaked(r), `${table}: ${url} should have leaked`);
  }
  const was = await rowsOf("other");
  await d.query(`ALTER TABLE "Subject" DISABLE ROW LEVEL SECURITY`);
  await call(`${C}actions.ts`, ACTIONS[`${C}actions.ts`].find((a) => a.name === "toggleSubject")!, { a: other, b: other, t: "x", me: "home-admin" }, cookie.home.admin);
  await d.query(`ALTER TABLE "Subject" ENABLE ROW LEVEL SECURITY`);
  assert.notEqual((await rowsOf("other")).Subject, was.Subject);
});

test("the same actions work with our own ids", opts, async () => {
  await d.query(`DELETE FROM "RateLimit"`);
  let n = 0;
  for (const [file, as] of Object.entries(ACTIONS)) for (const a of as) {
    const by = a.by ?? "admin";
    const was = await rowsOf("home", ["AuditLog"]);
    const r = await call(file, a, { a: home, b: home, t: `own${++n}`, me: home(by) }, cookie.home[by]);
    const now = await rowsOf("home", ["AuditLog"]);
    const worked = a.want ? a.want.test(r.text) : r.status < 400 && Object.keys(now).some((t) => now[t] !== was[t]);
    if (!worked) failures.push(`${a.name} → ${r.status} ${r.location} ${r.text.match(/\{"(ok|error)":.{0,300}|:E\{.{0,100}/)?.[0]}`);
  }
  report("own actions");
  assert.deepEqual(await d.query(`SELECT "birthDate", phone IS NOT NULL AS phone FROM "EmployeePrivate" WHERE "employeeId" = 'home-next'`), [{ birthDate: null, phone: true }], "their own date of birth is not theirs to change (AC-B7)");
});
