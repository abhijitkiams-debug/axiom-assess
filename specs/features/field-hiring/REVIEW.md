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
