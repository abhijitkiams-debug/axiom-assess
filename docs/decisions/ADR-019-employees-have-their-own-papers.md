# ADR-019: An employee's papers stand apart from a mandate's

Status: Proposed, 2027-01-02

## Context
PAN, Aadhaar and papers exist for people in a mandate (ADR-014) and hang on their application. Now every employee gives them, also those who never applied here.

## Options
1. One table whose papers belong to an application or an employee. One place, but each rule about who opens, when it goes and what a lender gets has to ask which of the two it is.
2. Two tables for employees, with the checks shared in code. Mandate papers are shown on the employee's page from where they are.

## Decision
Option 2.

## Consequences
Mandate papers, their packs and their deletion stay untouched. The employee's page reads two places. Somebody from a mandate is never asked twice.
