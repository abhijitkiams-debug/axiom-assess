# Tests: Roles and users (release 33)

Every person, organisation and job in the tests is made up.

`two` = `tests/integration/isolation.test.ts`; `reach`, `limits`, `users` = `staff-reach`, `staff-limits`, `roles-users` in `tests/integration`; `modules`, `sight`, `menu` in `tests/unit`.

| Criterion | Tested by |
|---|---|
| AC-1 every place names its module | `two` "what each module opens": 836 pages, downloads and actions, each asked with no module, with each of 15 at See and at Manage, with all, and with all but the ticks. Held to `tests/fixtures/module-access.json`; a place missing there fails |
| AC-2 today's roles unchanged | `two` "who opens what is as written down", held to `tests/fixtures/role-access.json`, made on the code of release 31 |
| AC-3 nothing of another organisation | `reach`, `sight`, `two`; the browser: another organisation's candidate is "not found" |
| AC-4 taken away, gone at the next click | `two`, `users` |
| AC-5 Add user by keyboard and at 375 px | Browser, below |
| AC-6 nothing serious open | REVIEW.md; `limits` |
| A role that only looks changes nothing | `two` "where a role only looks": no form or button, and every link opens |
| Roles and users: add, copy, change, remove, last Company Admin, the log | `users`, `people-access` |

| Check | Result |
|---|---|
| All tests, on the final code | 1,711 of 1,711 pass |
| Type check, lint, build | Clean |
| What each of today's roles opens, against release 31 | Only what the security reviews took away from made roles differs; the eight roles are unchanged |
| Security | Two reviews. Nine high or medium findings and one low one fixed, as listed in REVIEW.md; two low ones kept, with the reason there. Tests in `limits`, `reach` and `two`. With the guards taken out the tests fail |
| Speed: 1,000 users, 50 roles, 20,000 applicants | HR's pages: 11% faster to 9% slower. **Over the 10% limit:** the page of one opening, 18 to 33 ms, when 1,000 people may be given jobs; with 50 it is as before. A made role's lists: 0.02 to 0.13 s |
| Browser, 1280 and 375 px, and by keyboard | A role made and copied; the same name refused; users added, the password shown once with the focus on it; an email already in use refused, with what to do; a reach changed; a job given. Three made roles looked at: what they don't have is "not found" |
| Rehearsal on a copy of live (backup of 2027-01-01 22:12, no way to the internet) | `9q_roles` ran in the start, which took 5 s. No difference in 105 tables. Undo works while unused and is refused once there is a role. Release 31 runs on the new database after `before-going-back.sql`, and 33 runs again after it. A made-up role's pages opened without an error |

Not tested: a real phone, Safari, Firefox, a screen reader. Nobody has used it signed in on live. The browser check was done before the last three security fixes, which change no screen except a line of the timeline. The two lines that call the new check when a change of manager is corrected or undone are read, not run by a test; the check itself is tested.
