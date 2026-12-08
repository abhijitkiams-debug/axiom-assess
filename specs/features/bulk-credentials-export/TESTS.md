# Tests

| AC | How | Result |
|---|---|---|
| AC-1 | Local copy (exportcheck, 72 seeded candidates, page size 50). Super Admin, "Select all 72 matching", Reset passwords and download; sheet parsed in the browser | PASS: 72 rows, header Name, College, Roll number, Login ID, Email, Temporary password; all 3 colleges; every row has a password |
| AC-2 | `POST /api/auth/login` with one exported login | PASS: new password 200, old password 401 |
| AC-3 | Unit: tests/unit/candidate-filter.test.ts (scope beats `college`). Browser: NIT College Admin, injected an RVU student id into the form, Reset passwords and download | PASS: "No eligible students selected… Nothing was reset."; RVU password hash unchanged; NIT admin sees only 24 and no "matching" box |
| AC-4 | Confirmation answered Cancel | PASS: password hashes unchanged (md5 of all hashes equal), mustChangePassword count 0 |
| AC-5 | AuditLog | PASS: `export-credentials` row, count 72 |

Checks: `npx tsc --noEmit` clean; `npm run lint` clean; `node --import tsx --test "tests/**/*.test.ts"` 289 pass, 0 fail;
production build passed inside the docker image build.
