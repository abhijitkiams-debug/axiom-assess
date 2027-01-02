# Review: Apply, or leave a profile (release 35)

Two independent reviews of the finished code on 2027-01-02, one for security and one for correctness, each by reading. The fixes were reviewed by nobody but the author.

## Security

| # | Level | Found | Done |
|---|---|---|---|
| 1 | Medium | Profiles for no job, sent by anyone, could fill the database that the tests and applications share | Profiles stop at 60% of the disk, applications at 85%. `form-apply` |
| 2 | Medium | A page opened before this release has the short form, which skips HR's required questions. Anyone can still send in that shape | Kept for this release, so that an open page doesn't lose somebody's work (AC-8). The resume and the consent are always needed. Goes in the next release: TECH_DEBT 21 |
| 3 | Low | A company that hasn't said its name took profiles, so people agreed to "Our company" | It takes none until it has a name. `form-apply` |

Found sound: expected salary (sealed, and seen by few); injection in the search and the filters; size and number limits; requests from other sites; who may change the settings; the company lock; links; deletion.

## Correctness

| # | Level | Found | Done |
|---|---|---|---|
| 1 | High | Once HR moved an applicant into the rounds, the candidate's own page no longer showed what they had told us | Fixed. `form-apply` |
| 2 | High | HR takes a choice away while somebody fills in the form: it was refused, and they couldn't untick it | The form drops it and asks again. Browser |
| 3 | Medium | Fresher didn't show in the list of candidates (FR-9) | Fixed. `candidate-list` |
| 4 | Medium | The same person leaving two profiles wasn't marked | "May be the same person", as far as the reader may know them. Browser |
| 5 | Medium | HR narrows a job to freshers while somebody fills in the form: nothing said why it was refused | It says "This job is for freshers." Browser |
| 6 | Medium | The browser's Back lost the whole form | It goes a step back. Browser |
| 7 | Low | A new search dropped the filters and the order | Kept. Browser |
| 8 | Low | The first press on Next after typing a skill could be lost | Fixed. Browser |
| 9 | Low | "Serving it now" was counted from the day they applied | From today. `form-apply` |

To know: an interviewer who may open an applicant sees the profile and the answers, as the approved design says (section 5), never the expected salary.
