# ADR-008: Letters and ID documents are sealed and kept in Postgres

Status: Accepted, 2026-12-26 (specs/features/offer-and-join)

## Context
Offers and joining bring the most sensitive files Axiom has held: salary letters and ID documents. Resumes (ADR-004) sit unsealed in Postgres and are open to interviewers.

## Decision
- Files are encrypted with AES-256-GCM before they are stored, in the same database, locked by company like everything else.
- The key comes from `SETTINGS_KEY`, as for imports and saved API keys. Each file is bound to its own row.
- The fingerprint (SHA-256) of the original is kept beside it. For an accepted letter it outlives the file.
- One download route decides access and logs before it sends. Files are never shown inside Axiom.

## Why
- A copy of the database, or a backup, does not reveal a salary or an ID.
- One place to secure, back up and separate by company.

## What it costs
- **If `SETTINGS_KEY` is lost or changed, every letter and document is unreadable.** Before Part A goes live it must be set on Railway and kept in the owner's password manager. Changing it later needs a re-sealing script first; there is none today.
- The database and backups grow. Revisit past 20 GB.
- Someone who controls the running server can still read files: it holds the key.

## Alternatives rejected
- **Cloud file storage.** Another system and another set of keys, for a few gigabytes.
- **A key per company.** Worth it when a customer asks; the file format leaves room (it starts with a version number).
