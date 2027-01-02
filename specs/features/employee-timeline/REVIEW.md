# Review: the employee timeline, and field hiring without a switch (release 31)

Two independent reviews of the finished code on 2027-01-02, one for security and one for correctness, each by reading. What they found, and what became of it:

| # | Found | Done |
|---|---|---|
| 1 | A promotion whose new designation was corrected to "none" broke the record and My record for good (both reviews) | Fixed: corrected to nothing, it is no promotion. `story` "a promotion corrected to none is none" |
| 2 | A promotion letter released before its day was nowhere on the person's timeline until that day, against BR-3 (both reviews) | Fixed: it stands by itself until then. Same test |
| 3 | The dashboard showed a card full of zeros to a company without mandates | Fixed: no card until there is a mandate |
| 4 | Job and grade saved apart on one day were one promotion only if both were ticked | Fixed: what moves the job or the grade on a marked day belongs to it. `promotions` "the job and the grade of one day" |
| 5 | The person read "Notice given" only after resigning, which the spec doesn't say | Fixed: everyone reads it once the exit is confirmed, except where the company ended a probation (BR-4). `story` "given notice for another reason" |
| 6 | Somebody could read their own planned changes by asking their own console record for a later date. Older than this release | Fixed: one's own record shows today or earlier |
| 7 | A company that had switched field hiring on, then papers, then field hiring off, would have papers live again | Not fixed in code: live is the only installation, was looked at on 2027-01-02 and has none of these settings and no mandate |

Found in the browser and fixed: the lost keyboard focus, and the empty space beside a long timeline (TESTS.md).

Different from the plan:
- On a wide screen Documents stand under Work, beside the timeline, not below both. On a phone the order is as drawn.
- HR's entries carry one list of notes, each "why, by whom", instead of two fields.
- HR on their own record now reads what anyone reads on theirs: no plans, reasons or who recorded it.
- Field officer, Calling agent and the states are made the first time HR opens New mandate, Setup or Import. Deleted, the two roles come back the next time.

The fixes were reviewed by nobody but the author.
