# Coverage: the field officer document (v5), point by point

Checked 2026-12-30 against the whole document. References are to [SPEC.md](SPEC.md): FR is a requirement, D alone is a decision in section 4.

**Axiom today:** Works, Extend (the module exists and gains something), or New.
**Handled:** Yes; Changed (done another way, with the reason); Next phase (messages).

| # | The document says | Axiom today | Where | Handled |
|---|---|---|---|---|
| | **Goal and users** | | | |
| 1 | Track each mandate from requirement to first visit or call | Extend | Section 5 | Yes |
| 2 | An audit-ready file of papers for lenders | Extend | FR-B1 to B6 | Yes |
| 3 | Control access to Jatayu and Aastra through joining and exit | New | FR-C1, FR-D6, FR-E1 to E5 | Yes |
| 4 | Admin creates and assigns mandates, sees all | Extend | FR-A1, A4 | Yes |
| 5 | Admin approves exceptions | New | FR-A11 | Yes |
| 6 | Recruiter adds and moves people on assigned mandates, sees only their own | Extend | FR-A4 | Yes |
| 7 | Agency does the same, sees only its own | New | FR-D1, FR-D2 | Yes |
| 8 | Interviewer records Rounds 1 and 2 with a screenshot | Extend | FR-A8 | Yes |
| 9 | Trainer marks days 1 and 2 with proof | New | FR-C2 | Yes |
| 10 | State Manager accepts the handover and confirms the first visit | New | FR-C3, C4 | Yes |
| 11 | State Manager raises a plan or an exit | New | FR-D4, FR-D6 | Yes |
| | **Mandates** | | | |
| 12 | ID, state, city, lender, positions, assignee, open date, target date, priority, status | Extend | FR-A1, A2 | Yes |
| 13 | Filled only after the first visit or call | Extend | FR-C4, BR-1 | Yes |
| 14 | Backing out before 30 days tracked apart, replaced if required | New | FR-A13 | Yes |
| 15 | Dashboard: funnel, ageing, overdue, conversion by recruiter and agency | Extend | FR-A12 | Yes |
| 16 | Bulk upload and assign | Extend | FR-A3 | Yes |
| | **Candidate and salary** | | | |
| 17 | Name, phone, email, highest education | Works | FR-A5 | Yes |
| 18 | State, city, date of birth with age, DRA status and number, experience in all and in collections, last organisation and type, main experience, source | Extend | FR-A5 | Yes |
| 19 | Last drawn salary | New | FR-A5, D8 | Yes |
| 20 | Phone checked for duplicates | Extend | FR-A7 | Yes |
| 21 | PAN checked for duplicates | New | FR-A7, BR-7 | Changed: checked from stage 4, when PAN is collected, as you placed it in joining |
| 22 | Base, variable, PF yes or no with amount | New | FR-A9 | Yes |
| 23 | TDS and agency fee | New | FR-A9, D7 | Changed: kept for payroll, never on the letter |
| | **Stages** | | | |
| 24 | A time for each stage, reset after a month | New | Section 5 | Yes; the document gave none, so these are ours |
| 25 | Past its time: red | New | Section 5, FR-A12 | Yes |
| 26 | Past its time: the assignee is alerted | New | Section 5, 6F | Yes in Axiom; WhatsApp and email next phase |
| 27 | 1 Sourcing: required fields complete | New | FR-A6 | Yes |
| 28 | 2 and 3 Rounds: select or reject with a reason | Works | Section 5 | Yes |
| 29 | 4 Selection form: papers uploaded | Extend | Section 5, FR-B2 | Yes |
| 30 | 5 Jatayu or Aastra ID issued, locked | New | FR-C1 | Changed: after the offer is accepted, not before |
| 31 | 5 ID and password sent on WhatsApp | New | D4, 6F | Changed: ID and a link, never a password. Next phase |
| 32 | 6 Offer letter uploaded, with the salary | Extend | FR-A9, A10 | Yes |
| 33 | 7 Required papers verified, ID opens for training | New | FR-B3, C1 | Yes |
| 34 | 8 Two training days with pictures | New | FR-C2 | Yes |
| 35 | 9 State Manager assigned and accepts | Extend | FR-C3 | Yes |
| 36 | 10 Access on, first visit logged in Jatayu or Aastra | New | FR-C4, E2 | Yes, confirmed by hand until Part E |
| | **Papers** | | | |
| 37 | Aadhaar front and back, masked number | New | FR-B2, D9 | Changed: the pictures are covered too |
| 38 | PAN with number | New | FR-B2 | Yes |
| 39 | Resume, highest education, 10th or 12th marksheet | Extend | FR-B2 | Yes |
| 40 | Driving licence with expiry | New | FR-B2, B5 | Yes |
| 41 | DRA certificate with number | New | FR-B2 | Yes |
| 42 | Police verification with issue and expiry | New | FR-B2, D6 | Changed: optional, by mandate, as you said |
| 43 | Late verification: 7 days, trains meanwhile, a due list, escalation on day 8 | New | FR-B4 | Yes |
| 44 | Late verification: daily reminders | New | FR-B4, 6F | Next phase; the list shows it daily |
| 45 | Alerts 30 and 7 days before expiry | New | FR-B5, 6F | Yes in Axiom; WhatsApp and email next phase |
| 46 | Expired verification blocks new cases | New | FR-B5, E3 | Yes: marked in Axiom, blocked in Jatayu with Part E |
| 47 | One-click audit pack by lender, state or person | New | FR-B6 | Yes |
| 48 | A log of who shared what and when | Extend | FR-B6, BR-6 | Yes |
| 49 | Consent before upload | Extend | FR-B1 | Yes |
| 50 | Access restricted by role | Works | D8, AC-1 | Yes |
| | **Plans and exits** | | | |
| 51 | Plan of 7 days: reason, targets, review date; access stays on | New | FR-D4 | Yes |
| 52 | Day 8: close, extend once by 7 days, or terminate | New | FR-D5, D11 | Changed: the State Manager proposes ending, HR decides |
| 53 | Resignation: last day, reason; access off at its end | Extend | FR-D6 | Yes |
| 54 | Termination: reason; access off at once | Extend | FR-D6 | Yes |
| 55 | Abscond as termination; access off at once | Extend | FR-D6, D11 | Changed: once HR confirms; HR can lock access before that |
| 56 | Exit interview with proof; missing, it delays nothing | New | FR-D6, FR-D7 | Yes |
| 57 | Messages for plan, resignation, termination, abscond | New | 6F | Next phase |
| 58 | WhatsApp and email with delivery logged | New | 6F | Next phase |

## What the first draft had missed
Found by this check and added: exceptions (5), agencies moving people on (7), State Managers raising an exit (11), "if required" on replacements (14), ageing and conversion by agency (15), state and city of a candidate (18), required fields before leaving Sourcing (27), the selection form as a stage (29), the list of papers itself (37 to 42), and every message (57).
