# TASKS: The employee timeline (release 31)

Status: Approved (owner, 2027-01-02)
Plan: [PLAN.md](PLAN.md), which holds the files and interfaces. Results go in TESTS.md. Each task: tests first, seen to fail, then the code, then the tests of that part and the type check.

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Migration `9p_story` and `undo.sql` | Run, undone and run again; rows of today unchanged; a mark on a manager row, an added file with a number or without a day, an unadded picture, and the same added file twice are each refused by the database; rewriting history still refused; undo refused once there is something to lose; release 30 runs on it | [x] |
| 2 | The timeline (`story.ts`), both versions | AC-1, AC-2, AC-4, BR-3 to BR-5, FR-A2 to A6, FR-A8: every wording of DESIGN section 3; the made-up person of AC-1 in order; each remark planted and searched for; the day before and the day; ended by the company; resignation withdrawn; exit cancelled; brought in from elsewhere; nothing yet; review focus 1 to 5 | [x] |
| 3 | Documents (`documents.ts`): the list, what is missing, adding, taking off | AC-6, AC-7, AC-9, BR-6, BR-7, FR-B1, FR-B2, FR-B5, FR-D1 to FR-D5: no desk question or harassment case; a released letter of ours can't be taken off; each group; drafts for HR only; each wrong file; future day; the same file twice; two people adding at once; the 101st; picture comes back as a picture; taken off by page and by address; the log holds name, day and why, not the file | [x] |
| 4 | Promotions: mark, correct, undo; the letter and its template kind | AC-5, FR-C1 to C5, DESIGN rows 5 to 7: designation only, grade only, both, none before; marked later and cleared; neither changes: refused; somebody else saved in between; letter before the day; corrected, undone or unmarked before release; template that says neither; agency's person; somebody who left; every other kind of letter as before | [x] |
| 5 | Actions and addresses, with who may use them | AC-8, BR-1, BR-2: HR, HR for elsewhere, HR on their own record, manager, the person, another employee, other company, each by direct request; every opening logged first | [x] |
| 6 | Screens: the record, My record, My documents, the change form, templates | FR-A1, FR-A3, FR-A7, FR-B3, FR-B4; AC-3 from a list of everything on today's cards; AC-10: loading, empty, error, done; 375 px and keyboard; focus after add, release and take off; impeccable has the last word | [x] |
| 7 | The whole: two-company test, all tests, speed with 10 years and 100 documents, a browser walk through the three journeys, security and code review, rehearsal on a live copy, documents, CHANGELOG; then release 31 (with your OK) | AC-11 and the speed of section 13. Every criterion in TESTS.md; review in REVIEW.md and docs/SECURITY_REVIEW.md | [x] |

## Not in this release
- Pay, goals and reviews, signing a promotion letter, adding many documents at once.
- Creating jobs, employees and drives by chat: next, with its own spec.
