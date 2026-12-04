# FEATURE SPECIFICATION

Status: Approved
<!-- Set to "Status: Approved" only after the human approves this spec.
     Code edits are blocked until then. Set "Status: Done" when shipped. -->

## 1. Feature Name
Proctoring gates: tighter face and audio checks

## 2. Problem
The webcam and microphone checks have three gaps that weaken the integrity of a proctored attempt:
1. Background audio never ends a test. Every noise flag is Low severity (−2 integrity), so a candidate can talk or be helped for the whole test without reaching the auto-end limit.
2. Face and audio flags show the candidate no warning. Only a small header badge changes, so candidates don't notice they are being flagged and can't correct it.
3. When the on-device face detector fails to load, the system falls back to a brightness-only "basic mode". In that mode the face checks pass automatically, both in the pre-check and during the test, so the attempt is not face-monitored at all.

## 3. User Story
As HR running a proctored assessment,
I want sustained talking to count toward ending the test, candidates warned when they are flagged, and no test to start without working face detection,
So that results from proctored attempts can be trusted.

As a candidate,
I want to be told right away when I am flagged,
So that I can fix it (move into view, ask someone to leave, stop talking) before it costs me.

## 4. Scope
### In Scope
- Escalating sustained background audio to a Medium violation.
- An on-screen warning when a face, camera or audio flag is raised.
- Blocking the start of a webcam-proctored test when face detection is unavailable, and flagging it if detection fails after the start.
- A tab-switch limit: two warnings, then the test ends on the third switch.

### Out of Scope
- A microphone level check in the pre-check (not chosen).
- Changing existing thresholds or penalties for any other flag, the auto-end limit, or the per-assessment proctoring settings (apart from the tab-switch limit in FR-006).
- Counting a window losing focus (`WINDOW_BLUR`) or leaving full-screen (`FULLSCREEN_EXIT`) as a tab switch. Both stay as they are today.
- Voice or speech recognition, or a server-side review of audio. No audio is recorded or uploaded; only a level is measured.
- Re-scoring past attempts.

## 5. Functional Requirements
FR-001: **Sustained audio escalates.** Today one Low `NOISE` flag is raised after about 3 s of sound over the threshold, and that stays the same. When the sound continues without a break for about 10 s, a new Medium event `NOISE_SUSTAINED` ("Sustained speech or noise for 10+ seconds", −5) is raised. It counts toward the auto-end limit. While the sound continues, it repeats at the same interval: one more `NOISE_SUSTAINED` for every further 10 s of continuous sound.
FR-002: **Warning banner.** When the browser raises `NO_FACE`, `MULTIPLE_FACES`, `CAMERA_BLOCKED`, `CAMERA_LOST`, `MIC_LOST`, `NOISE`, `NOISE_SUSTAINED`, `LOOK_AWAY` or `FACE_DETECTION_UNAVAILABLE`, the test room shows the same amber banner used for tab switches. It is visible for 4 s, with a plain instruction per type (BR-003).
FR-003: **Pre-check blocks without face detection.** When the assessment requires the webcam and the face detector has fallen back to brightness-only mode, the face check fails. It shows "Face detection isn't available in this browser. Reload the page or use the latest Chrome or Edge." and Continue stays disabled. "Basic mode" no longer passes the face check.
FR-004: **Detection lost after the start.** If face detection is unavailable when the test room starts (for example the detector fails to load on that page), a High event `FACE_DETECTION_UNAVAILABLE` ("Face detection unavailable during the test", −10) is recorded once with a snapshot, and the banner shows. The test continues; the camera covered or dark check still runs.
FR-005: **Staff review.** The new events appear on the console attempt page with their labels, severity and snapshot, exactly like existing events. No other staff UI changes.
FR-006: **Tab-switch limit.** Each time the test tab is hidden (`TAB_HIDDEN`: another tab, another app, or a minimised window), it is counted for the attempt:
- 1st switch: a warning "Warning 1 of 2: leaving the test tab is not allowed. A third time ends your test." The candidate must click "I understand" to dismiss it, and the timer keeps running.
- 2nd switch: the same dialog with "Warning 2 of 2: one more time and your test ends."
- 3rd switch: the attempt ends immediately as Terminated with reason "Left the test tab 3 times". The candidate sees "Your test was ended", and answers saved so far are kept for review.

The count is kept on the server, so a reload doesn't reset it. This applies to every assessment, whatever its proctoring settings. The existing penalty (Medium, −5) and the general auto-end limit still apply as well.

## 6. Business Rules
BR-001: Assessments without the webcam are unaffected by FR-003 and FR-004. Assessments without the microphone are unaffected by FR-001. HR turns these on or off per assessment with the existing "Webcam monitoring" and "Microphone monitoring" toggles on the create/edit test form. No new toggle is added (user decision, 2026-12-04).
BR-002: `NOISE_SUSTAINED` uses the assessment's existing noise sensitivity threshold. The 10 s is continuous sound: a short pause (under about 1 s) does not break it, and a longer pause resets it.
BR-003: The banner text is:
- `NO_FACE`: "We can't see your face. Move back into the camera view."
- `MULTIPLE_FACES`: "More than one person is in view. Only you should be visible."
- `CAMERA_BLOCKED`: "Your camera looks covered or too dark."
- `CAMERA_LOST` or `MIC_LOST`: "Your camera or microphone stopped. This is recorded."
- `NOISE`: "We're picking up sound. Please keep quiet."
- `NOISE_SUSTAINED`: "Sustained talking or noise is recorded and counts toward ending your test."
- `LOOK_AWAY`: "Please stay centred in the camera view."
- `FACE_DETECTION_UNAVAILABLE`: "Face detection stopped working. Your session is still recorded."
BR-004: The existing 10 s server de-bounce for repeated Low and Medium events of the same type also applies to `NOISE_SUSTAINED`.
BR-005: The banner never reveals the integrity score or the number of flags left before auto-end. The header flag count stays as it is today. The one exception is the tab-switch dialog (FR-006), which states the warning number on purpose.
BR-006: Tab switches are counted from recorded `TAB_HIDDEN` events. The server's 10 s de-bounce for repeated Medium events still applies, so two switches within 10 s count as one. The server decides the warning number and the termination; the browser only shows what the server returns.

## 7. User Journey
1. A candidate opens a webcam-proctored test in a browser where face detection can't load. The pre-check shows the face detection message, and Continue stays disabled. They reload or switch to Chrome, and the face check passes once exactly one face is visible.
2. During the test, someone talks to them for 12 s. At about 3 s they see "We're picking up sound…", and at about 10 s they see "Sustained talking or noise is recorded…". One Low and one Medium flag are recorded, and the Medium one counts toward auto-end.
3. The candidate walks away. After about 6 s they see "We can't see your face…", and `NO_FACE` is recorded as today.
4. The candidate switches to another tab. On return they see "Warning 1 of 2…" and click "I understand". Later they switch again and see "Warning 2 of 2…". A third switch ends the test, and they see "Your test was ended".
5. HR opens the attempt and sees `NOISE`, `NOISE_SUSTAINED`, `NO_FACE` and three `TAB_HIDDEN` events, each with a snapshot. The end reason reads "Left the test tab 3 times".

## 8. Edge Cases
- **Several flags at once** (for example no face plus noise): the newest message replaces the banner, and each event is recorded separately.
- **Continuous loud sound** (a fan or construction): `NOISE_SUSTAINED` repeats about every 10 s and can reach auto-end. That is intended. HR can lower the noise sensitivity on the assessment.
- **Offline while flagged:** the banner still shows locally. The event post fails silently, as other events do today, and the heartbeat recovers.
- **Detector loaded in the pre-check but fails in the test room:** FR-004 records it once. It does not re-flag every check.
- **Old browser with only the built-in `FaceDetector`:** that counts as available face detection. Only brightness-only mode is blocked.
- **Test already ended:** no banner and no event, as today.
- **Reload or a second device after a tab switch:** the count comes from the server, so it carries over (a resumed session shows the right warning number on its next switch).
- **Tab switch while offline:** the switch can't be counted until the event reaches the server. It is posted when the connection returns, and the warning or termination follows then.
- **Accidental switch** (for example an OS notification stealing focus): only a hidden page counts. A window losing focus does not, so a notification alone never uses up a warning.
- **Unauthorized or forged event posts:** the existing event route only accepts types listed in `EVENT_RULES`. The new types are added to it, and nothing else changes.

## 9. Data Requirements
No schema change. `ProctorEvent.type` is a string. Add `NOISE_SUSTAINED` (Medium, −5) and `FACE_DETECTION_UNAVAILABLE` (High, −10) to `EVENT_RULES`. Existing attempts and events are untouched. The tab-switch count is the number of recorded `TAB_HIDDEN` events for the attempt, so no new column is needed.

## 10. API Requirements
No new endpoints. `POST /api/attempts/[id]/event` accepts the two new types through `EVENT_RULES`. For a recorded `TAB_HIDDEN`, the response adds `tabSwitches: number` (1 or 2), and the third switch returns the existing `terminated: true`. Other responses are unchanged.

## 11. Acceptance Criteria
AC-001: In the test room, about 10 s of continuous sound over the threshold records one `NOISE` and one `NOISE_SUSTAINED`. The attempt's violation count goes up by 1 and integrity drops by 7 (2 + 5).
AC-002: Sound under about 10 s (for example 5 s, a pause, then 5 s) records `NOISE` only, never `NOISE_SUSTAINED`.
AC-003: Enough `NOISE_SUSTAINED` flags (together with other Medium and High flags) to reach the assessment's auto-end limit end the attempt as Terminated.
AC-004: Each type listed in FR-002 shows its BR-003 banner for about 4 s.
AC-005: With the webcam required and face detection forced to brightness-only mode, the pre-check shows the FR-003 message and Continue stays disabled.
AC-006: With the webcam not required, the pre-check is unchanged.
AC-007: If face detection is unavailable when the test room starts, exactly one `FACE_DETECTION_UNAVAILABLE` event with a snapshot is recorded and the banner shows.
AC-008: The new events appear on the console attempt page with label, severity and snapshot.
AC-009: The existing proctoring unit tests pass unchanged, and phase 1 and phase 2 tests stay green.
AC-010: The 1st and 2nd tab switches (more than 10 s apart) show the "Warning 1 of 2" and "Warning 2 of 2" dialogs, and the test continues.
AC-011: The 3rd tab switch ends the attempt as Terminated with reason "Left the test tab 3 times", and the candidate sees "Your test was ended".
AC-012: After the 1st switch, reloading the test and switching again shows "Warning 2 of 2", not 1.
AC-013: A window losing focus without the page being hidden (`WINDOW_BLUR`) does not count as a tab switch.

## 12. Non-Functional Requirements
- **Performance:** no extra timers. Escalation reuses the existing 250 ms audio loop.
- **Privacy:** no audio is recorded or sent. Snapshots work as today.
- **Accessibility:** the banner uses `role="alert"` so screen readers announce it, with sufficient contrast. The existing amber banner style is reused.
- **Reliability:** a failure to post an event never blocks the test.

## 13. Dependencies
- Phase 1 proctoring:
  - `src/lib/proctor-client.ts`;
  - `src/lib/engine/config.ts` (`EVENT_RULES`);
  - `src/lib/engine/attempt.ts` (`logEvent`);
  - `src/components/PreCheck.tsx`;
  - `src/components/TestRoom.tsx`.
- No new dependencies.

## 14. Open Questions
- None. Decided by the user on 2026-12-04: audio escalates rather than always counting; the start is blocked without face detection; the warning banner is in; the pre-check microphone check is out; the existing Webcam and Microphone toggles are enough; noise escalation repeats at the same interval as the escalation time; tab switches get two warnings and the third ends the test.

## 15. Definition of Done
Every acceptance criterion must be verified.
- The audio escalation, the detector rule and the tab-switch count are unit-tested with fake inputs.
- The banner and pre-check behaviour are checked in the browser on a throwaway Docker stack, never the live `iq-platform` volume.
