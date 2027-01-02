import { seal, sealBytes } from "../../src/lib/secrets";

/** As the app seals it where the test has a key, so that a page can open it; elsewhere any bytes do. */
const sealed = (words: string, purpose: string) => (process.env.SETTINGS_KEY || process.env.AUTH_SECRET ? `decode('${sealBytes(Buffer.from(words), purpose).toString("hex")}', 'hex')` : "'x'");
/** One linked record in every company table, for a company. Two companies get the same shape, so a leak shows up as the other's text. */
export const MARK = { home: "HOMEMARK", other: "FOREIGNMARK" } as const;
export type CompanyKey = keyof typeof MARK;

const PROCTORING = `{"webcam":false,"microphone":false,"fullscreen":false,"identityCheck":false,"blockCopyPaste":false,"snapshotIntervalSec":45,"maxViolations":0,"noiseSensitivity":3}`;

/** SQL statements, in link order. Ids are `<company>-<thing>`; every text a person could read carries the company's mark. */
export function companyRows(c: CompanyKey, passwordHash = "x"): string[] {
  const id = (s: string) => `'${c}-${s}'`;
  const m = MARK[c];
  const pay = (part: string, x: object) => (process.env.SETTINGS_KEY || process.env.AUTH_SECRET ? `'${seal(x, `offer-${part}:${c}-version2`)}'` : "'x'");
  const user = (key: string, role: string, college = false) =>
    `(${id(key)}, '${m} ${key}', '${role}', '${passwordHash}', '${c}-${key}@example.test', ${role === "CANDIDATE" ? `'${c.toUpperCase()}-${key.toUpperCase()}'` : "NULL"}, ${college ? id("college") : "NULL"}, '${c}')`;
  return [
    `INSERT INTO "College"(id, name, code, "companyId") VALUES (${id("college")}, '${m} college', '${c.toUpperCase()}', '${c}')`,
    `INSERT INTO "User"(id, name, role, "passwordHash", email, "loginId", "collegeId", "companyId") VALUES
      ${[user("admin", "SUPER_ADMIN"), user("hr", "HR"), user("college-admin", "COLLEGE_ADMIN", true), user("interviewer", "INTERVIEWER"), user("viewer", "VIEWER"), user("student", "CANDIDATE", true), user("student2", "CANDIDATE", true), user("employee", "EMPLOYEE")].join(", ")}`,
    `INSERT INTO "Subject"(id, name, "companyId") VALUES (${id("subject")}, '${m} subject', '${c}')`,
    `INSERT INTO "Question"(id, code, "subjectId", difficulty, stem, options, answer, explanation, source, "updatedAt", "companyId") VALUES
      (${id("question")}, '${c}-Q1', ${id("subject")}, 2, '${m} stem', '[{"id":"a","text":"${m} a"},{"id":"b","text":"${m} b"}]', 'a', '${m} why', 'MANUAL', now(), '${c}')`,
    `INSERT INTO "Assessment"(id, title, "collegeId", "createdById", "durationMinutes", "questionCount", "categoryMix", "difficultyMix", "subjectMix", "iqWeight", "startsAt", "endsAt", published, "resultsPublished", proctoring, "updatedAt", "companyId") VALUES
      (${id("test")}, '${m} test', NULL, ${id("admin")}, 30, 1, '{}', '{}', '{"${c}-subject":1}', 0, now() - interval '1 hour', now() + interval '1 day', true, true, '${PROCTORING}', now(), '${c}'),
      (${id("test2")}, '${m} test2', NULL, ${id("admin")}, 30, 1, '{}', '{}', '{"${c}-subject":1}', 0, now() - interval '1 hour', now() + interval '1 day', true, false, '${PROCTORING}', now(), '${c}')`,
    `INSERT INTO "AssessmentAssignment"(id, "assessmentId", "collegeId", "companyId") VALUES (${id("assignment")}, ${id("test")}, ${id("college")}, '${c}'), (${id("assignment2")}, ${id("test2")}, ${id("college")}, '${c}')`,
    `INSERT INTO "AssessmentMember"(id, "assessmentId", "userId", "companyId") VALUES (${id("member")}, ${id("test")}, ${id("interviewer")}, '${c}'), (${id("member2")}, ${id("test")}, ${id("viewer")}, '${c}')`,
    `INSERT INTO "AssessmentCandidate"(id, "assessmentId", "userId", "companyId") VALUES (${id("named")}, ${id("test")}, ${id("student")}, '${c}')`,
    `INSERT INTO "Attempt"(id, "assessmentId", "candidateId", status, "deadlineAt", "submittedAt", items, answers, iq, "normPercentile", "combinedScore", "subjectScores", "certificateCode", "companyId") VALUES
      (${id("attempt")}, ${id("test")}, ${id("student")}, 'SUBMITTED', now(), now(), '[{"q":"${c}-question","o":["a","b"],"s":"${c}-subject"}]', '{"${c}-question":{"a":"a"}}', 110, 60, 80,
       '{"${c}-subject":{"name":"${m} subject","correct":1,"wrong":0,"unanswered":0,"score":1,"max":1,"percent":100,"passed":null}}', '${c === "home" ? "AAAA1111" : "BBBB2222"}', '${c}'),
      (${id("live")}, ${id("test2")}, ${id("student")}, 'IN_PROGRESS', now() + interval '1 hour', NULL, '[{"q":"${c}-question","o":["a","b"],"s":"${c}-subject"}]', '{}', NULL, NULL, NULL, NULL, NULL, '${c}')`,
    `INSERT INTO "ProctorEvent"(id, "attemptId", type, severity, message, "companyId") VALUES (${id("event")}, ${id("attempt")}, 'TAB', 'HIGH', '${m} flag', '${c}')`,
    `INSERT INTO "Comment"(id, "candidateId", "authorId", "attemptId", text, "companyId") VALUES (${id("comment")}, ${id("student")}, ${id("hr")}, ${id("attempt")}, '${m} comment', '${c}')`,
    `INSERT INTO "CandidateProfile"("userId", summary, "resumeUrl", "updatedAt", "companyId") VALUES (${id("student")}, '${m} summary', 'https://example.test/${m}', now(), '${c}')`,
    `INSERT INTO "ResumeFile"("userId", data, kind, name, size, sha256, "companyId") VALUES (${id("student")}, '${m} resume'::bytea, 'pdf', '${m}.pdf', 20, 'x', '${c}')`,
    `INSERT INTO "CandidateVariant"(id, "userId", variant, source, "companyId") VALUES (${id("variant")}, ${id("student")}, 1, 'AUTO', '${c}')`,
    `INSERT INTO "JobRole"(id, name, "companyId") VALUES (${id("role")}, '${m} role', '${c}')`,
    `INSERT INTO "StudentJobRole"("userId", "roleId", "companyId") VALUES (${id("student")}, ${id("role")}, '${c}')`,
    `INSERT INTO "Drive"(id, title, "roleId", status, "createdById", "companyId") VALUES (${id("drive")}, '${m} drive', ${id("role")}, 'RUNNING', ${id("hr")}, '${c}')`,
    `INSERT INTO "DriveCollege"("driveId", "collegeId", "companyId") VALUES (${id("drive")}, ${id("college")}, '${c}')`,
    `INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "assessmentId", "shareToken", criteria, "companyId") VALUES
      (${id("round")}, ${id("drive")}, 1, '${m} round', 'TEST', ${id("test")}, '${c}-share-token-000000000000', '{}', '${c}'),
      (${id("round2")}, ${id("drive")}, 2, '${m} interview', 'INTERVIEW', NULL, NULL, '{Clarity}', '${c}')`,
    `INSERT INTO "RoundDecision"("roundId", "userId", decision, note, "decidedById", "companyId") VALUES (${id("round")}, ${id("student")}, 'SHORTLISTED', '${m} note', ${id("hr")}, '${c}')`,
    `INSERT INTO "CalendarConnection"("userId", "googleEmail", "refreshTokenEnc", "revokedAt", "companyId") VALUES (${id("interviewer")}, '${m}@example.test', 'x', now(), '${c}')`,
    `INSERT INTO "InterviewBooking"(id, "roundId", "studentId", "interviewerId", "startsAt", minutes, "createdById", "companyId") VALUES (${id("booking")}, ${id("round2")}, ${id("student")}, ${id("interviewer")}, now() - interval '1 hour', 30, ${id("hr")}, '${c}')`,
    `INSERT INTO "Scorecard"("bookingId", ratings, recommendation, notes, "authorId", "updatedAt", "companyId") VALUES (${id("booking")}, '{"Clarity":4}', 'HOLD', '${m} scorecard', ${id("interviewer")}, now(), '${c}')`,
    `INSERT INTO "Retest"(id, "assessmentId", "userId", "openUntil", "grantedById", "updatedAt", "companyId") VALUES (${id("retest")}, ${id("test")}, ${id("student2")}, now() + interval '1 day', ${id("hr")}, now(), '${c}')`,
    `INSERT INTO "EmailLog"(id, kind, recipient, subject, status, "companyId") VALUES (${id("email")}, 'test', '${c}@example.test', '${m} subject line', 'sent', '${c}')`,
    `INSERT INTO "AuditLog"(id, "actorId", action, entity, meta, "companyId") VALUES (${id("audit")}, ${id("admin")}, '${m} action', 'user', '{"note":"${m}"}', '${c}')`,
    // The key alone is still the primary key until release 4, so only ours can hold the real "platform" setting.
    `INSERT INTO "Setting"(key, value, "updatedAt", "companyId") VALUES ('${c === "home" ? "platform" : "other-platform"}', '{"name":"${m} name"}', now(), '${c}')`,
    // Part B, employees. The boss is the interviewer's own record, the next one belongs to someone who is only an employee; the person came from a candidate and reports to the boss.
    `INSERT INTO "OrgItem"(id, kind, name, "parentId", "companyId") VALUES
      ${["entity:LEGAL_ENTITY", "location:LOCATION", "location2:LOCATION", "department:DEPARTMENT", "grade:GRADE", "designation:DESIGNATION", "cost:COST_CENTRE"].map((x) => x.split(":")).map(([k, kind]) => `(${id(k)}, '${kind}', '${m} ${k}', NULL, '${c}')`).join(", ")},
      (${id("team")}, 'DEPARTMENT', '${m} team', ${id("department")}, '${c}'), (${id("unused")}, 'GRADE', '${m} unused', NULL, '${c}')`,
    `INSERT INTO "ImportBatch"(id, status, state, "createdById", "companyId") VALUES (${id("import")}, 'DONE', '{"kind":"PEOPLE","name":"${m} import.csv","result":{"counts":{"created":1,"changed":0,"same":0,"skipped":1},"totals":[{"name":"Location","rows":[["${m} place",1,1]]}],"rows":[{"row":3,"number":"9","name":"${m} skipped","why":"There is no joining date.","file":null,"here":null}]}}', ${id("hr")}, '${c}')`,
    `INSERT INTO "ImportMapping"(id, name, rules, "companyId") VALUES (${id("mapping")}, '${m} mapping', '{}', '${c}')`,
    `INSERT INTO "Employee"(id, number, name, "workEmail", "userId", "candidateId", "importId", "updatedAt", "companyId") VALUES
      (${id("boss")}, '${c}-001', '${m} boss', NULL, ${id("interviewer")}, NULL, NULL, now(), '${c}'),
      (${id("person")}, '${c}-002', '${m} person', '${c}-person@example.test', NULL, ${id("student")}, ${id("import")}, now(), '${c}'),
      (${id("next")}, '${c}-003', '${m} next', '${c}-employee@example.test', ${id("employee")}, NULL, NULL, now(), '${c}')`,
    `INSERT INTO "EmploymentPeriod"(id, "employeeId", "joinedOn", "companyId") VALUES (${id("boss-period")}, ${id("boss")}, '2020-01-01', '${c}'), (${id("person-period")}, ${id("person")}, '2021-01-01', '${c}'), (${id("next-period")}, ${id("next")}, '2020-01-01', '${c}')`,
    `INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "managerId", "employmentType", "startsOn", reason, "createdById", "companyId") VALUES
      (${id("boss-location")}, ${id("boss")}, 'LOCATION', ${id("location")}, NULL, NULL, '2020-01-01', 'Joined', ${id("hr")}, '${c}'),
      (${id("person-location")}, ${id("person")}, 'LOCATION', ${id("location")}, NULL, NULL, '2021-01-01', '${m} why moved', ${id("hr")}, '${c}'),
      (${id("person-manager")}, ${id("person")}, 'MANAGER', NULL, ${id("boss")}, NULL, '2021-01-01', 'Joined', ${id("hr")}, '${c}'),
      (${id("person-type")}, ${id("person")}, 'EMPLOYMENT_TYPE', NULL, NULL, 'PERMANENT', '2021-01-01', 'Joined', ${id("hr")}, '${c}')`,
    // What everyone must have, for those rows above that leave it out.
    `INSERT INTO "EmploymentChange"(id, "employeeId", field, "itemId", "employmentType", "startsOn", reason, "createdById", "companyId")
      SELECT e.id || '-' || f, e.id, f::"DatedField", CASE f WHEN 'LOCATION' THEN ${id("location")} WHEN 'LEGAL_ENTITY' THEN ${id("entity")} END, CASE f WHEN 'EMPLOYMENT_TYPE' THEN 'PERMANENT'::"EmploymentType" END, p."joinedOn", 'Joined', ${id("hr")}, '${c}'
      FROM "Employee" e JOIN "EmploymentPeriod" p ON p."employeeId" = e.id CROSS JOIN unnest(ARRAY['LEGAL_ENTITY', 'LOCATION', 'EMPLOYMENT_TYPE']) f
      WHERE e."companyId" = '${c}' AND NOT EXISTS (SELECT 1 FROM "EmploymentChange" x WHERE x."employeeId" = e.id AND x.field::text = f)`,
    `INSERT INTO "EmployeePrivate"("employeeId", address, "updatedAt", "companyId") VALUES (${id("person")}, '${m} home address', now(), '${c}')`,
    `INSERT INTO "EmployeeAccess"("userId", everyone, "grantedById", "updatedAt", "companyId") VALUES (${id("hr")}, true, ${id("admin")}, now(), '${c}')`,
    `INSERT INTO "PeopleGroup"(id, name, rules, "companyId") VALUES (${id("group")}, '${m} group', '{}', '${c}')`,
    // Offers: one waiting for an approver, one signed by someone hired outside a drive, and a template. The admin prepared them, HR approved.
    `INSERT INTO "LetterTemplate"(id, name, body, "updatedById", "updatedAt", "companyId") VALUES (${id("template")}, '${m} template', '${m} letter for {{name}}: {{salary}}', ${id("admin")}, now(), '${c}')`,
    `INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES (${id("hired")}, '${m} hired', 'CANDIDATE', '${passwordHash}', '${c}-hired@example.test', '${c}')`,
    `INSERT INTO "Offer"(id, "candidateId", "driveId", state, "answerBy", "companyId") VALUES
      (${id("offer")}, ${id("student2")}, ${id("drive")}, 'WAITING', current_date + 7, '${c}'), (${id("offer2")}, ${id("hired")}, NULL, 'ACCEPTED', current_date + 7, '${c}')`,
    `INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById", "companyId") VALUES
      (${id("letter")}, ${id("offer")}, 'LETTER', '${m} letter.pdf', 'pdf', 1, 'x', 'x', ${id("admin")}, '${c}'),
      (${id("letter2")}, ${id("offer2")}, 'LETTER', '${m} letter2.pdf', 'pdf', 1, 'x', 'x', ${id("admin")}, '${c}'), (${id("signed")}, ${id("offer2")}, 'SIGNED', '${m} signed.pdf', 'pdf', 1, 'x', 'x', ${id("hired")}, '${c}')`,
    `INSERT INTO "OfferVersion"(id, "offerId", number, name, title, "entityId", "locationId", "departmentId", "gradeId", "designationId", "costCentreId", "managerId", "employmentType", "joinOn", "letterId", "editorIds", "submittedAt", "approvedById", "approvedAt", answer, "answeredAt", "typedName", "letterSha", "signedId", "companyId") VALUES
      (${id("version")}, ${id("offer")}, 1, '${m} student2', '${m} title', ${id("entity")}, ${id("location")}, ${id("department")}, ${id("grade")}, ${id("designation")}, ${id("cost")}, ${id("boss")}, 'PERMANENT', current_date + 30, ${id("letter")}, ARRAY[${id("admin")}], now(), NULL, NULL, NULL, NULL, NULL, NULL, NULL, '${c}'),
      (${id("version2")}, ${id("offer2")}, 1, '${m} hired', '${m} title2', ${id("entity")}, ${id("location")}, NULL, NULL, NULL, NULL, NULL, 'PERMANENT', current_date + 30, ${id("letter2")}, ARRAY[${id("admin")}], now(), ${id("hr")}, now(), 'ACCEPTED', now(), '${m} hired', 'x', ${id("signed")}, '${c}')`,
    `INSERT INTO "OfferFile"(id, "offerId", kind, name, type, size, sha256, data, "createdById", "documentId", review, "companyId") VALUES (${id("document")}, ${id("offer2")}, 'DOCUMENT', '${m} photo.jpg', 'jpg', 1, 'x', 'x', ${id("hired")}, 'photo-id', 'WAITING', '${c}')`,
    `INSERT INTO "Joining"(id, "offerId", "joinOn", documents, "personalEmail", address, "checkNote", "companyId") VALUES (${id("joining")}, ${id("offer2")}, current_date + 30, '[{"id":"photo-id","name":"${m} Photo ID","why":"","required":true}]', '${m}@personal.test', '${m} address', '${m} note', '${c}')`,
    `INSERT INTO "JoiningTask"(id, "joiningId", name, owner, "ownerId", days, "companyId") VALUES (${id("task")}, ${id("joining")}, '${m} laptop', 'PERSON', ${id("boss")}, -3, '${c}')`,
    `INSERT INTO "Drive"(id, title, "roleId", status, "createdById", "companyId") VALUES (${id("job-drive")}, '${m} job', ${id("role")}, 'DRAFT', ${id("hr")}, '${c}')`,
    `INSERT INTO "Opening"(id, "driveId", description, "entityId", "locationId", "departmentId", "employmentType", places, state, "openedAt", "createdById", "companyId") VALUES
      (${id("opening")}, ${id("job-drive")}, '${m} description', ${id("entity")}, ${id("location")}, ${id("department")}, 'PERMANENT', 2, 'OPEN', now(), ${id("hr")}, '${c}')`,
    `INSERT INTO "Application"(id, "openingId", name, email, phone, link, note, source, "consentText", "consentAt", "formKey", "statusHash", "companyId") VALUES
      (${id("application")}, ${id("opening")}, '${m} applicant', '${c}-applicant@example.test', '+91 90000 0000${c === "home" ? 1 : 2}', 'https://example.test/${m}', '${m} cover', '${m} source', '${m} consent', now(), '${c}-form-key',
       encode(sha256('${c}-status-link'::bytea), 'hex'), '${c}')`,
    // One known only by phone, and one person who applied twice.
    `INSERT INTO "Application"(id, "openingId", name, email, phone, source, "consentText", "consentAt", "companyId") VALUES
      (${id("application2")}, ${id("opening")}, '${m} caller', NULL, '+91 90000 0001${c === "home" ? 1 : 2}', '${m} source', 'x', now(), '${c}'),
      (${id("application3")}, ${id("opening")}, '${m} twice', '${c}-twice@example.test', NULL, '${m} source', 'x', now(), '${c}'), (${id("application4")}, ${id("opening")}, '${m} twice again', '${c}-twice@example.test', NULL, '${m} source', 'x', now(), '${c}')`,
    `INSERT INTO "Referral"(id, "openingId", "employeeId", code, "companyId") VALUES (${id("referral")}, ${id("opening")}, ${id("boss")}, '${`${c}-referral-code`.padEnd(22, "0")}', '${c}')`,
    `UPDATE "Application" SET "referredById" = ${id("boss")} WHERE id = ${id("application")}`,
    `INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, "companyId") VALUES (${id("job-round")}, ${id("job-drive")}, 1, '${m} talk', 'INTERVIEW', '${c}')`,
    `INSERT INTO "Comment"(id, "applicationId", "authorId", text, "companyId") VALUES (${id("comment-applied")}, ${id("application")}, ${id("hr")}, '${m} remark', '${c}')`,
    `INSERT INTO "ApplicationFile"("applicationId", name, type, size, sha256, data, "companyId") VALUES (${id("application")}, '${m} cv.pdf', 'pdf', 1, 'x', 'x', '${c}')`,
    // Leave: a pattern given to the person by name, a holiday they picked, a policy with one type, and one request that waits, with its half day, its entry and its document.
    `INSERT INTO "WorkPattern"(id, name, "groupId", "startsOn", days, "companyId") VALUES (${id("pattern")}, '${m} pattern', ${id("group")}, '2026-01-05', '{2,2,2,2,2,0,0}', '${c}')`,
    `INSERT INTO "PatternFor"(id, "employeeId", "patternId", "startsOn", "createdById", "companyId") VALUES (${id("pattern-for")}, ${id("person")}, ${id("pattern")}, '2026-01-05', ${id("hr")}, '${c}')`,
    `INSERT INTO "Holiday"(id, "locationId", day, name, optional, "companyId") VALUES (${id("holiday")}, ${id("location")}, '2026-08-20', '${m} holiday', true, '${c}')`,
    `INSERT INTO "HolidayPick"(id, "holidayId", "employeeId", "companyId") VALUES (${id("pick")}, ${id("holiday")}, ${id("person")}, '${c}')`,
    `INSERT INTO "LeavePolicy"(id, name, "groupId", "optionalHolidays", "startsOn", "companyId") VALUES (${id("policy")}, '${m} policy', ${id("group")}, 2, '2026-01-01', '${c}')`,
    `INSERT INTO "LeaveType"(id, name, private, "companyId") VALUES (${id("leave-type")}, '${m} leave type', true, '${c}')`,
    `INSERT INTO "LeaveRule"(id, "policyId", "typeId", "startsOn", give, days, "companyId") VALUES (${id("rule")}, ${id("policy")}, ${id("leave-type")}, '2026-01-01', 'HAND', 0, '${c}')`,
    `INSERT INTO "LeaveRequest"(id, "employeeId", "typeId", "ruleId", "fromDay", "toDay", "toHalf", note, "createdById", "companyId") VALUES (${id("leave")}, ${id("person")}, ${id("leave-type")}, ${id("rule")}, '2026-06-01', '2026-06-01', true, '${m} leave note', ${id("admin")}, '${c}')`,
    `INSERT INTO "LeaveDay"(id, "requestId", "employeeId", "typeId", day, part, "companyId") VALUES (${id("leave-day")}, ${id("leave")}, ${id("person")}, ${id("leave-type")}, '2026-06-01', 1, '${c}')`,
    `INSERT INTO "LeaveEntry"(id, "employeeId", "typeId", year, amount, kind, "on", note, "requestId", "importId", "createdById", "companyId") VALUES
      (${id("leave-given")}, ${id("person")}, ${id("leave-type")}, '2026-01-01', 500, 'OPENING', '2026-01-01', '${m} given', NULL, ${id("import")}, ${id("hr")}, '${c}'),
      (${id("leave-taken")}, ${id("person")}, ${id("leave-type")}, '2026-01-01', -50, 'TAKEN', '2026-06-01', NULL, ${id("leave")}, NULL, NULL, '${c}')`,
    `INSERT INTO "LeaveFile"(id, "requestId", name, type, size, sha256, data, "deleteOn", "createdById", "companyId") VALUES (${id("leave-file")}, ${id("leave")}, '${m} note.pdf', 'pdf', 1, 'x', 'x', '2027-12-31', ${id("admin")}, '${c}')`,
    // Attendance: the group marks with its place, from a shift, at a site; one mark, one correction that waits, and a month closed in one save.
    `INSERT INTO "Shift"(id, name, "startsAt", "endsAt", "breakMinutes", grace, "companyId") VALUES (${id("shift")}, '${m} shift', 540, 1080, 60, 10, '${c}')`,
    `INSERT INTO "AttendanceRule"(id, "groupId", way, "shiftId", "startsOn", "companyId") VALUES (${id("attendance")}, ${id("group")}, 'PLACE', ${id("shift")}, '2026-01-01', '${c}')`,
    `INSERT INTO "Site"(id, name, lat, lng, metres, "companyId") VALUES (${id("site")}, '${m} site', 18.52, 73.85, 200, '${c}')`,
    `INSERT INTO "Mark"(id, "employeeId", at, way, source, place, key, "companyId") VALUES (${id("mark")}, ${id("person")}, '2026-06-02 03:30', 'IN', 'APP', 'SITE', 'fixture', '${c}')`,
    `INSERT INTO "MarkPlace"(id, "markId", lat, lng, accuracy, "siteId", "companyId") VALUES (${id("mark-place")}, ${id("mark")}, 18.5201, 73.8501, 20, ${id("site")}, '${c}')`,
    `INSERT INTO "DayFix"(id, "employeeId", day, kind, "inAt", "outAt", reason, "createdById", "companyId") VALUES (${id("fix")}, ${id("person")}, '2026-06-02', 'TIMES', 540, 1080, '${m} fix reason', ${id("admin")}, '${c}')`,
    `DO $$ BEGIN
      INSERT INTO "Sheet"(id, "entityId", month, "closedById", "companyId") VALUES (${id("sheet")}, ${id("entity")}, '2026-05-01', ${id("hr")}, '${c}');
      INSERT INTO "SheetDay"("sheetId", "employeeId", day, state, present, why, "companyId") VALUES (${id("sheet")}, ${id("person")}, '2026-05-04', 'PRESENT', 100, '${m} sheet day', '${c}');
    END $$`,
    // Rosters: that day as published, a swap its boss asked for, and time past the shift that counts.
    `INSERT INTO "RosterDay"("employeeId", day, work, "shiftId", "publishedAt", "companyId") VALUES (${id("person")}, '2026-06-02', 2, ${id("shift")}, now(), '${c}')`,
    `INSERT INTO "Swap"(id, "fromId", "toId", day, state, answer, "answeredById", "answeredAt", "companyId") VALUES (${id("swap")}, ${id("boss")}, ${id("person")}, '2026-06-02', 'DECLINED', '${m} swap answer', ${id("hr")}, now(), '${c}')`,
    `INSERT INTO "Overtime"("employeeId", day, minutes, state, "answeredById", "companyId") VALUES (${id("person")}, '2026-06-02', 60, 'APPROVED', ${id("hr")}, '${c}')`,
    // Probation and exit: the person asked to leave and HR hasn't answered, with a task of the boss's; a probation that ends soon; a letter they can see.
    `INSERT INTO "Probation"(id, "periodId", "endsOn", view, "viewNote", "viewById", "viewAt", "companyId") VALUES (${id("probation")}, ${id("person-period")}, current_date + 10, 'EXTEND', '${m} view note', ${id("interviewer")}, now(), '${c}')`,
    `INSERT INTO "Exit"(id, "periodId", kind, "askedLastDay", reason, note, "createdById", "companyId") VALUES (${id("exit")}, ${id("person-period")}, 'RESIGNED', current_date + 60, 'STUDY', '${m} exit note', ${id("admin")}, '${c}')`,
    `INSERT INTO "ExitTask"(id, "exitId", name, owner, "ownerId", days, "companyId") VALUES (${id("exit-task")}, ${id("exit")}, '${m} give back', 'PERSON', ${id("boss")}, 0, '${c}')`,
    `INSERT INTO "EmployeeFile"(id, "employeeId", purpose, name, type, size, sha256, data, "releasedAt", "createdById", "companyId") VALUES (${id("employee-file")}, ${id("person")}, 'CONFIRMATION', '${m} confirmed.pdf', 'pdf', 1, 'x', 'x', now(), ${id("hr")}, '${c}')`,
    // Policies and letters: one policy the person accepted, a letter on request they were given, and one they ask for.
    `INSERT INTO "CompanyPolicy"(id, name, "groupId", "companyId") VALUES (${id("company-policy")}, '${m} company policy', ${id("group")}, '${c}')`,
    `INSERT INTO "PolicyVersion"(id, "policyId", number, body, sha256, "startsOn", "publishedAt", "publishedById", "createdById", "updatedAt", "companyId") VALUES (${id("policy-version")}, ${id("company-policy")}, 1, '${m} policy text', '${c}-sha', '2026-01-01', now(), ${id("hr")}, ${id("hr")}, now(), '${c}')`,
    `INSERT INTO "PolicyAcceptance"(id, "versionId", "employeeId", "periodId", sha256, "acceptedOn", way, "companyId") VALUES (${id("acceptance")}, ${id("policy-version")}, ${id("person")}, ${id("person-period")}, '${c}-sha', '2026-01-05', 'SIGNED_IN', '${c}')`,
    `INSERT INTO "LetterTemplate"(id, name, body, purpose, askable, "updatedById", "updatedAt", "companyId") VALUES (${id("general-template")}, '${m} proof of employment', '${m} works here: {{name}}', 'GENERAL', true, ${id("admin")}, now(), '${c}')`,
    `INSERT INTO "LetterRequest"(id, "employeeId", "templateId", "forWhom", "companyId") VALUES (${id("letter-request")}, ${id("person")}, ${id("general-template")}, '${m} bank', '${c}')`,
    `INSERT INTO "EmployeeFile"(id, "employeeId", purpose, name, number, type, size, sha256, data, "releasedAt", "createdById", "companyId") VALUES (${id("general-letter")}, ${id("person")}, 'GENERAL', '${m} proof.pdf', '2026-00001', 'pdf', 1, 'x', 'x', now(), ${id("hr")}, '${c}')`,
    // A document HR added from before Axiom, and the wording of a promotion letter.
    `INSERT INTO "EmployeeFile"(id, "employeeId", purpose, name, type, size, sha256, data, added, "datedOn", "createdById", "companyId") VALUES (${id("added-file")}, ${id("person")}, 'OFFER', '${m} old offer.pdf', 'pdf', 1, 'added', 'x', true, '2020-01-01', ${id("hr")}, '${c}')`,
    `INSERT INTO "LetterTemplate"(id, name, body, purpose, "updatedById", "updatedAt", "companyId") VALUES (${id("promotion-template")}, '${m} promotion', '${m} promoted: {{name}}, {{new grade}}', 'PROMOTION', ${id("admin")}, now(), '${c}')`,
    `INSERT INTO "LetterCount"(year, last, "companyId") VALUES (2026, 1, '${c}')`,
    // Assets: a desk the boss leads, and one item the person has and confirmed.
    `INSERT INTO "Desk"(id, name, "locationId", "companyId") VALUES (${id("desk")}, '${m} desk', ${id("location")}, '${c}')`,
    `INSERT INTO "DeskMember"(id, "deskId", "employeeId", lead, "companyId") VALUES (${id("desk-member")}, ${id("desk")}, ${id("boss")}, true, '${c}')`,
    `INSERT INTO "AssetKind"(id, "deskId", name, details, "companyId") VALUES (${id("asset-kind")}, ${id("desk")}, '${m} laptop', '[{"id":"serial","name":"${m} serial"}]', '${c}')`,
    `INSERT INTO "Asset"(id, "kindId", tag, details, "locationId", "companyId") VALUES (${id("asset")}, ${id("asset-kind")}, '${m}-LAP-1', '{"serial":"${m}-SN1"}', ${id("location")}, '${c}')`,
    ...[["added", 1, "ADDED", "STOCK", "NULL"], ["given", 2, "GIVEN", "WITH", id("person")], ["confirmed", 3, "CONFIRMED", "WITH", id("person")]].map(([k, n, step, state, holder]) =>
      `INSERT INTO "AssetEntry"(id, "assetId", seq, step, state, "holderId", "on", note, "createdById", "companyId") VALUES (${id(`asset-${k}`)}, ${id("asset")}, ${n}, '${step}', '${state}', ${holder}, '2026-02-0${n}', '${m} ${k}', ${id("hr")}, '${c}')`),
    // The helpdesk: a kind of question the boss gets first, and a private question of the person that waits for them.
    `INSERT INTO "HelpKind"(id, "deskId", name, days, "firstId", "companyId") VALUES (${id("help-kind")}, ${id("desk")}, '${m} pay question', 2, ${id("boss")}, '${c}')`,
    `INSERT INTO "HelpQuestion"(id, "askerId", "kindId", "answererId", private, state, subject, "askedOn", days, "formKey", "companyId") VALUES (${id("help")}, ${id("person")}, ${id("help-kind")}, ${id("boss")}, true, 'WAITING', ${sealed(`${m} secret subject`, `help-subject:${c}-help`)}, '2026-03-02', 2, '${c}-key', '${c}')`,
    ...[["asked", 1, "ASKED", "NULL"], ["note", 2, "NOTE", id("desk")], ["wait", 3, "WAIT", "NULL"]].map(([k, n, step, desk]) =>
      `INSERT INTO "HelpEntry"(id, "questionId", seq, step, text, "deskId", "on", "createdById", "companyId") VALUES (${id(`help-${k}`)}, ${id("help")}, ${n}, '${step}', ${sealed(`${m} secret ${k}`, `help-entry:${c}-help-${k}`)}, ${desk}, '2026-03-02', ${id("hr")}, '${c}')`),
    `INSERT INTO "HelpFile"(id, "entryId", n, name, type, size, data, "companyId") VALUES (${id("help-file")}, ${id("help-asked")}, 1, ${sealed(`${m} secret.pdf`, `help-file-name:${c}-help-file`)}, 'pdf', 10, ${sealed(`${m} secret file`, `help-file:${c}-help-file`)}, '${c}')`,
    // The organisation chart: the person has a photo, and the boss heads the department.
    `INSERT INTO "EmployeePhoto"("employeeId", type, size, data, "companyId") VALUES (${id("person")}, 'jpg', 10, ${sealed(`${m} face`, `employee-photo:${c}-person`)}, '${c}')`,
    `UPDATE "OrgItem" SET "headId" = ${id("boss")} WHERE id = ${id("department")}`,
    // The hiring plan: what a role's openings start with, and the picture of the interview that was held.
    `INSERT INTO "PlanRound"(id, "roleId", "order", title, kind, "assessmentId", mark, "interviewerIds", days, moves, "companyId") VALUES (${id("plan-round")}, ${id("role")}, 1, '${m} plan round', 'TEST', ${id("test")}, 60, '{}', 3, 'PLAN', '${c}')`,
    `INSERT INTO "InterviewProof"("bookingId", type, size, data, "companyId") VALUES (${id("booking")}, 'jpg', 10, ${sealed(`${m} proof`, `interview-proof:${c}-booking`)}, '${c}')`,
    // Release 22: when an interviewer takes interviews, with a link of their own.
    `INSERT INTO "InterviewHours"("userId", hours, most, link, "companyId") VALUES (${id("interviewer")}, '[{"day":2,"from":840,"to":1020}]', 2, 'https://meet.example.test/${c}', '${c}')`,
    // Release 24: a mandate of the recruiter's, someone still in sourcing, and what was asked for them.
    `INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES (${id("recruiter")}, '${m} recruiter', 'RECRUITER', '${passwordHash}', '${c}-recruiter@example.test', '${c}')`,
    `INSERT INTO "FieldItem"(id, kind, name, "parentId", "companyId") VALUES (${id("state")}, 'STATE', '${m} state', NULL, '${c}'), (${id("city")}, 'CITY', '${m} city', ${id("state")}, '${c}'), (${id("lender")}, 'LENDER', '${m} lender', NULL, '${c}'), (${id("agency")}, 'AGENCY', '${m} agency', NULL, '${c}')`,
    `INSERT INTO "Drive"(id, title, "roleId", status, "createdById", "companyId") VALUES (${id("field-drive")}, '${m} mandate', ${id("role")}, 'RUNNING', ${id("hr")}, '${c}')`,
    `INSERT INTO "DriveRound"(id, "driveId", "order", title, kind, criteria, proof, "companyId") VALUES (${id("field-round")}, ${id("field-drive")}, 1, '${m} field round', 'INTERVIEW', '{Clarity}', true, '${c}')`,
    `INSERT INTO "Opening"(id, "driveId", description, "entityId", "locationId", "employmentType", places, state, "openedAt", "createdById", "companyId") VALUES (${id("field-opening")}, ${id("field-drive")}, '${m} mandate text', ${id("entity")}, ${id("location")}, 'PERMANENT', 2, 'OPEN', now(), ${id("hr")}, '${c}')`,
    `INSERT INTO "Mandate"(id, number, "openingId", kind, "cityId", "lenderId", "assigneeId", "targetOn", "openOn", "companyId") VALUES (${id("mandate")}, 1, ${id("field-opening")}, 'FIELD', ${id("city")}, ${id("lender")}, ${id("recruiter")}, current_date + 20, current_date, '${c}')`,
    `INSERT INTO "Application"(id, "openingId", name, phone, source, "consentText", "consentAt", "addedById", "companyId") VALUES (${id("field-application")}, ${id("field-opening")}, '${m} field person', '+91 91111 0000${c === "home" ? 1 : 2}', 'Recruiter', 'x', now(), ${id("recruiter")}, '${c}')`,
    `INSERT INTO "FieldDetail"("applicationId", city, "lastOrg", "broughtById", "companyId") VALUES (${id("field-application")}, '${m} home city', '${m} last organisation', ${id("recruiter")}, '${c}')`,
    `INSERT INTO "FieldException"(id, "applicationId", rule, why, "askedById", "companyId") VALUES (${id("exception")}, ${id("field-application")}, 'FIELD:birthDate', '${m} why not', ${id("recruiter")}, '${c}')`,
    // Release 25: the pay of the offer that was accepted; a first visit in the mandate, and that place opened again, so nothing counts as filled.
    `INSERT INTO "OfferPay"("versionId", terms, apart, "savedAt", "companyId") VALUES (${id("version2")}, ${pay("terms", { base: 1, variable: 0, pf: null })}, ${pay("apart", { tds: null, fee: null })}, now() - interval '1 day', '${c}')`,
    `INSERT INTO "FirstVisit"("offerId", "mandateId", "on", "caseNumber", "recordedById", "companyId") VALUES (${id("offer2")}, ${id("mandate")}, current_date, '${m} case', ${id("hr")}, '${c}')`,
    `INSERT INTO "Replacement"(id, "mandateId", "offerId", "byId", "companyId") VALUES (${id("replacement")}, ${id("mandate")}, ${id("offer2")}, ${id("hr")}, '${c}')`,
    // Release 26: the yes of the person in the mandate, one paper that waits, and a pack.
    `INSERT INTO "FieldIdentity"("applicationId", "consentText", "consentAt", "companyId") VALUES (${id("field-application")}, '${m} consent', now(), '${c}')`,
    `INSERT INTO "Paper"(id, "applicationId", "askId", name, type, size, sha256, data, "addedById", "companyId") VALUES (${id("paper")}, ${id("field-application")}, 'education', '${m} education.jpg', 'jpg', 10, 'x', ${sealed(`${m} paper`, `paper:${c}-paper`)}, ${id("hr")}, '${c}')`,
    `INSERT INTO "Pack"(id, "forWhom", picked, files, parts, "byId", "companyId") VALUES (${id("pack")}, '${m} auditor', '{"by":{"lenderId":"${c}-lender"},"onlyComplete":false,"people":[]}', '[]', 1, ${id("hr")}, '${c}')`,
    // Release 30: something the agent asks the viewer, one message about it for HR to send, and the viewer's own number.
    `INSERT INTO "AgentAsk"(id, kind, ref, "userId", since, "companyId") VALUES (${id("ask")}, 'items', ${id("asset")}, ${id("viewer")}, '2027-01-04', '${c}')`,
    `INSERT INTO "AgentMessage"(id, "toId", "senderId", "firstSenderId", "askIds", "writtenOn", since, "companyId") VALUES (${id("message")}, ${id("viewer")}, ${id("hr")}, ${id("hr")}, '{${c}-ask}', '2027-01-04', '2027-01-04', '${c}')`,
    `INSERT INTO "WorkReminder"("userId", number, "consentText", "consentAt", "companyId") VALUES (${id("viewer")}, '9190000000${c === "home" ? "01" : "02"}', '${m} yes', now(), '${c}')`,
    // Release 33: a role the company made, somebody who has it, and an opening given to them.
    `INSERT INTO "StaffRole"(id, name, levels, ticks, "companyId") VALUES (${id("staff-role")}, '${m} own role', '{"OPENINGS":"SEE","CANDIDATES":"SEE"}', '{}', '${c}')`,
    `INSERT INTO "User"(id, name, role, "passwordHash", email, "companyId") VALUES (${id("staffer")}, '${m} staffer', 'STAFF', '${passwordHash}', '${c}-staffer@example.test', '${c}')`,
    `INSERT INTO "StaffAccess"("userId", "roleId", "organisationIds", "companyId") VALUES (${id("staffer")}, ${id("staff-role")}, '{${c}-college}', '${c}')`,
    `INSERT INTO "OpeningPerson"("openingId", "userId", "companyId") VALUES (${id("opening")}, ${id("staffer")}, '${c}')`,
    // Release 34: what an applicant told about their work, and somebody with no job yet.
    `UPDATE "Application" SET years = 6.5, company = '${m} last employer', "jobTitle" = '${m} last title', city = '${m} town', "noticeDays" = 30 WHERE id = ${id("application")}`,
    `INSERT INTO "Prospect"(id, name, email, phone, link, note, years, company, "jobTitle", city, "noticeDays", source, "consentText", "consentAt", "deleteOn", "addedById", "formKey", "companyId") VALUES
      (${id("prospect")}, '${m} waiting person', '${c}-waiting@example.test', '+91 92222 0000${c === "home" ? 1 : 2}', 'https://example.test/${m}-waiting', '${m} waiting note', 4, '${m} employer', '${m} work', '${m} place', 60, '${m} source', '${m} consent', now(), current_date + 365, ${id("hr")}, '${c}-waiting-key', '${c}')`,
    `INSERT INTO "ProspectFile"("prospectId", name, type, size, sha256, data, "companyId") VALUES (${id("prospect")}, '${m} waiting cv.pdf', 'pdf', 1, 'x', 'x', '${c}')`,
    // Release 35: the long form, its settings and what a job says.
    `UPDATE "Opening" SET takes = 'EXPERIENCED', "yearsFrom" = 2, "yearsTo" = 6, "workMode" = 'HYBRID', skills = '{${m} skill}', education = '${m} degree', "payShown" = '${m} pay' WHERE id = ${id("opening")}`,
    ...["Application", "Prospect"].map((t) => `UPDATE "${t}" SET kind = 'EXPERIENCED', profile = '{"headline":"${m} ${t} headline","skills":["${m} ${t} skill"]}', answers = '[{"id":"${c}-question","words":"${m} ${t} question","kind":"TEXT","value":"${m} ${t} answer"}]' WHERE id = ${t === "Application" ? id("application") : id("prospect")}`),
    `INSERT INTO "FormField"(id, key, rule, words, kind, "companyId") VALUES (${id("question")}, ${id("question")}, 'OPTIONAL', '${m} company question', 'TEXT', '${c}')`,
    `INSERT INTO "FormField"(id, "openingId", key, rule, "companyId") VALUES (${id("job-field")}, ${id("opening")}, 'skills', 'OPTIONAL', '${c}')`,
    // Release 36: what an employee tells about themselves, their yes, and one paper.
    `INSERT INTO "EmployeeProfile"("employeeId", profile, "updatedAt", "companyId") VALUES (${id("person")}, '{"headline":"${m} employee headline"}', now(), '${c}')`,
    `INSERT INTO "EmployeeIdentity"("employeeId", "consentText", "consentAt", "companyId") VALUES (${id("person")}, '${m} employee consent', now(), '${c}')`,
    `INSERT INTO "EmployeePaper"(id, "employeeId", "askId", name, type, size, sha256, data, "addedById", "companyId") VALUES (${id("employee-paper")}, ${id("person")}, 'passport', '${m} passport.jpg', 'jpg', 10, 'x', ${sealed(`${m} employee paper`, `employee-paper:${c}-employee-paper`)}, ${id("hr")}, '${c}')`,
    `INSERT INTO "SupportAccess"(id, "companyId", "requestedById", reason) VALUES (${id("support")}, '${c}', 'x', '${m} reason')`,
  ];
}
