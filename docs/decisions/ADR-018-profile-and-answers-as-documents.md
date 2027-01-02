# ADR-018: An applicant's profile and answers are one document each

Status: Proposed, 2027-01-02

## Context
The application form (specs/features/apply-page) has about ten sections, several with many entries, and questions each company makes up. They belong to an application or to somebody with no job yet, and move from one to the other.

## Options
1. A table for each section and one for answers, twice or with two owners. Strict, but some twelve tables, each to lock, copy, delete and test.
2. Two JSON columns on the person's row, checked by one schema when they come in. What HR filters by most stays in columns.

## Decision
Option 2. Students' profiles are kept this way already.

## Consequences
One row to lock, copy and delete. An answer keeps its question's words by itself. Filtering by an answer reads the documents of one job's applicants, which is fine for thousands; a list across all jobs by answer would need an index.
