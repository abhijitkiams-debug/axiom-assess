# BUG REPORT: face photo is not taken properly

Status: Done (2026-12-05)
<!-- "Status: Approved" only after the human approves the fix scope. -->

## 1. Summary
On the pre-check Photo step, "Take photo" does not capture what the candidate sees. Reported by the owner (2026-12-05).

## 2. Steps to Reproduce
1. Start a proctored test that asks for an identity photo.
2. Pass Setup, go to Photo, move a little, press "Take photo".

## 3. Expected vs Actual
- Expected: the photo is the live frame shown in the preview, undistorted, with the face in frame.
- Actual: the photo can be an old frame from the Setup step, it is squashed when the camera is not 4:3, it is small (240×180), and nothing tells the candidate where to put their face.

## 4. Environment
Production (Railway), Chrome/Edge on laptops; code in `src/components/PreCheck.tsx` and `src/lib/proctor-client.ts`.

## 5. Impact and Severity
High. The identity photo is what the hiring team uses to confirm who sat the test; a stale or distorted photo makes it useless and frustrates candidates at the first step.

## 6. Root Cause
1. **Stale frame.** `Proctor` keeps the `<video>` from the Setup step (`new Proctor(proctoring, video.current!, …)`). That element is unmounted when the step changes to Photo; browsers pause a media element removed from the page, so `snapshot()` and face detection keep reading its last frame. The Photo step's own `<video>` is only a preview the proctor never reads.
2. **Squashed.** `snapshot()` draws the whole frame into 240×180 (4:3). The camera is asked for 640×480 only as "ideal"; many laptop cameras give 16:9, so faces are stretched.
3. **No guide.** The candidate gets no target for their face; the oval appears only on Setup and only after a face is found.

## 7. Fix (owner's suggestion: a circle to fit the face in)
1. `Proctor.attach(video)`: point the proctor at the Photo step's `<video>` so the photo and the face check use the live frame.
2. `snapshot()` crops the centre 4:3 of the real frame (no stretching); the identity photo is 480×360. Proctoring snapshots during the test keep 240×180.
3. Photo step: a circle drawn over the live preview, with "Fit your face in the circle". The circle turns green when one face is inside it and big enough; "Take photo" is enabled only then. A pure helper `faceInCircle(box, width, height)` decides it.
4. The taken photo is shown mirrored like the preview, so it looks the way the candidate saw it (the stored image is not mirrored).

Not changed: the Setup step's checks, proctoring during the test, the luminance fallback.

## 8. Regression Test
- `tests/unit/face-circle.test.ts`: centred face inside, face at the edge outside, face too small outside, bad sizes rejected.
- `tests/regression/face-photo-stale.test.ts`: the Photo step hands its `<video>` to the proctor (`attach`), and `snapshot` crops instead of stretching.

## 9. Verification
- `tests/unit/face-circle.test.ts` and `tests/regression/face-photo-stale.test.ts`: failed before the fix (module missing, no `attach`, stretched `drawImage`), pass after.
- `npm test`: 251/251 pass. Typecheck, lint, build: PASS.
- Circle rule after review: face centre within 25% of the circle's diameter, face box at least 30% and at most 125% of it (loosened from 45%: BlazeFace's box is smaller than the head).
- Real face on a real camera: checked by the owner on the local copy (2026-12-05), "Works well".
