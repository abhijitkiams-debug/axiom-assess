# Review: The employee's page and papers (release 36)

Two independent reviews of the finished code on 2027-01-02, one for security and one for correctness, each by reading. The fixes were reviewed by nobody but the author. Each fix below has a test that failed first, or was looked at in the browser.

## Security

No critical or high finding.

| # | Level | Found | Done |
|---|---|---|---|
| 1 | Medium | Many saving at once could use up the connections to the database, and fail after ten seconds | Who may is asked before the lock, not inside it. `about`, 24 people at once |
| 2 | Medium | Further private details could be switched on before the company said when they are deleted | Refused until the months are saved. `about`. What people write under About is still kept while no months are set: see below |
| 3 | Low | A whole Aadhaar number typed as a phone or an email was kept | Refused. Indian mobiles with 91 and no plus still go through. `about` |
| 4 | Low | The words say "to take this back, I speak to HR", and HR had no button for it. A PAN without a card couldn't be cleared | HR deletes the numbers and every paper in one go, with a reason. `staff-papers`; browser |

Found sound: who may open, add, answer and take off; HR on their own record; the log before each opening; sealing; the same PAN without a name; uploads and links; the lock and the deletion together; mandate papers as before.

## Correctness

| # | Level | Found | Done |
|---|---|---|---|
| 1 | Critical | An About with a year in it couldn't be saved a second time | Fixed. `about`; browser |
| 2 | High | Two people change About at once: the second one's words vanished with the message that told them to copy them | They stay. Browser |
| 3 | Medium | An About copied from a student's profile couldn't be saved until a degree and a first month were added to each entry | Neither is needed here. `about` |
| 4 | Medium | LinkedIn didn't come along for who applied through the form of today | Taken from their own profile. `about` |
| 5 | Medium | Somebody who hasn't joined yet lost the button for their photo | Back |
| 6 | Medium | A mandate's resume, marksheet and DRA certificate stood under Identity | Marksheet under Education, the others under Other. `documents` |
| 7 | Low | "As of" an earlier day didn't say that the rest of the page is as it is today | It says so. Browser |
| 8 | Low | The keyboard lost its place after saving, cancelling or copying About | It stays on the card. Browser, but for copying |
| 9 | Low | The log named jobs and education as changed when only the headline was (found by the author) | Fixed. `about` |
| 10 | Low | After "Take off" and "Delete their papers" the keyboard landed nowhere, as the form goes away (found by the author) | The shared form hands it to the card around it. Browser, by key and mouse |

## To know

- **About and no months:** it is filled when somebody joins, also where a company never sets up papers. Until the months are saved nothing of it is deleted after they leave. The months are saved together with the consent's words.
- The phone number stays under Private details, not on top of the page (FR-2 asked for it there): opening private details is logged, and the top of the page is not.
- Leave moved from the top of the page into Time and leave.
- Nobody but HR can tell whether an Aadhaar picture is covered, or whether a whole Aadhaar card was sent as another paper. Older photo IDs from joining may show one.
