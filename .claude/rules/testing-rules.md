# Testing rules

- Tests are written alongside the code, mapped to acceptance criteria in
  specs/features/<feature>/TESTS.md.
- tests/unit: pure logic. tests/integration: modules with real dependencies.
  tests/e2e: user journeys. tests/regression: one test per fixed bug.
  tests/fixtures: shared test data.
- Every bug fix adds a regression test that fails before the fix.
- Run type check, lint, unit, integration, relevant e2e and build before
  calling work done. Read the real output.
- Never suppress or skip failures to get a green build.
- Never report a test as passed unless it was executed.
