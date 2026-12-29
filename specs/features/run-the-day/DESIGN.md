# DESIGN: Run the day

Status: Approved by the owner, 2026-12-29
Spec: [SPEC.md](SPEC.md) (approved 2026-12-29). Plan: [PLAN.md](PLAN.md). New decision: [ADR-011](../../../docs/decisions/ADR-011-desks.md).

## 1. The idea
**Work it out, don't write it down.** Whether a policy is yours, whether you are late, what you still have to hand back: each is worked out from the record on the day you look. Nothing has to be "assigned", so nothing is forgotten when someone moves, joins or leaves.

**What proves something is never edited.** A published policy, an acceptance, an asset's history, a message to a desk. The database refuses the change, whatever the code does.

**A desk opens things, not people.** IT can hand out a laptop without seeing an employee record.

## 2. Data
Every table carries `companyId`, the lock and link checks. Migrations only add tables and columns, and widen what a few columns may hold.

**`9f_policies` (release 16)**

| Table | Holds |
|---|---|
| `CompanyPolicy` | Name, group (none: everyone), retired or not, and `past`: whose it was before, with the day that ended. In code and in the glossary it is a *company policy*, to keep it apart from a leave policy |
| `PolicyVersion` | Number, text or sealed PDF, its fingerprint, start date, must it be accepted, days to do so, accept again or not, review date, published when and by whom. One draft at most for each policy. Never changed once published |
| `PolicyAcceptance` | Person, version, fingerprint, when, how: signed in or on paper (with the sealed scan and who recorded it). One for each person, version and time employed. Never edited |
| `LetterRequest` | Person, template, who it is for, state, answer and reason, the letter it led to |
| `LetterCount` | The last letter number given in a year |

`LetterTemplate` gets the purpose *On request* and "people may ask for it". `EmployeeFile` gets the purpose *General*, a letter number, unique in the company, and `madeFrom`, a fingerprint of the record it was filled in from. `PeopleGroup` and `OrgItem` get `past`: their rules, and where a department sat, before each change.

**`9g_assets` (release 17)**

| Table | Holds |
|---|---|
| `Desk`, `DeskMember` | Name, location for its working days, letters wait for its items or not; people, one of them the lead |
| `AssetKind` | Desk, name, up to eight details to fill in |
| `Asset` | Kind, tag (unique in the company), details |
| `AssetEntry` | Item, number in its line, what happened, holder and state after it, day, condition, note, by whom. Never edited |

`JoiningTask` and `ExitTask` learn a fourth owner, a desk. A joining task can name a kind of item.

**`9h_helpdesk` (release 18)**

| Table | Holds |
|---|---|
| `HelpKind` | Desk, name, working days to answer, who gets it first, always private or not |
| `HelpQuestion` | Who asks, kind (its desk is the question's), answerer, private, state, sealed subject; at closing: when, in time or late |
| `HelpEntry` | Reply, desk note, or something that happened. Sealed text. Never edited, only deleted with its question |
| `HelpFile` | Sealed file that belongs to an entry |

**`9i_reports` (release 19):** `SavedReport`: name, report, filters, whose, shared or not.

## 3. Policies
**Is it yours?** The same rule as for leave: does the policy's group fit your record today? It counts for everyone who works here, contractors too, unless the group leaves them out.

**Due date** = the days given, counted from the latest of three: the version starts, you join, you come into the group. Days on approved leave don't count, weekends inside it too; half days do count. So nobody comes back from a long illness already late.

**When a group changes.** Whoever was in it already keeps their date; whoever the change brings in has the days from then. The same goes for a policy that gets another group, and for a department that moves. That needs what held before, so each of the three keeps it, with the day it ended. Changes within one day count as one. A policy that is brought back after being retired starts everyone's days again.

**A new version.** If it says "accept again", everyone it reaches starts anew. If not, an earlier acceptance still counts, and those who are already asked keep their date. The list and the download name the version that was really accepted. Someone rehired accepts again.

**Accepting** sends the version the person had open. If a newer one is out by then, it is refused and the new one is shown. The password is checked by the function that signing and resigning use. For a PDF, the button opens once the file has been opened on that page.

**Text or PDF.** Text uses the same simple format as letters: headings and paragraphs, easy to read on a phone. From an uploaded PDF the words are read out for search, off the main thread, by the reader CVs use. A scanned PDF is found by its name only, and HR is told so on uploading it.

**Who publishes.** Whoever looks after everyone. HR for some places sees who accepted among their people. A manager sees their own.

**No sign-in?** They are listed as such, and HR can record a signed paper copy with its scan. HR can't record one for themselves. It has to be the version in force, signed on or after the day it started and the day they joined.

**Proof.** *Every acceptance* lists each one there ever was: earlier versions, retired policies, people who moved or left. HR sees those of the people they look after, on the page and in the download.

**Stopping.** Retiring a policy ends the asking and keeps every acceptance. A group a policy uses can't be deleted, and changing it says first how many people move, as today.

## 4. Letters
- Made by the code that makes confirmation and leaving letters: blanks from the record, sealed, seen by HR before release.
- **Asking.** The person picks from the templates HR opened, and may say who it is for (`{{for whom}}` in the text). One open request for each kind.
- **Several at once:** up to 200 people, chosen by filter. The page lists who is left out and why before anything is made. What HR types is the same for all. They are made 25 at a time, so one bad record doesn't lose the rest; pressing again makes only those still missing.
- **Number:** year and count, such as 2026-00042, given when the letter is made. It is printed at the foot, or where `{{letter number}}` stands. A letter that is thrown away leaves a gap. An uploaded letter gets one on record only, because Axiom doesn't change a file someone else made.
- **Before release** the record is compared with what the letter was made from. If it says something else by now, HR makes the letter again (BR-3). A letter on request is not released to someone who has left.
- **Checking a number** shows HR the letter itself, within the people they look after. That catches a real number on a changed letter.
- The limit of 20 letters a person becomes 100; over the years 20 would be reached.

## 5. Desks and assets
**A member** is an employee with a working sign-in. When they leave, they stop counting at once. For a person, a desk sees name, number, job, location and work email: what the directory shows everyone, plus the number, which tells two people of one name apart. Of someone leaving also the confirmed last day.

**Who else acts.** Company Admin and HR for everyone can do anything with any desk's items. A one-person desk needs that: nobody gives an item to themselves, and nobody settles one they have themselves, HR and Company Admin included. Of their own item they can only say what any holder can: I have it, I don't, damaged, lost.

```
in stock --give--> with someone --return--> in stock
   |                  |  \--"I don't have it"--> not received (the desk settles it)
   |                  +--lost--> lost --found--> in stock
   +--repair--> in repair --back--> in stock          stock, repair, lost --> retired
```

- An item's state is its last entry. Each entry has the next number in that item's line, and the database allows a number once. So if two people give out one laptop in the same second, one is told it has just gone.
- "Damaged" is something the holder says. The item stays with them until the desk decides. If the desk leaves it with them, that is an entry too: "Stays with them" (`KEPT`).
- An entry has the day it happened, which may be in the past but not before the entry before it. So "who had it in March?" is answered by day.
- **From a file:** the importer's reading, matching, preview and undo. A row may name who has the item. Those people are asked to confirm, which makes the first import a stock check. Undo refuses once an item has moved on.

**On an exit.** The items are read live, never copied, so one given a day later is there too. For each desk whose item they hold there is one line, "Return 2 items to IT", due on the last day. It is done when nothing is left, not when someone ticks it.
- It shows from the moment the last day is confirmed, with the date, never the reason.
- If the desk says letters wait for its items, release asks for a reason, as other open tasks do today. Nothing touches wages or the last day.
- An item can still be returned after the person has left. If they join again, what they get from then on isn't on the old exit.

**On a joining.** A task for a desk goes to all its members; any of them ticks it. The item is given once the person is an employee.

## 6. Helpdesk
**Who reads a question**

| | Ordinary | Private |
|---|---|---|
| The person who asked | Yes, without desk notes | Yes, without desk notes |
| Answerer, desk lead | Yes | Yes, each opening logged |
| Rest of the desk | Yes | No |
| Company Admin, HR for everyone | Yes | Only how many wait, by desk |
| Everyone else, their manager too | No | No |

- The page names who can read it, before sending and after.
- **Honest limit:** a Company Admin can make someone the lead, and a lead reads private questions. That is logged, and the page the person sees names the new lead.
- Someone on the desk who asks it a question sees it as any person does, and can't answer it.
- Every text is sealed, so a copy of the database gives no words away. Lists can therefore be searched by person and kind, not by words.

**Who gets it.** The person named for its kind; if they are away today, have left, or are the one asking: the lead; then any other member. A private one goes only to the first two. If both are away it waits with the lead, and the page says so before it is sent. If neither may read it, because the lead is the one asking and nobody else is named, the page offers another desk instead.

**The clock** counts working days, by the company's usual week and the holidays of the desk's location, from the day after it was asked. Days spent waiting for the person don't count. For open questions it is worked out each time, so a holiday added later counts. At closing, "in time" or "late" is written down.

```
open <--they reply-- waiting for them
  \--answer--> closed --within 7 days--> open again, with a new clock
```

**Handing on.** To a colleague, or to another desk with a reason. The new desk's kind sets the time; the clock goes on. Private stays private. The person sees where it went.

**Policies first.** Words of the subject are looked up in the policies that apply to the person. The best three show before sending.

**Files:** PDF, JPG or PNG, 5 MB each, five an entry, through the checks other uploads use.

**As built (release 18)**
- The tables are called `Help*`: `Question` was already a test question.
- Asked back on its last day, a question is due again on the first working day from their answer on. A desk reply that doesn't wait ends the waiting: the desk went on without them.
- Lists of questions can be searched by who asked. A private one shows as "Private question" until it is opened, since opening is what is logged.
- The person's page counts lines as they see them, so a gap never tells them that the desk wrote a note.
- In the log on the Settings page, what someone did on their own private question shows as "Someone, privately".
- A kind of question that was used can't be asked any more once removed; it goes when its questions are deleted. Months to keep: 6, 12, 24, 36 or 60.
- Questions have a download of their own. In the download of everyone, 20,000 of them would make the file too big to read back.

**Clearing.** Closed questions go with their files after the months set (default 24), in the hourly clean-up. The lead's figures then no longer include them, and the page says so.

## 7. Reports
**One rule for number and list.** A report is a function that returns rows. A number is how many rows it has, or their sum for days. Pressing the number shows the same rows. There is no second query to disagree.

| Report | Rows |
|---|---|
| Headcount on a day | Who worked here that day |
| Joined, left, attrition | As on the Exits page today, which will use the same function |
| Probation due | Open probations by end date |
| Leave owed | Days left today, by person and type |
| Absence | Days absent, and days on leave, in up to three months. Never the kind of leave |
| Policies not accepted | Person, policy, due date |

- **Average headcount** is the mean of the first and last day, as the Exits page counts it now. The sentence under the number says so.
- Filters and split use where someone was on the day itself. A department includes those inside it.
- **Saved** reports keep "last 12 months", not the dates, so they stay useful. A shared one holds filters, never numbers: each reader gets their own.
- **First page:** headcount, joined, left, attrition, each with twelve months.
- For HR and Company Admin, within their scope. Nobody sees themselves as someone they manage. Downloads are logged.

## 8. Who sees what

| Person | Policies | Letters | Assets | Questions | Reports |
|---|---|---|---|---|---|
| Company Admin, HR for everyone | All; publish | All but their own requests | All; set up desks | Section 6 | All |
| HR for some places | Their people's acceptances | Their people's | What their people hold | Only as desk members | Their people |
| Manager | Their people's acceptances | No | What their people hold | No | No |
| Desk member | - | - | Their desk's | Their desk's, section 6 | No |
| Employee | Those that apply | Own, once released | Own | Own | No |
| Interviewer, Viewer, College Admin, candidate without a record | Nothing | Nothing | Nothing | Nothing | Nothing |

`viewerFor`, `peopleWhere` and `mayManage` decide about people, as today. One new function, `deskFor`, decides about desks, and every desk page and action goes through it. Outside: "not found".

## 9. Screens

| Screen | Address |
|---|---|
| My documents: to accept, policies, letters, ask for a letter | `/my/documents`, `/my/documents/[policy]` |
| My record gains "What you hold" | `/my` |
| Help: ask, my questions | `/my/help`, `/my/help/[id]` |
| My desk: items, questions | `/my/desk`, `/my/desk/items/[id]` |
| Policies and who accepted; one policy | `/console/policies`, `/console/policies/[id]` |
| Letters: requests, several at once, check a number | `/console/letters` |
| Assets: all items, import | `/console/assets` |
| Desks, kinds of asset and question | `/console/desks` |
| Reports | `/console/reports` |

```
My documents
 To accept (1)
  Travel policy, version 2                 by Fri 15 Jan   [ Read ]
------------------------------------------------------------------
 Policies   [ Search            ]
  Code of conduct          accepted 4 Jan                  [ Read ]
 Letters                                      [ Ask for a letter ]
  Proof of employment, no. 2026-00042                      [ Open ]
```

- "Confirm you have LAP-0142" shows in My tasks, so the menu gains only Documents, Help and, for desk members, My desk.
- Counts in the menu, since nothing is emailed: to accept, to confirm, new replies, what waits for the desk.
- Exits keeps its numbers. Reports links there and back.
- **States.** No policies: "Nothing to read yet." No desk: Help says "Your company hasn't set up a helpdesk yet." and names the harassment contact if HR filled one in.
- **Harassment (D9):** HR types who to contact in Settings. Help shows it above the form, and no kind of question carries that name.

## 10. What existing parts must change

| Part | Change |
|---|---|
| `exit/letters.ts` | Two more purposes; numbers; the limit |
| `exit/numbers.ts` | `moves` takes grade, type and location too, and can be split by each |
| `exit/exits.ts`, `releaseLetters` | Lines for desks with items; tasks owned by a desk |
| `offers/setup.ts`, `joining.ts` | The desk as an owner |
| `people/groups.ts` | A group used by a policy counts as in use |
| `people/import.ts` | Undo refuses once someone it added has accepted, asked, holds or held an item, or is on a desk |
| `people/export.ts` | Gains items and their history. Acceptances and questions have their own downloads; that of questions holds facts, no words, nothing private |
| Hourly clean-up | Old questions |
| `my/layout.tsx`, `my/tasks` | The counts and the confirming |
| Two-company test | Every new page, action, route and table joins, or it fails |

**Way back.** The release before runs on each migration. Going back from 16: retire the *On request* templates first. From 17: give joining and exit tasks that belong to a desk to HR first, and use the old asset sheet meanwhile. From 18: nothing to do; what is stored waits. But release 17 doesn't know to hide who asked something private in the log on the Settings page, which Company Admin sees. From 19: nothing to do.

## 11. Speed
- `/my` reads its menu on every page. The new counts add two queries for everyone and one for desk members; "to accept" also needs the person's timeline, which today is read there only when attendance is in use; it is read once and shared. Measured before and after.
- Policy acceptance for 1,000 people and 50 policies: timelines once, acceptances once, then in memory. The leave year-end page does as much in 1.2 seconds.
- Lists of questions read 50 at a time and open only those subjects.
- Absence is held to three months: it works out every day of everyone.
- 200 letters at 25 a step: the page shows how far it is.

## 12. Alternatives rejected
- **A stored task for each policy and person.** 50,000 rows that must be repaired whenever a group changes.
- **A stored "return the laptop" task.** It would miss an item given the day after.
- **Current holder kept on the item.** Quicker to read, and wrong the first time two people save at once. The line of numbers gives the answer and the lock.
- **Desks as a kind of access grant.** It would open records to people who only need a name.
- **Searchable question text.** It would mean keeping it readable in the database.
