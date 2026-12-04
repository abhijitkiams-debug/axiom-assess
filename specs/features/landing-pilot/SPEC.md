# FEATURE SPECIFICATION

Status: Done (2026-12-05)
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Landing page that people try on first go, with a "Run a free pilot" request form.

## 2. Problem
The landing page (`src/app/page.tsx`) has a dead end. Every button says "Sign in", yet a first-time visitor has no account. A company, college or school has nothing to try and no way to reach us, so they leave.

The words also speak to statisticians ("3PL model", "Expected-a-posteriori"). Buyers ask one thing: will this find the right people, fairly?

## 3. User Story
- **As a hiring lead, placement officer or school head,** I understand what Axiom does in 5 seconds and feel it myself in 60. Then I ask for a pilot in under a minute, without talking to sales first.
- **As the Super Admin,** I see every pilot request in the console, so none is lost.

## 4. Scope
### In Scope
- **A rewritten landing page:** structure, copy and layout, using the existing design tokens and components.
- **A "Try 3 questions" block:** interactive, no account, nothing stored.
- **A pilot request form on the landing page,** saved to a new `PilotRequest` table.
- **A console page, "Pilot requests":** a newest-first list for the Super Admin.
### Out of Scope
- Self-serve accounts, billing and pricing.
- Email alerts on a new request. Railway's plan blocks SMTP; this can come later.
- Customer logos, testimonials and invented numbers.
- Staff screens' copy (phase 2 of copy-voice).

## 5. Functional Requirements
- **FR-1, header:** the logo, a quiet "Sign in" link and a "Run a free pilot" button.
- **FR-2, hero:** one headline, one sentence, two buttons: "Run a free pilot" and "Try 3 questions".
- **FR-3, try it:**
  - Three real questions: a matrix figure, a number series and a verbal analogy.
  - A visible timer, one question at a time, and an instant result.
  - The result screen links to the pilot form. Nothing is sent to the server.
- **FR-4, who it's for:** companies, colleges and schools, one short card each.
- **FR-5, why trust it:** three plain reasons, each true of the product today.
- **FR-6, how a pilot works:** three steps.
- **FR-7, pilot form:**
  - **Fields:** name, work email, organisation, type (Company / College / School / Other), roughly how many people (optional), and a note (optional).
  - **After submitting:** the form is replaced by a thank-you.
  - **On error:** the message says what to fix, and the typed values stay.
- **FR-8, console:** "Pilot requests" in the nav for the Super Admin only. It lists date, name, organisation, type, size, email and note, newest first, with an empty state.
- **FR-9, footer:** one honest line about scores, and "Sign in".

## 6. Business Rules
1. Every claim on the page is true of the product today. There are no invented customers or numbers.
   - True numbers: 3,000 questions, 8 areas, a different set for everyone, every flag reviewed by a person, about ±6 points.
2. The form is public, so the server validates everything.
   - **Required:** name (2–100 characters), email (a valid address, at most 200 characters), organisation (2–150 characters) and type (one of the four).
   - **Optional, capped:** size (at most 50 characters) and note (at most 1,000 characters).
3. **Abuse guard:**
   - 5 requests per hour per IP, held in memory with the existing `rateLimit`.
   - A hidden honeypot field: if a bot fills it, the request is silently dropped and still shown as success.
4. The IP address is not stored.
5. Only the Super Admin can see requests (changed by the owner on 2026-12-05, after approval). Every other role gets the app's usual 404.
6. The voice follows `specs/features/copy-voice` §6: plain words, short sentences, no jargon on the page.

## 7. User Journey
Visitor lands → reads the headline → tries 3 questions → sees their result → "Run a free pilot" → fills in 4 fields → sees the thank-you. Staff open Console → Pilot requests → reply by email.

## 8. Edge Cases
- **A duplicate submit, or a double click:** the button is disabled while sending. Duplicates are allowed and are rare.
- **No JavaScript:** the form still posts, because it is a server action.
- **Rate limited:** "You've sent a few already. Try again in an hour."
- **Mobile at 375px:** every section stacks, and the quiz is easy to use with a thumb.
- **Keyboard and screen reader:** answer options are a labelled radio group, the timer is not read aloud every second, and results are announced.
- **Unknown type value posted:** the server rejects it.

## 9. Data Requirements
A new table, `PilotRequest`:
- `id` cuid, `createdAt`
- `name`, `email`, `organisation`
- `orgType`: the enum COMPANY | COLLEGE | SCHOOL | OTHER
- `size?`, `note?`
- an index on `createdAt`

It is additive. Production applies it with the existing `prisma db push` at start, with no change to existing tables.

## 10. API Requirements
- **`submitPilotRequest`, a public server action:** returns `{ ok: true }` or `{ error }`.
- **The console list** is a server component; no new API route is needed.

## 11. Acceptance Criteria
- **AC-1:** A first-time visitor can try 3 questions and see a result with no account and no network call.
- **AC-2:** "Run a free pilot" appears in the header, the hero, the result screen and the final section, and every one reaches the form.
- **AC-3:**
  - A valid request is saved and appears in Console → Pilot requests for the Super Admin.
  - Every other role gets a 404 on that page.
- **AC-4:** Invalid input shows a clear message per field, and the typed values stay. The server rejects bad input even without the browser's checks.
- **AC-5:** The 6th request within an hour from one IP is refused. A filled honeypot stores nothing and shows success.
- **AC-6:**
  - Nothing on the page claims a customer, logo or number that isn't true.
  - The page has no "3PL", "EAP" or "IRT".
- **AC-7:**
  - Checked in a browser at 375px and 1280px: no overflow.
  - Keyboard: the quiz and form work with keyboard alone.
- **AC-8:** Tests (validation, rate limit, honeypot, role gate), typecheck, lint and build all pass.

## 12. Non-Functional Requirements
- The page stays static and fast: the quiz is a small client component, and the rest is server-rendered.
- It follows docs/DESIGN_SYSTEM.md, with no new colours, fonts or dependencies.

## 13. Dependencies
None new.

## 14. Proposed copy (direction; final wording during the build)
- **Headline:** "See how people think."
- **Sub:** "Fair reasoning tests for hiring and admissions. Everyone gets different questions. A person checks every flag. Results the moment they finish."
- **Try it:** "Try it. Three questions. Ninety seconds."
  - **Result:** "You got 2 of 3. Your candidates get 40, drawn from 3,000, different for everyone."
- **Companies:** "Hire on how people think, not how their résumé reads. Shortlist a whole campus drive in a day."
- **Colleges:** "Place students with proof. Rank every batch and branch, and give recruiters results they trust."
- **Schools:** "See each student's strengths early, across eight areas of reasoning, with a clear result for every student."
- **Trust:**
  - **Different for everyone:** each person gets their own questions in their own order, so no one can copy.
  - **Watched fairly:** camera, mic and tab checks flag what looks wrong, and a person reviews every flag before any decision.
  - **Results that hold up:** scores weigh how hard each question was, with ranks, exports and certificates anyone can verify.
- **Pilot steps:**
  1. Tell us who's taking it.
  2. We set up your test and send everyone a login.
  3. You see results and rankings the moment they finish.
- **Thank-you:** "Thank you, {first name}. We'll be in touch."

## 15. Open Questions
None blocking. Default calls:
- Only the Super Admin sees requests (owner's call, 2026-12-05).
- No email alert in this version.
- The thank-you promises no response time.

## 16. Definition of Done
All acceptance criteria are met, CHANGELOG is updated, the docs are updated (DATA_MODEL, PROJECT_MAP) and Status is set to Done.
