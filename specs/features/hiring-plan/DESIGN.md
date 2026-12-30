# DESIGN: The hiring plan

Status: Approved by the owner, 2026-12-30
Spec: [SPEC.md](SPEC.md) (approved 2026-12-30). Plan: [PLAN.md](PLAN.md). Tasks: [TASKS.md](TASKS.md). Decision record: [ADR-012](../../../docs/decisions/ADR-012-the-plan-moves-people.md).

## 1. The idea
**The plan is one more pair of hands, with fewer rights than HR.** Every 30 seconds it looks for people whose next step is certain, and takes that step the way HR's press does: same checks, same lock, same log. Whatever isn't certain, it leaves on HR's list with the reason.

It can move people forward, propose a time, and write a draft offer. It has no code that turns anyone down.

**An opening is on the plan when at least one of its rounds moves people by itself.** Every opening and drive that exists today has none, so nothing changes for them on the day of release (AC-7).

## 2. Data

### Part A: migration `9j_hiring_plan`

| Change | Holds |
|---|---|
| `PlanRound` (new) | A job role's rounds: order, title, kind, test, pass mark, criteria, length, who may interview, picture needed, days allowed, who moves people on |
| `DriveRound` | The same settings, copied. Empty for old rounds, which means "HR decides" |
| `RoundDecision.rule` | What the plan went by: `{ "score": 72, "mark": 60 }` |
| `Drive.movesPausedAt`, `Application.movesPausedAt` | Pause for an opening or drive, and for one person |
| `Application.keepText`, `keepAt` | Their yes to being kept for another job, in the words they saw |
| `Application.linkById` | Who in HR made the present private link. Such a link can't set a password |
| `InterviewProof` (new) | The picture for one interview, sealed. Goes when the interview goes |
| `AuditLog` | An index on the record it is about, for each person's trail. Pays off TECH_DEBT 16 |

Every new column on an old table is empty by default, and empty means "as today". So the record-by-record comparison before and after the release still holds.

`decidedById` stays required. The plan signs as `plan`, so release 20 can still read every row if we go back.

### Part B: migration `9k_interview_times`

| Change | Holds |
|---|---|
| `InterviewHours` (new) | An interviewer's days and hours, most a day, own meeting link |
| `InterviewBooking` | A new state, **held**; who said yes and when; when the question was asked; how many times it changed; who didn't answer; why it went to HR; didn't come |
| Two database rules | No interviewer, and no candidate, may have two interviews that overlap, held ones included |

A held time is the same row as the booking. There is only ever one time per person and round, and every check that looks for clashes sees it.

## 3. The plan at work (Part A)

### Setting it
- Job roles → a role → **Hiring plan**. Rounds in order; each says in a sentence what will happen: "At 60 or more, people go to the next round by themselves."
- A new opening copies its role's plan. An opening or campus drive without rounds gets a button, **Use the role's plan**.
- It can be changed until the first person is moved in. After that, only who may interview and the days allowed can change, because interviewers leave.
- **The pass mark is on the score HR already sees.** For a test of reasoning only, that is the IQ number (55 to 160), not a percentage. The form says which, and refuses a mark the test can't reach.
- Turning it on says how many will move: "12 people who applied will go to round 1 within a minute."

### Deciding
One pure function answers for a finished test, and everything calls it: the moves, the list, the hold.

| It says | When |
|---|---|
| **Move on** | Finished, at or above the mark, every medium or high warning looked at and dismissed |
| Below the mark | Finished, under it |
| Warning | One waits for review, **or was confirmed**, or the recording was already deleted |
| Not finished | Under way, ended by the invigilator, made invalid, or a retest is open |

- **Held is not stored (FR-A5).** If the plan moved someone and the same question now gets another answer, they are held: the plan goes no further and HR is asked. If the answer turns good again, the hold is gone.
- An interview moves someone on when its round is set to "by itself", the interviewer says Hire, and no rating is under 3.
- **HR's word stands (FR-A4).** The plan only acts where nobody has decided. When HR moves someone back, the plan is paused for that person until HR presses **Let the plan go on**.
- In a campus drive on the plan, HR moves someone out with "Not shortlisted". Pausing one person is for openings; a whole drive can be paused.

### From applying to round 1
Applicants enter by themselves when round 1 is set to "by itself", the same setting that moves them on from it.

Name, email, phone and resume are the required details. Field hiring adds its own.

The plan leaves someone to HR when their email already has an account, belongs to staff or was used twice for this job; when round 1's test has closed; or when they couldn't choose a password themselves (added by HR, or holding a link HR made).

**The password.** Today HR sees a new password once and passes it on. With nobody pressing, nobody would see it. So the applicant's own status page gets **Choose your password**. It works only for an account that this very application made, and only until the first sign-in. After that, HR resets it as today.

**Never through a link HR made.** HR can make someone a new link today. If that link could set a password, one person in HR could sign an offer as the candidate. So only the link the applicant got when applying can. Everyone else, people HR adds by hand included, gets the password from HR as today, and approving an offer still replaces it.

### The last round → a draft offer
Whoever is selected in an opening on the plan gets a draft with what is known: name, title, legal entity, location, department, type. HR adds the salary and the letter; whoever does can't also approve.
- No draft when the opening has no legal entity, or when every place already has someone with an offer. They wait on HR's list instead.
- A draft nobody has touched doesn't tie HR's hands. Moving the person back removes it. It is ended first and then deleted, because the database keeps any offer under way.
- Whoever had an offer from this job before never gets a second draft by itself.

### Joining, and closure
- **Ready to join** shows on a joiner when details, papers and tasks are done and no check or hold is open. Worked out, not stored. Tasks count when they are due on or before the first day.
- **Filled** means as many have joined as there are places. An opening on the plan then takes no applications, sets no interviews and starts no offers. Openings not on the plan behave as today.
- **Close this job** is one page: joined, still in the rounds, not decided. HR turns people down or keeps them, then closes. From this page it doesn't close while someone has no answer.
- **Keeping someone needs their yes.** What they agreed to covers "this job". Their status page says the job is filled and asks whether their details may be kept for another. Only after a yes can HR add them elsewhere. Without one, everything is deleted when it was promised.

### Settled while building tasks 8 and 9
- "On the plan" means at least one round moves people by itself. Only then does a filled job stop; adding a place starts it again. An interview that is already set can still be moved, and a draft that is already there can go on.
- **Kept is "Place filled".** In a job on the plan, turning someone down with that reason is what makes their page ask. No new reason, nothing new in the database. Any other reason: nobody is asked.
- No answer is a no. After a yes the page offers "Take it back", which also withdraws them from the jobs HR added them to since, unless an offer is under way there.
- A yes changes no deletion date. The first application goes on its day; the new one follows the new job, with its own link.
- A job on the plan can't be closed by HR while someone has no answer, wherever the press comes from. The clean-up after a year without activity still closes it.
- **The picture.** Whoever may send the scorecard adds it, from the start of the interview until HR decides. Without it a round that asks for one takes no scorecard, and the plan moves nobody. It goes with the interview, and at once when the person withdraws. A picture from before the interview's time doesn't count.
- **The dashboard line** lists each person once: a changed result comes first, then the test or interview, then the days allowed. Those take working days of the job's place, and count again after a retest. Applicants not yet in round 1 stay on their own line. A filled job is one row that leads to closing it.

### Each person's trail
Read from the log: when, from where to where, who, or "By the plan: 72, pass mark 60". HR only.

## 4. Interviews that arrange themselves (Part B)

| Step | What happens |
|---|---|
| **Pick** | From the next working day, up to ten ahead: among those named and free that day, whoever has the fewest interviews that week, at their first free time |
| **Free** means | Inside their hours; under their most a day; no interview, held or booked; not on approved leave; a working day where the job is; not the person's referrer; candidate free too |
| **Hold** | The time is theirs. Both are asked |
| **Another time** | Either picks from up to six. Their pick is their yes; the other is asked again. After three changes, HR |
| **Both said yes** | Booked, with the interviewer's own link, or "link to follow" and a line for HR |
| **Interviewer silent** 1 working day | The next one is tried. None left: HR |
| **Candidate silent** 2 working days | The time is given back, HR is told |
| **The time comes before both answered** | Given back and proposed again; it counts as one of the three changes |
| **Move a booked one** | The same list, until 4 hours before. The old time is given up at once, and the page says so first |
| **Afterwards** | Scorecard, or **Didn't come**. HR decides |

- **A yes names the time it is for.** From an old page it is refused, and the new time shown (AC-5).
- An interviewer without hours is never picked. The plan's page names them.
- If an interviewer leaves, is switched off or goes on leave, a held time goes to the next interviewer and a booked one to HR.
- HR can always set it by hand. That ends the asking.
- Someone turned down or withdrawn: the time is given back.
- Times are Indian time, as interviews are today.

**Where people answer.** The interviewer: My interviews, with a number in the menu. The candidate: their status page, or their home page when signed in, which campus students use too. HR gets the message to copy; Axiom keeps no copy of a private link, so the message leads to the sign-in page.

**A scorecard is late after one working day** (FR-B8). Today's usual limit is two. The new usual is one; a company that set its own keeps it.

### Google Calendar: its own release
You put it on hold, and it can't be tried without your account. So Part B ships without it, and the calendar follows as release 23 when you switch it on: one question to Google for all ten days, the hold blocks the time, a yes from both turns it into the invitation with Meet. If Google can't be reached, Axiom's hold stands and the entry is tried again.

## 5. How a move happens once
1. The runner starts beside the hourly clean-up, on one server process, every 30 seconds. A round still going isn't started twice.
2. For each company it first finishes tests whose time ran out. Today that waits for someone to open a page.
3. One query finds who may move, 200 at most each time.
4. Each person is moved in their own transaction, which locks the opening and **asks again** before writing. HR's press takes the same lock (BR-5).
5. One that fails is logged by its id, tried again next time, and doesn't stop the rest.

Two servers run side by side during a deploy. The lock covers that, and for times the database itself refuses an overlap (AC-4).

**Why not at the moment a test ends?** Six different things can make someone ready: a submit, time running out, a warning dismissed, a scorecard, a pause lifted, a new test published. Six hooks can each be forgotten or fail halfway. One look every 30 seconds can't miss, and catches up after a restart.

## 6. Pages

| Address | Page |
|---|---|
| `/console/candidates/roles/[id]` | A role's hiring plan |
| `/console/drives/[id]` | The rounds with their settings; Pause, Use the role's plan |
| `/console/openings/[id]/[applicationId]` | Trail; pause for this person |
| `/console/openings/[id]/close` | Closing |
| `/console/interviews` | Waiting for your yes; my hours |
| `/c/[slug]/application/[code]`, `/me` | Choose your password (status page only); your interview; may we keep your details |

The dashboard gains **people waiting for HR in the rounds**, each with its reason (below the mark, a warning, a changed result, an interview to decide, over the days allowed, no draft offer possible). Part B adds **interview times waiting for a yes** and **no interviewer free**.

## 7. Security
**Part A needs a review too, not only Part B.** The spec asked for Part B alone. Choosing a password from a private link is a new way in.

| Risk | Answer |
|---|---|
| A private link opens someone else's account | It can only reach an account its own application made, never signed in to, not yet sent an offer. An email that already has an account always goes to HR |
| HR takes a candidate's place | A link HR made can't set a password. For older links the log says which those are, and the update marks them |
| Guessing links | Long random codes, stored only as a fingerprint, with a limit on tries. Setting a password has its own, stricter limit |
| Strangers now reach the test without HR looking first | This is what "sourcing moves by itself" means. The limits on applying stay (20 an hour from one address, 300 for a company). **A test on the plan should not be one you also need to keep secret** |
| A candidate reads a mark or rating | Their pages use one type with stage, times, length, link and the interviewer's first name. Nothing else is selected (AC-9) |
| The plan does what HR may not | It runs inside the company lock, and has no code for turning down, rating, approving or sending |
| Old links after withdrawal or closing | They show the stage; the only thing they still accept is an answer to "may we keep your details" |
| The picture holds a location | Cleaned and sealed by the code for profile photos. HR and that interviewer can open it |

A review entry in `docs/SECURITY_REVIEW.md` before each release.

## 8. Speed
Under 2 seconds a page and under 1 second for the search, with 200 openings and 20,000 applicants. 100 people finishing in one minute: all moved within the next. New accounts are slower, because passwords are made slow to guess; how long 200 take is measured in the first build task that makes them.

## 9. Going back
| Release | Way back |
|---|---|
| 21 | Redeploy 20. New columns stay unread. People already moved stay moved |
| 22 | First cancel held times with the script that ships with it, then redeploy 21, which doesn't know "held" |

The rules against overlaps can't be added if two old interviews already overlap. The rehearsal on a copy of live shows whether any do.

## 10. Not building
Changing a plan for people already in it, plans that branch, automatic rejection, a rating by AI, reminders, choosing interviewers by skill, time zones, group interviews.

## 11. Alternatives rejected
- *Openings read the role's plan live.* Rules would change halfway (D4).
- *A separate table for held times.* Two places to look for a clash, and one gets forgotten.
- *A queue service.* One more thing to run, for a job the database already does.
- *Email the password.* Email is on hold, and a password in an email stays there.
- *Mark people as held.* A mark goes stale; asking the question again can't.
