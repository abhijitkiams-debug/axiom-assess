# Review: field hiring

## Release 24: mandates and people (live 2026-12-31, a0515b6)
Two independent reviews of the finished work: code and security. No critical finding, three important ones. The fixes were reviewed by nobody but the author.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | Important, security: approving an offer replaced only a password never used. A recruiter who signed in first with the one they were shown, and chose the next, could have signed the offer | Fixed: such a password is remembered as a recruiter's. Approving the offer replaces it whoever signed in since, HR gives a new one, and a later job treats the account as unproven | Failed first |
| 2 | Important, security: any HR user could read the last salary, also one who may not see that entity's offers | Fixed: the same reach as the offers. Nothing is opened or logged when refused | Failed first |
| 3 | Important: cancelling turned people down first and only then failed on an offer HR had written, leaving a mandate half cancelled | Fixed: refused before anyone is turned down, naming whose offer | Failed first |
| 4 | An email could be tried out without limit, unlike a phone | Fixed: both count towards 60 an hour | Failed first |
| 5 | A mandate given to someone else at the same moment still took the first one's write | Fixed: asked again once the mandate is held | Failed first |
| 6 | On hold, people could still be added, moved in and passed | Fixed. What is typed about someone already there is kept | Failed first |
| 7 | HR's own job page moved people into round 1 with a needed detail missing | Fixed in the one function every way in goes through | Failed first |
| 8 | After a save that was refused, the form forgot whom it had saved, and later saves were lost without a word | Fixed | Browser |
| 9 | HR had to confirm an account to save anything at all | Fixed: the tick is optional | Read |
| 10 | The job's page spoke of applying, sharing and places filled, and had its own way to add someone past the mandate's rules | Fixed: it leads to the mandate | Browser |
| 11 | Someone lacking nothing, and still not in round 1, had no word on why | Fixed: the page says to press Save | Read |
| 12 | A salary stayed on screen after a new one was saved | Fixed: hidden again after every save | Browser |
| 13 | Found in the browser: setup had a screenful of blank below it | Fixed | Browser |
| 14 | Found by the full test run: a sheet of 1,000 mandates was saved row by row, holding up everyone who saves about people for 6 s, and for over 30 s on a busy machine | Fixed: saved together, under 1 s | Failed first |

**Left as they are**
- Turning someone down runs in a second step after the check of whose mandate it is. Reassigned within those milliseconds, the turn-down still counts; it is logged, and HR can bring them back.
- A recruiter can sign in as the person before they do and give the consent for them. The log shows who was given the password. This stays until email can prove whose address it is.

## Release 25: offers and the end (live 2026-12-31, 1a5a283)
Two independent reviews of the finished work: code and security. No critical finding, four important ones. The fixes were reviewed by nobody but the author.

| # | Finding | Outcome | Proof |
|---|---|---|---|
| 1 | Important: the first visit card showed for people who had only accepted, or never came | Fixed: only once they have joined | Browser |
| 2 | Important: taking a visit back left a mandate that was closed as filled reading as cancelled | Fixed: it opens again | Failed first |
| 3 | Important: one person could fill two places by a second offer in the same mandate | Fixed: they are replaced first | Failed first |
| 4 | Important, security: a recruiter could turn down somebody who had joined | Fixed for the recruiter and for the job's list | Failed first |
| 5 | A cancelled mandate took a first visit | Fixed: refused | Failed first |
| 6 | The reason for leaving and Replace followed the mandate, not who may see that person's offer | Fixed: they follow the offer | Failed first |
| 7 | A yes was forgotten once a new version of the offer was made | Fixed: a yes on any version counts | Failed first |
| 8 | A mandate with every place filled still took new people and showed others as late | Fixed: one meaning of open, used by the stages, the late list and the figures | Failed first |
| 9 | Someone could open their own salary through a second account | Fixed | Failed first |
| 10 | Colleagues could read on the chart who is on an agency's payroll | Fixed: only HR who look after them see it | Failed first |
| 11 | Probation could be set by hand for an off-role person | Fixed: refused | Failed first |
| 12 | A salary was refused late, and without a clear word, when the settings key is missing | Fixed: said before anything is saved | Failed first |
| 13 | The database let the time of an approved salary be changed | Fixed: refused, like the amounts | Failed first |
| 14 | Found in the browser: a very long name pushed the new offer's page wide, and the tables of figures ran to the edge of a phone | Fixed | Browser |

**Left as they are**
- A salary first recorded after an offer was approved can still be corrected, for typing mistakes. Each save is logged.
- Someone who had accepted in a mandate before this release shows at Offer until a salary is recorded. Live has no such person: field hiring is off there.

## Release 26: papers and the audit pack (live 2027-01-01, 0c1e0a3)
Three independent reviews of the finished work: security, code, database. No way in for an outsider was found. The fixes, and the queries rewritten for speed after them, were reviewed by nobody but the author.

| # | Finding | Outcome |
|---|---|---|
| 1 | With papers switched off, nobody could take their yes back | Fixed |
| 2 | A number could be changed after HR had accepted its card | Fixed: only HR changes it then |
| 3 | HR couldn't correct a PAN of someone who was turned down | Fixed |
| 4 | An accepted Aadhaar picture that was asked for again stayed | Fixed: it goes at once |
| 5 | A paper that had expired could be accepted | Fixed: refused |
| 6 | Changing another number quietened the warning about a shared PAN | Fixed: only another PAN does |
| 7 | HR elsewhere could give the person a new password and open their papers as them | Fixed: refused from the yes on |
| 8 | Someone hired again counted for the mandate of their first job, also in packs | Fixed: the period they joined for |
| 9 | A paper that expired after a pack was made still went out as complete | Fixed: the download is refused |
| 10 | The DRA number stayed when its certificate went | Fixed |
| 11 | A yes taken back didn't show when the offer had been accepted meanwhile | Fixed |
| 12 | A whole Aadhaar number written with dots, slashes or dashes got into notes | Fixed |
| 13 | A second account could take the place of one's own yes on the papers page | Fixed |
| 14 | Found by measuring: what waits for HR took over a minute for 50,000 people | Fixed: 0.03 s |

**Left as they are**
- Someone whose offer was already sent when papers are switched on can accept without a yes (design, rows 4 and 6).
- Changing a sent offer can put someone back at Selection form.
- One person with two accounts and one PAN needs an exception for the PAN card.
- Deleting a candidate deletes their papers with one log line, about the candidate.
- Papers are checked just before an offer is saved, not inside the same step. A paper refused in that instant doesn't stop the offer; submitting asks again.
