# Spec-driven development (mandatory)

1. No code change without an approved spec.
   - Feature: `specs/features/<feature>/SPEC.md`
   - Bug: `specs/bugs/<bug>/BUG.md`
2. A spec is approved only when the human says so. Only then add the line
   `Status: Approved` near the top. Never set it on your own judgment.
3. No approved spec yet? Stop. Ask the questions needed to fill the SPEC
   template (problem, user story, scope, requirements, business rules,
   edge cases, acceptance criteria). Ask only what you can't learn from the
   code and docs.
4. With an approved spec, write DESIGN.md, PLAN.md and TASKS.md in the same
   folder before coding; TESTS.md lists the tests mapped to acceptance
   criteria; REVIEW.md records the code review and final verification.
5. Code edits are blocked by `.claude/hooks/require-spec.sh` until an
   approved spec exists. Docs, specs, memory, tests and `.claude/` are
   always editable.
6. When the work ships, set `Status: Done` and update CHANGELOG.md.
