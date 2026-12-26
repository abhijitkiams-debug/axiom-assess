# Review
2026-12-26. All acceptance criteria pass (TESTS.md).
- Security: no variable values in the file; variables stay in Railway.
- The generator dropped the restart policy; added by hand and pinned by a test.
- `apply` starts a deploy of GitHub `main` when a setting changes. In the runbook.
- Undo is written but not rehearsed.
