# DESIGN: landing-pilot

## Modules
- **`prisma/schema.prisma`:** adds the enum `OrgType` (COMPANY, COLLEGE, SCHOOL, OTHER) and the model `PilotRequest` (id, name, email, organisation, orgType, size?, note?, createdAt; index on createdAt). The change is additive and production applies it with `prisma db push` at start, as today.
- **`src/lib/pilot.ts`, pure:**
  - `parsePilot(fields)` returns `{ data }` or `{ errors }`, with one message per field (zod).
  - `PILOT_LIMIT = { n: 5, windowMs: 3_600_000 }`.
- **`src/app/pilot-actions.ts`:** the server action `submitPilotRequest(prev, formData)`. In order:
  1. A filled honeypot returns ok and stores nothing.
  2. `rateLimit` on `pilot:<ip from x-forwarded-for>`.
  3. `parsePilot`.
  4. `prisma.pilotRequest.create`.

  It returns `PilotState` = `{ ok, name } | { errors, values } | { error, values }`. The IP is never stored.
- **`src/components/TryIt.tsx`, client:**
  - Three hard-coded questions: a matrix drawn with the existing `Figure`, a number series and a verbal analogy.
  - A 90-second timer, scored in the browser, with no network.
- **`src/components/PilotForm.tsx`, client:** `useFormState` bound to the action. Errors show under their own fields, values persist, and a thank-you replaces the form.
- **`src/app/page.tsx`:** the rewrite. Sections are hero, try, who, trust, pilot steps and the form (`#pilot`), then the footer. It is server-rendered except for the two client components.
- **`src/app/console/pilots/page.tsx`:** `requireRole("SUPER_ADMIN")` shows a newest-first table (200 rows max) with an empty state. Nav: "Pilot requests" in `SUPER_ONLY_PAGES`.

## Security
- The action is public, so input is validated on the server and capped in length.
- Abuse guards: the in-memory rate limit and the honeypot. The rate limit is per instance and resets on restart, which is acceptable at this traffic.
- The table holds no IP.
- Only `SUPER_ADMIN` can read it. Other console roles get `notFound()`, and the middleware already sends signed-out users to /login.
- Text is rendered by React, so it is escaped.

## Look
- **Tokens:** the existing ones (ink, brand, mint), with `.btn`, `.card`, `.input` and `font-display`. No new colours, fonts or dependencies.
- **Layout:** the hero takes the first screen alone, and each section is one idea.
- **The quiz is the product shot:** the real question UI replaces the static mock.

## Rejected
- **An email link:** some visitors never send the email.
- **A booking link:** it needs a third-party account.
- **The design-taste kit's static page and dealt palette:** it conflicts with the app stack and the approved "no new colours" rule.
