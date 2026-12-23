# FEATURE SPECIFICATION (design-level, covers four shippable parts)

Status: Done (2026-12-15, live on Railway)

## 1. Feature Name
Hiring drives: roles, rounds, shortlists, interview results, trails and rankings

## 2. Problem and intent
Companies hire from colleges in rounds: aptitude, then DSA, then an interview, and so on, separately for each role
(SDE, Data Analyst, ...). Today the app has standalone tests only. HR cannot say which role a student applied for,
cannot move shortlisted students from one round to the next, cannot record interview outcomes, and cannot see a
student's path through a drive or compare colleges. HR does this in spreadsheets outside the app.

Success: HR runs a whole role's hiring, across several colleges, inside the app: upload students with their roles,
run round 1, shortlist, run round 2 for the shortlisted only, mark interviews pass/fail, and share the final list.

## 3. Goals, non-goals, anti-goals
Goals
- Students carry the roles they opted for (one or more), set from the upload sheet or by HR.
- HR filters students and results by role; tables show college and roles.
- HR attaches a resume file or a resume link for a student.
- A drive is per role, spans one or more colleges, and has ordered rounds (test or interview).
- HR's shortlist after a round is the only gate into the next round.
- Interview rounds: HR marks Pass / Fail with an optional note.
- Every student has a trail per drive; each drive has a leaderboard and a college comparison.

Non-goals
- Scheduling interviews, calendars, video calls, interviewer scorecards.
- Students applying or choosing roles themselves.
- Offers, joining, or anything after the final round.
- Automatic shortlisting by cut-off (HR decides; sorting and "select top N" help).

Anti-goals (a failure even if it works)
- A student who opted for two roles having to take the same aptitude test twice.
- Tests behaving differently inside a drive (proctoring, scoring, re-tests, exports must stay as they are).
- Students seeing they were not shortlisted before HR publishes anything (decisions are internal; see 6).

## 4. Decisions (from the owner, 2026-12-10)
- Movement between rounds: HR shortlists.
- Interview round: pass/fail set by HR.
- One drive per role.
- Rankings: both a drive leaderboard and a college comparison.
- Roles come from the upload sheet; a student can have several. HR filters by role. Tables show college and roles.
- HR can upload a resume file or a resume link.
- Approach A (drives layered over existing tests), built in four parts, in this order.

## 5. Approaches considered
- **A. Drives over existing tests (chosen).** Drive -> ordered rounds; a test round points at an ordinary test.
  Reuses tests unchanged; one test can sit in several role drives, so a shared aptitude test is taken once.
  Cost: new pages for drives.
- B. Chain tests (role tag + "previous round" on each test). Smaller, but a test can't serve two roles and there is
  no home for the leaderboard, comparison or trail. Rejected because drives are per role.
- C. A general hiring pipeline (ATS-style stages, statuses, automation). Far beyond pass/fail and shortlists. Rejected.

## 6. The design

### Part 1: Roles and resumes
- **Roles list.** HR and Super Admin manage a list of roles (name, active). *My call:* the upload sheet must use names
  from this list (case-insensitive); an unknown name fails that row with "Unknown role 'SDE2'. Roles: SDE, Data Analyst.",
  so typos never create stray roles. Roles are added on a small Roles page in Settings.
- **Upload sheet.** New optional columns: `Roles` (several separated by `;` or `,`) and `Resume link`.
  Re-uploading a student replaces their roles with the sheet's value when the cell is non-empty;
  an empty cell leaves roles unchanged (*my call*, so a re-upload for passwords doesn't wipe roles). Template updated.
- **Student page.** HR edits roles (multi-select). Resume card: "Upload resume" (PDF/DOCX, same limits and checks as the
  student upload) and "Resume link" (http/https URL, max 500 chars). Both may exist; the file wins for download.
- **Filters and columns.** Candidates page and every results table gain a Role filter and show College and Roles columns.
  "Select all matching" respects the Role filter. CSV export gains a Roles column.
- **Who:** Super Admin and HR edit roles and resumes. College Admins see roles (read-only) for their students.

### Part 2: Drives, rounds, shortlists, trails
- **Drive:** title, role, colleges (one or more), status (Draft / Running / Closed), created by.
- **Round:** order (1..n), title, kind = Test (pick an existing test) or Interview. Rounds can be reordered
  while nobody has a decision in them, and removed while empty.
- **Who is in round 1:** students of the drive's colleges who opted for the drive's role.
- **Who is in round n>1:** students shortlisted (test round) or passed (interview round) in round n-1 of this drive.
- **Test access:** a student may take a test if today's rules allow it **or** they are in a test round of a running
  drive that uses it. Nothing else about tests changes. A test used by two drives is taken once; that one attempt
  counts in both drives; each drive shortlists separately.
- **Shortlist:** on a round's page (the test's results limited to the round's students), HR selects students and clicks
  "Shortlist" or "Not shortlisted". Undecided students show "Pending". Sort by score and "Select top N" help.
  Changing a decision is allowed until that student has started the next round's test (*my call*).
- **Shareable link:** each round (and the drive's final list) can have a copyable read-only link listing name,
  college, roll no of shortlisted/passed students. This replaces specs/features/shortlist-link (same rules: no sign-in,
  no scores, unguessable token, turn off / new link, noindex, rate limited).
- **Trail:** a "Drives" card on the student page, one block per drive:
  `1 Aptitude 72/100 Shortlisted · 2 DSA + LLD 64/100 Shortlisted · 3 Interview Pass`.
  Missed test: "Did not take". Re-tests: the current attempt counts (see specs/features/retest).
- **Students see:** only their tests, as today. Decisions are internal; students are not shown shortlist status.
- **Who:** Super Admin and HR create and run drives. College Admins: read-only drive view limited to their college (*my call*).

## 6a. Builder-check answers (my calls, 2026-12-10)
- **Round gate (owner, 2026-12-10):** a test used in round 2 or later is drive-only. It cannot have college
  assignments: picking a college-assigned test for round 2+ is refused, and adding a college assignment to a test that
  sits in round 2+ of any drive is refused. Students named on the test (AssessmentCandidate) still get in. Round 1 tests
  may keep college assignments. This resolves AC-2.1: round 2+ is open only to students shortlisted in the previous
  round, plus students named on the test.
- **Test window:** a drive never overrides a test's own settings. A round's test is taken only while it is published and
  inside its start/end window; HR sets each round's dates on the test. Stragglers use a re-test deadline (specs/features/retest).
  A test shared by two drives shares its window and its one attempt. Moving a drive to Running checks every test round is published.
- **Score:** the score shown on that test's results page (DSA + LLD: total out of 100; aptitude: the combined score, or IQ
  where there are no subjects). **Percentile** is computed on read over all current finished attempts of that test
  (SUBMITTED / AUTO_SUBMITTED, not replaced), the same cohort percentile the results page already uses. Not stored.
- **Furthest round:** a student is "in round n" once admitted (round 1 by college + role; later by a SHORTLISTED/PASS
  decision in n-1). Leaderboard groups: Selected first, then by highest round admitted (descending); inside a group,
  students cleared or pending come before Not shortlisted / Fail, then average percentile, then name.
- **Counts:** eligible = live count of the drive's colleges' students with the role now. "Cleared round n" = SHORTLISTED or
  PASS decisions in round n. Round pages and the comparison use the same definitions.
- **Rounds:** one test appears at most once per drive (unique driveId + assessmentId). Interview rounds may sit anywhere.
  A round can be removed or reordered only while no student has a decision or a finished attempt in it.
- **Changed results:** a decision stays when its attempt is later invalidated or replaced; the round page and trail warn,
  and the shareable link keeps listing the student until HR changes the decision.
- **Scope:** HR and Super Admin are unscoped (all colleges, all tests), as today; the test picker lists every test they can
  manage. College Admins see a drive only if their college is in it, and only their own students on every page.

### Part 3: Interview rounds
- An interview round lists its students with Pass / Fail / Pending and a note (max 1,000 chars).
  College Admins never see the note, on the page or in the CSV (owner, 2026-12-23: "Hide the notes").
- Bulk Pass / Fail for selected students. Existing interviewer comments stay on the student page, unchanged.
- The last round's passes are the drive's **Selected** list.

### Part 4: Rankings
- **Drive leaderboard:** all students of the drive across colleges. Order: furthest round reached (selected first),
  then average **percentile** across the test rounds they took, then name. *My call:* percentile (0–100 within each
  test) makes aptitude and DSA scores comparable. Filters: college, department, batch. CSV export.
- **College comparison:** one row per college: eligible, sat round 1, then for each round "cleared", then selected,
  plus average round-1 score. Sortable.

## 7. Data (schema via `db push`, recorded in docs/DATA_MODEL.md)
- `Role { id, name unique, active }`, `StudentRole { userId, roleId }` (unique pair).
- `CandidateProfile.resumeUrl String?`.
- `Drive { id, title, roleId, status, createdById, createdAt }`, `DriveCollege { driveId, collegeId }`.
- `DriveRound { id, driveId, order, title, kind TEST|INTERVIEW, assessmentId?, shareToken? unique }` (unique driveId+order).
- `RoundDecision { roundId, userId, decision SHORTLISTED|NOT_SHORTLISTED|PASS|FAIL, note, decidedById, decidedAt }` (unique roundId+userId; absence = Pending).

## 8. Edge cases
- Student opts out of a role later: they stay in drive history with their decisions; new rounds don't admit them.
- Student moves college: round 1 follows the current college; later rounds follow decisions.
- A round's test is deleted: the round shows "Test removed" and nobody can advance from it until HR picks another test.
- Shortlisting someone with no finished attempt: refused ("Did not take this round").
- Invalidated or replaced attempt after shortlisting: decision stays; the trail warns "Result changed after decision".
- A college removed from a drive: its students keep their history; no new round-1 entries.
- Large drives (5,000+ students): round pages paginate; bulk actions capped at 5,000 like other bulk actions.

## 9. Security
- Server-side role checks on every action; College Admins read-only and scoped to their college.
- Resume link: http/https only, rendered with rel="noopener noreferrer"; uploaded file goes through the existing resume checks.
- Public list pages expose names, colleges and roll numbers only. Entry in docs/SECURITY_REVIEW.md per part.
- Audit entries for role changes, drive/round changes and every decision batch.

## 10. Acceptance criteria (per part; each part ships on its own)
Part 1
- AC-1.1 Uploading a sheet with `Roles = SDE; Data Analyst` gives the student both roles; an unknown role fails only that row.
- AC-1.2 Candidates and results filter by role; tables show College and Roles; CSV has Roles.
- AC-1.3 HR uploads a resume file or saves a resume link for a student; both show on the student page.
Part 2
- AC-2.1 Round 2's test is open only to students shortlisted in round 1 of that drive (plus students named on the test; round 2+ tests cannot be assigned to colleges).
- AC-2.2 A student in two drives sharing a test takes it once; each drive shortlists independently.
- AC-2.3 The trail shows each round's score and decision.
- AC-2.4 A round's shareable link lists exactly the shortlisted students (name, college, roll no).
Part 3
- AC-3.1 HR marks Pass/Fail (single and bulk); passes advance; the last round's passes form Selected.
Part 4
- AC-4.1 Leaderboard orders by furthest round, then average percentile; filters and CSV work.
- AC-4.2 College comparison counts match the round pages.
All parts
- AC-X Type check, lint, unit tests and build pass; tests, results and exports behave as before for students outside drives.

## 11. Left to the builder
Page layout within the design system, pagination sizes, component reuse, query shapes and indexes, exact copy
beyond the messages above.

## 12. Dependencies
retest (current attempt), shortlist-link (replaced by Part 2's shareable link), test-link (unchanged),
bulk selection pattern (bulk-credentials-export), resume upload (people).
