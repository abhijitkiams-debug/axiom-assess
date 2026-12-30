# ADR-012: A plan may move people forward, never out

Status: Accepted, 2026-12-30 (specs/features/hiring-plan)

## Context
Until now only HR's press moved anyone in hiring. The owner wants stages to move by themselves where the result is a fact. Two older rules said otherwise: no automatic shortlisting (hiring-drives) and BR-005 of interview-scheduling.

## Decision
- A round says who moves people on. "HR decides" is the default, and stays the rule for everything that exists.
- The plan moves forward only: into the rounds, to the next round, to a held interview time, to a draft offer. Turning down, rating, approving and sending stay with people.
- One runner looks every 30 seconds for who is ready, and moves each person in a transaction that takes the lock HR's press takes and asks again. No hooks at the places where results are made.
- Whether someone is held is worked out by asking the same question again. It is not stored.
- The plan signs as `plan`, with the facts it went by.
- The database refuses overlapping interviews, for the interviewer and for the candidate.

## Why
- A wrong step forward costs an hour. A wrong rejection costs a person, and nobody finds out.
- One look can't miss a cause, and catches up after a restart.
- By the plan, by hand or both at once: only the database sees all of them.

## What it costs
- Up to 30 seconds' wait, and a small query every 30 seconds for each company.
- An applicant can reach a test before anyone in HR has looked.
- Going back past the release with held times needs a script first.

## Alternatives rejected
- **Move at the moment a test ends.** Six causes, six hooks, each of which can fail halfway.
- **A queue service.** One more thing to run and secure.
- **Automatic rejection below the mark.** The owner approved that a person decides.
