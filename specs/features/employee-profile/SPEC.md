# SPEC: The employee's full profile

Status: Approved
<!-- From the owner's words of 2027-01-02, with a picture of today's employee record: "It should also contain all the profile pic, linkedin, detailed profile details like the applciation one, documents like addhar, pan, offer letter, assigned letter, promotion letters, etc - think as a employer HR and what all the details an employee should be able to see and HR". Read: "assigned letter" as the signed letter and the appointment letter. Approved by the owner on 2027-01-02. Proposed as release 36, after 35 (apply-page), whose profile page and sections it uses. -->

## 1. Problem
The record shows where somebody works and little else. It has no face, no background, and large empty gaps. What Axiom knows stands elsewhere: the photo on the employee's own page and the chart, joining papers under the offer, PAN and covered Aadhaar under a mandate, leave, attendance and items on pages of their own. Someone hired outside a mandate has no place for PAN or Aadhaar at all. What they wrote when they applied doesn't follow them in.

## 2. User story
As HR, I open one page and know the person: who they are, where they stand, what papers I hold and what is missing. As an employee, I see what my employer holds about me, keep my own part right, and find every letter I was given.

## 3. Already here, brought onto this page

| | Where it is today |
|---|---|
| Photo | The employee's own page, chart, directory |
| Offer letter, signed letter, appointment letter, joining papers | Documents card, when they were hired here |
| Confirmation, promotion and other letters; letters added by hand | Documents card |
| PAN, covered Aadhaar, police verification, licence | Mandate papers, for field hires only |
| Contact, birth date, address, emergency contact | Private details |
| Leave, attendance, items held, policies accepted, helpdesk | Pages of their own |

**New:** LinkedIn and links; the full profile; identity papers for everybody; what is missing; the look.

## 4. Scope
**In:** the above, for HR and for the employee.
**Out:** salary, bank account, PF and ESI numbers and payslips (payroll, release 28); appraisals; checking PAN or Aadhaar with an outside service; reading numbers out of pictures; what a manager or a colleague sees, which stays as it is.

## 5. Requirements

**The page**
- **FR-1 The look.** The candidate's profile of release 35: a wide card on top, quick links at the left, a card for each section. The cards fill the width, with no gaps.
- **FR-2 The top card.** Photo, or initials; name, designation, department, location; number, work email, phone, manager, joined on and how long ago; status; LinkedIn. A ring shows how complete the record is.
- **FR-3 Sections, in this order:** About, Work, Documents, Timeline, Time and leave, Items, Private details, Sign-in and hiring. Everything that can be done on today's page can still be done: change, edit, leave, exit, rehire, letters, probation, sign-in, linking a candidate, "as of" a day.

**About them**
- **FR-4 The full profile.** The sections of release 35: headline, summary, key skills, earlier employment, education, IT skills, projects, certificates, languages, links with LinkedIn first. Nothing is required.
- **FR-5 It comes along.** Somebody hired through Axiom starts with what they sent when they applied. HR sees it from the joining day; the person can change it. People brought in from a spreadsheet start empty.
- **FR-6 Photo and links** can be set by the person or HR.

**Papers**
- **FR-7 One Documents card in groups:** Identity, Offer and joining, Education and earlier jobs, Probation, Promotions, Letters, Leaving, Other. Each with its day, state, and for HR whether the person sees it.
- **FR-8 Identity for every employee:** PAN with its number; Aadhaar, front and back; proof of address; passport; driving licence; police verification. HR chooses for the company which are asked, required or optional, and may add kinds. Starts with PAN and Aadhaar required, the rest off.
- **FR-9 Education and earlier jobs:** certificates, relieving and experience letters. Same choice, off at first.
- **FR-10 Who adds them.** The person uploads and HR accepts or asks again with a reason, or HR uploads for them. The same steps as joining papers.
- **FR-11 What is missing** stands on top of the card, on the person's page, and in a list for HR of everybody who owes something. Papers that run out show 30 and 7 days before.
- **FR-12 Not twice.** A paper given when joining or for a mandate shows here and isn't asked for again.

**Private details**
- **FR-13 More of them, each switched on by the company:** gender, marital status, father's or spouse's name, nationality, blood group, a nominee for benefits. All off at first.

**Time and things**
- **FR-14** Leave left this year, attendance this month, items held, policies still to accept: one line each, leading to its page.

## 6. Who sees and changes what

| | The employee | HR |
|---|---|---|
| Name, designation, grade, manager, entity, dates | Sees, and asks HR to correct | Sees and changes |
| Photo, LinkedIn, About | Sees and changes | Sees and changes |
| Contact, address, emergency contact, more private details | Sees and changes | Opens, which is logged; changes |
| PAN number and identity papers | Sees their own, sends new ones | Opens, which is logged, **only with Personal papers ticked** |
| Aadhaar | Last four digits, covered pictures | The same. Nobody has the whole number |
| Offer, signed and appointment letters | Their own | With Salary offered ticked, as today |
| Promotion, confirmation and other letters | Once HR releases them | All |
| Timeline | Without reasons, plans and who recorded it | Everything |
| Comments, scorecards and test results from hiring | Never | As today |
| Leave, attendance, items, policies | Their own | As their role allows |
| What is missing | Their own | Everybody they manage |

Nobody in HR manages their own record, as today. Managers and colleagues see no papers, About or private details.

## 7. Rules
- **BR-1 Aadhaar** as decided for field hiring: the last four digits, and pictures with the first eight covered on the phone before they are sent. An uncovered one is refused. Every text field here refuses a whole number.
- **BR-2** PAN, Aadhaar digits and every file are encrypted. Each opening is written in the log first.
- **BR-3** The person agrees before giving identity papers, to words that say what, why and how long. HR may upload only after that, or confirms that the person agreed on paper.
- **BR-4** The same PAN on two people is pointed out to HR.
- **BR-5 After they leave:** identity papers and About go a set number of months after the last day. The company sets it, as for mandate papers. Letters and the timeline stay, as today.
- **BR-6** Turning a kind off asks nobody for it any more and deletes nothing.
- **BR-7** People employed by an agency: their papers stay with the mandate, and letters they don't get from us aren't missing.

## 8. Edge cases
Somebody hired twice: one profile, papers of both times. An employee without a sign-in: HR does it all. A paper refused twice. No photo. A record on "as of" an earlier day: Work changes, the rest is as now and says so. A wrong paper on the wrong person: HR takes it off with a reason. An employee linked to a candidate later: HR is asked before their About is filled from it. Two people save at once.

## 9. Acceptance
- **AC-1** HR opens somebody hired through Axiom and finds photo, LinkedIn, About, offer, signed and appointment letters, promotion letters, PAN and covered Aadhaar on one page.
- **AC-2** The employee sees and changes exactly what section 6 says, and by no address gets more.
- **AC-3** An employee sends PAN and Aadhaar from a phone; HR asks again for one, then accepts; nothing is missing any more.
- **AC-4** No whole Aadhaar number is found in the database, files, logs or downloads.
- **AC-5** A role without Personal papers, a manager, a colleague and another company can't open a paper or a PAN.
- **AC-6** What was given when joining or for a mandate isn't asked for again.
- **AC-7** Every action of today's page is still there and works.
- **AC-8** After the months set, identity papers and About of somebody who left are gone.
- **AC-9** 1280 and 375 px, by keyboard; all existing tests pass.

## 10. For the owner to decide
1. **PAN and Aadhaar for every employee.** Until now only field hires give them. Assumed yes, for your own company and for each customer to choose. Your lawyer should read the words the person agrees to, with those for release 35, and say how many months after leaving is right.
2. **Bank, PF, ESI and salary** wait for payroll. Assumed yes.
3. **More private details** start off, since each needs a reason to be held.
