---
name: debugging
description: Find and fix bugs by root cause, not by guessing. Spec-driven - a bug fix needs an approved specs/bugs/<bug>/BUG.md and ends with a regression test. Use for any bug, failing test or unexpected behavior.
---

# Debugging

1. Check memory/KNOWN_ISSUES.md: is this already known?
2. Reproduce it. Record exact steps, expected vs actual, environment.
3. Write specs/bugs/<bug>/BUG.md from the template; get it approved
   (`Status: Approved`) before changing code.
4. Find the root cause: read the code path, form one hypothesis at a time,
   verify it with evidence (logs, a failing test, a debugger). No shotgun fixes.
5. Write a regression test in tests/regression/ that fails before the fix.
6. Fix the root cause once, in the shared code, with the smallest change.
7. Run the regression test, the related suite, type check, lint and build.
8. Close: BUG.md `Status: Done`, remove it from KNOWN_ISSUES.md if listed,
   add a line to CHANGELOG.md, and a lesson to
   memory/ENGINEERING_LEARNINGS.md if there is one.
