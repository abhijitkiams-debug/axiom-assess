# PLAN: release 35

After release 34 is live. Order: the records and the one list of fields, then checking a sent form, then the public pages, then HR's settings, then HR's profile page, then filters, download and deletion, then the checks. Each step starts with a test that fails. No new package.

New: `src/lib/candidates/form.ts` (fields, settings laid over, the check), `profile.ts` (the one shape), `src/components/CandidateProfile.tsx`, the form's steps, the settings page. Changed: `openings/apply.ts`, `openings/applicants.ts`, `openings/cleanup.ts`, the public pages, the opening form, the candidate pages.
