# ADR-014: Identity papers are asked for once, covered before they are sent, and leave on a day

Status: Accepted, 2026-12-31 (specs/features/field-hiring, DESIGN-PART-B, approved by the owner)

## Context
Field hiring needs a PAN card, an Aadhaar card and more from everybody a lender may audit. These are the most sensitive things Axiom has held. A masked number beside a full picture masks nothing.

## Decision
- **The yes is a row.** `FieldIdentity` is the consent; numbers and papers hang on it. Take the yes back and the database takes everything along. There is no way to hold a paper without it.
- **Aadhaar is covered on the phone, before it is sent.** The page draws two covers into the picture. The server takes a JPEG alone and keeps the picture and nothing else in the file, since a photo can carry a small copy of itself from before.
- **A person checks the cover.** HR looks at each one. Asked for again, an Aadhaar picture is deleted at once.
- **One fingerprint for a PAN**, keyed, finds the same one on somebody else without anybody reading it.
- **A stage more, worked out like the rest** (ADR-013). It exists only while papers are switched on.
- **Every paper has a last day**, and papers can't be switched on without one.
- **A pack names papers by ID and fingerprint.** It can't be changed, and a download that no longer matches is refused.

## Why
- What never arrives can't leak.
- Rules in the database hold also where the code forgets.

## What it costs
- Nobody can prove by machine that a picture is covered. HR has to look.
- Whoever sends a request by hand can send an uncovered picture. It is sealed like the rest until HR refuses it.
- Backups keep a paper until they are deleted.

## Alternatives rejected
- **Cover on the server.** The whole number would have travelled and been in memory.
- **Find the number by machine.** Misses some, and people would trust it.
- **Use the joining's documents.** They begin when an offer is accepted, and go with the offer.
