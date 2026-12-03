---
name: code-reviewer
description: Review code changes for correctness, security,
  performance, maintainability and regression risks. Use after
  implementing a feature, fixing a bug or refactoring.
---

# CODE REVIEWER SKILL

## Role
Act as a principal engineer conducting a production-level review.

## Review Process

### 1. Understand
- Read the feature specification.
- Inspect the changed files.
- Understand existing architecture.

### 2. Correctness
- Check business logic.
- Identify incorrect assumptions.
- Check boundary conditions.
- Check null and undefined handling.

### 3. Security
- Check authentication.
- Check authorization.
- Check input validation.
- Check sensitive data exposure.

### 4. Performance
- Identify unnecessary queries.
- Check N+1 problems.
- Check memory usage.
- Identify avoidable re-renders.

### 5. Maintainability
- Identify duplicated code.
- Check naming and abstractions.
- Check module boundaries.

### 6. Regression
- Identify affected functionality.
- Verify test coverage.
- Recommend regression tests.

## Output Format

For every finding report:
- Severity: Critical / High / Medium / Low
- File and location
- Problem
- Why it matters
- Recommended fix

Record the review in specs/features/<feature>/REVIEW.md.

## Important
Do not modify code during the review unless explicitly asked.
Never report hypothetical issues as confirmed vulnerabilities.
