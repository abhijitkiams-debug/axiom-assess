# Plan
1. Move the filter into `candidateWhere`, with unit tests (scope wins over `college`).
2. Extract `applyResets` from runSend; add `matchingCandidateIds` and `resetForDownload`.
3. College column in the download route.
4. UI: header checkbox, "Select all N matching", "Reset passwords and download".
5. Checks (tsc, lint, tests, build) and browser check on the local copy.
