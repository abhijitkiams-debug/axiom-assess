# BUG: `_` and `%` in a login ID, email or branch match other people

Status: Done
<!-- "Status: Approved" only after the human approves the fix scope. -->

## 1. Summary
Adding a candidate to a test by login ID or email can add a different person. An underscore, common in
email addresses, matches any character: `asha_rao@x.test` also finds `ashaxrao@x.test`. Branches and
batches have the same fault: a test set for `CSE-AI` also reaches students of `CSE_AI`.

## 2. Steps to Reproduce
1. Have two candidates: `ashaxrao@x.test` and `asha_rao@x.test`.
2. As HR, open a test, Assignments tab, and add `asha_rao@x.test` by email.

## 3. Expected vs Actual
- Expected: only the exact address matches, ignoring capitals.
- Actual: either person can be added, even when the right one exists. In the check below it was the wrong one.
- Also: a value ending in `\` makes the database refuse the query, so the page or upload fails.

## 4. Environment
Commit 5acf202, Prisma 6, Postgres 18.

## 5. Impact and Severity
Medium. It needs two values that differ only where one has `_` or `%`. When it happens, the wrong person
can open the test and the right one cannot. The message names who was added ("Added Asha Rao"), but two
people with similar addresses often have similar names. College always matches exactly for branches and
batches, so nothing crosses colleges there.

Not known: whether it has happened on live. The audit log keeps who was added, not what HR typed.

## 6. Root Cause
Prisma turns `{ equals: v, mode: "insensitive" }` into `ILIKE v` and does not escape `v`. In `ILIKE`, `_` is
any one character, `%` is any text and `\` is the escape character. Checked 2026-12-28 on a throwaway
Postgres 18 with the two candidates above, reading the SQL Prisma sent:

| Lookup | Sent as | Found |
|---|---|---|
| `findFirst`, `equals: "Asha_rao@x.test"` | `ILIKE` | `ashaxrao@x.test` (wrong person) |
| `equals: "Asha\_rao@x.test"` (escaped) | `ILIKE` | `asha_rao@x.test` only |
| `equals: "%"` | `ILIKE` | everyone |
| `equals: "asha\"` | `ILIKE` | error 22025, "LIKE pattern must not end with escape character" |
| `in: ["Asha_rao@x.test"]` | `LOWER(..) IN (LOWER(..))` | `asha_rao@x.test` only |
| department `equals: "cse_ai"` | `ILIKE` | `CSE_AI` and `CSE-AI` |

### Every case-insensitive lookup in `src`

**To fix: can pick a wrong person or group**

| Where | What goes wrong |
|---|---|
| `src/app/console/actions.ts` `addAssessmentCandidate` | The wrong candidate is put on the test |
| `src/lib/engine/attempt.ts` `assessmentsForCandidate` (branch and batch) | The student's own branch is the pattern: a `CSE_AI` student can see and take a test set for `CSE-AI` |
| `src/lib/notify-server.ts` `notStartedWhere` | "Email candidates" on a `CSE_AI` test also emails students of `CSE-AI` |
| `src/lib/groups.ts` `candidateWhere` | Results, ranks and exports for `CSE_AI` include `CSE-AI` |
| `src/app/console/actions.ts`, saving a test's groups | The "This removes N candidates" count is wrong |

**To fix: never a wrong person, but still wrong**

| Where | What goes wrong |
|---|---|
| `src/app/console/actions.ts` student import, by email | The owner is looked up again by exact address, so extra matches are ignored. But one email ending in `\` stops the whole upload |
| `src/app/console/actions.ts` `addJobRole` | `QA_Lead` is refused as a duplicate of `QA Lead`. Nothing is saved wrongly |
| `src/app/me/assessments/[id]/page.tsx`, `?college=` | New college codes are only letters and digits, but older codes can hold other characters. The wrong college shows "This link is for ..." |

**Harmless, left alone**

| Where | Why |
|---|---|
| `src/lib/students.ts` `candidateWhere`, `src/app/console/questions/page.tsx` (`contains`) | Search boxes. A wildcard only shows extra rows, and "Select all matching" takes the same rows the list and its count show |
| `src/lib/people/signins.ts` (`in`) | Prisma uses `LOWER(..) IN`, which has no wildcards |
| `src/lib/people/changes.ts`, `people/hiring.ts`, `people/groups.ts`, `offers/offers.ts`, `offers/joining.ts` | Already escaped |
| `src/lib/people/access.ts`, `offers/access.ts`, `offers/joining.ts` (raw `ILIKE`) | Already escaped |

## 7. Fix
One helper in `src/lib/groups.ts`, used by the eight lookups above:

```ts
/** Equal ignoring case. Prisma sends this as ILIKE, where an unescaped _ or % matches other people's values. */
export const sameText = (v: string) => ({ equals: v.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });
```

It is the same escaping as `addEmployeeIn`. No schema, API or screen change. The lookups that already escape
stay as they are: they work, and changing them adds nothing to this fix. Rechecked on be1f075 (release 9): the
same eight lookups, none new.

Effect on live: a student who sees a test today only because of a wildcard match stops seeing it. Someone
already added to a test by mistake stays on it until HR removes them.

## 8. Regression Test
`tests/regression/ilike-wildcard-match.test.ts`, failing before the fix:
- On a throwaway database: the person lookup, the branch and batch filter, a student's list of tests, and the
  "not started" list each return only the exact match, still ignoring capitals. A trailing `\` finds nobody
  instead of failing.
- On the source: no `equals` with `mode: "insensitive"` in `src` takes an unescaped value, so a new one fails
  the test.

`tests/unit/groups.test.ts` keeps passing: it has no `_`, `%` or `\` in its values.

## 9. Verification
2026-12-28: the regression test failed on all five points before the fix and passes after it. Live since 2026-12-28 (1198c7a, Railway deploy 63a2a308), all rows unchanged. A read-only count on live found no group, student, email or login ID the bug had touched at that time.
