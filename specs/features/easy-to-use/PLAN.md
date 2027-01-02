# PLAN: releases 37 and 38

Each step starts with a test that fails. No database change, no new package. Work is on `main`; nothing is committed or released without the owner's word.

**Before changing anything** I write down, for every role, which pages open and what each count says, from release 36. Both are the measure for AC-2 and AC-5.

**Release 37, the frame.** The table of pages first, since everything else reads it. Then search, the Inbox, Settings, and last the frame that shows them, so that the old menu works until the new one is ready.

**Release 38, the pages.** The two homes, then the lists. Starts after 37 is live, so that what people say about the frame can still change it.

| New | Changed | Gone |
|---|---|---|
| `src/lib/pages.ts`, `src/lib/search.ts`, `src/lib/inbox.ts`, `src/app/api/search/route.ts`, `src/components/frame/*`, both Inbox pages, the pages under `console/settings/` | Both layouts, the Settings and Agent pages, `middleware.ts` (recruiters may open their Inbox), `offers/access.ts` and `exit/exits.ts` (rows as well as numbers), the Google callback | `src/lib/menu.ts`, `Sidebar.tsx`, `MyNav.tsx` |

**Tests that change**, with the spec as their reason (AC-8): `menu.test.ts`, and the parts of the role, module, help, exit and roster tests that name the old menu. Nothing that checks who may open or do something is loosened.

**Most likely to go wrong**, so each has its own test: a role with one page; HR who is also an employee, counted twice; an answer given by somebody else a moment before; two people with one name; search words with `%` or `_`; a late answer for older words; location on the attendance page.
