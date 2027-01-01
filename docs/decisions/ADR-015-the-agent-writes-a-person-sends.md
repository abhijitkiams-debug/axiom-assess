# ADR-015: The agent writes, a person sends

Status: Accepted, 2027-01-01 (specs/features/agent-chases)

## Context
There is to be no HR team. What waits for somebody has to be followed up all the same. Axiom has no WhatsApp Business account, email is on hold, and unofficial WhatsApp tools get numbers banned.

## Decision
- **The dashboard's lines are the only list of what is open.** The agent reads them as somebody who sees everyone, and asks them again before anything is shown or sent.
- **It keeps asks and messages, never text or numbers.** Words are made from fixed templates when they are needed.
- **It writes to its own three tables and nowhere else.** No decision, date or state of anything else changes.
- **A person sends, from their own WhatsApp.** Axiom redirects their browser to WhatsApp's public link. Its server sends nothing.
- **A phone number reaches a manager only by the person's own yes**, kept apart from the private part of their record.

## Why
- A second list of open work would drift from the first.
- Text that isn't kept can't go stale, leak or need deleting.
- If the official account comes later, only the last step changes: the same message, sent by Axiom.

## What it costs
- Axiom knows only what the sender says about sending.
- Opening a list reads the lines again, which takes longer the bigger the company.
- It is level 4: if nobody opens the list, the accountable person has to.

## Alternatives rejected
- **An unofficial WhatsApp tool.** Against WhatsApp's rules.
- **An AI that writes the messages.** Nothing here needs judgement, and it could say what must not be said.
