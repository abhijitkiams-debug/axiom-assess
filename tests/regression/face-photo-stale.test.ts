import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// specs/bugs/face-photo-stale: the photo must come from the live Photo-step video, cropped not stretched.
const precheck = readFileSync("src/components/PreCheck.tsx", "utf8");
const proctor = readFileSync("src/lib/proctor-client.ts", "utf8");

test("Photo step hands its live <video> to the proctor", () => {
  const photo = precheck.slice(precheck.indexOf('current === "Photo"'));
  assert.match(photo, /proctor\.current\?\.attach\(/);
  assert.match(proctor, /\battach\(v: HTMLVideoElement\)/);
});

test("snapshot crops the frame instead of stretching it", () => {
  const snap = proctor.slice(proctor.indexOf("snapshot("));
  // 9-argument drawImage: a source rectangle (the crop) drawn into the w x h canvas
  assert.match(snap.slice(0, 900), /drawImage\(v, .+, sw, sh, 0, 0, w, h\)/);
  assert.doesNotMatch(snap.slice(0, 900), /drawImage\(this\.video, 0, 0, w, h\)/);
});

test("Take photo waits for a face inside the circle", () => {
  assert.match(precheck, /inCircle/);
});
