# ADR-010: Leave is kept as entries, and days are worked out

Status: Accepted, 2026-12-28 (specs/features/time-and-exit)

## Context
Leave balances, attendance days and closed months all feed payroll. People will ask why a number is what it is. Policies, holidays and managers change, sometimes backwards.

## Decision
- A leave balance is the sum of entries that are never edited. A mistake is a new entry.
- Whether a day is working, half, off or a holiday is answered by one function, for leave, exit and attendance.
- An attendance day is worked out from its marks each time. It is stored only when its month is closed, and then never changes.
- Later changes to a closed month are found by comparison and go into the next one.

## Why
- Every number can show its working.
- A policy change can't rewrite the past.
- No screen has to remember to tell payroll about a late change.

## What it costs
- Lists add up entries, so they need the right index and a speed test.
- Comparing covers the last three closed months. Older changes need HR to enter them by hand.

## Alternatives rejected
- **A stored balance.** Quick to read, but it can't explain itself, and two saves at once can spoil it.
- **A stored state for every day.** Each backdated change would have to find and repair it.
