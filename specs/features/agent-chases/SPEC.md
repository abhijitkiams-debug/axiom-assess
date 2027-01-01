# FEATURE SPECIFICATION

Status: Done
<!-- Approved by the owner on 2027-01-01, with the defaults in its open questions. Release 30 is live, switched off: c123053, Railway deploy eb5427fc, 2027-01-01. -->

Parent: [docs/HRMS_PRD.md](../../../docs/HRMS_PRD.md) (FR-093). Builds on the dashboard of [hr-home](../hr-home/SPEC.md): its lines are what the agent works through. First of four steps towards an HRMS that runs without an HR team (section 4).

## 1. Feature Name
The agent chases: Axiom follows up what waits for somebody, and a person presses send.

## 2. Problem
- The dashboard shows what waits, but someone in HR still has to read it, work out whom to ask, find the number, write the message, and remember to ask again.
- Within a year there is to be no HR team. Without this, work that waits for somebody would simply keep waiting.
- Axiom sends nobody a reminder today. Someone who doesn't open it doesn't know that anything waits.

## 3. User Stories
- As a manager, I want one short list a day, with the messages written, so that following up takes a minute.
- As an employee, I want one message that says what is needed and opens the right page, not five.
- As a candidate, I want to be told in time what is missing before I join.
- As the accountable person, I want to see what the agent asked of whom, and why, and to stop it at once.

## 4. Scope

### In scope
- The agent, for the 15 kinds of waiting work that only need chasing (section 6A).
- The send list (6B), what a message says (6C), phone numbers (6D).
- The accountable person, the log and the stop switch (6E).

### Out of scope
- **Sending by itself.** No WhatsApp Business account, no unofficial WhatsApp tool, and no email. Email stays on hold.
- **Deciding anything.** The other 14 kinds on the dashboard need checking or judging. They stay as they are.
- **AI.** See D3.
- Reading replies given in WhatsApp.
- Harassment cases and private questions. The agent never reads, counts or mentions them.
- The messages listed in field-hiring section 6F, such as an ID issued or a termination. They stay in their own phase.

### The four steps
Each gets its own spec and the owner's approval: **1. the agent chases (this one)**, 2. managers decide, 3. the agent settles clear cases by written policy, 4. the agent answers questions and drafts letters.

## 5. Decisions

**From the owner (2027-01-01):** no HR team within a year; the manager makes the decisions about people; a person presses send; the agent is built on the dashboard's lines.

**Approved with this spec (2027-01-01)**

| # | Decision | Why |
|---|---|---|
| D1 | The manager of whoever must act sends the message. For a candidate it is whoever owns the job. Where there is nobody, the accountable person. | They know each other, and it spreads the work. |
| D2 | One message per person, however many things wait for them. | Five messages get muted. |
| D3 | The agent follows fixed rules and fixed wording. No AI in this step. | The dashboard already knows what waits and for whom. Fixed words can't invent anything, cost nothing and can be tested. AI earns its place in steps 3 and 4. |
| D4 | A message never says anything private, nor anything about somebody else. | It passes through people's own phones. |
| D5 | Nobody's number is shown to a manager unless that person allows it. Without it, WhatsApp opens with the message and the sender picks the person. | Numbers are kept apart today, and opening them is logged. Chasing is no reason to give that up. |
| D6 | The agent stops after three messages and hands over to the accountable person. | A fourth reminder doesn't work. A call may. |
| D7 | It starts switched off, and each kind is switched on by itself. | Start with one, see that it's right, add the next. |
| D8 | Company Admin names the accountable person and a stand-in. Being named gives no new access: only someone who already manages everyone's records can be named. | One person answers for the agent, also during leave. |

**This is level 4, not 5.** Chasing stops when nobody opens the send list. FR-B6 makes that visible. If the owner adds the official WhatsApp account later, only the sending changes.

**Alternatives rejected**
- *An unofficial tool on a personal account.* WhatsApp doesn't allow it, and the number may be banned on any day.
- *The accountable person sends everything.* That is an HR job under another name.
- *A workflow builder.* Somebody would have to build and keep the flows.

## 6. Functional Requirements

### Part A: What the agent chases
- **FR-A1** The agent takes its work from the dashboard's lines. It keeps no list of its own of what is open.
- **FR-A2** It looks at everyone in the company, the accountable person included. (The dashboard leaves out the reader's own things.)
- **FR-A3** What it chases, whom, and from when:

| Kind | Who is asked | From |
|---|---|---|
| Joiners with documents missing | The candidate | When the dashboard calls it late: 3 working days before joining, unless changed |
| Offers without an answer | The candidate | 2 days before the date to answer by |
| Joining tasks | Whoever has the task | The day it is due |
| Policies not accepted | The employee | The day it is due |
| Items not confirmed | The employee | When late: after 3 working days |
| Exit tasks | Whoever has the task | The day it is due |
| Sign-ins still open after the last day | The accountable person | At once |
| Interview times waiting for a yes | The interviewer or the candidate, whoever hasn't answered | At once, since the time is soon given up |
| Scorecards missing | The interviewer | When late |
| People with no interviewer free | The round's interviewers, to give their hours | When late |
| Jobs with places to fill | Whoever owns the job | Once the last day to apply has passed |
| Mandates past their target date | The assignee | At once |
| People past a stage's time, in mandates | The assignee | At once |
| Police verifications overdue | The candidate | At once |
| Papers expired or about to | The person | 30 days before |

- **FR-A4** A task of a desk is asked of the desk's lead. What falls to HR or to the accountable person needs no message: it goes straight to the accountable person's own list (FR-E2).
- **FR-A5** Every working day at 9:00, in the company's time zone, the agent writes the day's messages. Working days and holidays are those of the place of whoever is asked; for a candidate, of the job.
- **FR-A6** A person is asked again after 2 working days, and 3 times at most for the same thing. A new thing joins the next message; it doesn't bring it forward. Interview times are the exception: they are asked about once, on the next list.
- **FR-A7** After the third message without a result, the thing goes to the accountable person's list under "No answer after 3 messages", with its history. It leaves when it is done.
- **FR-A8** The five field hiring kinds are there only while field hiring is switched on.

### Part B: The send list
- **FR-B1** Everyone with messages to send has **To send**, with a count in the menu: under `/my` for employees, in the console for its users.
- **FR-B2** It looks like this on a phone:

```
To send (3)                          about 1 minute

Rahul                     second message, asked 2 Jan
"Hi Rahul, 2 things wait for you in Axiom:
 a policy to read, and an item to confirm.
 Please open: axiom.example/my
 Meera, for Example Ltd"
[ Open WhatsApp ]   Copy   Not now

Asha                                    first message
…
```

- **FR-B3** **Open WhatsApp** opens WhatsApp, on a phone or a computer, with the message written. Back in Axiom it asks: "Did you send it?" **Sent** takes it off the list. **No** leaves it there.
- **FR-B4** **Not now** asks for one of: I've told them myself, they are away, this is wrong. "Told them" counts as sent. "Away" waits 5 working days. "Wrong" stops asking about it and tells the accountable person.
- **FR-B5** Before it is shown and before it opens, the message is checked against what still waits. What has been done drops out; if nothing is left, the message goes and the sender is told why.
- **FR-B6** A message not sent within 2 working days goes to the accountable person, who sees who didn't send, and can send it or give it back.
- **FR-B7** Someone who is on approved leave, has left or can't sign in gets no messages to send. Theirs go to their own manager, and where there is none, to the accountable person.
- **FR-B8** The sender can't change the words in Axiom. They can in WhatsApp, as in any message of theirs.

### Part C: What a message says
- **FR-C1** The first name, how many things wait, each in a few words, a link, the sender's first name and the company's name.
- **FR-C2** Each kind has one fixed wording, listed in DESIGN.md for the owner to read before it is built.
- **FR-C3** Never in a message: pay, a bank or identity number, which document is missing, a kind of leave, a score, why something is asked, or anyone's name but the two people's own. An exit task is "a task is due", without saying that someone leaves. Overdue police verification is "a paper for your joining".
- **FR-C4** The link opens the page where it can be done, after signing in. It holds no key: whoever else opens it sees only the sign-in page.
- **FR-C5** In English. More languages: open question 4.

### Part D: Phone numbers
- **FR-D1** On **My record**, a person may give a number for work messages and allow it to be used: "My manager sees this number and may send me reminders on WhatsApp." They can take it back at any time, and it is off the lists at once.
- **FR-D2** With it, WhatsApp opens at that person. Without it, the sender picks them (D5).
- **FR-D3** The phone number in the private part of a record is never used for this, nor shown.
- **FR-D4** A candidate's number is used only when the sender may already see it on the candidate's page, and the candidate agreed to messages (open question 2). Otherwise D5 applies.
- **FR-D5** Someone can say "No reminders". Their things then stay on their own pages in Axiom, and go to the accountable person from the day they would have been asked about.

### Part E: The accountable person
- **FR-E1** Company Admin names the accountable person and a stand-in in Settings. Without both, the agent can't be switched on.
- **FR-E2** The page **Agent** shows:
  - whether it is on, and when it last ran;
  - a switch for each kind;
  - what waits for the accountable person: their own things, no answer after 3, not sent, said to be wrong;
  - the last 30 days: how many things were chased, how many were done after a message, how many weren't. Counts of things, never a ranking of people.
- **FR-E3** **Stop** ends everything with one press: no new messages, and every list empties. The accountable person, the stand-in and Company Admin may press it. Starting again asks for a yes, and begins from what waits then.
- **FR-E4** The log says for each message: when it was written, to whom, about which kinds, by which rule, who was asked to send it, and what became of it. It holds no phone number and no message text.
- **FR-E5** If the agent hasn't run for a working day, or a kind can't be read, the page says so in plain words, and the dashboard too.

## 7. Business Rules
- **BR-1** The agent writes messages and records what came of them. It changes nothing else: no decision, no date, no state of anything.
- **BR-2** Axiom never sends by itself, and never says a message was sent unless the sender said so.
- **BR-3** A silence is never an answer. Nothing is accepted, agreed or closed because a person was asked three times.
- **BR-4** Being chased is kept out of probation, exits, letters and every figure about a person.
- **BR-5** A sender sees only people they may see today, and about them only the first name, the kinds and the dates. Where the sender may not know a kind, the message and the list say "something" and no more.
- **BR-6** Each of the agent's steps is logged as the agent's, never as a person's.
- **BR-7** When a person's record or application is deleted, what the agent kept about them goes too. All of it goes after 90 days.

## 8. User Journeys
1. **A minute in the morning.** Meera opens Axiom → To send (3) → Open WhatsApp, send, back, Sent, three times → the list is empty.
2. **It works.** Rahul taps the link → signs in → accepts the policy and confirms the item → nothing more is written for him.
3. **No answer.** Asha is asked three times about her documents → the accountable person sees it with its history → calls her → the documents come → it leaves the list by itself.
4. **A quiet manager.** Dev doesn't open the list for two days → his messages go to the accountable person, with his name on them.
5. **Something is off.** A message asks the wrong person → the sender says "this is wrong" → the accountable person switches off that kind, and nothing else.

## 9. Edge Cases
- A candidate is asked for two jobs by two owners: two messages, one from each.
- A manager and their report wait for each other's task: each gets their own list.
- The accountable person is the one being chased: it is on their own list; after 2 working days the stand-in sees it too.
- Someone without a manager: the accountable person sends.
- No WhatsApp on that computer: Copy does the same, and the same question follows.
- Two people press Sent at once, or one presses twice: it counts once.
- The agent runs twice, or two servers do: one message, not two.
- A thing is done between opening WhatsApp and sending: the link shows that nothing waits.
- It was done, and is open again: it starts from the first message.
- Hundreds of things on the first day: the oldest first, 20 messages a day for each sender, and the page says how many wait behind.
- The server was down at 9:00: the list is written when it is back, if that is the same working day.
- A name in another script, or only one word: used as it is.
- Nobody in Axiom yet: the page says what to do first.

## 10. Data Requirements
Shape only; DESIGN.md settles it. One added migration, behind the company lock (ADR-007):
- a message: for whom, by whom to send, its number in the row of three, its state and dates;
- the things in it, by kind and by what they are about;
- a person's number for work messages with the day they allowed it, and "no reminders".

Settings: on or off, each kind, the accountable person and the stand-in. The numbers 9:00, 2 days, 3 times and 20 a day are fixed to begin with.

## 11. API Requirements
Server pages and actions for signed-in people, each with its own check. The agent runs in the server's existing timer. Nothing is public, and Axiom's server sends nothing to an outside service: WhatsApp is opened by the sender's own browser, with the message and, where allowed, the number.

## 12. Acceptance Criteria
- **AC-1** For each of the 15 kinds: asked from the right day, of the right person, sent by the right person, across weekends, holidays and time zones.
- **AC-2** What the agent chases equals the dashboard's line for a reader who sees everyone, apart from the start days of FR-A3 and the reader's own things.
- **AC-3** One person with five things gets one message. The second comes after 2 working days, a fourth never.
- **AC-4** Once a thing is done it is in no message, also when the list was already open.
- **AC-5** No message, page or log holds what FR-C3 forbids. Tested for every kind with made-up people.
- **AC-6** A manager never sees a number that wasn't allowed: not on the page, in the WhatsApp link, or by direct request.
- **AC-7** Stop empties every list at once, and the next run writes nothing.
- **AC-8** With the agent on for a week of made-up days, nothing but its own records and the log has changed.
- **AC-9** Running twice at once writes each message once.
- **AC-10** Nobody opens someone else's list, the Agent page or the log without the right to, by page or by direct request. Every new page, action and table is in the two-company test.
- **AC-11** Private questions and harassment contacts appear nowhere in it.
- **AC-12** Every page works at 375 px and by keyboard alone, with loading, empty, error and success states.
- **AC-13** Switched off, Axiom is as it was. All existing tests pass.

## 13. Non-Functional Requirements
- **Speed:** the daily run under 30 seconds with 1,000 people, and the send list under 1 second. Nobody's page waits for the agent.
- **Accessibility:** WCAG 2.2 AA.
- **Security:** a review before release, since a number may now be shown to a manager.
- **Packages:** none new.

## 14. Risks

| Risk | Answer |
|---|---|
| Nobody opens the send list | FR-B6, and the count in the menu. If it stays so, that is the case for the official account |
| People press Sent without sending | Axiom can't know. The thing stays open and is asked again |
| A dashboard line is wrong, so the agent asks the wrong thing | D7: one kind at a time. "This is wrong" goes straight to the accountable person |
| Managers feel it as extra work | One list, a minute a day; 20 messages at most |
| There are no employees or jobs in live Axiom yet | It can be built and tested now, but it has nothing to chase until people are brought in |

## 15. Dependencies
- The employees are brought in, with their managers, and have sign-ins. Nobody without a sign-in can open a link.
- Nothing from Meta, and no keys.

## 16. Open Questions
Each has a default, so none blocks design.
1. **Who is the accountable person, and who stands in?** Default: Company Admin names them when it is switched on.
2. **May candidates be reminded on WhatsApp?** The words applicants agree to today cover considering them for the job, and don't mention messages. Default: add "and contact me about it, also on WhatsApp" for new applicants once the lawyer agrees. Until then the candidate kinds stay switched off.
3. **May a manager see a number that the person allowed?** Default: yes, as FR-D1 says it in plain words.
4. **Is English enough?** Default: yes to begin with. Hindi next, if field officers need it.
5. **Are 9:00, every 2 working days, and 3 times right?** Default: yes.

## 17. Order
This goes ahead of training and desks (release 27), which waits for the owner's answers. One release, switched off when it goes live. First kinds to switch on: policies not accepted and items not confirmed, since both stay inside the company.

## 18. Definition of Done
Every acceptance criterion verified and recorded in TESTS.md. Security and code review in REVIEW.md. The release needs the owner's OK.
