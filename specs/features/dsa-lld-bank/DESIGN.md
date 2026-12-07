# DESIGN: dsa-lld-bank

- `src/lib/bank/dsa/types.ts`: `DsaFamily { id, make(r: Rng): DsaDraft }`; `DsaDraft { stem, correct, distractors[3+], explanation, tags, signature, py? }`.
  `py` is a Python program whose stdout (trimmed) must equal `correct`; for "what does this print" it is the snippet itself.
- `src/lib/bank/dsa/{medium,hard,lld}.ts`: `MEDIUM_FAMILIES`, `HARD_FAMILIES`, `LLD_FAMILIES`. Pure, deterministic from the Rng.
- `src/lib/bank/dsa/index.ts`: `buildDsaBank(seed)`: per section 1,000 slots; slot i → variant `(i % 3) + 1`, family `floor(i / 3) % F`
  (every family cycles through all variants); answer letter from a pre-shuffled balanced list (250 each); dedupe on signature,
  retry ≤ 200 per slot, then throw. Codes `DSAG-MED-0001`, `DSAG-HARD-0001`, `DSAG-LLD-0001`.
- Seed: if fewer than 3,000 `DSAG-` codes exist, build and `createMany({ skipDuplicates })` in chunks of 500. Insert-only, so edits survive.
- `scripts/verify-dsa-bank.ts` (`npm run bank:verify-dsa`): runs every `py` in one `python3` process and compares output.
- Paper draw unchanged (random from active pool of variant × section). Admin: DSA view paginates per variant × section with counts;
  Question Bank gains `?dsa=<variant>:<section>` filter.
- No schema change.
