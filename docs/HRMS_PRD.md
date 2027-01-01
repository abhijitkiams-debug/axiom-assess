# HRMS PRD: sourcing to exit

Status: Draft for owner review
Date: 2026-12-24
Working name: Axiom People (placeholder)

Nothing here is approved to build. Each release needs its own approved `specs/features/<feature>/SPEC.md`.

## 1. Overview

One system that follows a person from the first time we find them to the day they are paid out and leave. One record, never retyped.

**The problem.** Hiring, HR, attendance, payroll and exit often sit in separate tools. The same person is entered again at each step, and mistakes surface where they hurt most: a wrong payslip, a late final settlement, a former employee who still has access.

**Why now.** Axiom already runs the front of this journey: tests, hiring drives, interviews and scorecards. It stops at "Selected". And India's rules changed enough in the past 13 months that payroll and exit need to be designed around them, not patched (section 8).

**The bet.** Existing suites are broad. We win on three things:
1. **Proof of skill at the door.** Hiring starts from a proctored test and scorecards, and that evidence stays on the employee's record.
2. **An event drives everything.** Hired, moved, promoted, resigned: one change updates pay, leave, access and assets.
3. **Exit done right.** Final wages ready inside the two-working-day limit.

## 2. Assumptions to confirm

**Decided (owner, 2026-12-24):** this is both a tool for our own company and a product to sell.

What follows from that:
- **Our company is the first customer** (proposed). We run each release ourselves before anyone pays for it.
- **Company separation is built from day one.** Adding it after real salaries are in the system is the costly, risky way.
- **Nothing is hard-coded for us.** Our policies are settings, the same ones a customer would use.
- **Billing and self-serve signup wait** until a release has worked for us. Until then, we set up each customer by hand.
- **Our staff cannot see customer data by default.** Support access is granted by the customer, time-limited and logged.

The rest are proposed defaults, not owner decisions.

| # | Assumption | If wrong |
|---|---|---|
| A1 | India first. Other countries later. | Payroll, tax and exit are redesigned per country |
| A2 | Companies of 50 to 1,000 employees. | Larger firms need position control and deep customisation earlier |
| A3 | Our own company is the first pilot. | Another pilot is needed before Release 2 can be proven |
| A4 | Built on Axiom's code, as new modules. | A separate product needs its own login, people and hiring link |
| A5 | We calculate payroll ourselves; banks move the money. | Using a payroll partner makes Release 3 much smaller |

## 3. Goals and non-goals

**Goals**
- A selected candidate becomes an employee without retyping anything.
- HR runs a correct monthly payroll without a spreadsheet.
- Every exit has a named owner, a checklist and a settlement date.
- Employees and managers do everyday tasks themselves, on a phone.

**Non-goals for now**
- Being the legal employer for a client (Deel's EOR business). It is a legal service, not software.
- Payroll outside India.
- US-style benefits and insurance broking.
- Laptop control software (lock and wipe). We track assets and connect to a tool that does this.
- AI that decides who is hired, promoted, disciplined or dismissed.

## 4. Who it is for

| Person | What they need |
|---|---|
| HR admin | One place to run the month, with exceptions surfaced |
| Recruiter | Openings, pipeline, offers; no chasing |
| Payroll and finance | Numbers that reconcile, a clear approval, clean bank and statutory files |
| Manager | Approve, review and plan the team in a few taps |
| Employee | Payslip, leave, tax, documents, answers |
| Candidate | Know where they stand; join without paperwork |
| IT and admin | Know who joins and leaves, and what they hold |
| Leader | Headcount, cost, attrition they can trust |
| Leaver | Correct money, on time, and their documents afterwards |

## 5. The best of each platform

What we take, and what we leave.

### Keka: Indian payroll, in reach of smaller companies
**Take**
- Payroll with TDS, PF, ESI and professional tax built in, and returns ready to file. [1]
- Settlement in steps: exit notice, pending activities, payables, dues and overrides, finalise. It allows one full settlement or partial ones. [2]
- Attendance by biometric, GPS and selfie; geofencing. [1][3]

**Leave:** the gaps in its reviews. On G2, limited customisation and poor support are its most-cited complaints. [4]

### Darwinbox: built for the phone and the shop floor
**Take**
- Mobile app where key actions work offline. [5]
- Face recognition and shift rosters for large, spread-out teams. [5]
- HR helpdesk, and guided "journeys" for joining, moving and leaving. [5]
- HR tasks over WhatsApp. [6]

**Leave:** heavy setup. Reviewers mention slow loading and a less intuitive interface, though the sample is small. [4]

### Deel: any kind of worker, done compliantly
**Take**
- Employees and contractors in one system, each with the right contract. We extend this to fixed-term staff and interns. [7]
- Contract templates kept current by legal reviewers. [7]
- A check that warns when a contractor looks like an employee. [8]
- A leaving date tested against notice and termination rules before it is confirmed. [7]

**Leave:** acting as the employer (see non-goals).

### Rippling: change one thing, everything follows
**Take**
- One employee record connected to pay, devices and apps. [9]
- Groups that update themselves: "all Sales in Pune" stays correct as people move. Policies, permissions and approvals attach to the group. [9]
- No-code workflows: when this happens, do that. [10]
- Exit that schedules access removal, chases unreturned devices and proves what was closed. [11]

**Leave:** building our own device management.

### Workday: structure that survives growth
**Take**
- Positions as well as people. A seat exists, has a budget, and stays open when someone leaves. Chosen per part of the organisation. [12]
- A shared skills vocabulary linking hiring, growth and internal moves. [13]
- Dated changes: a raise from 1 April is entered in March and history is never overwritten. *(From general product knowledge; no Workday page was found to cite.)*
- AI assistants that act inside permissions, approvals and an audit trail. [14]

**Leave:** the weight. No feature should need a consultant to switch on.

### Gusto: payroll that feels calm
**Take**
- New hires set themselves up from a welcome link. [15]
- Payroll that can run itself. Ours only does so when nothing unusual is found. [15]
- An offboarding checklist created when someone leaves. [16]
- Former employees keep their payslips and tax documents. [15]

**Leave:** US tax filing.

## 6. The journey

| Stage | What happens | Lead inspiration | Today in Axiom |
|---|---|---|---|
| 1. Plan | Approve a seat and its budget | Workday | Missing |
| 2. Source | Openings, careers page, referrals, campus, agencies | Keka, Darwinbox | Campus only |
| 3. Assess | Proctored tests, interviews, scorecards | **Axiom** | **Built** |
| 4. Offer | Salary breakup, approval, e-signature | Keka, Deel | Missing |
| 5. Join | Documents, checks, day-one setup | Gusto, Darwinbox | Missing |
| 6. Work | Records, attendance, leave, shifts, expenses, help | Darwinbox, Keka | Missing |
| 7. Pay | Salary, tax, statutory, payslips | Keka, Gusto | Missing |
| 8. Grow | Goals, reviews, skills, learning, moves | Workday, Keka | Missing |
| 9. Exit | Notice, handover, access, settlement, letters | Rippling, Keka | Missing |
| 10. After | Alumni access, rehire | Gusto | Missing |

**What we can reuse:** job roles, hiring drives and rounds, interview bookings, scorecards, candidate profiles, resumes and the audit log.

**What must change first:** Axiom has no company (tenant), employee, department or position in its data model. Candidates are tied to colleges. This is the largest technical risk, so it comes first.

## 7. Functional requirements

Release numbers refer to section 10.

### Foundation (R1)
- **FR-001** Every record belongs to one company. No request can read another company's data.
- **FR-002** One person record from candidate to alumni. A rehire reopens it with a new employment period.
- **FR-003** Legal entity, location, department, grade, designation, manager and cost centre.
- **FR-004** Changes to job, pay, manager and location carry a start date. Past and future values can be seen as of any date.
- **FR-005** Roles limited by scope (own team, location, entity) and by field. Salary, bank, health and ID fields are hidden unless granted.
- **FR-006** Groups defined by rules, updating as people change.
- **FR-007** Approval chains with delegation, reminders and escalation.
- **FR-008** Audit trail of who changed what, when, from and to. Viewing sensitive fields is also logged.
- **FR-103** Support access to a customer's data needs their approval, ends on its own, and appears in their audit trail.
- **FR-009** Import from a spreadsheet with a preview, row-level errors and undo.
- **FR-106** Move in from another HRMS using its own export: match columns once, preview, repeat safely, and check totals before switching.
- **FR-107** A company can export all its data at any time, in a form we can read back.

### Plan and source (R1; agencies R4)
- **FR-010** Request a new or replacement seat with budget and reason; approve before opening.
- **FR-011** Careers page and application form per company.
- **FR-012** Referrals with status visible to the referrer.
- **FR-013** Talent pool of past candidates, searchable by role, skill and test result, within their consent period.
- **FR-014** Duplicate candidates flagged by phone, email or ID; merged only by a person.
- **FR-015** Agency access limited to candidates they submitted.

### Assess (built; extend in R1)
- **FR-020** Use existing tests, drives, interviews and scorecards for any opening, not only campus.
- **FR-021** One pipeline per opening, with stages and reasons for rejection.
- **FR-022** Scores and scorecards carry over to the employee record, visible to HR only.

### Offer and join (R1)
- **FR-030** Salary breakup from a template, tested against the 50% wage rule before sending.
- **FR-031** Offer approval, e-signature, expiry, revision and decline reason.
- **FR-032** Joining link: personal details, bank, tax choice, past employment, nominee, documents.
- **FR-033** Appointment letter issued to every employee.
- **FR-034** Background-check status recorded; a hold can pause joining.
- **FR-035** Joining tasks for HR, IT, admin, manager and buddy, with due dates and owners.
- **FR-036** Probation dates, reminders and a confirm, extend or end decision.
- **FR-037** A no-show or withdrawn joiner never reaches payroll.

### Work (R2)
- **FR-040** Employee and manager self-service, designed for the phone first.
- **FR-041** Attendance by web, mobile with location, selfie, or biometric device file. Corrections need approval.
- **FR-042** Shifts, rosters, weekly offs, overtime and holiday calendars by location.
- **FR-043** Leave types with accrual, carry-forward, encashment and mid-year joining.
- **FR-044** Attendance keeps working offline and syncs with the original time.
- **FR-045** Letters and policies: templates, signature, acknowledgement, expiry reminders.
- **FR-046** Assets: issued, returned, damaged, lost.
- **FR-047** Helpdesk: ticket, owner, due time, confidential category.
- **FR-048** Expenses with receipts, limits and approval, paid through payroll (R3).
- **FR-049** Workplace harassment (POSH) cases visible only to the committee, never to general HR admins.

Selfie or face attendance is optional per company, always with another method available. We store the least possible and never use it for anything else.

### Pay (R3)
- **FR-050** Salary structures by grade; revisions with arrears worked out automatically.
- **FR-051** Statutory rules are **dated data, not code**: PF, ESI, professional tax, labour welfare fund, TDS and gratuity, by state and effective date. They can split a single month.
- **FR-052** Monthly run in five steps: lock inputs, calculate, review exceptions, approve, pay.
- **FR-053** Exceptions explain themselves: "Net pay fell 18%: 4 unpaid days".
- **FR-054** The person who prepares payroll cannot approve it.
- **FR-055** Compare with last month and with a parallel run.
- **FR-056** Bank payment file, journal for accounts, and statutory return files. Uploading and paying is done by a person.
- **FR-057** Payslips, tax declarations, proof review, old and new tax regime, salary certificates (Form 130).
- **FR-058** Loans, advances, bonus, variable pay, recoveries.
- **FR-059** A closed month is never edited. Corrections go into the next run.
- **FR-060** Contractor invoices kept separate from salaries.
- **FR-061** Run-itself mode, only after three clean months, only with no exceptions, and still needing one approval.

### Grow (R5)
- **FR-070** Goals, check-ins, continuous feedback and one-to-ones.
- **FR-071** Review cycles: self, manager, peer; calibration; employee response.
- **FR-072** Salary reviews within a budget, feeding payroll on the right date.
- **FR-073** Skills profile started from hiring evidence and confirmed by people.
- **FR-074** Internal openings, promotions, transfers and succession.
- **FR-075** Learning assignments, certificates and expiry; Axiom tests reused as skill checks.
- **FR-076** Pulse surveys, with results hidden for groups under five.

### Exit and after (basic in R2, settlement in R3)
- **FR-080** Resignation, dismissal, retrenchment, end of contract, retirement, death and absconding: each has its own path.
- **FR-081** Notice period, buyout, early release and withdrawal, with a confirmed last working day.
- **FR-082** Clearance by manager, IT, admin and finance **runs before the last day**, with escalation.
- **FR-083** Access closed on a schedule, or at once for sensitive exits, with a report of what is still open. Tasks in R2; automatic in R4.
- **FR-084** Settlement keeps final wages apart from everything else, because their deadlines differ (section 8).
- **FR-085** Unreturned assets never silently hold back final wages. Any deduction needs a lawful basis and approval.
- **FR-086** Exit interview; answers shared only as grouped trends.
- **FR-087** Relieving and experience letters issued automatically once conditions are met.
- **FR-088** Leavers keep access to payslips, tax forms and letters through a personal login.
- **FR-089** Rehire flag with a reason and HR review. No hidden blacklist.

### Reports and AI (from R2)
- **FR-090** Headcount, joiners, leavers, attrition, cost, time to hire, leave liability. Every number opens to its list.
- **FR-091** Saved and scheduled reports that respect the reader's permissions.
- **FR-092** Assistant answers policy questions with a link to the policy, or says it does not know.
- **FR-093** AI may draft, summarise and flag. It may not reject, rate, dismiss, change pay or approve.

### Platform (R4)
- **FR-100** Workflow builder: trigger, condition, action, test run, history.
- **FR-101** API and webhooks; connections to accounting, identity and chat tools.
- **FR-104** Company setup from templates: policies, leave types, salary structures and holidays.
- **FR-105** Plans, billing and self-serve signup, only after a release has run in our own company.
- **FR-102** In-app notifications from R1. Other channels are added later.

## 8. Rules the law sets

Research, not legal advice. **A labour lawyer and a chartered accountant must sign off before Release 3.**

| Rule | What the product must do | Confidence |
|---|---|---|
| The four Labour Codes apply from 21 Nov 2025. Central rules followed on 8 May 2026; states are still issuing theirs. [17] | Hold rules by state and date | Several secondary sources |
| **Final wages within two working days** of removal, dismissal, retrenchment, resignation or closure. [18] | Countdown on every exit; clearance done beforehand | Resignation and closure read in the Code's text; dismissal from secondary sources |
| Whether that covers the **whole** settlement or only "wages" is disputed. [19][20] | Pay wages in two days; track the rest separately | Commentators differ; leave encashment is the grey area |
| Excluded allowances above **half of total pay** are added back to wages. This is not "basic must be 50%". [21] | Test every salary structure; show the effect on PF and gratuity | Statute text, via search extract |
| Gratuity due within 30 days; fixed-term staff qualify after one year, permanent staff after five. [22] | Separate gratuity clock | Secondary |
| **PF wage ceiling rose from ₹15,000 to ₹25,000 on 17 Sep 2026**, splitting that month. [23] | Rules that change mid-month (FR-051) | Several secondary sources; treatment of the split differs |
| The Income-tax Act 2025 applies from 1 Apr 2026. Form 16 becomes **Form 130**; Form 24Q becomes **Form 138**. [24] | Pick the form by tax year | Several sources |
| Data protection (DPDP): most duties apply from **13 May 2027**. [25] | Notice, access, correction, erasure and breach process before then | Law-firm summaries; 18-month phasing confirmed by government |
| Employment is a ground for using staff data without consent, but it **may not cover job applicants**. [26] | Ask candidates for consent and set an expiry | Secondary; untested |
| A breach is reported without delay, with details to the Board within 72 hours. [26] | Breach log and contact list | Secondary |

ESI limits, professional tax and labour welfare fund rates were **not verified** and must come from official notifications.

### Business rules
- **BR-001** No one becomes an active employee without an accepted offer or a recorded HR override.
- **BR-002** No one approves their own pay, leave, expense or exit.
- **BR-003** Pay changes need a second approver.
- **BR-004** Bank detail changes need re-verification and notify the employee.
- **BR-005** The legal minimum always beats company policy.
- **BR-006** Statutory records are kept for their legal period, even after an erasure request. Everything else is deleted on schedule.
- **BR-007** Unsuccessful candidates' data expires. Proposed default: 12 months.

## 9. Quality bar

| Area | Target |
|---|---|
| Speed | Everyday pages under 2 seconds for 95% of loads on 4G |
| Payroll | 1,000 employees calculated within 5 minutes; same inputs, same result |
| Accuracy | Zero unexplained differences against a parallel run, to the rupee |
| Uptime | 99.9% a month, with no planned downtime in payroll week |
| Recovery | At most 15 minutes of data lost; back within 4 hours; restore tested quarterly |
| Security | Two-step login for HR, finance and admin; sensitive fields encrypted; outside security test before payroll launch |
| Access | WCAG 2.2 AA; works on low-cost Android phones |
| Language | English first; built to add Hindi and others |
| Data | Stored in India by default |

All of these are proposals to confirm at design.

## 10. Releases

Order matters more than dates. Each release is useful alone.

**R1: Hire to join.** Foundation, openings, pipeline, offer, joining, employee record.
First spec (approved 2026-12-24): [hrms-foundation](../specs/features/hrms-foundation/SPEC.md).
Second (done 2026-12-28): [offer-and-join](../specs/features/offer-and-join/SPEC.md).
Third (approved 2026-12-28): [openings](../specs/features/openings/SPEC.md).
*Done when* a candidate goes from application to active employee with nothing retyped, and a test proves one company cannot see another's data.

**R2: Run the day.** Attendance, leave, shifts, documents, assets, helpdesk, basic exit, reports.
First spec (approved 2026-12-28, live): [time-and-exit](../specs/features/time-and-exit/SPEC.md).
Second (approved 2026-12-29): [run-the-day](../specs/features/run-the-day/SPEC.md).
Third (draft, 2026-12-29): [harassment-cases](../specs/features/harassment-cases/SPEC.md).
Fourth (approved, 2026-12-30): [hr-home](../specs/features/hr-home/SPEC.md), the menu in sections, a dashboard and the organisation chart.
Fifth (approved, 2026-12-30): [field-hiring](../specs/features/field-hiring/SPEC.md), from the owner's field officer document.
Sixth (approved, 2026-12-30): [hiring-plan](../specs/features/hiring-plan/SPEC.md), each role's rounds and moves that happen by themselves. Comes before field-hiring.
Seventh (approved 2027-01-01): [agent-chases](../specs/features/agent-chases/SPEC.md), the first of four steps towards an HRMS without an HR team: follow-ups written by Axiom, sent by a person.
*Done when* a pilot company completes a month without its old attendance sheet and hands payroll a locked input file.

**R3: Pay and settle.** Payroll, statutory files, tax, expenses, full settlement.
*Done when* two parallel months match with every difference explained, a mid-month rule change is calculated correctly, and a test exit has final wages ready within two working days.

**R4: Connect.** Workflow builder, API, automatic access removal, agencies, contractors, WhatsApp.
*Done when* HR builds a working automation without a developer.

**R5: Grow.** Goals, reviews, skills, learning, internal moves, surveys.
*Done when* one full review cycle closes and its raises reach payroll without re-entry.

**Moving in from another HRMS.** One importer, extended as each release adds what it can hold. The old system stays in charge until the customer has checked the totals. [27]

| Release | What moves | Checked by |
|---|---|---|
| R1 | Structure, employees, managers, past job changes, people who left | Headcount by entity, department and location |
| R2 | Leave balances on the switch date, holidays, documents, assets | Each person's balance against the old system |
| R3 | Salary and its history, bank and tax IDs, tax and pay for the year so far, declarations, loans | Two parallel months, to the rupee |

Best time to move payroll is April, when the tax year starts. Mid-year works only if pay and tax for the year so far come across.

**How using and selling fit together:** each release goes live in our own company first, then to one outside pilot, then on sale.

**Smallest version worth selling:** R1 and R2, with an export to the customer's current payroll. It proves the idea before we take on the risk of paying people. R3 follows the same order: our own payroll in parallel first, customers' after.

## 11. How we will know

| Measure | Target |
|---|---|
| Fields retyped between candidate and employee | 0 |
| Joiners with documents complete before day one | 90% |
| Everyday requests handled without HR | 80% |
| Payslips corrected after release | Under 0.5% |
| Exits with final wages paid in two working days | 100% |
| Leavers with any access open after the last day | 0 |
| Staff using it monthly | 85% |

Targets are proposals. Baselines come from the pilot company.

## 12. Main risks

| Risk | Answer |
|---|---|
| Too big; nothing ships | Five releases, each with its own finish line |
| Built around our own habits, so it fits no one else | Policies are settings; an outside pilot before each release goes on sale |
| Wrong pay or tax | Expert sign-off, parallel runs, dated rules, no editing closed months |
| Law changes mid-build | Rules as data; a named owner reviews them monthly |
| Adding companies to Axiom breaks live hiring | Separate spec, staged migration, tests proving separation |
| A leak of salaries and IDs | Field-level access, encryption, logged views, outside security test |
| Buyers already have Keka or Darwinbox | Lead with hiring evidence and exit; export to their payroll at first |

## 13. Open questions

1. ~~Own company or a product to sell?~~ Both (owner, 2026-12-24).
2. Our company has up to 1,000 staff and more than one legal entity (owner, 2026-12-24). In which states? Who could be the first outside pilot?
3. Build payroll, or connect to a payroll partner first? (A5)
4. Office staff only, or field and shift workers too? (sets the order inside R2)
5. Who are the lawyer and chartered accountant who will sign off section 8?
6. Our employee data is in a spreadsheet, and clients may come from another HRMS (owner, 2026-12-24). What runs our payroll today?

## 14. Sources

Read on 24 December 2026. Vendor pages describe their own products and were not independently tested. Items marked † were read through search extracts, not in full.

1. Keka, [product information](https://www.keka.com/llm-info) and [plans](https://keka.com/pricing)
2. Keka help, [processing a full and final settlement](https://support.keka.com/support/solutions/articles/84000389087-processing-a-full-and-final-f-f-settlement) †
3. Keka, [small companies](https://www.keka.com/small-companies) †
4. G2, [Darwinbox and Keka compared](https://www.g2.com/compare/darwinbox-vs-keka) †
5. Darwinbox, [product index](https://darwinbox.com/llms.txt)
6. Darwinbox, [mobile HRMS](https://darwinbox.com/en-us/innovations/mobile-hrms) †
7. Deel, [contractors](https://www.deel.com/solutions/payroll/contractors/) and [worker lifecycle](https://www.deel.com/blog/manage-worker-lifecycle-in-one-tool-deel-hr/) †
8. Deel, [worker classification](https://www.deel.com/resources/how-to-classify-workers-correctly/) †
9. Rippling, [introducing the platform](https://rippling.com/blog/introducing-rippling-unity) †
10. Rippling, [Workflow Studio](https://www.rippling.com/en-CA/workflow)
11. Rippling, [how we run offboarding](https://www.rippling.com/blog/how-rippling-runs-it-ensuring-smooth-offboarding)
12. Workday, [staffing models](https://doc.workday.com/admin-guide/en-us/human-capital-management/staffing/staffing-models/dan1370797387741.html)
13. Workday, [Skills Cloud](https://www.workday.com/en-gb/products/human-resource-management/skills-cloud.html) †
14. Workday, [Rising 2026 announcements](https://blog.workday.com/en-us/rising-product-announcements.html)
15. Gusto, [payroll](https://gusto.com/product/payroll/software) and [TechRepublic review](https://www.techrepublic.com/article/gusto-review/) †
16. Gusto help, [offboarding checklists](https://support.gusto.com/article/230905104813447/View-and-complete-offboarding-checklists) †
17. Omnivoo, [what is in force](https://omnivoo.com/blog/india-labour-codes-implementation-2026) and Remunance, [state rules](https://remunance.com/blog/india-labour-codes-2026/) †
18. Indian Kanoon, [Code on Wages, section 17(2)(ii)](https://indiankanoon.org/doc/185126117/)
19. LiveLaw, [two working days](https://www.livelaw.in/articles/two-working-days-code-wages-employee-final-settlement-552780)
20. Taxmann, [analysis of the Code on Wages](https://www.taxmann.com/post/blog/analysis-the-code-on-wages)
21. Indian Kanoon, [Code on Wages, section 2](https://indiankanoon.org/doc/106814267/) †
22. Ascent HR, [India's four Labour Codes](https://ascent-hr.com/wp-content/uploads/2026/06/18-Indias-Four-Labour-Codes-Comprehensive-Updated-Version.pdf)
23. Argus Partners, [EPF wage ceiling](https://www.argus-p.com/papers-publications/thought-paper/revision-to-epf-wage-ceiling-coverage-contributions-and-the-september-transition/) †
24. Taxguru, [new TDS forms](https://taxguru.in/income-tax/income-tax-act-2025-tds-tcs-forms-deductor.html) and Zoho, [guide for employers](https://www.zoho.com/in/payroll/academy/taxes-and-compliance/new-income-tax-act-2025.html) †
25. PIB, [DPDP Rules](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf) and Mondaq, [framework in effect](https://www.mondaq.com/india/privacy-protection/1708314/update-indias-digital-personal-data-protection-framework-comes-into-effect) †
26. DPDPA TrustOS, [legitimate uses](https://dpdpatrustos.com/articles/consent-under-the-dpdp-act/processing-under-the-legitimate-uses)
27. Keka help, [Employee Master Details report](https://help.keka.com/hc/en-us/articles/39946562372625-How-to-Download-Employee-Master-Details-Report); Darwinbox, [API reference](https://api-docs.darwinbox.com/view/metadata/SWDzg2Pp); ClonePartner, [greytHR to Keka](https://clonepartner.com/blog/greythr-to-keka-migration-the-complete-technical-guide); Techimply, [switching payroll mid-year](https://www.techimply.com/blog/mid-year-payroll-switch) †

The Labour Ministry's [FAQ of 25 October 2026](https://www.labour.gov.in/static/uploads/2026/11/da640b1558a315e81e22ce5ac12f463f.pdf) is the best official source for section 8. It could not be opened automatically and should be read first by the lawyer.
