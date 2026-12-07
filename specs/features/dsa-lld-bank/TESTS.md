# TESTS: dsa-lld-bank

Run 2026-12-07. `npm test`: 283 pass, 0 fail. `tsc`, `next lint`, `next build`: clean. Stack: throwaway `copycheck` compose project (port 3210), fresh volume.

| AC | How | Result |
|---|---|---|
| AC-1 | Seed log "generated bank: 3000 new questions"; SQL per variant × section: 334/333/333 generated + 6 hand-written each | PASS |
| AC-2 | `tests/unit/dsa-bank-gen.test.ts` (counts, unique codes/signatures/questions, 4 options a–d, 250 per letter per section, every family in every variant, Python on every DSA question, deterministic) and `tests/unit/dsa-gen.test.ts` (builder: slots, letters, dedupe, loud failure) | PASS |
| AC-3 | `npm run bank:verify-dsa`: ran 2,000 Python programs, 0 mismatches, 0 missing | PASS |
| AC-4 | 20 candidates on Test 1 started the same test: 20 distinct papers, max 2 / avg 0.39 shared questions per pair, all Test 1, section order kept | PASS |
| AC-5 | Edited DSAG-MED-0001, restarted (seed re-ran): "already has 3000 — skipping", edit kept, still 3,000 | PASS |
| AC-6 | DSA view and filtered bank, warm: 17–35 ms; unfiltered bank 37–45 ms; paging 1 of 17 per section | PASS |
| AC-7 | Generated paper all right → 100; three new logins → variants 1,2,3; aptitude test 20 items, IQ scored; phase-1 unit tests green | PASS |

Found and fixed: LLD articles ("a Album", "A EmailNotification") now use a helper everywhere; a full scan finds none left. One Hard template keeps a fixed stem and varies only options, so uniqueness is stem + options (signatures were already unique).
