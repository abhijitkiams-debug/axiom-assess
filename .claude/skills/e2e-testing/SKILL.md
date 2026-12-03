---
name: e2e-testing
description: Plan, write and run end-to-end tests of real user journeys against the running app, and report results with evidence. Use after implementing a feature, before a release, or to check a journey for regressions.
---

# E2E testing

1. Pick journeys from docs/USER_JOURNEYS.md and the feature's SPEC.md
   acceptance criteria.
2. Start the app the way the project documents it (docs/PROJECT_MAP.md).
3. For each journey: steps, expected result per step, test data from
   tests/fixtures/.
4. Automate in tests/e2e/ using the project's E2E framework; if none exists,
   propose one before adding a dependency.
5. Run it in a real browser (Playwright MCP when available). Capture
   screenshots or logs for failures.
6. Report each journey: passed / failed / not run, with evidence. Never mark
   a journey passed without running it.
7. Record results in the feature's TESTS.md and update docs/TEST_COVERAGE.md.
