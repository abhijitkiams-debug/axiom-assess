# ADR-009: An opening runs on a hiring drive

Status: Accepted, 2026-12-28 (specs/features/openings)

## Context
A hiring drive admits students of chosen colleges who hold a job role. Openings admit people who apply. After that first step both need the same things: rounds, tests, decisions, scorecards, a leaderboard and offers.

## Decision
- Each opening owns one `Drive`, made with it, that has no colleges.
- Someone enters round 1 of that drive when HR moves their application in. Nothing else about rounds changes.
- The question "who is in round 1?" is answered in one place, for drives and openings alike.

## Why
- Offers, scorecards, exports and the test room already work on drives. They need no second version.
- A fix to rounds reaches both.

## What it costs
- `Drive` now means two things. Pages that list campus drives must leave openings out, and a test holds them to it.
- An opening cannot have stages that are not tests or interviews.

## Alternatives rejected
- **A pipeline of its own.** Two sets of rules for who may open a test, and offers would need to know both.
- **A made-up college called "Direct".** It would bend every college count and ranking.
