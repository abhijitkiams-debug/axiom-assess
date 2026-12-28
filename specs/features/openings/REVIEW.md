# REVIEW: Openings

## Release 10 (2026-12-28)
Two independent reviews, code and security, each without the other's notes. Every fix marked "test" has a test that failed first.

| # | Finding | Outcome |
|---|---|---|
| 1 | Applying with someone else's email gave a link that could show and withdraw their application, once HR marked the two as one person | Fixed, test. **Changes the approved design:** each link speaks only for its own application |
| 2 | A form with thousands of fields could hold the server | Fixed, test: at most 20 |
| 3 | Many slow files at once could hold the file reader | Fixed, test: 5 at once, 8 seconds each |
| 4 | The middleware copied every upload before the limits ran | Fixed, test: it leaves that one route out, and the route checks the sender itself |
| 5 | An email typed with capitals made an account that didn't match later | Fixed, test |
| 6 | Someone who withdrew couldn't be moved in when they applied again | Fixed, test |
| 7 | "Turn down everyone" could act on a job reopened a moment before | Fixed, test |
| 8 | A test taken before the application was hidden, and later deleted, with it | Fixed, test: only what came after moving in |
| 9 | Someone who withdrew stayed on the leaderboard and could get an offer | Fixed, test: checked again when it is submitted and approved |
| 10 | Resume access was wider than the job | Fixed, test: only the interviewer booked, or the team of a test of that job the person took |
| 11 | Deleting a candidate left their applications and resumes | Fixed, test |
| 12 | Undoing an import removed a location a job used | Fixed, test |

Found while checking, and fixed:
- With 2,000 applicants the last page of the list took 9 s: possible duplicates were worked out for every person against every other. Now 1.5 s.
- The rounds list and the round page ran wider than a phone. Older than openings, but interviews are now booked there.

**Rulings**
- An offer past its last day still reads "Offer" on the status page: HR may extend it.
- The clean-up deletes an account made for one job even if the same email has another application waiting. Nothing is lost: that one gets its own account when moved in.
- A web address a company has given up can be taken by another. There is only one company until release 4.

**Left as they are:** see KNOWN_ISSUES, Openings.
