# FEATURE SPECIFICATION (two shippable parts)

Status: Approved
<!-- Approved by the owner on 2026-12-30, with the defaults in its open questions. Each release still needs the owner's OK. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md) (FR-020, FR-021, FR-100 in part). Builds on [openings](../openings/SPEC.md), [hiring-drives](../hiring-drives/SPEC.md), [interview-scheduling](../interview-scheduling/SPEC.md) and [offer-and-join](../offer-and-join/SPEC.md). [Field hiring](../field-hiring/SPEC.md) uses it.

## 1. Feature Name
The hiring plan: each role's rounds, and moves that happen by themselves from sourcing to closure.

## 2. Problem
- HR builds the rounds again for every opening, though a role is nearly always hired the same way.
- After each test and interview, somebody has to notice, decide and press. People wait for that, not for the next round.
- Setting an interview means asking the interviewer, asking the candidate, and typing the answer.

## 3. User Stories
- As HR, I want to set once how a role is hired, so that every opening for it starts ready.
- As a candidate who passed the test, I want the interview offered at once, and to say whether the time suits me.
- As an interviewer, I want times I can really do, held in my calendar, and one press to confirm.
- As HR, I want to be asked only where a person must decide.

## 4. What is there today

| Step | Today |
|---|---|
| Rounds with tests, interviews and criteria | Built, for each opening by hand |
| Scoring a test | Automatic |
| Moving on after a test or an interview | HR presses, always |
| Interviewer's free time checked, calendar blocked, Meet link | Built, with Google Calendar connected; on hold by the owner |
| Interview set without Google Calendar | Built; HR types the time |
| Interviewer or candidate confirming a time | Missing |
| Offer accepted → joining starts | Automatic |
| Closing an opening when it is filled | HR presses |

## 5. Decisions

**From the owner (2026-12-30):** each role has its interview strategy and rounds; stages move by themselves or by HR; whoever qualifies in a test gets an interview, with the calendar blocked and both the interviewer and the candidate asked to confirm date and time; the same for each stage until closure.

**This replaces two earlier rules:** "no automatic shortlisting by cut-off" (hiring-drives) and "HR's decision is the only gate to the next round" (interview-scheduling BR-005). Both stay the rule wherever a round is set to "HR decides".

**Proposed, approved with this spec**

| # | Decision | Why |
|---|---|---|
| D1 | Each round says who moves people on: **by itself** or **HR decides**. To start with: tests move by themselves, interviews wait for HR. | A score is a fact. An interview is a judgement, and a second look costs a minute. |
| D2 | **Moving forward can be automatic. Turning down never is.** Whoever falls short waits on a list, and HR turns them down, several at once if they like. | A wrong step forward costs an hour. A wrong rejection costs a person, and nobody finds out. |
| D3 | A test moves somebody on only if it was finished, is at or above the pass mark, and has no proctoring warning waiting for review. | A pass mark reached by cheating isn't one. |
| D4 | A role's plan is copied to a new opening. Changing the plan later doesn't change openings that run. | Nobody's rules change halfway. |
| D5 | Axiom proposes one time and holds it. **Both must confirm** before it is an interview. | As you asked. |
| D6 | It works inside Axiom without Google Calendar. With it, the hold also blocks the interviewer's own calendar. | The calendar connection can come back when you are ready. |
| D7 | Campus drives stay as they are unless HR gives them a plan. | They choose the best of many, not all above a mark. |
| D8 | No AI in any of it. The rules are the ones HR set, and each move says which rule made it. | It can be explained to a candidate. |

## 6. Functional Requirements

### Part A: The plan and the moves
- **FR-A1** A job role holds a plan: its rounds in order. A test round has a test and a pass mark; an interview round has criteria, length, who may interview, and whether a picture is needed as proof. Each has a time limit and who moves people on.
- **FR-A2** A new opening for that role starts with the plan. HR can change it for that opening before anyone is in it.
- **FR-A3** What moves by itself, and what waits:

| From → to | By itself when | Otherwise |
|---|---|---|
| Sourcing → first round | The required details are filled in | HR moves them |
| Test → next round | D3 is met | Below the mark, or a warning: HR's list |
| Interview → next round | The round is set to "by itself", the interviewer says Hire, and every rating is 3 or more | HR reads the scorecard and decides |
| Last round → offer | A draft offer is made with what is known | HR fills in the salary; a second person approves, as today |
| Offer accepted → joining | Always, as today | |
| Papers, tasks and training done → ready to join | All are done | What is missing shows to its owner |
| Places filled → closure | See FR-A6 | |

- **FR-A4** HR can move anyone on, back or out by hand at any time, with a reason. The plan never undoes what a person decided.
- **FR-A5** If a result changes after an automatic move (a retest, a warning confirmed later), the person is held where they are and HR is asked.
- **FR-A6 Closure.** When every place is filled, no new interview or offer starts, and the job page takes no more applications. HR gets one page: who joined, who is still in the rounds, who wasn't decided on. They are turned down or kept for another opening, then the opening closes.
- **FR-A7** HR can pause the moves for one opening or one person. People keep their place.
- **FR-A8** Each person's trail shows every move: when, from where to where, and "by the plan: 72, pass mark 60" or who did it.

### Part B: Interviews that arrange themselves
- **FR-B1** An interviewer says when they take interviews (for example Tuesday and Thursday, 2 to 5) and how many a day at most.
- **FR-B2** When someone enters an interview round, Axiom picks an interviewer from those named for it: free in Axiom, free in their calendar if connected, not on leave, and with the fewest interviews that week. It proposes the first time from the next working day on, and holds it.
- **FR-B3** Both are asked to confirm: the interviewer on My interviews, the candidate on their own status page.
- **FR-B4** Either can choose another time from up to six that suit the interviewer. The other is asked again. After three rounds of this it goes to HR.
- **FR-B5** Once both have confirmed, it is booked: the calendar entry and Meet link where Google Calendar is connected, otherwise HR's or the interviewer's own link.
- **FR-B6** An interviewer who doesn't answer in one working day: the next one is tried. A candidate who doesn't answer in two: HR is told, and the held time is given back.
- **FR-B7** Either can ask to move a booked interview until 4 hours before. After that HR does it.
- **FR-B8** Afterwards the interviewer fills in the scorecard. Not done by the end of the next working day, it shows as late on the dashboard. A candidate who didn't come is marked so, and HR decides.
- **FR-B9** HR can choose the interviewer and time by hand, as today.
- **FR-B10** The dashboard gains: waiting for a confirmation, no interviewer free, and below the mark, waiting for HR.

**How people hear of it.** WhatsApp and email are the next phase. Until then the interviewer sees a count in the menu, and HR gets a message to copy to the candidate with their link. Where Google Calendar is connected, Google sends the invitation itself.

## 7. Business Rules
- **BR-1** Nobody is turned down, rated or offered a job without a person deciding.
- **BR-2** Nobody interviews someone they referred, or themselves.
- **BR-3** One interviewer has one interview at a time, held ones included.
- **BR-4** An automatic move does exactly what HR's press does: the same checks, the same log.
- **BR-5** Each move happens once, also when two things finish in the same second.
- **BR-6** A candidate sees their stage and their own times. Never a score, a mark needed, a rating or another candidate.

## 8. User Journeys
1. **Straight through.** Ravi scores 72 with a mark of 60 → Axiom holds Thursday 2 pm with Neha → both confirm → Neha says Hire → HR moves him on → a draft offer waits → HR adds the salary, a second person approves → he accepts → joining starts.
2. **Another time.** Thursday doesn't suit Ravi → he picks Friday 3 pm from the list → Neha confirms.
3. **Below the mark.** Asha scores 58 → she waits on HR's list → HR looks at her experience and moves her on, with a reason.
4. **Filled.** The fifth of five joins → four people are still in the rounds → HR keeps two for the next opening, turns down two, and closes.

## 9. Edge Cases
- No interviewer is named, or none is free for ten working days: HR is told at once.
- The interviewer leaves, goes on leave, or disconnects the calendar: their held and booked times go to HR or the next interviewer.
- Google Calendar can't be reached: the hold stands in Axiom, and the entry is tried again. No time is lost or booked twice.
- Two people are offered the last free time at once: one gets it, the other the next.
- The candidate withdraws: the held time is given back.
- A candidate confirms from an old page after the time changed: told so, and shown the new one.
- A person is in two openings: their times don't overlap.
- A place reopens after closure: HR opens it again; nobody is taken back by themselves.
- A plan with one round, or none: allowed.

## 10. Data Requirements
Shape only; DESIGN.md settles it. New: a plan for each role with its rounds; an interviewer's hours; a proposed time with who confirmed. More on: a round (pass mark, who moves, time limit), a decision (made by the plan, and by which rule). One added migration for each part.

## 11. API Requirements
Server actions for signed-in people. The candidate's confirmation goes through their existing private status page, limited in how often it can be tried. A clean-up that runs already looks after holds that ran out.

## 12. Acceptance Criteria
- **AC-1** Someone at the pass mark moves on; one point below doesn't, and is never turned down by itself.
- **AC-2** Someone with a warning waiting for review is never moved on by the plan.
- **AC-3** 100 people finishing a test in the same minute each move once. Each is offered a time or shown to HR as waiting for one.
- **AC-4** No interviewer is held or booked twice for one time, by the plan, by hand, or both at once.
- **AC-5** An interview is booked only once both have confirmed that same time.
- **AC-6** Changing a role's plan changes no opening that runs.
- **AC-7** With every round set to "HR decides", an opening behaves exactly as today. Its existing tests pass unchanged.
- **AC-8** When the places are filled, no more interviews or offers start, and nobody is left without a decision when the opening closes.
- **AC-9** A candidate finds no score, mark or rating, by page or direct request.
- **AC-10** Every new page and action is in the two-company test, and works at 375 px and by keyboard.

## 13. Non-Functional Requirements
A move shows within a minute of what caused it. Everyday pages under 2 seconds with 200 openings and 20,000 applicants. A security review for Part B, because candidates act without a full sign-in. No new packages.

## 14. Open Questions
Each has a default.
1. **May Google Calendar come back?** You put it on hold on this project. *Default: Part B is built to work without it, and you switch it on when ready.* It also needs each interviewer to connect once.
2. **May an interview move someone on by itself?** *Default: HR decides; you can switch it on for a round.*
3. **Is a list for HR right for people below the mark?** *Default: yes (D2).*

## 15. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. Each release needs the owner's OK.
