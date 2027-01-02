# Review: "Organisation" instead of "College" (release 32)

Read by the one who built it, 2027-01-02. No second reviewer: words only, no rights, data or address changed.

How it was checked: every changed code file was turned back ("organisation" to "college", "an" to "a") and compared with release 33. What was left is all that changed besides the word:
- A drive's third tab is called Organisations and keeps its address `?tab=colleges`, so links already sent open it.
- Drives and a round's page: the table scrolls in its own box on a phone. The Drives page was already 556 px wide on a 375 px screen, and the longer word made it 591. The form beside the Drives table is 320 px instead of 380, so the whole table fits at 1280.

| Found | Done |
|---|---|
| The menu label lost the space before the organisation's name | Fixed |
| Old lines in the log say "college" | Left (spec) |

Security: no check, query or right is touched, so no entry in docs/SECURITY_REVIEW.md. The two-company test still holds every role to the same pages.
