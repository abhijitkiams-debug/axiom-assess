# FEATURE SPECIFICATION

Status: Approved (2026-12-04, candidate screens first)
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Copy voice: every word on screen, written for hiring.

## 2. Problem
Axiom is a hiring tool. The people taking a test are job candidates. For many of them, often students on a campus drive, this is their first step toward a job. They are nervous, they want a fair shot, and they judge the company by how it treats them.

The app talks like an exam hall run by software:
- **It blames "your institution".** Today it says "Your institution will review it" and "When your institution assigns an assessment". The hiring team runs the process, not the college.
- **Rules read like terms of service, or like an accusation.** For example: "Copy, paste, right-click and developer tools are disabled and attempts are recorded."
- **Errors name the machine instead of the fix.** For example: "Could not start media devices".
- **Endings leave people hanging.** After submitting, the candidate never hears what happens next or when.

Every one of these words is part of the employer's brand.

## 3. User Story
- **As a candidate,** I understand what to do on every screen at a glance. I feel the test is fair and that I'm treated as a person, not a suspect. I know what happens after I submit.
- **As HR,** I see clear, consistent words and find what I need without reading twice.

## 4. Scope
### In Scope
- **All visible text** in `src/app/**` and `src/components/**`:
  - headings, body text, buttons, labels and placeholders
  - empty states, errors, banners and confirmations
  - page titles
- **Error messages** shown to users from server actions and API routes.
- **Emails** to candidates and colleges: subject and body.
- **The certificate and its public check page** (`/verify`).

### Out of Scope
- **No visual change:** layout, colour, components and behaviour stay as they are.
- **Question bank items** and their options.
- **Stored data:** code identifiers and stored flag codes such as `FACE_DETECTION_UNAVAILABLE`. Only a flag's display label may change.
- **CSV export column headers:** scripts read them.

## 5. Functional Requirements
- **FR-1:** The voice in §6 applies to every string in scope.
- **FR-2:** Each concept has one word everywhere (see the glossary).
- **FR-3:** Every error says what happened and what to do next.
- **FR-4:** Every empty state says what will appear here and how it gets here.
- **FR-5:** Every ending (submitted, ended early, results pending) tells the candidate what happens next and who decides.
- **FR-6:** Buttons start with a verb: "Start test", not "Continue".

## 6. Business Rules: the voice
How the best hiring teams talk to candidates:

1. **Respect.** The candidate is a person applying for a job. Thank them once, at the end, and mean it. No flattery, no hype.
2. **Fairness, said plainly.** Say why a rule exists, in one line, so it reads as fairness, not suspicion: "Everyone gets different questions, so the test is fair."
3. **Calm and honest.** Every proctoring rule stays complete and true. Never hide a rule to sound friendly. Never threaten.
4. **The hiring team owns the process.** Say "the hiring team", never "your institution". The college appears only as the candidate's own detail.
5. **Always a next step.** No screen ends in silence.
6. **Plain and short.** Lead with the one thing that matters. Most sentences stay under 12 words, one idea each.
   - Use "you", in sentence case, with no exclamation marks.
   - Keep jargon (IRT, media devices, proctoring) off candidate screens. Staff screens may say "proctoring".
7. **Numbers and time:** write numbers as digits, and time as "45 min".
8. **Consent keeps every obligation.** It is rewritten only for clarity. The owner signs off on it.
9. **Staff screens:** the same voice, said more tersely. Staff are busy. Labels are nouns, actions are verbs.

### Glossary: one word per concept
| Concept | On candidate screens | On staff screens |
|---|---|---|
| Assessment | test | assessment |
| Attempt | your test | attempt |
| Candidate / student | you | candidate |
| Hiring org / institution | the hiring team | (your team) |
| Flag | not shown | flag |
| Invigilator | the hiring team | invigilator |
| Dashboard | Home | Overview |

### Before and after
These samples set the direction. The final wording is decided during the rewrite.

| Where | Before | After |
|---|---|---|
| Login, side panel | "Measure reasoning, not memory — fairly, securely, at scale." | "Hire for how people think." |
| Login | "Sign in with the credentials issued by your institution." | "Use the email or login ID you were sent." |
| Home | "Your assigned assessments and results." | "Your tests, and where each one stands." |
| Home, empty | "When your institution assigns an assessment, it will appear here." | "No tests yet. When a hiring team invites you, the test appears here." |
| Rules | "Every candidate receives a different set of questions in a different order." | "Everyone gets different questions, so the test is fair." |
| Rules | "Copy, paste, right-click and developer tools are disabled and attempts are recorded." | "Copy, paste and right-click are off. We note any attempt to use them." |
| Rules | "Webcam snapshots and flags are reviewed by your institution. Automated flags are always checked by a person." | "A person on the hiring team reviews anything the camera picks up. Nothing is decided automatically." |
| Camera | "Permission denied — allow camera access in the address bar" | "Your camera is blocked. Click the camera icon in the address bar and choose Allow." |
| Test room | "Could not start media devices" | "Your camera or microphone didn't start. Check they're connected, then reload. Your answers are saved." |
| Offline | "Offline — answers queued" | "You're offline. Your answers are safe and will send when you're back." |
| Full screen | "This assessment must be taken in full-screen mode. Leaving full-screen has been recorded. The timer is still running." | "Return to full screen to keep going. The timer is still running." |
| Submitted | "Your answers were saved and submitted." | "Done. Your answers are in. Thank you for your time. The hiring team will be in touch about next steps." |
| Ended early | "The session exceeded the allowed number of proctoring violations or was ended by an invigilator. Your institution will review it." | "This test has ended. Your answers so far are saved, and a person on the hiring team will review what happened." |
| Results pending | "Your results will appear here once your institution publishes them." | "Your results will appear here when the hiring team shares them." |
| Email subject | "Your assessment login" | "Your test login for {test name}" |

## 7. User Journey
- **Candidate:** email → sign in → home → rules and consent → system check → test room → submit → what happens next → results → certificate.
- **Staff:** sign in → overview → assessments → results and analytics → candidates → settings.

## 8. Edge Cases
- **Tests that assert on text:** update them to the new strings. Never weaken them.
- **Strings the code matches on** must keep working. Check for code that compares message text.
- **Short buttons and badges:** the new copy adds no new truncation or wrapping.
- **No promises the product can't keep.** Never say "we'll email you" or give a date unless the app does it.
- **College in emails to colleges:** the placement contact still gets the right college name.

## 9. Data Requirements
None. There is no schema change, and stored codes stay as they are.

## 10. API Requirements
Response shapes stay the same. Only the wording of the human-readable `error` message changes.

## 11. Acceptance Criteria
- **AC-1:** Every screen in §7 is reviewed, and its strings follow §6.
- **AC-2:** Candidate screens never mention "institution", "candidate" or "proctoring". Staff and candidate screens follow the glossary.
- **AC-3:** Every error and empty state says what to do next.
- **AC-4:** Submitted, ended-early and results-pending each tell the candidate what happens next, without promising anything the app doesn't do.
- **AC-5:** Consent keeps every obligation it has today. The owner approves its final text.
- **AC-6:** CSV headers, flag codes and API shapes are unchanged.
- **AC-7:** Tests, typecheck, lint and build all pass. Tests are updated, not weakened.
- **AC-8:** Every candidate screen is checked in a browser at mobile and desktop widths, with no new overflow or wrapping.

## 12. Non-Functional Requirements
- No layout change.
- Accessibility labels keep their meaning or make it clearer.

## 13. Dependencies
None.

## 14. Open Questions
Which order?
- **Recommended:** the candidate journey first, then the staff screens.
- **Alternative:** everything in one pass.

## 15. Definition of Done
All acceptance criteria are met, CHANGELOG is updated, and Status is set to Done.
