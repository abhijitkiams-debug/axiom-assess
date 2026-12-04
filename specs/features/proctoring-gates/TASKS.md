# TASKS — Proctoring gates

Tick a task only after its check has passed. Details: [PLAN.md](PLAN.md).

| # | Task | How it's verified | Done |
|---|---|---|---|
| 1 | Server rules: new event types, tab-switch limit, throttle exemption | `tab-switch.test.ts`; typecheck, lint | [x] |
| 2 | Noise escalation (`stepNoise`) | `proctor-noise.test.ts` | [x] |
| 3 | Candidate UI: banner, tab dialog, detector rule in PreCheck and TestRoom | `proctor-messages.test.ts`; build | [x] |
| 4 | Docs and browser verification on a throwaway stack | AC-001…013 in TESTS.md; REVIEW.md | [ ] |
