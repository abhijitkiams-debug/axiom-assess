# ADR-013: People who see only their part, and stages that are worked out

Status: Accepted, 2026-12-31 (specs/features/field-hiring)

## Context
Until now whoever may hire sees all hiring. Field hiring brings recruiters, who may see only the mandates assigned to them, and later agencies, who are outsiders. It also brings ten stages, each with a condition and a time.

## Decision
- **New roles open nothing.** `RECRUITER`, and later `AGENCY`, are not console roles. Every page that exists stays shut to them. They get the mandate pages by name.
- **One gate.** `reachOf(user)` says which mandates are theirs: all, assigned, or their agency's. `within(reach)` says the same in SQL. The functions behind the mandate pages take the reader first, and there is no version without.
- **Same fields for both.** One type says what they may read of a person. No ratings, notes or amounts are selected for them.
- **Trainers and State Managers are employees** with a duty, not roles.
- **A stage is worked out** as the first condition not met, by one SQL expression that everything shares. An exception is an answer to that question for one person, one rule and until one day.

## Why
- Some 80 places in the code check for HR. Filtering inside them fails open: one missed filter shows everything. A role that is on no list fails shut.
- A stored stage needs every paper, date, hold and exception to update it. A question can't be forgotten.

## What it costs
- An older release doesn't know the new roles, so going back needs a script first.
- The stage expression is long, and every new condition goes into it.
- HR users who are really recruiters have to be changed by hand.

## Alternatives rejected
- **HR with a filter.** Fails open.
- **A second app for recruiters and agencies.** The same rules twice.
- **Row-level security for each recruiter.** The company lock works because a request has one company. A recruiter's reach crosses many tables, and a mistake there would be hard to see and to test.
