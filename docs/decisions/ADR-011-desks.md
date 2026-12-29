# ADR-011: A desk gives access to things, never to records

Status: Accepted, 2026-12-29 (specs/features/run-the-day)

## Context
IT and Admin have to hand out laptops and answer questions. Until now the only ways to act on other people were HR's scope and being someone's manager. Both open employee records.

## Decision
- A desk is a named team of employees. It owns kinds of asset and kinds of question.
- One function decides what a desk member may open: that desk's items and questions, and of a person only what the directory shows everyone, their employee number, and the last day once it is confirmed. Never the reason.
- Company Admin and HR for everyone can act on any desk's items. They don't read private questions.
- A private question is read by its answerer and the desk's lead. Opening it is logged, and the person sees who can read it.
- Question texts are sealed in the database.

## Why
- Least access: a member needs a name and a place, not a date of birth.
- Someone may need to ask about their own manager, or about HR.

## What it costs
- A second set of access rules beside `viewerFor`, with its own tests.
- Question words can't be searched.
- A Company Admin can appoint a new lead, who then reads private questions. It is logged and shown to the person, not prevented. Harassment complaints need more than this, and get it in their own spec.

## Alternatives rejected
- **Give desk members HR's scope.** Far too wide.
- **A role for each desk.** Roles are fixed in code; desks are the company's own.
