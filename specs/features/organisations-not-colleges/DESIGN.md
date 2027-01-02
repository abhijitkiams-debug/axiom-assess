# DESIGN: "Organisation" instead of "College" (release 32)

Words only. No database, address, field name, cookie or right changes. Found with the code's own structure (TypeScript's parser): 97 texts in 37 files.

| Place | Becomes |
|---|---|
| Menu, page titles, labels, filters, column headings, buttons, messages | Organisation, Organisations, "an organisation" |
| "College Admin" (sign-in page, menu, employee record) | Organisation Admin |
| A student's result: "College rank" | Organisation rank |
| Certificate check and shared shortlist: "College" | Organisation |
| Heading in downloads: "College" | Organisation, in the same place |

Stays (FR-4): "Colleges" and the line under it on the front page; "College" in the pilot form; `asha@college.edu`; names people gave themselves, such as a joining paper "College letter"; `?college=` and `/console/colleges`.

## How it is kept (AC-1)
- `tests/unit/words.test.ts` reads every text in `src` with the parser and finds the old word, except a short list of what FR-4 allows.
- The two-company test opens every page as every role already. It also looks for the word in what the page shows, which catches words put together while it runs.

## Risks
- Somebody's own sheet that looks for a "College" heading in a download finds "Organisation" (spec, section 7).
- "Organisation" is five letters longer: tables and filters are looked at at 375 px.

Way back: redeploy release 33.
