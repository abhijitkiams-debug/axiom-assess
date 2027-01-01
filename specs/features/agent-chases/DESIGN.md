# DESIGN: The agent chases

Status: Approved (owner, 2027-01-01)
Spec: [SPEC.md](SPEC.md) (approved 2027-01-01). Decision record: [ADR-015](../../../docs/decisions/ADR-015-the-agent-writes-a-person-sends.md). Plan: [PLAN.md](PLAN.md). Tasks: [TASKS.md](TASKS.md).

## 1. The idea
**The dashboard says what waits. The agent works out whom to ask. A person presses send.**

Once a day the agent reads the dashboard's own lines as somebody who sees everyone. For each open thing it finds who has to act and who should tell them. It keeps how often each was asked, and nothing else. The words are made when the list is opened, from what is still open at that moment.

## 2. What to know before you approve
These came up while reading the code. Rows 1 to 6 settle what the spec left open or made unworkable.

| | What | Why |
|---|---|---|
| 1 | **Only a message that was sent counts towards the three.** One nobody sent goes to the accountable person and doesn't use up a turn | Otherwise a manager who ignores the list for a week would have "asked three times" |
| 2 | **When the owner of a job is away or has left, their candidates go to the accountable person**, not to the owner's manager. Managers' own reports still go up the line | The owner's manager often isn't allowed to see candidates (BR-5) |
| 3 | **Somebody on approved leave isn't asked until they are back.** Nobody is told why | A reminder on a day off is the fastest way to have it muted |
| 4 | **An offer past its date to answer isn't chased any more.** It goes to the accountable person | The candidate can no longer answer it. Somebody has to extend or withdraw it |
| 5 | **A candidate is only written to if they agreed to the new words.** They stand on the apply form and, for people a recruiter added, above the yes to papers. Everybody else goes to the accountable person | People added to a mandate never see the apply form, so without the second place they could never agree |
| 6 | **Somebody without a sign-in goes to the accountable person** | The link would be of no use to them. The same goes for an expiring paper of somebody whose sign-in can't open the papers page |
| 7 | **A company needs its name and its web address saved before the switch works** | Without them the message says "Our company" and links to this computer |
| 8 | **The number in the menu can be a little high** until the list is opened | Checking every line again on every page would slow everybody. Opening the list corrects it, and nothing that is done is ever shown or sent |

## 3. Every message, word for word

**To somebody who works here**
```
Hi Rahul, 2 things wait for you in Axiom: a policy to read and accept, and an item to confirm.
Please open https://axiom.example/my
Meera, for Example Ltd
```
**To a candidate**
```
Hi Asha, 1 thing waits for you at Example Ltd: documents for your joining.
Please open https://axiom.example/me/offer
Dev, for Example Ltd
```

The second and third message say the same. No blame, no "final reminder".

| Kind | One | Several | Opens |
|---|---|---|---|
| Documents before joining | documents for your joining | the same | `/me/offer` |
| Offer without an answer | our offer, which waits for your answer until 4 January | the same | `/me/offer` |
| Joining task, exit task | a task that is due | 3 tasks that are due | `/my/tasks`, a desk's: `/my/desk` |
| Policy not accepted | a policy to read and accept | 2 policies to read and accept | `/my/documents` |
| Item not confirmed | an item to confirm | 2 items to confirm | `/my/tasks` |
| Interview time | an interview time to say yes or no to | 2 interview times to say yes or no to | `/me`, an interviewer's: `/console/interviews` |
| Scorecard missing | a scorecard to fill in | 2 scorecards to fill in | `/console/interviews` |
| Nobody free for an interview | your free hours for interviews | the same | `/console/interviews` |
| Job with places to fill | a job whose last day to apply has passed | 2 jobs whose last day to apply has passed | `/console/openings` |
| Mandate past its date | a mandate past its target date | 2 mandates past their target date | `/console/mandates` |
| Past a stage's time | somebody in a mandate who waits for the next step | 3 people in mandates who wait for the next step | `/console/mandates` |
| Police verification overdue | a paper for your joining | the same | `/me/papers` |
| Paper expiring, before joining | a paper to renew | 2 papers to renew | `/me/papers` |
| Paper expiring, works here | something in your record to bring up to date | 2 things in your record to bring up to date | `/me/papers` |
| Sign-in still open | no message: accountable person | | |

- Joining and exit tasks are counted together, so a message never hints that somebody leaves.
- Things that open on different pages share their start page: `/my`, `/me` or `/console`.
- In English only for now (FR-C5), and the sender can't change them in Axiom (FR-B8).
- First name: the first word of the name. If that is an initial ("S. Kumar"), the whole name.
- The words live in one file. A test holds each to the list of what may never be said (FR-C3).

## 4. Who is asked, who sends
The lines stay as they are. A new file looks up, for a line's rows, the accounts behind them. A test holds it to the name the dashboard shows, so the two can't disagree.

| Asked | Who sends |
|---|---|
| Somebody with an employee record | Their manager today. Left, no sign-in, or on leave today: the next one up. Nobody: the accountable person |
| A candidate | In a mandate, its assignee; else whoever made the job, or the campus drive. Not able to: the accountable person |
| An interviewer or HR user without a record | The accountable person |
| The accountable person; HR; a desk without a lead | Nobody: straight to the Agent page |

- The stand-in takes the accountable person's place while they are on leave, can't sign in, or no longer manage everyone. If neither can, the agent writes nothing and its page says why.
- "No interviewer free" asks those named for the round who haven't given hours. If all have, or nobody is named, it goes to the Agent page.
- Someone who was a candidate and now has a record counts as working here.

## 5. The day's run
In the server's existing timer, on one server process. It looks once a minute whether a company's 9:00 has passed and today's run is missing.

1. Read the switched-on lines. **A line that fails is left alone**: nothing of it is asked, nothing is closed, and the page says so.
2. What was open and isn't any more: done.
3. What is new, and far enough along (FR-A3): start at zero.
4. Messages not sent for 2 working days: to the accountable person.
5. For each person who works today at their place, isn't on leave, and wasn't asked in the last 2 working days (5 after "away"): one message with everything open for them, from its sender. Interview times don't wait for those 2 days.
6. Each sender's list is filled up to 20, the oldest first. The rest waits, and is counted.

All of it is written in one go, under a lock for the company. The database also refuses a second open message to the same person from the same sender. So two runs, or two servers, write one.

## 6. Data: migration `9o_agent`
Three new tables, each behind the company lock. Nothing of today changes.

| Table | Holds |
|---|---|
| `AgentAsk` | One open thing for one person: kind, the line's own ID for it, the person's account, how often and when last asked; where it stands (asking, three times, said to be wrong, straight to the accountable person and why); when and how it ended. One open row for each thing and person |
| `AgentMessage` | To whom, first sender and present sender, which asks, the day written, since when it waits; waiting, sent, told, away, wrong, nothing left, stopped; who said so and when |
| `WorkReminder` | For one account: the number for work messages, the words agreed to and when; "no reminders" |

- **No text and no number** in the first two. They are the log of FR-E4; the 90 days run from the day something ended.
- All three go with the person's account. A number also goes once the person has left.
- Settings: on or off and since when, the kinds, the two people, the day the candidate words were agreed, and the last run with what failed.
- Who switched, named or stopped is in the audit log as today, without the names of those asked.
- **Way back:** redeploy release 26, which runs with the tables in place. `undo.sql` takes them away.

## 7. Opening WhatsApp
"Open WhatsApp" is a plain link to `/api/reminders/[id]/open`. That address checks who is asking, looks again at what still waits, and sends the browser on to WhatsApp:

- with an allowed number: `https://wa.me/919876543210?text=…`
- without: `https://wa.me/?text=…`, and WhatsApp shows the sender's contacts to pick from.

Both forms are from WhatsApp's own help page (read 2027-01-01), which says they work on a phone and with WhatsApp Web. It gives no length limit. A test keeps ours under 1,000 characters.

- **The number is never on the page**, only in the address the sender is sent on to. They see it then, as FR-D1 tells the person.
- If everything was done in the meantime, the sender comes back to the list, which says so.
- WhatsApp gets the text and, where allowed, the number, from the sender's browser. Axiom's server sends nothing.
- Numbers are kept as digits with the country code. Somebody who types ten digits is asked to add it. A candidate's number without one isn't used.

## 8. Screens
House components only. 375 px first.

**To send**, at `/my/to-send` and `/console/to-send`, one component: as FR-B2. After Open WhatsApp or Copy the card asks "Did you send it?" with Sent and No. Empty: "Nothing to send. New ones come at 9:00 on working days." "This is wrong" asks which, when there is more than one.

**Agent**, at `/console/agent`, for the accountable person, the stand-in and Company Admin:
```
Agent                                              [ Stop ]
On since 4 January. Last ran today at 9:00.

Waits for you (4)
  No answer after 3    Asha R.    Documents         asked 5, 7, 9 Jan
  Not sent             Rahul S.   2 things          Dev M. didn't send      Send · Give back
  Said to be wrong     Policy not accepted          by Meera R.             Ask again · Leave it
  Yours                Sign-in still open           Kiran P.

What it chases
  Policies not accepted      On     [ Switch off ]
  Items not confirmed        On     [ Switch off ]
  Joiners' documents         Needs your lawyer's yes first (see Settings)
  …
Last 30 days     41 asked · 33 done after a message · 8 not
Log              day, to whom, kinds, sender, outcome
```
Only the accountable person and the stand-in send from here.

**My record** gets "Reminders": the number with the words of FR-D1, and "No reminders". Candidates get "No reminders" on their profile.
**Settings** gets "The agent": the two people, and "My lawyer agreed to these words", which shows them. From then on they are added to the apply form and to the yes for papers: *"Example Ltd may contact me about it, also on WhatsApp."* Until then the four kinds that only candidates have can't be switched on, and a candidate isn't asked about interview times.
**Dashboard**: one line of text only if the agent is on and didn't run, or a kind couldn't be read.

## 9. Who may do what

| | Own list | Somebody else's list | Agent page, Stop | Names the two | Own number, "no reminders" |
|---|---|---|---|---|---|
| Anyone who signs in | Yes | No | No | No | Yes |
| Accountable, stand-in | Yes | What wasn't sent | Yes | No | Yes |
| Company Admin | Yes | No | Yes | Yes | Yes |

- Every function takes the reader first. Somebody else's message "isn't there" rather than "not allowed".
- A recruiter gets their own list, and still nothing else of the console.
- Security review before release: a number reaches a manager (D5), and a new kind of page is open to every role.

## 10. What could go wrong

| What | What happens |
|---|---|
| The run breaks halfway | Nothing of it is kept. It tries again in a minute |
| A line breaks | The others go on. The page and the dashboard say which |
| The list is opened at 8:59 | Yesterday's, checked against now |
| Stop is pressed while a sender has WhatsApp open | That one may still go out. "Sent" then only says it was stopped |
| 1,000 people with something open on day one | 20 a sender, oldest first |
| A line gets slower for a big company | The run isn't on anyone's page. The list reads only the lines its messages need |

**Measured first, before any screen:** the policies line took about a second with 1,006 people (TECH_DEBT 18), and the list has one second in all. If that is too slow, the list asks only for the people on it.

## 11. Alternatives not taken
- **Keeping the text.** Simpler to show, but it would go stale and be one more place with names in it.
- **Putting who is asked into each line.** Less code, but every dashboard page would carry and load it.
- **Marking things done when they are done.** Every action in Axiom would have to know about the agent. Asking the line again can't be forgotten.
- **A queue or another server process.** A minute's timer does it, and there is no new thing to run.
