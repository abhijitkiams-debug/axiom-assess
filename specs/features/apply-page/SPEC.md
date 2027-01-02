# SPEC: Anyone applies, or leaves a profile, without a sign-in

Status: Approved
<!-- From the owner's words of 2027-01-02: "Create a micro page using which anyone can apply for a job post that has opened or may submit there profile without login to axiom. For experienced candidate or Fresheres - Resume is mandatory. Refer to naukri.com for application forms and it has to indepth with config option to add more fields". On the same day, after the first draft: "Check any popular job serach portal and replicate it". Then a picture of a filled Naukri profile: "This is what naukri ask for and see the clean profile. Check it". Then: "When HR will open up any profile it should reflect Naukri UI theme". Approved by the owner on 2027-01-02. Proposed as release 35, after release 34 (experienced-candidates), whose "No job yet" list it fills. -->

## 1. Problem
Every open job has a public page (`/c/<company>/jobs`) where anyone applies with a resume and no sign-in. It asks for name, email, phone, resume, a link and a note. HR can't tell a fresher from someone with ten years without opening each resume, and can't ask anything of their own. Someone who fits no open job can't leave their details.

## 2. User story
As someone looking for work, I want to apply or leave my profile in a few minutes on my phone, without an account. As HR, I want the facts I choose up front, and to add my own questions, without a developer.

## 3. What Naukri asks, and what we take
Naukri's recruiter questionnaire asks about experience, key skills, designation, CTC, current location, education and notice period. Recruiters add or delete questions and make each one required or not. Its profiles have a headline, key skills, a summary, employment, education and projects. We take all of these but current CTC (section 9).

Its live pages, looked at signed out on 2027-01-02 (search results, one job, registration; what comes after signing in is from the picture of a filled profile the owner sent the same day), and what ours does:

| Naukri | Ours |
|---|---|
| Search by words and place; filters at the side with a count each: work mode, experience, department, salary, role, education, freshness, location; sorting | FR-11 |
| A card: title, years, pay, places, one line of the description, skills, how long ago | FR-12 |
| A job: the facts and the button on top, then description, role, department, kind of work, education, key skills, similar jobs, a warning about fraud | FR-13 |
| Registering: name, email, password, mobile, then "I'm experienced" or "I'm a fresher" as two large choices | FR-2, without the password |
| Sign-in to apply, Google sign-in, saved jobs, company ratings, number of applicants, paid boosts, adverts | Left out: they need an account, or are a job board's business |

We take how it works. The name, logo, colours, pictures and wording stay theirs; ours follow our own design system and the company's name.

## 4. Scope
**In:** the longer form for a job; the same form without a job; the company's form settings; questions for one job; answers on the applicant's page, in filters and in the download.
**Out:** accounts for job seekers; sending email or SMS, codes included (on hold); filling the form from the resume by AI; posting to Naukri or other boards; turning people down by their answers; extra files beside the resume; a change to what field hiring's form asks; walk-in queue.

## 5. Requirements

**The page**
- **FR-1 Two ways in.** The company's public page lists the open jobs, with **Submit your profile** for whoever finds none. Each has its own link to share. HR can copy both from Openings.
- **FR-2 Fresher or Experienced.** The first question, as two large choices, each with a line saying what it means. It decides what is asked next. A job can say it is for freshers, experienced people or both; with one of them the question isn't asked.
- **FR-3 Resume.** Always required, for both, and no setting turns it off. PDF or Word, up to 5 MB, checked as today.
- **FR-4 Short steps.** You and your resume, Experience or Education, Questions, Check and agree. Back and forward lose nothing. A mistake is shown beside its field.
- **FR-5 After sending.** The private link to see where they stand or withdraw, as today. For a profile it says it was received, until when it is kept, and has Withdraw, which deletes it.
- **FR-11 Finding a job.** Search by words and by place. Filters with a count each: experience, location, department, work mode, kind of work, posted when. Filters only show when they would narrow the list. Sorted by newest or by best match. On a phone the filters open from a button. The address keeps the search, so it can be shared.
- **FR-12 The card.** Title, years, pay if given, location, work mode, a line of the description, skills, how long ago.
- **FR-13 The job's page.** The same facts, places open and last day on top, with **Apply** always in reach. Then the description, department, kind of work, education, key skills, other open jobs like it, and a line that the company never asks for money for a job.
- **FR-14 Facts on a job.** HR can give a job its years from and to, work mode (office, hybrid, remote), key skills, education, and the pay to show. All optional; a job without them looks as it does today.

**What is asked.** HR sets each ready-made field to required, optional or off. Name, email, phone, resume and consent are always required.

| Section | What it holds | Fresher | Experienced | At first |
|---|---|---|---|---|
| Top | Current city | yes | yes | required |
| | Total experience, years and months | no | yes | required |
| | Notice period: none, 15 days, 1, 2, 3 months, more; or serving it, with the last day | no | yes | required |
| Headline | One line, up to 250 characters | yes | yes | optional |
| Key skills | Up to 20 | yes | yes | required |
| Employment, up to 10 | Title, company, kind of work, from, to or present, what they did, main skills | internships | yes | experienced: the latest one required |
| Education, up to 6 | Degree or class (doctorate, postgraduate, graduate, class 12, class 10), subject, institute, from, to, full or part time, marks | yes | yes | highest required; marks optional |
| IT skills, up to 15 | Name, version, last used, years and months | yes | yes | optional |
| Projects, up to 10 | Title, client or company, place, from, to, what it was | yes | yes | optional |
| Summary | Up to 1,000 characters | yes | yes | optional |
| Accomplishments, up to 10 | Online profile, work sample, publication, presentation, patent, certificate: title, link, a line, valid until | yes | yes | optional |
| Work wanted | Department, role, kind of work, shift, cities | yes | yes | optional; cities shown, the rest only for a profile |
| | Expected salary | no | yes | off (section 9) |
| Languages, up to 8 | Language, level, read, write, speak | yes | yes | optional |
| More | Right to work in a country; a career break | yes | yes | off |
| | A short note | yes | yes | optional, as today |

- **FR-15 Long only if they want it.** The four steps show what is required. Every optional section is one line, **Add projects**, and opens when pressed. Someone with a resume and nothing else to say is done in a few minutes.

**Your own questions**
- **FR-6 Company questions.** HR adds questions for every form: short text, long text, number, date, yes or no, choose one, choose several. Each has its words, a hint, required or not, and for freshers, experienced or both. They can be put in order, changed and retired. Up to 20.
- **FR-7 Questions for one job.** Up to 10 more on the job, and any ready-made field or company question can be changed for that job only.
- **FR-8 Preview.** HR sees the form as an applicant will, for both kinds, before it is saved.

**For HR**
- **FR-9 Where they land.** An application goes to its job, as today. A profile goes to Candidates under "No job yet" (release 34) with the source "Our site", and HR adds them to a job without retyping. A fresher who came this way needs no organisation and shows on the Candidates list as Fresher or Experienced, as they answered.
- **FR-16 The clean profile.** One layout, used twice: for the applicant to check before sending, and for HR. Name, title, company, city, years, notice, phone and email on top, then the resume, then the sections in the order above, with links to jump between them. Empty sections are not shown. Entries run from newest to oldest; long texts open with Read more. It prints well. Each section has **Edit** for the applicant until they send.
- **FR-17 The look when HR opens a profile.** Arranged and styled like Naukri's profile page:
  - a light grey page with white rounded cards, one for each section;
  - a wide card on top: initials in a ring that fills as the profile does, with the percentage; the name large, title and company under it; then two columns of facts with small icons; when it was last updated;
  - **Quick links** to the sections at the left, staying in view; on a phone, a row under the top card;
  - skills as chips, employment and education as entries with the dates in grey and Read more, IT skills and languages as small tables;
  - links and the ring in the accent colour, a pencil where something may be changed.
  The colours are Axiom's own accent and greys from the design system. No Naukri name, logo, drawings, adverts or "Pro" banners.
- **FR-18 Every candidate's profile.** The same page for a student, an applicant in a job, somebody with no job yet, and a field hiring applicant with the facts that form asks. What HR does there today stays: deciding, tests and interviews, the way through, comments, the referrer. It stands at the right on a wide screen and right under the top card on a smaller one. Employees' records keep their own page.
- **FR-10 Answers.** All answers stand on that profile. Applicants can be filtered by kind, years, notice, city, skill and by yes or no and choose questions. The download has a column for each.

## 6. Rules
- **BR-1** An answer keeps the question's words as the person saw them. Changing or retiring a question later changes no earlier answer.
- **BR-2** Nobody is turned down, hidden or ranked by an answer. HR filters and decides.
- **BR-3** The page never says whether an email or phone is known. HR sees who it may be (release 34, BR-2).
- **BR-4** The consent names what is kept, why and how long. Application: 12 months after the job closes. Profile: 12 months after it was sent. Its words need the owner's lawyer before release.
- **BR-5** Ready-made fields never ask for date of birth, gender, photo, marital status, religion, caste or category, disability, home address, health, Aadhaar, PAN or bank details. Someone adding a question on one of these is told not to and why; PAN, Aadhaar and bank belong to Joining.
- **BR-6** Form settings need Openings at Manage with all jobs; a job's own questions need Manage on that job. All of it is checked on the server.
- **BR-7** Everything sent is checked again on the server against the form as it is then: unknown fields are dropped, sizes limited, text shown as text and made harmless in downloads.
- **BR-8** Against floods: today's limits an hour for each address and company, a hidden trap field, and a limit of their own for profiles. No outside captcha.
- **BR-9** HR adding someone by hand (release 34) is not held to the required fields, nor to a resume: the person may have told them on the phone.

## 7. Edge cases
The job closes, or a required question is added, while the form is open: what was typed stays and the page says what changed. Pressing Send twice is one application. The connection drops. A fresher switches to experienced: what fits both stays. No open jobs: Submit your profile is still there. The company switches profiles off: the link says so kindly. Many people at a job fair behind one address: HR is told about the limit, as today. Applications from before this release show "Not asked". The same person leaves a profile twice: both reach HR, marked as maybe the same.

## 8. Acceptance
- **AC-1** Without signing in, a fresher and an experienced person each apply to an open job on a phone, and HR sees every answer.
- **AC-2** Without a resume neither can send, on the page or by calling the server directly.
- **AC-3** Somebody leaves a profile; HR finds them under No job yet, adds them to a job, and every answer and the resume go along.
- **AC-4** HR adds a question of each kind, for all jobs and for one job, makes it required, and it is asked, checked, shown, filtered and downloaded.
- **AC-5** Changing or retiring a question leaves earlier answers as they were.
- **AC-6** Another company and a role without Openings see neither the answers nor the settings.
- **AC-7** A withdrawn profile is gone at once, and one kept for 12 months goes on its day, with its resume.
- **AC-9** Someone finds a job by words, place and filters, shares that search, and sees the same list with the right counts. A job from before this release shows with no empty labels.
- **AC-10** An experienced person fills every section; the check page and HR's page show the same profile. One who fills only what is required gets a profile with no empty sections.
- **AC-11** HR opens each of the four kinds of candidate and gets the same page in that look, with every action that was there before, at 1280 and 375 px and by keyboard. A role sees there only what it sees today.
- **AC-8** Links already shared keep working, referral links included. Every page works by keyboard and at 375 px. All existing tests pass.

## 9. For the owner to decide
1. **Salary.** Until now applicants are never asked about salary. Naukri asks current and expected CTC. Assumed: **expected salary** can be switched on, is off at first, is encrypted, and is seen only by people who have "Salary offered". **Current salary is not asked.**
2. **Pay on a job** is shown only if HR types it in. Assumed yes. It is the range for the job, never what a person earns or is offered.
3. **Personal details.** Naukri also holds date of birth, gender, marital status, category, home address and disability. Assumed: **not asked**, as decided for openings (release 10). They say nothing about doing the job, and holding them invites a claim of unfair treatment. What joining needs is asked at joining.
4. **Profiles without a job** are kept 12 months, as in release 34.
