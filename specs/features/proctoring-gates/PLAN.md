# PLAN — Proctoring gates

Spec: [SPEC.md](SPEC.md) (Approved). Design: [DESIGN.md](DESIGN.md).

## Global Constraints
- Noise escalation happens after 10 s of continuous sound, repeating every 10 s. A pause of 1 s or less doesn't break the run; a pause over 1 s resets it.
- `NOISE_SUSTAINED` is MEDIUM, −5. `FACE_DETECTION_UNAVAILABLE` is HIGH, −10. `TAB_SWITCH_LIMIT = 3`, and the end reason is "Left the test tab 3 times".
- The banner and dialog copy are exactly as in SPEC BR-003 and FR-006.
- No schema change, no new dependency, no change to other thresholds.
- No audio leaves the browser. No commits unless the user asks.

## Review Focus
- A run of sound with short gaps (under 1 s) must escalate. A 5 s burst, a 2 s pause, then 5 s more must not.
- A reload after one tab switch shows "Warning 2 of 2" next.
- Two `TAB_HIDDEN` posts racing must not skip a warning or end the test twice (`finalizeAttempt` is idempotent).
- A noisy room must not throttle away a `TAB_HIDDEN` (it skips the throttle).
- The PreCheck must still pass in the native-`FaceDetector` mode.

## Tasks
### Task 1: Server rules
- **Files:** `src/lib/engine/config.ts`, `src/lib/engine/attempt.ts`, `src/app/api/attempts/[id]/event/route.ts`. Test: `tests/unit/tab-switch.test.ts` (pure helper).
- **Produces:** `TAB_SWITCH_LIMIT`; the new `EVENT_RULES` entries; and a pure `tabSwitchOutcome(count: number): { terminate: boolean; warning: 1 | 2 | null }`, which `logEvent` uses. `logEvent` adds `tabSwitches` to its result.
- **Tests:** count 1 gives warning 1; count 2 gives warning 2; count 3 or more terminates.
- **Check:** `npm test && npm run typecheck && npm run lint`.

### Task 2: Noise escalation
- **Files:** create `src/lib/proctor-noise.ts`; modify `src/lib/proctor-client.ts`. Test: `tests/unit/proctor-noise.test.ts`.
- **Produces:** `type NoiseState`, `initialNoise()`, and `stepNoise(s: NoiseState, loud: boolean): { s: NoiseState; flag: "NOISE" | "NOISE_SUSTAINED" | null }`, which is called once per 250 ms tick.
  - It keeps today's `NOISE` behaviour, firing at 12 net loud ticks with the same decay.
  - It adds `NOISE_SUSTAINED` at 40 continuous ticks, and again every 40 more. Up to 4 quiet ticks don't break a run; the 5th resets it.
- **Tests:** 40 loud ticks give exactly one `NOISE_SUSTAINED`; 80 give two; 20 loud, 2 quiet, then 20 loud give one; 20 loud, 8 quiet, then 20 loud give none; `NOISE` still fires at the same tick as today.

### Task 3: Candidate UI
- **Files:** create `src/lib/proctor-messages.ts`; modify `src/components/TestRoom.tsx` and `src/components/PreCheck.tsx`. Test: `tests/unit/proctor-messages.test.ts` (copy pinned for each type).
- **Work:**
  - add the banner on every flag, with `role="alert"`;
  - report `FACE_DETECTION_UNAVAILABLE` once;
  - add the tab-warning dialog, driven by `tabSwitches`;
  - make PreCheck's `faceOk` require a real detector.
- **Check:** `npm test && npm run typecheck && npm run lint && npm run build`.

### Task 4: Docs and verification
- **Docs:** DATA_MODEL (the event types), API_CONTRACTS (the event response), CHANGELOG, `memory/`, TESTS.md and REVIEW.md.
- **Browser check:** walk AC-001 to AC-013 on a throwaway compose project (`-p`), never the live `iq-platform` volume.
  - Fake the audio level and the detector failure in the browser to trigger the paths.
  - Record what was really observed.
