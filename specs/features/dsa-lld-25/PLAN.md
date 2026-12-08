# PLAN

1. Rules first (TDD): `paperSections`, `dsaSubjects` and `finishDsaScores` tests in tests/unit/dsa.test.ts, then dsa.ts.
2. Schema `dsaCount`; server assembly, shortfall and start; the save action and its validation.
3. Form, assessment page and labels.
4. Bank: new families plus builder block, the seed check, and `npm run bank:verify-dsa` for the Python check.
5. Verify: tsc, lint, unit tests, build; local stack (copycheck) with a browser pass of create → take → score → timer expiry.
