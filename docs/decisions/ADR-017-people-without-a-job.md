# ADR-017: People with no job yet have a table of their own

Status: Accepted, 2027-01-02

## Context
HR wants to keep a good person before there is a job for them (specs/features/experienced-candidates). `Application` always belongs to an opening. Who may see it, when it is deleted, its rounds and its numbers all follow from that.

## Options
1. `Application.openingId` may be empty. One table, but about 30 places have to handle "no job", and a missed one could show a person to the wrong reader.
2. A `Prospect` table. Adding them to a job copies them into an application and removes the prospect in one step, as is done today for people kept from another job.

## Decision
Option 2.

## Consequences
Nothing that exists changes its meaning. The Candidates list reads both. The five facts about experience stand in both tables.
