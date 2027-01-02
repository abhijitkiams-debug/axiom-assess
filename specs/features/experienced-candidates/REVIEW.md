# Review: Candidates with experience (release 34)

Two independent reviews of the finished code on 2027-01-02, one for security and one for correctness, each by reading. The fixes were reviewed by nobody but the author.

## Security

| # | Level | Found | Done |
|---|---|---|---|
| 1 | Medium | The words kept said "up to 12 months", but in a job that job's rule counts, which can be longer | The words kept now say what the form says, and all three forms say the same |
| 2 | Low | "May be here already" answers could be asked for without end | 120 people one by one and 10 files in 10 minutes for each user |
| 3 | Low | Saving an upload used a second database connection while holding a lock; for a second company it could wait for itself and fail | One connection. Read, not reproduced in a test |

Found sound: who may do what on every page, action and file; the company lock; resumes sealed and logged; links; the log without names; pressing twice; deletion.

## Correctness

| # | Level | Found | Done |
|---|---|---|---|
| 1 | High | "18 months" of experience was saved as 1.7 years, from a form and from a file | Fixed. `candidate-facts` |
| 2 | High | A student who applied for a job but was not yet in round 1 showed as two rows; so did somebody with no job yet who applied | One row, with a link to each job. `candidate-list` |
| 3 | High | Somebody with experience and an account could no longer be disabled: the buttons were on the students' list only | Reset password and Disable are on the candidate's own page |
| 4 | Medium | A role with Candidates and no Openings, with every organisation and job, still saw experienced people with an account (AC-5) | Students only. `candidate-filter` |
| 5 | Low | On Add someone the job was fixed, so a job that closed meanwhile lost what was typed | The job is a choice there too |
| 6 | Low | A job that closes between checking and saving a file: the file has to be uploaded again | Kept: nothing is saved and it says why |
| 7 | Low | A student file with "Roll no" was sent from Student to Experienced and back | Fixed. `candidate-import` |
| 8 | Low | Agreed on 29 February, deleted a day late | Fixed. `prospects` |

Found while building:
- A new column named `title` broke two of our own queries, and would have broken the live release the moment the migration ran. Now `jobTitle`. The release that is live was run on the new database, twice.
- Since release 33 a role your company made could not upload students: there was nowhere to choose the organisation. Fixed.

Kept: two waiting records of one person, or a waiting record beside an account, are two rows, as each has to be found to be changed or deleted. HR is told when adding the second.
