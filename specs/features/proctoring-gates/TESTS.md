# TESTS — Proctoring gates

## Acceptance Criteria Coverage
Browser walk: 2026-12-04, Playwright (headless Chromium) against the current working tree (`next start` on port 3199) and a throwaway Postgres in compose project `iqpgverify` (fresh seed). The live `iq-platform` stack was stopped, not touched. Camera, microphone and face detection were faked with an init script: `getUserMedia` returns a canvas video track (noisy grey, or black for "dark") plus an oscillator audio track; `AnalyserNode.getFloatTimeDomainData` is filled with a set level (0.3 = loud, 0 = quiet; threshold at sensitivity 3 is 0.07); a fake native `FaceDetector` returns a set face count; brightness-only mode = `/mediapipe` and `/models` requests aborted and no `FaceDetector`. Tab switches = `document.hidden` overridden and `visibilitychange` dispatched; window blur = `blur` dispatched with the page visible.

| AC | Test(s) | Level | Result |
|---|---|---|---|
| AC-001 | proctor-noise.test.ts (40 loud ticks → one NOISE_SUSTAINED); browser: 10.6 s loud | unit + e2e | pass. Banner "We're picking up sound…" at 2.9 s, "Sustained talking…" at 9.9 s. DB: one NOISE + one NOISE_SUSTAINED; violations 0→1, integrity 98→91 (−7) |
| AC-002 | proctor-noise.test.ts (20 loud, 8 quiet, 20 loud → none); browser: 5 s loud, 2 s quiet, 5 s loud | unit + e2e | pass. NOISE banner twice, never NOISE_SUSTAINED; DB: one NOISE row (second de-bounced), no NOISE_SUSTAINED |
| AC-003 | auto-end at `maxViolations` is the existing rule; NOISE_SUSTAINED counts (MEDIUM) per `EVENT_RULES` test; API run 2026-12-04 | unit + integration | pass. Candidate session on port 3199, "National Reasoning Aptitude Test — Winter 2026" (maxViolations 12): 12 NOISE_SUSTAINED posts 10.5 s apart (the server de-bounces repeats within 10 s). Violations 1→11, the 12th returned `terminated: true`; DB status TERMINATED, reason "Exceeded 12 proctoring violations", integrity 40; a later event got 409 "This attempt has ended." |
| AC-004 | proctor-messages.test.ts (copy pinned to BR-003); browser | unit + e2e | pass for NO_FACE (4.8→8.8 s), MULTIPLE_FACES (13.8→17.8 s), CAMERA_BLOCKED (24.3→28.3 s), CAMERA_LOST and MIC_LOST (4.0 s each), NOISE, NOISE_SUSTAINED, FACE_DETECTION_UNAVAILABLE (~3.9 s). LOOK_AWAY: pass 2026-12-23 on localhost:3100 with a fake native detector and the face box at the frame edge: banner at 1.6 s, gone at 5.7 s, one MEDIUM event on the attempt page (MediaPipe path not exercised). DB rows for this run not read (Docker went down) |
| AC-005 | browser, brightness-only mode, webcam-required assessment | e2e | pass. Face row "Face detection luminance — Face detection isn't available in this browser. Reload the page or use the latest Chrome or Edge."; Continue disabled. Control with the fake native detector: "✓ 1 face", Continue enabled |
| AC-006 | browser, 2026-12-04: "Quick Cognitive Screener" set to webcam off, identity check off, mic off (throwaway DB) | e2e | pass. Headless Chromium with no camera and no `FaceDetector`: system check lists only browser, secure connection, display and network (all ✓ Ready), no Camera or Face detection row; Continue enabled |
| AC-007 | browser: pre-check passed with native detector, detector removed before Start | e2e | pass. Banner "Face detection stopped working…" for ~3.9 s; DB: one FACE_DETECTION_UNAVAILABLE (HIGH, snapshot 4,863 chars) on start. A page reload recorded another one before the F-1 fix; after it (2026-12-04, real DB, port 3196): first FACE_DETECTION_UNAVAILABLE counted (violations 1, integrity 90), a repeat on the same page and a repeat after resume returned `ignored: true`, 1 row stored; MULTIPLE_FACES still counted twice |
| AC-008 | browser, 2026-12-04: console attempt page as Super Admin | e2e | pass. Attempt with the AC-007 run: "HIGH · Face detection unavailable during the test" (×2) and "MEDIUM · Switched tab or minimised window" with Confirm/Dismiss, and `face_detection_unavailable` snapshots under Webcam snapshots. AC-003 attempt: 12 × "MEDIUM · Sustained speech or noise for 10+ seconds", 26 snapshot images on the page |
| AC-009 | `npm test` | unit | pass (213/213 after the F-1 fix, incl. tests/regression/face-detection-once.test.ts) |
| AC-010 | browser | e2e | pass. Switch 1 → "Warning 1 of 2"; switch 2 (after reload) → "Warning 2 of 2"; test continued. A switch within 10 s is de-bounced: no row, no dialog |
| AC-011 | browser | e2e | pass. 3rd switch → "Your test was ended"; DB status TERMINATED, reason "Left the test tab 3 times" |
| AC-012 | browser: switch 1, reload, switch | e2e | pass. "Warning 2 of 2" after the reload |
| AC-013 | browser: two `blur` events with the page visible | e2e | pass. Two WINDOW_BLUR rows; the next switch still showed "Warning 2 of 2" (count 2, not 4) |

Reviewer case (tab dialog while the full-screen prompt is up): headless Chromium left the test room in the "Full-screen required" overlay. The tab dialog rendered after it in the DOM, on top, with focus on "I understand" (`elementFromPoint` at the button = the button). Dismissing it left the full-screen prompt in place. Works; the two overlays stack.

## Verification Runs
Run in iq-platform on 2026-12-04, working tree as staged after Task 3.

- `npm test` → `tests 204, pass 204, fail 0` (exit 0)
- `npm run typecheck` (`tsc --noEmit`) → no output, exit 0
- `npm run lint` → "✔ No ESLint warnings or errors", exit 0
- `npm run build` → compiled, all routes listed (`/me/attempt/[id]` 10.3 kB), exit 0
- `docker compose -p iqpgverify up --build -d` → image export failed: "failed to commit snapshot … input/output error" (host disk at 1.1 GB free). Fallback: `docker compose -p iqpgverify -f docker-compose.yml -f <override exposing 127.0.0.1:55433> up -d db`, schema + seed from the host, app via `next start -p 3199`.
