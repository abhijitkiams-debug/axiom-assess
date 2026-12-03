# DESIGN — People (phase 2)

Spec: [SPEC.md](SPEC.md) (Approved). Decisions: [ADR-001](../../../docs/decisions/ADR-001-schema-changes-via-db-push.md) (schema via db push), [ADR-003](../../../docs/decisions/ADR-003-role-and-team-access.md) (access model), [ADR-004](../../../docs/decisions/ADR-004-resume-storage-and-parsing.md) (resumes in Postgres; `unpdf` + `jszip`, approved by the user).

## 1. Affected modules

| Area | Today | Change |
|---|---|---|
| `prisma/schema.prisma` | `Role` = SUPER_ADMIN, COLLEGE_ADMIN, CANDIDATE | +HR, INTERVIEWER, VIEWER; new `AssessmentMember`, `CandidateProfile`, `ResumeFile`, `Comment` (§2) |
| `src/lib/session.ts` | `Role` union, `homeFor` | union gains the 3 roles; staff go to `/console` |
| `src/middleware.ts` | `/console` = SUPER_ADMIN, COLLEGE_ADMIN | `/console` and `/account` admit HR, INTERVIEWER, VIEWER (coarse gate only; pages re-check) |
| `src/lib/auth.ts` | `requireRole` redirects a signed-in user with the wrong role to `/login?error=forbidden` | signed-in, wrong role → `notFound()` (SPEC §10: unauthorized = 404). `collegeScope` unchanged (HR is not college-scoped) |
| ~22 console pages/actions with `role === "SUPER_ADMIN"` | Super Admin = hiring admin | hiring checks use `isHiringAdmin(u)` (SUPER_ADMIN or HR). Settings, Colleges, staff users stay `requireRole("SUPER_ADMIN")` |
| `src/app/console/layout.tsx` | nav by `isSuper` | nav by role: platform items (Settings, Colleges, Users) for Super Admin; hiring items for HR too; team roles see Overview, Assessments only |
| `/console/admins` | create Super/College admins | becomes **Users**: create, change role, deactivate/reactivate for all staff roles (Super Admin only) |
| `/console/assessments/[id]` | tabs incl. results, assignments | new **Team** tab (hiring admins); team roles get the results tab only, read-only |
| `/console/attempts/[id]` | proctoring review and actions | team roles: scores and integrity score only; no proctor events, snapshots, identity photo, question text or actions. Shows tagged comments |
| export, credentials, templates API routes | SUPER_ADMIN, COLLEGE_ADMIN | add HR; never team roles |
| `/me` | candidate dashboard | new `/me/profile` (fields, resume upload, suggestion review) |
| `prisma/seed.ts` | demo admins | + HR, Interviewer, Viewer demo users; Interviewer on the demo assessment |
| `package.json` | — | + `unpdf`; `jszip` becomes a direct dependency at the lockfile version |

**New modules**

| Module | Responsibility |
|---|---|
| `src/lib/access.ts` (pure) and `src/lib/access-server.ts` | `isHiringAdmin(u)`, `isTeamRole(u)`, `isId(x)`, pure `candidateView(u, facts)` and `matchesAssignment(candidate, assignment)`; server `loadCandidateView(u, candidateId)`, `isTeamMember(userId, assessmentId)`, `teamAssessmentIds(userId)`. Resume download and comments reuse `loadCandidateView` |
| `src/lib/profile.ts` | zod `ProfileInput` with the FR-008 limits (URLs http/https only); `normalizeProfile` (trim, dedupe skills); pure |
| `src/lib/resume.ts` | `sniffResume(bytes)` → `"pdf" \| "docx" \| null` from magic bytes; `extractText(bytes, kind)` (ADR-004), capped at 20,000 chars |
| `src/lib/ai.ts` (extend) | `suggestProfile(text)` → `ProfileInput \| { error }`: resume text only in the user message, output validated with `ProfileInput`, 60 s timeout, 1 retry |
| `src/lib/comments.ts` | `EDIT_WINDOW_MS = 15 min`, pure `canEditComment(c, u, now)`, `canDeleteComment(c, u, now)` |
| `src/app/console/people-actions.ts` | thin server actions: staff users, team add/remove, comment add/edit/delete |
| `src/app/me/profile/actions.ts` | `saveProfile` |
| `src/app/api/me/resume/route.ts` | POST multipart upload → store → return `{ resume, suggestions?, note? }` |
| `src/app/api/resume/[userId]/route.ts` | GET download |
| `/console/candidates/[id]` page | profile, resume link, comment thread; hiring admins, team roles who can see the candidate, College Admin (own college, fields only) |

## 2. Data changes (all additive, ADR-001)

```prisma
enum Role { SUPER_ADMIN COLLEGE_ADMIN CANDIDATE HR INTERVIEWER VIEWER }

model AssessmentMember {
  id           String   @id @default(cuid())
  assessmentId String
  assessment   Assessment @relation(fields: [assessmentId], references: [id], onDelete: Cascade)
  userId       String
  user         User     @relation("TeamMember", fields: [userId], references: [id], onDelete: Cascade)
  addedById    String?
  createdAt    DateTime @default(now())
  @@unique([assessmentId, userId])
  @@index([userId])
}

model CandidateProfile {
  userId     String   @id
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  phone      String?
  summary    String   @default("") @db.Text
  links      Json     @default("[]")   // string[]
  education  Json     @default("[]")   // validated by ProfileInput
  experience Json     @default("[]")
  skills     Json     @default("[]")
  updatedAt  DateTime @updatedAt
}

model ResumeFile {                      // separate table so profile reads never load the bytes
  userId     String   @id
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  data       Bytes
  kind       String   // pdf | docx
  name       String   // original file name, sanitised, max 120
  size       Int
  sha256     String
  uploadedAt DateTime @default(now())
}

model Comment {
  id          String    @id @default(cuid())
  candidateId String
  candidate   User      @relation("CommentsAbout", fields: [candidateId], references: [id], onDelete: Cascade)
  authorId    String?
  author      User?     @relation("CommentsBy", fields: [authorId], references: [id], onDelete: SetNull) // "former user"
  attemptId   String?
  attempt     Attempt?  @relation(fields: [attemptId], references: [id], onDelete: SetNull)
  text        String    @db.Text
  createdAt   DateTime  @default(now())
  editedAt    DateTime?
  deletedAt   DateTime?
  @@index([candidateId, createdAt])
  @@index([attemptId])
}
```

No unique column on an existing table, so `scripts/pre-push.sql` needs no entry. Adding enum values is additive for `db push`. Update `docs/DATA_MODEL.md`.

## 3. Access model (ADR-003)

| Capability | Super Admin | HR | Interviewer / Viewer | College Admin | Candidate |
|---|---|---|---|---|---|
| Settings, colleges, staff users | ✓ | 404 | 404 | 404 | — |
| Phase 1 hiring work (students, subjects, questions, tests, results, exports, proctoring) | ✓ | ✓ | 404 | own college, as today | — |
| Assessment team add/remove | ✓ | ✓ | — | — | — |
| See assessment + results | all | all | team assessments only, read-only | as today | — |
| See candidate profile | all | all | candidates assigned to (or with an attempt on) a team assessment | own college, no resume/comments | own |
| Download resume | ✓ | ✓ | same as profile | ✗ | own |
| Read/add comments | ✓ | ✓ | same as profile | ✗ | ✗ |
| Edit/delete own comment ≤ 15 min | ✓ | ✓ | ✓ | — | — |
| Delete any comment | ✓ | ✓ | — | — | — |

Rules:
- Every page, action and route checks on the server with `access.ts`. Nav hiding is cosmetic.
- `getSession` already re-reads role and `active` from the DB on every request, so a role change, deactivation or team removal applies on the next request (AC-004). The JWT role in middleware may be stale for up to 10 h, but it is only a coarse gate.
- `canSeeCandidate` for team roles is one query: the user's team assessments with their assignments and an `attempts: { where: { candidateId } }` count, then `matchesAssignment` in memory. Index `AssessmentMember(userId)`.
- Team roles never get question text, proctor snapshots, identity photos, exports or any mutating action, even on a team assessment. **My call:** the spec says "results and rankings" and "read-only". Snapshots and photos are camera images of students, so I left them out.
- Staff management guards: a Super Admin cannot deactivate or demote themselves, and the last active Super Admin cannot be demoted. Staff users need an email and no college; College Admins keep their college.

## 4. Resume flow (ADR-004)

1. `/me/profile` posts the file to `POST /api/me/resume` (a route handler, not a server action, so the 5 MB check happens before buffering a large body).
2. The route checks: candidate role, rate limit (5 per 10 min per user), `Content-Length` and `file.size` ≤ 5 MB, then `sniffResume` on the bytes. A file renamed to .pdf whose content isn't PDF or DOCX gets a 400.
3. It upserts `ResumeFile` (last write wins; the old bytes go in the same statement) and writes the audit entry `resume.upload` with `{ kind, size }`.
4. When AI is on, it extracts text (≤ 20k chars). If there is ≥ 200 chars of text, it runs `suggestProfile`. Errors, timeouts, scanned PDFs (no text), password-protected or corrupt files all give `note` with a plain message and no suggestions. The upload still counts as a success (FR-011).
5. Suggestions are returned, not stored. The page shows each field as current value ↔ suggestion, with "use" toggles and editable inputs. Save calls `saveProfile`, which validates with `ProfileInput`.
6. `GET /api/resume/[userId]` serves the file to the owner and to `canDownloadResume`; anyone else gets a 404. Headers:
   - `Content-Type` from `kind`;
   - `Content-Disposition: attachment` with the sanitised name;
   - `Cache-Control: no-store`;
   - `X-Content-Type-Options: nosniff`.
   It writes the audit entry `resume.download`.

## 5. API contracts (add to `docs/API_CONTRACTS.md`)

| Endpoint / action | Who | Input | Output / errors |
|---|---|---|---|
| `POST /api/me/resume` | CANDIDATE | multipart `file` | 200 `{ resume: { name, kind, size, uploadedAt }, suggestions?: ProfileInput, note?: string }`; 400 `{ error }` type/size/empty; 429 |
| `GET /api/resume/[userId]` | owner, hiring admin, team who can see | — | file stream; 404 otherwise |
| `saveProfile(form)` | CANDIDATE | `ProfileInput` as JSON field | `{ ok } \| { error }` |
| `createStaffUser`, `changeStaffRole`, `setUserActive` | SUPER_ADMIN | name, email, role, collegeId? / userId, role / userId, active | `{ ok } \| { error }` |
| `addTeamMember`, `removeTeamMember` | hiring admin | assessmentId, userId (must be active INTERVIEWER/VIEWER) | `{ ok } \| { error }` |
| `addComment` | hiring admin, team who can see | candidateId, text 1–2000, attemptId? (must belong to the candidate) | `{ ok } \| { error }`; rate limit 30/min/user |
| `editComment`, `deleteComment` | author ≤ 15 min; delete also hiring admin | commentId, text | `{ ok } \| { error }` |

Audit actions: `staff.create`, `staff.role`, `staff.active`, `team.add`, `team.remove`, `profile.save`, `resume.upload`, `resume.download`, `comment.add`, `comment.edit`, `comment.delete`. Meta holds ids, roles, kind and size only, never resume or comment text (BR-006).

## 6. Security

- **AuthZ:** all checks are server-side through `access.ts`. Unit tests cover the capability table in §3 role by role, including College Admin → resume/comments = denied.
- **IDOR:**
  - Resume, profile and comment ids are checked against `canSeeCandidate`.
  - `attemptId` on a comment must belong to `candidateId`.
  - A comment edit or delete loads the comment and checks it, never trusting the client.
- **File upload:**
  - Size is capped before parsing, and the type comes from the content.
  - Parsers are pure JS with no native code (ADR-004). Text is capped and parsing has a time limit.
  - The stored name is sanitised, and the file is always served as an attachment.
- **Prompt injection (BR-005):**
  - The resume text goes only in the user message.
  - The system prompt says to return JSON only and to ignore instructions in the document.
  - The output is validated with zod.
  - Suggestions are only shown back to the same candidate, who must confirm them. That limits any injected content to the candidate's own profile.
- **Comments:** rendered as text (React escaping), never as HTML. They are absent from exports by construction, since the export queries don't touch `Comment`. A test pins the export column list.
- **Privacy:** no resume or comment text in logs or audit metadata.
- **Review:** entries in `docs/SECURITY_REVIEW.md` for the permission change and for the `unpdf` dependency review (licence, maintenance, advisories).

## 7. Backward compatibility

- Existing Super Admins and College Admins keep their access. The only behaviour change: a signed-in user who opens a page their role can't use now gets 404 instead of a redirect to `/login?error=forbidden`.
- The enum and the tables are additive. There's no backfill, so existing candidates simply have no profile row and the page treats that as empty.
- Existing exports and the candidate pages are unchanged.

## 8. Scale and failure modes

- **Team check:** one indexed query per request. A team member is expected to have tens of assessments at most.
- **Comments:** the page loads the newest 200, paginated. Index on `(candidateId, createdAt)`.
- **Resume bytes:** about 5,000 candidates × ≤ 5 MB is up to 25 GB in the worst case. Typical files are 100–300 KB, so about 1 GB. They live in Postgres and are backed up with it. If volume grows, ResumeFile moves to object storage and only that table changes (ADR-004).
- **AI down or slow:** the upload still succeeds without suggestions. The 60 s timeout runs after the file is stored.
- **Rate limits:** in-process, like phase 1 (the per-process limiter is in KNOWN_ISSUES).

## 9. Testing

- Unit tests:
  - `access.ts` capability table;
  - `matchesAssignment`;
  - `ProfileInput` limits and URL rules;
  - `sniffResume` (real PDF/DOCX fixtures, renamed text file, zip that is not a DOCX, empty);
  - `extractText` on fixtures;
  - `canEditComment`/`canDeleteComment` around the 15-minute edge;
  - `suggestProfile` parsing with a fake `complete`, including invalid JSON and over-limit fields;
  - export column list unchanged.
- Browser (Task "verify"):
  - AC-001…AC-010 on a fresh docker stack with the seeded HR, Interviewer and Viewer users;
  - AI-on paths (AC-005) only if a key is set, otherwise recorded as NOT VERIFIED, as in phase 1.
