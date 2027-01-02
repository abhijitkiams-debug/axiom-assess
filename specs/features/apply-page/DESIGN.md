# DESIGN: public job search, the application form and the candidate's profile (release 35)

Status: Approved by the owner, 2027-01-02. Stands on release 34 (experienced-candidates): `Prospect` and the five facts.

## 1. What is kept where

Migration `9s_apply_form`, adding only:

| Table | New |
|---|---|
| `Opening` | `takes` (freshers, experienced, both), `yearsFrom`, `yearsTo`, `workMode`, `skills`, `education`, `payShown` (text, as HR typed it) |
| `Application`, `Prospect` | `kind` (fresher, experienced or not asked), `profile`, `answers`, `expectedPay` (sealed) |
| `Prospect` | `formKey` and `statusHash`, as applications have: pressing twice is once, and the private link |
| `FormField`, new | One line for each ready-made field that differs from how it starts, and for each question of the company's own: words, hint, kind, choices, required/optional/off, for whom, place in the order, retired. With a job, it holds for that job only |

- **Profile and answers are one document each on the person's row** (ADR-018), checked by one schema, not a table for each section. They are read whole, move whole from No job yet to a job, and go whole. Experience, company, title, city and notice stay columns (release 34) since HR filters by them.
- **An answer carries its question's words, kind and id.** So a changed or retired question changes nothing already given.
- `FormField` is locked to its company like every table (ADR-007).

## 2. Pages

| Address | What |
|---|---|
| `/c/<company>/jobs` | Search, filters with counts, cards. Same address as today |
| `/c/<company>/jobs/<job>` | The job, **Apply**, then the form. Same address as today |
| `/c/<company>/profile` | The same form without a job |
| `/c/<company>/application/<code>` | Where they stand, or withdraw. Also for a profile |
| Console, Openings, **Application form** | The company's fields and questions, with a preview |
| Console, a job, **Application form** | The same for that job |
| Console, every candidate | The new profile page |

Search and filters are worked out on the server from the open jobs already read there, so the page works without scripts. The form works in the browser from the list of fields the server gives. Nothing is stored before Send, neither on the server nor on the device.

## 3. The form

- One list of ready-made fields in code, `src/lib/candidates/form.ts`. What HR set is laid over it: the company's, then the job's. The page, the preview, the check on the server, HR's page and the download all read that one result.
- **Checked on the server** against the form as it is at that moment. Unknown fields are dropped. Every text, list and number has a limit, and the whole form has one too. Required and missing: the form says which field, and keeps what was typed.
- **The resume** goes through today's check and sealing, before anything is saved.
- Today's apply address keeps its order of checks: limits first, then the company and job, then the form, then the file. The profile gets its own limit, and both get a hidden field only robots fill.
- Somebody with an old page open during the release sends the old form: it is taken if it has what was required then, and marked "Not asked" for the rest.

## 4. HR's profile page

- One component, `CandidateProfile`, gets one shape, whoever the person is. Small functions turn each kind into it: a student's own profile, an application, a prospect, a field hiring applicant.
- Somebody with an account and applications: the newer of their own profile and their last application's.
- It replaces the **Details** and **Profile** cards on three pages and on release 34's waiting page. Every other card on them moves to the right as it is, with its own rights.
- **The ring** counts filled sections out of those asked of that person. It is information, never used to sort or filter.
- Axiom's tokens only: `card`, `ink`, `brand`. The ring is a small drawing with its number as text. Quick links are ordinary links to headings.

## 5. Who may do what

| | Who |
|---|---|
| Company's form | Openings at Manage with all jobs |
| A job's form and facts | Openings at Manage on that job |
| Profile and answers | Who sees the person today |
| Expected salary | As above, and the tick Salary offered |
| Download | As today, with the tick Downloads. Expected salary only with its tick |

Asked on the server by every page, action and download.

## 6. Keeping and deleting

- Profile, answers and expected salary go with the application or the prospect, on the same day.
- Where a person is stripped but kept because of an old offer, the clean-up strips these three as well.
- Withdrawing a profile deletes it at once, resume included.
- The log says that something was changed or opened, never what stood in it.

## 7. Security

This is the one door open to anyone, and it now takes far more. So: limits by address and company, a total size, a check of every field, text always shown as text, links only http and https, formula characters made harmless in downloads, the same answer whether or not we know the email. An entry in docs/SECURITY_REVIEW.md, a security review of the code, and a test that sends bad forms straight to the server.

## 8. Risks and the way back

- **A longer form loses people.** So only what is required shows. HR may make it as short as today's.
- **Four profile pages change for HR.** Every button on them is listed before and ticked off after.
- **The consent's words** wait for the lawyer. Without that yes, release 35 doesn't go live.
- **Speed:** measured with 200 open jobs, and a job with 2,000 applicants filtered by an answer.
- **Going back to release 34:** the added columns stay, unused. Those who applied stay with name, contacts and resume. Their profiles and answers are out of sight until we come forward again, and are still deleted with the person on their day.
