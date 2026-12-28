# TESTS: Offer and join

## Release 8: offers (2026-12-26, live 2026-12-27)

| Criterion | Tested by |
|---|---|
| AC-A1 nothing retyped | Browser: Leaderboard, Make offer; name and title filled in |
| AC-A2 nothing before approval | `offers.test.ts` "from draft to sent"; `isolation.test.ts` roles |
| AC-A3 preparer can't approve | `offers.test.ts` "from draft to sent"; database check in `offer-tables.test.ts`; browser: no button |
| AC-A4 version, time, fingerprint | `offers.test.ts` "accepting stores"; browser: fingerprint on the page equals the SHA-256 of the downloaded letter |
| AC-A5 old versions refused | `offers.test.ts` "an expired, withdrawn or replaced version" |
| AC-A6 one result | `offers.test.ts` "accept and withdraw", with each side given a turn to win |
| AC-A7 roles | `offers.test.ts` "each viewer sees"; `isolation.test.ts`, on every page, route and action in the build |
| AC-A8 bytes unreadable | `offers.test.ts` "a letter from a template"; `secrets.test.ts` |
| AC-A9 nothing else changes | Every existing test; browser: home page without an offer |
| AC-A10 template letter complete, pay nowhere else | `offer-letter.test.ts`, `offers.test.ts` "a letter from a template" |
| AC-A11 signed copy | `offer-letter.test.ts` "begins with the letter, byte for byte"; browser at 375 px: drawn with a mouse, and by keyboard alone |
| AC-1 two companies | `isolation.test.ts`: 17 of 17, over every page, route and action in the build |
| AC-2 phone width and keyboard | Browser at 375 px: no sideways scroll on any offers page; signing by keyboard alone |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All test files | 591 of 591 pass |
| Speed with 1,000 offers | Every list, record, leaderboard and candidate page in 0.01 to 0.12 s (limit 2 s) |
| Load, 1,000 candidates taking a test at once | All finished, 25,000 of 25,000 answers saved, no failed request, slowest p95 32 ms. Run before the review fixes, which don't touch tests |
| Signing PDFs made by macOS and Chrome | Signed, original kept byte for byte, both open |
| PDF worker inside the live base image (Node 22) | Works |

**Rehearsal** with the real images, on the live backup of 2026-12-25 16:01, with no internet access:
38 tables, 53,301 rows. Every table's checksum was identical after each step, and the sign-in page answered 200:
1. Release 7, then release 8: four empty tables added, started in 3 s.
2. Release 7 again on the new database.
3. Undo, then release 7.
4. Release 8 again.
5. Undo with one letter template saved: refused, nothing changed.

By accident, also a failed migration: on a server without the `axiom_app` login (DEPLOYMENT section 6), release 8 refused to start and changed nothing.

**Live release, 2026-12-27 14:09 IST** (commit 1f0d1a0, Railway deploy `386c20c3`):
- Before: CI passed on Linux; no test open or starting within three hours, no attempt in progress; `SETTINGS_KEY` set and different from `AUTH_SECRET`; live unchanged since the 13:58 backup.
- `/login` was checked 41 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: all 38 tables identical (53,301 rows). Four empty tables added, each locked per company.
- The new pages send visitors to sign in; the new routes answer 401. No errors in the log beyond Railway's first health check, made before the site was up.

## Not covered
- The new pages were not opened signed in on live. No offer has been made there yet.
- A finger on a real phone. The pad was drawn on with a mouse at phone width.
- Safari and Firefox.
- HR's own offers pages by keyboard alone, end to end.
- PDFs from Word or a scanner.
- A real letter from the owner's lawyer.
- The recheck during a long import or bulk reset is read, not run: hitting that moment in a test is luck.

## Release 9: joining (2026-12-27, live 2026-12-28)

| Criterion | Tested by |
|---|---|
| AC-B1 nothing retyped | `joining.test.ts` "Joined makes the whole employee"; browser: only number and work email are typed |
| AC-B2 all or none | `joining.test.ts` "all or none", "pressed by two people at once" |
| AC-B3 did not join | `joining.test.ts` "someone who did not come leaves nothing behind" |
| AC-B4 five facts | `joining.test.ts` "tasks: owners see five facts"; browser: a manager can't open the offer |
| AC-B5 rehire | `joining.test.ts` "someone who worked here before"; browser |
| AC-B6 hold | `joining.test.ts` "a hold blocks Joined"; browser |
| AC-B7 documents cleared | `joining.test.ts` "30 days after they did not join" |
| AC-B8 every opening logged | `joining.test.ts` "who may open a document" |
| AC-1 two companies | `isolation.test.ts`, over every page, route and action in the build; `lock.test.ts` |
| AC-2 speed, phone width, keyboard | Below; browser at 375 and 1280 px |

| Check | Result |
|---|---|
| Type check, lint, build | Clean |
| All test files, one run after the last code change | 83 files, 618 of 618 pass, none skipped |
| Speed with 1,000 joiners, eight opens a page | Joining list, page 10 and search: 60 ms at the slowest (limit 2 s). My tasks with every one of those tasks given to one manager: 0.26 s |
| Browser, 375 and 1280 px | The whole path: details, documents, checks, hold, move, tasks, Joined, sign-in, appointment letter, drawn signature, signed copy; rehire; did not join; setup. No page errors, no sideways scroll |

**Rehearsal** with the real images, on the live backup of 2026-12-27 13:58, with no internet access: 42 tables, 53,301 rows. After each step every table's checksum was identical and the sign-in page answered 200:
1. Release 8, then release 9: two empty tables added, both locked per company, started in 3 s.
2. Release 8 again on the new database.
3. Undo, then release 8.
4. Release 9 again.

The backup holds no offers, so moving accepted offers into joining was tested on made-up ones only (`joining-tables.test.ts`), as was the refusal to undo once a joiner has data.

**Live release, 2026-12-28** (commit be1f075, Railway deploy `7f6b3577`):
- Before: 618 of 618 tests, CI passed on Linux; no test open or starting within three hours, no attempt in progress; a fresh backup, read to the end; live unchanged since it.
- `/login` was checked 39 times during and just after the deploy: 200 every time.
- `scripts/numbers.sql` before and after: every table identical (53,301 rows). Two empty tables added, both locked per company.
- The new pages send visitors to sign in; the new routes answer 401. No errors in the log beyond Railway's first health check, made before the site was up.

## Not covered in release 9
- The new pages were not opened signed in on live. Nobody has joined there yet.
- A finger on a real phone; Safari and Firefox; documents photographed with a real phone.
- The 1,000-user test load was not repeated: this release doesn't touch tests.
