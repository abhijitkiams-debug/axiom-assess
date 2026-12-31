# DESIGN: Field hiring

Status: Approved (owner, 2026-12-31)
Spec: [SPEC.md](SPEC.md) (approved 2026-12-30). Plan: [PLAN.md](PLAN.md). Tasks: [TASKS.md](TASKS.md). Decision record: [ADR-013](../../../docs/decisions/ADR-013-people-who-see-only-their-part.md).

## 1. The idea
**A mandate is an opening that knows its lender, its deadline and its ten stages.** Everything below it exists: rounds, interviews that arrange themselves, offers, joining, exit. Field hiring adds the start (the lender's request) and the end (the first visit).

Three choices carry the rest:

1. **Everyone who isn't HR sees through one gate.** Recruiters now, agencies later. One function says which mandates are theirs. Every page, count, search and file asks it.
2. **A stage is worked out, never stored.** It is the first thing still missing. A stored stage goes stale; a question can't.
3. **A place is filled by a first visit, from the first release on.** Until State Managers have their page, HR records it.

An opening without a mandate behaves exactly as today.

## 2. What to know before you approve

| | What | Why |
|---|---|---|
| 1 | **Part A becomes two releases** (24 and 25) | It is as large as two. The first is useful alone |
| 2 | **Axiom can't tell by itself whether an Aadhaar picture is covered.** The person covers it on their phone before it is sent, and HR confirms it. HR's "Not covered" deletes it at once | Checking by machine needs an outside service or a new package. The spec allows neither |
| 3 | **Mandates aren't on your public jobs page** or in employees' referral links | It would show the outside what lenders asked for. People come through recruiters and agencies |
| 4 | **Recruiters can enter a last salary, and can't read it back** | D8 gives reading to HR alone. HR reads it only where they may see the offers: the same legal entity and location |
| 5 | **Phone and email are always required** to leave Sourcing | The person signs and uploads with the email, and duplicates are found by the phone |
| 6 | **Part E isn't designed yet.** It needs a look at Jatayu and Aastra and your directory. It gets its own design and your OK | Nobody has looked at those systems yet |

## 3. Who sees what

| | Mandates | People | Money, PAN, Aadhaar | Decides |
|---|---|---|---|---|
| **HR, Company Admin** (the HR lead) | All | All | Whoever may see the offer; each opening is logged | Everything |
| **Recruiter** (new role) | Assigned to them | In those | Enters the last salary. Reads none | Moves on and turns down, in those |
| **Agency** (new role, Part D) | Given to their agency | Those they brought | Enters. Reads none | Moves on, never turns down |
| **Interviewer** | None | Those they interview, as today | None | Their scorecard |
| **Trainer** (an employee HR names) | None | In training: name, phone, day | None | Training days |
| **State Manager** (an employee) | None | Handed to them, or on their team | None | Accepts, first visit, plan, asks for an exit |

- **Recruiter is a role that opens nothing by default.** It isn't added to the list of console roles, so all of today's pages stay shut to it. Only the mandate pages and their own `/my` pages let it in.
- Trainers and State Managers need no new role. They are employees, and their pages are under `/my`.
- Company Admin makes someone a recruiter on Users, as with every role. A recruiter who is also an employee keeps their own `/my`.
- Recruiters and agencies get the same fields on a person: name, contact, details, stage, result and its reason. No rating, scorecard, internal note or offer amount.
- Reassigning a mandate moves everything to the new assignee at once.

## 4. Data
One added migration for each release. Every new table has its company, the lock and the link checks. New columns on old tables are empty, and empty means "as today".

### Release 24: migration `9l_mandates`

| Change | Holds |
|---|---|
| `Mandate` (new, one for an opening) | Own ID (such as M-00042), kind, city, lender, assignee, target date, priority, open date, holds with their dates, why it was cancelled |
| `FieldItem` (new) | HR's lists: states, cities within a state, lenders, agencies. Items are taken off, not deleted |
| `FieldDetail` (new, one for an application) | State, city, date of birth, education, DRA status and number, years in all and in collections, last organisation and type, main experience, which recruiter or agency brought them. **Last salary, sealed** |
| `FieldException` (new) | Which rule, for whom, why, asked by, answered by, last day |
| `Role` | One more value: `RECRUITER` |
| `Application` | An index on the last ten digits of the phone |

Positions, open and on hold stay on the opening. **Filled** and **Cancelled** are worked out: filled when every place has its first visit, cancelled when closed without. The limits for each stage and the required fields are settings.

### Release 25: migration `9m_field_offers`

| Change | Holds |
|---|---|
| `OfferPay` (new, one for an offer version) | Two sealed parts. **Terms:** base, variable, PF. **Apart:** TDS, agency fee |
| `OfferVersion.employerId`, `EmploymentPeriod.employerId` | The agency that employs them. Empty: us |
| `FirstVisit` (new) | Date, case number, who recorded it |
| `Replacement` (new) | Which place was opened again, for whom, by whom |

### Release 26: migration `9n_papers`

| Change | Holds |
|---|---|
| `Paper` (new) | One upload: which paper, the sealed file, issued and expires on, accepted or asked for again with the reason |
| `FieldIdentity` (new) | PAN, sealed, and a keyed fingerprint to find it again; Aadhaar's last four, sealed; consent, its words and time |
| `Pack` (new) | Who made it, for whom, when, and exactly what was in it |
| `Mandate.verification` | Police verification asked for, or not |

### Release 27: migration `9o_field_access`

| Change | Holds |
|---|---|
| `FieldSystem` (new) | Jatayu, Aastra: name, for which kind, which desk, the link to set a password |
| `AccountLine` (new) | One person in one system: ID and state |
| `AccountStep` (new) | One switch: to which state, asked, due, done by, proof |
| `TrainingDay`, `Handover` (new) | Day, picture, trainer; State Manager, yes or why not |

### Release 28: migration `9p_agencies`

| Change | Holds |
|---|---|
| `AgencyPerson` (new); `Role` gains `AGENCY` | Who signs in for which agency |
| `FieldItem.shutAt`, `Mandate.agencyId` | The switch; which agency works on it |
| `ImprovementPlan` (new) | Reason, targets, review date, the person's answer, outcome |
| `ExitTask` | A proof, for the exit interview |

## 5. The stages
One SQL expression gives each person's stage and the day they entered it. The list, the funnel, the person's page and the dashboard all use it, so they can't disagree.

| Stage | Left when | From release |
|---|---|---|
| Sourcing | Required fields are there | 24 |
| Round 1, Round 2 | Passed, with the picture | 24 |
| Selection form | Consent, and the papers for this stage are uploaded | 26 |
| Offer | Letter accepted; from 25 also salary recorded | 24 |
| Jatayu or Aastra ID | Issued, locked | 27 |
| Training access | Required papers accepted, access open for training | 27 |
| Training days | Both marked, each with a picture | 27 |
| Handover | The State Manager accepted | 27 |
| First visit or call | Recorded | 25 |

A stage appears with the release that brings it. Before that it is left out, not shown empty. In release 24 the last stage reads "Accepted".

- **The rounds are the role's hiring plan.** Turning field hiring on makes two roles, Field officer and Calling agent, each with two interview rounds that ask for a picture. HR names the interviewers.
- **Late** counts working days of the mandate's location, in the company's time zone, without days on hold. A round with its own number of days keeps that.
- **Leaving Sourcing happens in the save.** The save that fills in the last required field moves them into Round 1, through the function HR's press uses. If their email already belongs to an account, HR confirms it is them.
- **Their first password** is shown once to whoever saved, as HR sees it today. The person chooses their own at first sign-in. **A password a recruiter was shown is remembered as such, whoever has signed in since:** approving an offer replaces it, and HR gives the person a new one. So a recruiter can't sign the offer for them. The same account in a later job counts as unproven until HR has given a password.
- After they are in the rounds, only HR can change their email. Otherwise a recruiter could take the account.
- A pass always needs the picture. Turning somebody down who never came needs only the reason.
- More people ready than places is allowed, and shown.

### Exceptions
A fixed list says what can be excepted: more time at a stage, one missing field, one missing paper, one missing picture, a skipped training day. **A sign-off, a log line, consent and an accepted offer aren't on the list, so they can't even be asked for.** Nor are phone and email.

HR answers, never on their own request, and sets the last day. Nothing is switched off: the rule asks "is there an exception for this, today?". The day after, it applies again: the person goes no further and shows as late.

## 6. Part A

### Release 24: mandates and people
- **Mandates**: a list with places filled, days open, days to target, people in each stage. Filter by status, lender, state, assignee, kind.
- **From a sheet**: the steps of the asset import. Match the columns, see errors by row, save, undo. An unknown city or lender can be added from the preview. HR picks the role, legal entity and default location for the file. The sheet is saved whole or not at all; undo removes only mandates that have nobody in them, and names the others.
- **A person**: two groups of fields, needed now and the rest. It saves half-filled.
- **Same phone**: asked before saving, across all mandates and employees. HR sees who. A recruiter sees who only if that person is theirs; otherwise "Already known. HR can tell you more." HR decides whether it is a family phone.
- **HR's dashboard** gains four lines: past the target date, past a stage's time, exceptions to answer, mandates without an assignee. A recruiter's first page shows their own late people.
- Lines that exist today leave mandates out where they would count someone twice.

### Release 25: offers and the end
- **Salary** is typed beside the offer. The letter gets base, variable and PF from the first sealed part. The code that makes letters has no way to open the second (AC-8). A letter you upload yourself is yours to check: Axiom doesn't read it.
- **Off-role**: the offer names the agency as employer, and so does the record. One question, "do we employ them?", leaves them out of leave, attendance, policies to accept, and our letters. Headcount counts your own people and shows off-role beside it.
- **First visit**: HR records the date and case number, for someone who has joined. It can't be before the joining date or in the future.
- **Backed out** is worked out: accepted, then left before the first visit or before 30 days. The joining day is day 1. Someone whose last day is day 29 is on the list; day 30 is not.
- **Replace** opens their place again and links the two. A filled mandate opens again. It counts as replaced, not as a new request.
- **Figures**: funnel by stage, how long mandates are open, conversion by recruiter, agency, lender and state. Conversion is people added, offers accepted, first visits.

## 7. Part B: papers and the audit pack (release 26)
- **After the rounds, before the offer.** So nobody turned down in the rounds was ever asked (BR-7). A mandate's draft offer waits for this stage.
- The person sees the consent words first. Without a yes there is no upload, for them or for anyone helping them. The yes comes only from their own sign-in.
- Papers belong to the person in the mandate, not to the offer. After joining they show on the employee's record.
- **Aadhaar** takes pictures only, never a PDF. The page puts a bar on the picture, which the person moves over the first eight digits. What is sent is the covered picture; the original stays on the phone. HR confirms it. Text fields refuse a number that passes Aadhaar's own check digit.
- **PAN** is found again by its fingerprint, without opening any. The same PAN on two people stops the save, and HR looks.
- **Late verification** is worked out from the offer date: days left, day 8 to the lead.
- **Expiry**: 30 and 7 days before, then expired, on HR's dashboard, and on the State Manager's page from release 27. "No new cases" shows with it.
- **Pack**: pick → who is complete and what is missing → download. The list and the log are written before the first byte. More than 150 MB is split into numbered parts, and the page says so first. HR only.
- **Space.** I expect about 2.5 MB a person, so 1,000 people take 2.5 GB in the database and in every backup. The room on Railway is checked before this release.

## 8. Part C: access, training, first visit (release 27)
- **Each switch is a row**: wanted, due, done, proof. The line's state is the last one done. A desk does it by hand now; Part E will do the same rows by itself.
- Axiom shows the ID and the link to set a password. There is no field for a password anywhere (D4).
- Training opens only once required papers are accepted. Handover turns access on.
- **An account that should be off is found by asking**, not by trusting that somebody made a task: on for someone who has left, or whose exit says so. It is late at once (AC-9).
- **My training** and **My field team** are the trainer's and State Manager's pages. When a State Manager leaves, their waiting handovers go to HR.
- Accepting a handover also makes them the person's manager, from that day, through the change log that exists.
- The State Manager now records the first visit. HR still can.
- Someone hired again: their old ID is shown first.

## 9. Part D: agencies, plans, exits (release 28)
- **Agency people** use the recruiter's pages through the same gate, narrowed to people their agency brought. A mandate can have a recruiter and an agency.
- **The switch** is asked on every request, so shutting an agency out takes effect at the next click. Their people stay with the mandate.
- **90 days**: the first to save a phone, email or PAN keeps the person. The second is told only "already known", with a limit on tries, so the answer can't be used to fish.
- **Improvement plans**: reason, targets, 7 days. The person reads it and answers. On day 8 the State Manager closes, extends once, or proposes to end. Nothing ends by itself.
- **Exits** use today's exits. A State Manager's request arrives as a request; HR confirms. Access goes off at the end of the last day, or at once for termination and absconding. Before that HR can lock the account alone.
- The exit interview is a task with a proof. It holds nothing up.
- **Before this release: a review by somebody outside, and your lawyer's answers.**

## 10. Part E: access that switches by itself (release 29)
Shape only. The rows of Part C are carried out by a runner like the plan's, with one narrow key for each system. What fails is tried again and goes to the desk as today. Once a day both sides are compared. Which way, directly or through the directory, waits for a look at both systems, an outside review and your OK.

## 11. Pages

| Address | Who | Page |
|---|---|---|
| `/console/mandates` | HR, recruiter, agency | Mandates; late people on top |
| `/console/mandates/new`, `/import` | HR | One, or a sheet |
| `/console/mandates/[id]`, `/[id]/[person]` | HR, recruiter, agency | A mandate; a person and what is missing |
| `/console/mandates/figures`, `/backed-out`, `/exceptions` | HR; a recruiter sees their own | Numbers; who left; what was asked |
| `/console/mandates/setup` | HR | Lists, required fields, days for each stage (days: Company Admin) |
| `/console/packs` | HR | Audit packs |
| `/console/access` | HR | Accounts in Jatayu and Aastra |
| `/me` | The person | Consent and papers, on the phone |
| `/my/training`, `/my/field` | Trainer; State Manager | Section 8 |

Rounds, offers, joining and closing keep their pages; HR reaches them from the mandate. Existing components only. In the menu, Mandates sits under Hiring, and appears once field hiring is switched on in Settings.

## 12. Security

| Risk | Answer |
|---|---|
| A recruiter reaches someone else's mandate by its address | One gate, asked in every query. A test tries every page, action, count, search and file as every role |
| A page forgets the gate | The functions take the reader as their first argument and have no version without. HR's own pages stay shut to the new roles |
| A recruiter takes a candidate's account | They can't change the email or set a later password. Approving an offer replaces the password a recruiter was shown, also after somebody signed in with it. **What stays:** they could sign in before the person does, and give the consent for them. The log shows who was given the password. HR, who hands out the new one, could do the same, as today |
| A phone check tells who applied elsewhere | "Already known", no name, with a limit on tries |
| Salaries or papers leak from a copy of the database | Sealed, each bound to its own row. The key isn't in the database or the backups |
| Someone in HR reads papers out of curiosity | Only whoever may see the offer, and every opening has a log line. No line, no file |
| A pack goes to the wrong lender | It can't be stopped, only shown first and logged: who, for whom, what |
| An exception opens more than meant | It names one rule, one person, one last day |

An entry in `docs/SECURITY_REVIEW.md` before every release. Somebody outside before 28 and 29.

## 13. Speed
Under 2 seconds with 500 open mandates and 50,000 candidates, measured before release 24 on made-up data. Stages are counted in the database; only people still on their way are checked for lateness. A sheet of 1,000 mandates: preview and save each under 30 seconds.

## 14. Going back

| Release | Way back |
|---|---|
| 24 | First a script that switches recruiters' accounts off and takes the role away, because release 22 doesn't know it. Then redeploy 22. Mandates stay as openings |
| 25 | Redeploy 24. **Off-role people would then count as your own**, for leave too; the script lists them |
| 26, 27 | Redeploy the one before. Papers and account lines stay stored and sealed |
| 28 | A script switches agency people off. Then redeploy 27 |

## 15. Not building
Candidates from a sheet, a public page for mandates, scoring or ranking people, routes and maps, paying agencies, reading text out of papers, checking numbers with an outside service, several assignees, a stage somebody can set by hand.

## 16. Alternatives rejected
- *A module of its own for field hiring.* Two pipelines, two dashboards, two sets of bugs (D1).
- *Give recruiters the HR role with a filter.* Some 80 places in the code check for HR. One missed filter shows everything. A new role that opens nothing fails the safe way.
- *Store the stage.* Every paper, date and exception would have to remember to move it.
- *Papers on the offer.* They come before the offer, and an offer that is removed would take them along.
- *Count a joining as filled until Part C.* The number would change its meaning halfway.
- *Keep the uncovered Aadhaar until HR looks.* Then it was in the database, and in that night's backup.
