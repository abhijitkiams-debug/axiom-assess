# FEATURE SPECIFICATION (five shippable parts, and a next phase)

Status: Approved
<!-- Approved by the owner on 2026-12-30, with the defaults in its open questions. Each release still needs the owner's OK. -->
<!-- Written 2026-12-30 from the owner's document "PRD: Field Officer/Calling Agent Sourcing Portal" (v5). Rewritten the same day with the owner's answers. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md) (FR-015, FR-034, FR-075, FR-080 to FR-083). Goes with [hr-home](../hr-home/SPEC.md), whose sections and dashboard it fills, and [hiring-plan](../hiring-plan/SPEC.md), which moves people through the stages. Every point of the document, and where it is handled: [COVERAGE.md](COVERAGE.md).

## 1. Feature Name
Field hiring: from a lender's request to the first visit or call.

## 2. Problem
Field officers and calling agents are hired in numbers, against a lender's request, through recruiters and agencies. A place counts as filled only once the person has made a first visit or call. Lenders ask for each person's papers later. Today none of this is in one place, and access to Jatayu and Aastra can outlive the person.

## 3. Scope

### In scope
- **Part A: Mandates and candidates** (6A). Useful alone.
- **Part B: Papers and the audit pack** (6B).
- **Part C: Access, training, handover, first visit** (6C).
- **Part D: Agencies, improvement plans, exits** (6D).
- **Part E: Access that switches by itself** (6E). Nothing else waits for it.

### Next phase, by the owner's word
WhatsApp and email. Section 6F lists every message, so none is lost.

### Out of scope
- Allocating cases, and the visits and call records themselves. That is Jatayu's and Aastra's work.
- Working out pay and tax, and paying people or agencies. That is payroll.
- Checking an Aadhaar, PAN or DRA number with an outside service.
- Deciding, scoring or rejecting by AI.

## 4. Decisions

**From the owner (2026-12-30)**
- People are **on-role** (ours) or **off-role**: contractual, on an agency's payroll. Both are hired here.
- Jatayu and Aastra are our own systems. The goal: joining gives access by itself, through the active directory. It may be skipped if it makes this too complex.
- Salary and tax belong to payroll. PAN, Aadhaar and police verification belong to joining. Police verification is **optional**.
- WhatsApp and email: next phase.
- The proposed time for each stage stands (section 5).

**Proposed, approved with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | A mandate is an **opening** with more fields, not a second thing beside it. For field hiring the page says "Mandate". | One pipeline, one funnel, one dashboard. |
| D2 | Field hiring is switched on for an opening. Campus and office jobs stay as they are. | Nobody else gets the extra fields. |
| D3 | Access is issued **after the offer is accepted**. The document has it one step earlier. | Otherwise somebody holds an account without having accepted. |
| D4 | **Axiom never keeps or sends a password** of Jatayu or Aastra. It keeps the ID and its state. The person sets a password from that system's own link, or signs in with the directory. | A password in a chat message stays there for good. |
| D5 | Parts A to D use tasks with a due time and proof for each switch of access. Part E replaces the hand work, on the same steps. | Useful at once; the connection can't delay it. |
| D6 | Police verification is a choice for each mandate: not asked, or asked. Where asked, the document's 7 days, list, escalation and expiry apply. | Optional, as you said, while a lender that wants it gets it. |
| D7 | Base, variable and PF are the offer. TDS and the agency's fee are kept beside it for payroll and **never appear on the person's letter**. | TDS is worked out from pay and tax rules; the fee is between you and the agency. |
| D8 | Money, PAN and Aadhaar are sealed. HR who may see the offer can read them; every opening is logged. Interviewers, trainers and State Managers can't. An agency can enter them and not read them back. | The most sensitive data in Axiom so far. |
| D9 | For Aadhaar, Axiom keeps the last four digits and pictures with the first eight covered. An uncovered picture is refused. | A masked number beside a full picture masks nothing. |
| D10 | An off-role person gets a record with the agency as employer: papers, access, training, manager, improvement plan and exit. Not leave, payroll or our letters. | They work with us and are paid elsewhere. |
| D11 | HR decides on ending a job. A State Manager proposes it; a deadline or an absence never does it by itself. | Only a person decides about a person. |
| D12 | Agencies come after Part A has run with your own recruiters. | They are outsiders inside the system: the largest risk here. |

## 5. The stages
Time is in working days, for one person at one stage. Company Admin can change each; look at them again after a month of data.

| # | Stage | Left when | Moves on | Time |
|---|---|---|---|---|
| 1 | Sourcing | The required fields are filled in | By itself | 3 |
| 2 | Round 1 | Picture as proof; selected, or rejected with a reason | By the role's plan | 2 |
| 3 | Round 2 | Picture as proof; selected, or rejected with a reason | By the role's plan | 2 |
| 4 | Selection form | Consent given; the papers for this stage uploaded | By itself | 3 |
| 5 | Offer | Letter and salary recorded; accepted | By itself once accepted | 2 |
| 6 | Jatayu or Aastra ID | ID issued, locked | By itself once issued | 1 |
| 7 | Training access | Required papers accepted; ID opens for training | By itself | 1 |
| 8 | Training days 1 and 2 | The trainer marks each, with a picture | By itself | 3 |
| 9 | Handover | A State Manager is named and accepts | By itself once accepted | 2 |
| 10 | First visit or call | Access on; first visit or call recorded | Fills the place | 3 |

The rounds, who moves people on, and how interviews are arranged and confirmed come from the role's [hiring plan](../hiring-plan/SPEC.md). Moving on can be automatic; turning down never is.

In all, 22 working days. Past its time a person turns red, for the assignee and the lead.

## 6. Functional Requirements

### Part A: Mandates and candidates
- **FR-A1** A mandate has: its own ID, kind (field officer or calling agent), state, city, lender, number of positions, assignee, open date, target date, priority, status (Open, On hold, Filled, Cancelled).
- **FR-A2** Lenders and states are lists HR keeps.
- **FR-A3** Mandates come in from a sheet and are assigned in the same step, with preview, errors by row and undo.
- **FR-A4** A recruiter sees and works only on mandates assigned to them. The HR lead sees and assigns all.
- **FR-A5** A candidate has: name, phone, email, state, city, date of birth with the age worked out from it, highest education, DRA status and number, years of experience in all and in collections, last organisation and its type (bank, NBFC, agency, fintech), last drawn salary, main experience (buckets, NPA, write-off), and source (which recruiter or agency). HR chooses which are required.
- **FR-A6** Nobody leaves Sourcing with a required field empty.
- **FR-A7** The same phone, or the same PAN once it is known, is pointed out across all mandates and employees before saving. A family may share a phone, so HR decides there; a PAN can't belong to two people.
- **FR-A8** Round 1 and Round 2 need a picture as proof before a result is saved.
- **FR-A9** The salary offered has base, variable, TDS and PF (yes or no, with its amount) in rupees, and the agency's fee in percent. D7 says who sees what.
- **FR-A10** The offer letter is uploaded, or made from a template as today.
- **FR-A11** **Exceptions.** Whoever is stuck on a rule can ask for an exception with a reason: more time, a missing paper, a skipped step. The HR lead approves or refuses. It is dated, ends on a day, and is logged. A sign-off, a log line or somebody's consent can't be skipped.
- **FR-A12** The dashboard gains, for field hiring: the funnel by stage, how long mandates have been open, how many are past their target date, people past a stage's time, and conversion by recruiter, agency, lender and state.
- **FR-A13** **Backed out**: a list of everyone who accepted and left before 30 days in the job, or before the first visit, with when and why. HR can press "Replace", which opens the place again, marked as a replacement and linked to who left. It isn't counted as a new request.

### Part B: Papers and the audit pack
- **FR-B1** Consent, with its words and time, comes before the first upload.
- **FR-B2** Axiom starts with these papers. HR can change the list.

| Paper | Also asked | Required |
|---|---|---|
| Aadhaar, front and back | Last four digits; pictures covered (D9) | Yes |
| PAN | Number | Yes |
| Resume | | Yes |
| Highest education | | Yes |
| 10th or 12th marksheet | | Yes |
| Driving licence | Expiry date | Field officers |
| DRA certificate | Certificate number | If they say they hold one |
| Police verification | Issued on, expires on | Only where the mandate asks for it |

- **FR-B3** HR accepts each paper, or asks for it again with a reason. Training access waits for the required ones.
- **FR-B4** Where police verification is asked for, it may come up to 7 days after the offer, and training goes on meanwhile. "Verification due" lists who owes one and how many days are left. On day 8 it goes to the HR lead, who gives more time (FR-A11) or stops the joining.
- **FR-B5** A police verification or licence shows 30 and 7 days before it expires, then as expired until replaced. Someone whose verification has expired is marked "No new cases" for HR and their State Manager. Jatayu itself refuses new cases once Part E is there.
- **FR-B6** **Audit pack**: pick a lender, a state or a person → see who is complete → one press downloads a file with a folder for each person and a list. Each pack records who made it, when, who it is for and what was in it.

### Part C: Access, training, handover, first visit
- **FR-C1** Each person has one line for each system: ID, state (locked, training, on, off), who changed it and when. A desk is given the task for each change, with proof.
- **FR-C2** A trainer sees only people in training: name, phone, which day. They mark day 1 and day 2, each with a picture.
- **FR-C3** HR names the State Manager, who accepts or says why not.
- **FR-C4** The State Manager confirms the first visit or call, with its date and case number. That fills the place.

### Part D: Agencies, improvement plans, exits
- **FR-D1** An agency has a name, a contact, people who sign in, and a switch that shuts all of them out at once.
- **FR-D2** Agency people do what a recruiter does, on mandates given to their agency: add people, complete details and papers, and move them on once a stage's condition is met. They see only their own mandates and people. No scorecard, internal note or other agency.
- **FR-D3** The first to bring a person keeps them for 90 days. A second is told only that the person is already known.
- **FR-D4** An improvement plan has a reason, measurable targets and a review date, 7 days by default. Access stays on. The person sees the plan and can answer.
- **FR-D5** On day 8 the State Manager must choose: close it with its outcome, extend it once by 7 days, or propose to end the job. Until they do, it is late on their list and on HR's.
- **FR-D6** A State Manager can raise an exit for their own people, with the kind and the reason. HR confirms it.

| Exit | Needed | Access to Jatayu and Aastra |
|---|---|---|
| Resignation | Last working day, reason, exit interview with proof | Off at the end of the last working day |
| Termination | Reason, exit interview with proof | Off at once when HR confirms |
| Abscond | As termination | Off at once when HR confirms. Until then HR can lock it, without ending the job |

- **FR-D7** A missing exit interview delays neither the end of access, the exit nor the letters. It stays an open task.

### Part E: Access that switches by itself
- **FR-E1** Each step above switches the account in Jatayu or Aastra: created and locked after the offer, opened for training, on at handover, off at exit. No hand work, no password in Axiom.
- **FR-E2** The first visit or call comes back from Jatayu or Aastra and fills the place. The State Manager only confirms what doesn't come.
- **FR-E3** An expired verification stops new cases there.
- **FR-E4** If a system can't be reached, Axiom keeps trying, shows it as late, and gives the desk the task instead. Turning access off is never dropped in silence.
- **FR-E5** Once a day Axiom compares both sides and lists every account that is on for somebody who has left.

Two ways to build it; the design will settle which, after a look at both systems:

| Way | For | Against |
|---|---|---|
| Axiom speaks to Jatayu and Aastra directly | Handles "training", "locked" and first visits. No account elsewhere | Each needs a small, protected door for it |
| Through the active directory: Axiom puts people in a group, the systems follow it | One sign-in and one switch for every system | Each field officer needs a directory account; both systems must sign people in with it; groups alone don't bring first visits back |

**Advice:** build A to D first, then E directly, and add the directory if both systems already use it.

### 6F. Next phase: messages
Every message goes by WhatsApp and email, with its delivery logged. Until then Axiom shows each as something due, and gives the words to copy.

| When | To | Says |
|---|---|---|
| ID issued | The person | Their ID and the link to set a password. No password |
| A stage is past its time | Assignee | Who, and how late |
| Verification due | The person, daily; the lead on day 8 | What is missing and by when |
| 30 and 7 days before a paper expires | The person, State Manager | Which paper |
| Improvement plan starts, ends | The person | Issue; outcome |
| Resignation | The person | Acknowledgement and handover steps |
| Termination | The person | Notice |
| Abscond | The person, by automatic email | As termination |

## 7. Business Rules
- **BR-1** A place is filled by a first visit or call, never by a joining date.
- **BR-2** Nobody trains, is handed over or gets access without an accepted offer.
- **BR-3** Nobody marks their own training, first visit or plan, or approves their own exception.
- **BR-4** Turning somebody down, and ending a job, are decided by a person, with a reason.
- **BR-5** Papers of people not hired go on the date fixed for the mandate, as today.
- **BR-6** Every opening of a paper or a sealed detail, each pack and each change of access is logged.
- **BR-7** Rejected candidates never have PAN or Aadhaar asked of them: both come at stage 4, after the rounds.

## 8. User Journeys
1. **Mandate.** Ops uploads 40 from a lender → matches the columns → two rows have an unknown city → fixes them → each recruiter sees their own.
2. **Join.** Sana passes two rounds, each with a picture → gives consent and uploads papers on the phone → signs the offer → her ID is issued → trains for two days → the State Manager in Pune accepts → her first visit is recorded → the place is filled.
3. **Back out.** Sana leaves on day 19 → access goes off → she is on the Backed out list → HR presses Replace.
4. **Audit.** A lender asks for its people in Gujarat → 31 of 33 are complete → HR gets the two → downloads the pack → the log shows who made it and for whom.

## 9. Edge Cases
- One person brought by a recruiter and an agency on the same day: the first saved counts.
- A mandate put on hold with people halfway: they stay, clocks stop, HR sees them.
- More people ready than places: allowed, and shown.
- A verification that comes back with a concern: HR decides, with a reason.
- A State Manager who leaves with handovers waiting: they go to HR.
- Somebody hired again with an old ID in Jatayu: the old line is shown first.
- Somebody moving from off-role to on-role: a new employment period on the same record.
- A pack for 500 people: made in parts, or refused with the limit, never cut short in silence.
- An agency shut out while it holds candidates: they stay with the mandate.

## 10. Acceptance Criteria
- **AC-1** HR lead, recruiter, agency, interviewer, trainer and State Manager each see and do only what sections 4 and 6 name, by page, count, search, download and direct request.
- **AC-2** 1,000 mandates with 20 bad rows flag exactly those 20 and save nothing until confirmed.
- **AC-3** Places filled, open and replaced match a sheet worked out by hand, also after leaving on day 29, 30 and 31.
- **AC-4** Every stage in section 5 refuses to be left before its condition is met, and turns red on the right day across weekends, holds and time zones.
- **AC-5** An exception opens only the rule it names, for the person it names, until its day.
- **AC-6** A pack holds exactly the files listed, for exactly the people picked, and its log line can't be left out.
- **AC-7** No password of another system, and no whole Aadhaar number, is found in the database, files or logs.
- **AC-8** TDS and the agency's fee are never in a letter, nor in anything the person can open.
- **AC-9** After an exit, no account can stay on unseen. For Part E, also when Jatayu or Aastra can't be reached.
- **AC-10** Every new page, action and file is in the two-company test; every page works at 375 px and by keyboard; all existing tests pass.

## 11. Data Requirements
Shape only; DESIGN.md settles it. New: lender, state, agency and its people, salary offered, exception, account line, training day, handover, first visit, improvement plan, audit pack. More on: opening, candidate profile, document, employment (on-role or off-role, and whose), exit. One added migration for each part; each table carries its company and its lock.

Until now the importer named and skipped salary and PAN columns (hrms-foundation FR-B21). That stays as it is; those columns move in with payroll.

## 12. Non-Functional Requirements
Everyday pages under 2 seconds with 500 open mandates and 50,000 candidates. Uploads work on a slow phone. A security review before each part, and one by somebody outside before agencies sign in and before Part E. No new packages expected in Parts A to D.

## 13. Risks

| Risk | Answer |
|---|---|
| Identity papers or salaries leak | Sealed, narrow access, a log line for every opening, deletion on time |
| An agency sees another's people | D12, AC-1, outside review |
| Access stays on because a task was missed | Late at once on the dashboard; the daily comparison in Part E |
| Axiom can switch access in two other systems, so whoever breaks into it could too | A narrow key for each system, outside review, every switch logged |
| First visits are recorded that never happened | Case number and date; from Jatayu itself in Part E |

## 14. Open Questions
None blocks Parts A to D.
1. **Off-role people: is D10 right?** Default: papers, access, training, plan and exit; no leave, payroll or letters.
2. **Before 30 days, counted from what?** The document doesn't say. Default: from the joining date.
3. **For Part E:** which directory you use, whether Jatayu and Aastra sign people in with it, and who looks after them.

**For your lawyer, before Parts B and D**
4. What must happen before a job ends for staying away, or after a 7-day plan.
5. Keeping identity papers, covering them, how long, and sharing them with lenders. Read the lender contracts first.

## 15. Order
After hiring-plan: A → B → C → D → E, then messages. Each is its own release and OK.

## 16. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. Each release needs the owner's OK.
