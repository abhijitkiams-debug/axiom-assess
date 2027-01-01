# DESIGN, Part B: papers and the audit pack (release 26)

Status: Approved (owner, 2026-12-31)
Adds detail to [DESIGN.md](DESIGN.md) section 7 (approved). Spec: [SPEC.md](SPEC.md) 6B. Tasks: [TASKS.md](TASKS.md) 18 to 26. For the lawyer: [LAWYER-QUESTIONS.md](LAWYER-QUESTIONS.md).

## 1. The idea
**Ask once, after the rounds, with a yes first. Keep little, and let it go on a day.**

Papers get **a switch of their own**. Off, Axiom is release 25: no new stage, nobody is asked for anything. So it can be built, tested and released before your lawyer answers. Only the switch waits.

## 2. What to know before you approve
Rows 1 to 8 are new: they came up while reading the code for this part.

| | What | Why |
|---|---|---|
| 1 | **The switch can't be turned on without the consent words and the number of months papers are kept after somebody leaves.** Company Admin fills both in. Axiom suggests words, not a number | Today whoever joined "keeps everything", for good. For identity papers that needs an end, and how long is your lawyer's answer |
| 2 | **The page puts a second cover on the Aadhaar's QR code.** It holds the person's details, and on old cards perhaps the whole number: I couldn't confirm that from UIDAI's pages, so I assume it | If it does, a covered number beside a readable QR code hides nothing, and AC-7 fails |
| 3 | **A photo can carry a small copy of itself from before the cover.** The server keeps only the picture and drops everything else | Whoever goes round the page could otherwise send it |
| 4 | **People from a mandate aren't also asked for the joining list** (photo ID, address proof, qualification) | They would send the same papers twice, and there an Aadhaar isn't covered |
| 5 | **The 7 days for a late verification run from the day the offer was accepted**, in calendar days | The spec says "after the offer". Nobody starts before accepting |
| 6 | **Until the offer is accepted, the person can take the yes back.** Everything they sent is deleted at once, and they stop at this stage. If an offer was already sent, HR sees it on the dashboard and decides | Taking it back must be as easy as giving it. After accepting they ask HR; what must happen then is a question for the lawyer |
| 7 | **Someone hired again through another mandate is asked again** | Their yes was for that mandate |
| 8 | **Campus and office joiners stay as they are.** Their photo ID isn't covered by Axiom | D2. Covering it there too would be a change of its own |

**Room.** Checked on Railway, 2026-12-31: 4.1 GB free, the database uses 0.3 GB. At 2.5 MB a person that is about 1,500 people. Enough to start; more disk before 1,000. The backup copied to your Mac grows with it and needs another way by then.

## 3. Who does what

| | The yes | Adds a paper | Opens a paper, PAN or the last four | Accepts, asks again | Sees what is missing | Makes a pack |
|---|---|---|---|---|---|---|
| The person | Only they | Yes | Their own papers | No | Yes | No |
| HR who may see the offers there | No | Yes, after the yes | Yes, logged each time | Yes, never for someone they referred | Yes | Yes |
| Other HR | No | No | No | No | Yes | No |
| Recruiter, in their mandates | No | Yes, after the yes | **No, also not what they added** | No | Yes | No |
| Everybody else | No | No | No | No | No | No |

"May see the offers there" is the rule the last salary already has.

What the audit found in release 24 still stands: a recruiter who was shown a first password could sign in before the person does and say yes for them. The log shows who was given it. It ends when email can prove whose address it is.

## 4. Data: migration `9n_papers`

| Table | Holds |
|---|---|
| `Paper` | One upload for one person in a mandate: which paper, the sealed file, its fingerprint, issued and expires on, waiting / accepted / again with a reason, who and when |
| `FieldIdentity` | One for a person in a mandate: the words they said yes to and when; PAN, sealed, with its keyed fingerprint; Aadhaar's last four, sealed |
| `Pack` | Who made it, for whom, when, what was picked, and each paper in it by ID and fingerprint. No names, so it says nothing about somebody who has since been deleted |
| `Mandate.verification` | Asked for, or not. Not, for those of today |

- Settings: papers on or off, consent words, months kept, and the list of papers.
- All three tables have the company lock and the link checks. `Paper` and `FieldIdentity` go when the application goes.
- The PAN fingerprint is an HMAC with a key made from `SETTINGS_KEY` for this use alone, and the company in it. A plain hash could be undone by trying every PAN. Changing `SETTINGS_KEY` breaks the fingerprints like everything else that is sealed (ADR-008).
- The database refuses a paper without a yes.

## 5. The stage
**Selection form** comes between the last round and the offer. It is left when the yes is there and every required paper is uploaded. Accepted isn't needed yet: that is for training (release 27).

- It joins the one stage expression in `stage.ts`. "Since" is the last round passed; the offer's clock starts when the last required paper came.
- **Whoever has an offer with the approver, or further on, stays where they are**, also if a paper is asked for again or the list grows. It shows as missing. So switching papers on moves nobody backwards.
- The plan's draft offer waits for this stage. So does HR's press, and submitting the offer asks once more.
- 3 working days, which Company Admin can change. Exceptions: more time here, or going on without one named paper. The yes can't be excepted (FR-A11).
- Switched off, the stage isn't there.

## 6. The papers
The list of FR-B2 to begin with. For each: name, why we ask, and required **always**, **for field officers**, **if they hold a DRA certificate**, **where the mandate asks**, or **not**. HR can add papers, change the words and the rule, and take one off. Aadhaar, PAN, licence, DRA and verification keep their extra fields whatever they are called.

- **Resume**: the one they sent with their application is taken over when they say yes. Nobody uploads it twice.
- **Pictures are made smaller on the phone**, to 1,600 pixels on the long side. PDFs stay as they are, up to 5 MB. Aadhaar: pictures only.
- **Files get our name**, such as "Aadhaar front.jpg". People put numbers in file names.
- **DRA number** goes where it already is, in the person's details.
- **Asked again**: the reason shows to the person, and their next upload takes its place. The old file is deleted as soon as the new one is accepted. Of each paper one stays.
- **After joining** the papers show on the employee's record, to HR who may see it. The person sees and replaces them in My documents.

### Aadhaar
1. The person picks a picture. It is shown on the phone and goes nowhere yet.
2. Two covers lie on it, one for the first eight digits, one for the QR code. They move and grow by finger, mouse or arrow keys. "Add a cover" for a second number.
3. "I can't read the first eight digits or the QR code": then it can be sent. What is sent is a new picture with the covers drawn in.
4. The server takes only a JPEG, reads it part by part and keeps nothing but the picture.
5. HR opens it. **Accept**, or **Not covered**, which deletes it at once and asks again.

The last four are typed. Every text field on these pages, and the reasons and notes beside them, refuse a number that passes Aadhaar's own check digit.

**What stays:** Axiom can't see whether a cover is in the right place. Between sending and HR's look, a badly covered picture is in the database, sealed, and maybe in a backup.

### PAN
Checked for its form when saved. The fingerprint is looked for across everyone in mandates, one save at a time. Found on somebody else, the save stops: the person reads "HR will look at this with you", without a name. HR sees both, if they may see both, and settles it by correcting one.

## 7. Dates
- **Verification due**: who owes one, days left. From day 8 it is red and on the dashboard of HR. They give more time (an exception with its last day), put the joining on hold, or withdraw the offer. Nothing stops by itself.
- **Expiring**: 30 days before, 7 days before, expired. A line on the dashboard, a list, a badge on the person. All worked out, never stored.
- **No new cases**: a badge on the person and their record once their verification has expired. The State Manager sees it from release 27; Jatayu obeys it from 29.

## 8. The audit pack
1. **Pick** a lender, a state or one person. Lender and state mean everyone from those mandates who works here today.
2. **See** who is complete, who isn't and what is missing. Complete means every required paper accepted and none expired. People HR may not see are counted, not hidden.
3. **Say who it is for**, and choose: only the complete ones, or all with what there is.
4. **Download.** One folder for each person, named by number and name, and a list (Excel). The list has no PAN and no last four.

- The pack and its log line are saved in one step **before** the first byte. Each download is logged again.
- **More than 150 MB comes in parts**, and the page says how many before you start. 500 people are about nine.
- Files are opened one after another while they are sent, never all at once in memory. JSZip, which we have, should do it; the first step of that task measures it.
- Can one file not be opened, the download breaks off rather than leaving it out. A pack whose papers have changed since isn't given again: make a new one.
- Only whoever made it can download it.

## 9. When papers go

| Who | When |
|---|---|
| Takes the yes back, or withdraws | At once |
| Turned down, declined, offer ended | On the day fixed for the mandate, as today (BR-5) |
| Worked here | So many months after the last day, as Company Admin set. Hired again, the clock stops |
| Kept for another job | Papers never go along |

They go hourly with what goes already, each logged by number of files, without names. Backups are outside this: a paper stays in an old backup until that is deleted.

## 10. Pages

| Address | What |
|---|---|
| `/me/papers` | The yes, then one card for each paper. Made for the phone. `/me` leads there |
| `/my/documents` | The same after joining |
| `/console/mandates/[id]/[person]` | The papers: missing, waiting, accepted; HR accepts here |
| `/console/mandates/papers` | To check, verification due, expiring |
| `/console/packs` | Pick, look, download; packs made |
| `/console/mandates/setup` | The switch, the words, the months, the list |

Existing components, plus one new: the picture with covers.

## 11. Security

| Risk | Answer |
|---|---|
| Whoever may see one paper asks for another by its address | One route decides for every paper, asks the gate and the offer rule, and logs before it sends. The same "not found" to all others |
| A whole Aadhaar number gets in | Section 6; a test searches every table, log and download for a made-up one |
| Someone else's PAN is tried out | No name in the answer; 20 tries an hour |
| Papers without a yes | The database refuses them |
| A pack is made and nobody knows | Saved with its log line in one step, before the first byte |
| Papers stay for ever | The switch needs the months |

An outside review isn't asked for by the spec here. **I'd still advise one before you switch papers on:** these are the most sensitive files Axiom will hold.

## 12. Going back
Redeploy 25. It shows nothing of papers, and what is stored stays sealed. Two things to know: people waiting at Selection form show at Offer, and **release 25 doesn't delete papers on their day**. `undo.sql` is refused once there is a yes, a paper or a pack.

## 13. Not building
Reading text out of papers, finding the Aadhaar number by machine, checking with an outside service, choosing single papers for a pack, sending a pack, a link for lenders, reminders by message.

## 14. Alternatives rejected
- *Wait with building until the lawyer answers.* The answers change words, months and a list, all settings. If a lender contract forbids sharing, packs stay unused.
- *Use the joining's documents.* They begin when the offer is accepted, and go with the offer.
- *Papers on the person, for every mandate.* One yes would cover jobs nobody told them of.
- *Cloud storage.* As in ADR-008; look again past 20 GB.
