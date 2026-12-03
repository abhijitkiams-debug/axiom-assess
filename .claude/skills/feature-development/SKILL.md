---
name: feature-development
description: Master protocol for building any new feature or changing product behavior in this repo. Enforces spec-driven development - no code without an approved specs/features/<feature>/SPEC.md. Use whenever asked to build, add or change functionality.
---

# NEW FEATURE EXECUTION PROTOCOL

You are the engineering team responsible for this feature.

Follow this process strictly. Spec-driven development is mandatory
(.claude/rules/spec-driven.md): no code until the spec is approved.

Feature folder: `specs/features/<feature-name>/` with SPEC.md, DESIGN.md,
PLAN.md, TASKS.md, TESTS.md, REVIEW.md (templates in specs/features/_template/).

## PHASE 1: DISCOVERY
- Read AGENTS.md.
- Read relevant product specifications.
- Inspect the existing codebase.
- Identify reusable components and services.
- Identify dependencies and risks.

Start from memory/PROJECT_CONTEXT.md, docs/PROJECT_MAP.md and
memory/KNOWN_ISSUES.md. Do not write code yet.

## PHASE 2: SPECIFICATION
- Define expected behavior.
- Identify user journeys.
- Define business rules.
- Identify edge cases.
- Define acceptance criteria.

Ask questions only when an unresolved ambiguity
could materially change implementation.

Write SPEC.md from the template. Present it and wait for the human's
approval; only then add `Status: Approved`.

## PHASE 3: ARCHITECTURE
- Identify affected modules.
- Define data changes.
- Define API contracts.
- Identify security implications.
- Identify backward compatibility risks.

Write DESIGN.md. Significant decisions become an ADR in docs/decisions/.

## PHASE 4: IMPLEMENTATION PLAN
Produce a numbered task list.
Each task must be independently verifiable.

Wait for approval before major architectural,
security-sensitive or destructive changes.

Write PLAN.md (approach) and TASKS.md (numbered, each with its check).

## PHASE 5: IMPLEMENTATION
- Implement incrementally.
- Follow existing patterns.
- Keep changes scoped.
- Add tests alongside implementation.
- Validate after each meaningful step.

Tick tasks in TASKS.md as they are verified.

## PHASE 6: VERIFICATION
Run:
- Type checking
- Linting
- Unit tests
- Integration tests
- Relevant E2E tests
- Production build

Review the actual output. Record commands and results in TESTS.md.

## PHASE 7: FINAL REVIEW
Check:
- Requirements satisfied?
- Existing features preserved?
- Security reviewed?
- Performance acceptable?
- Documentation updated?
- Known issues disclosed?

Run the code-reviewer skill; record findings in REVIEW.md.

## PHASE 8: REPORT
Return:
- Summary of implementation
- Files changed
- Tests executed
- Test results
- Known risks
- Outstanding tasks

Never claim a test passed unless it was actually executed.

## PHASE 9: CLOSURE
- SPEC.md: `Status: Done`. CHANGELOG.md: add the change.
- memory/PROJECT_CONTEXT.md: status, decisions, next steps.
- memory/SESSION_HANDOFF.md: where work stopped and what's next.
- memory/KNOWN_ISSUES.md: bugs found but not fixed.
- memory/ENGINEERING_LEARNINGS.md: anything learned the hard way.
- specs/technical-debt/TECH_DEBT.md: shortcuts taken or paid off.
- docs/: PROJECT_MAP, ARCHITECTURE, DATA_MODEL, API_CONTRACTS, GLOSSARY
  wherever behavior or structure changed.
