// Copies MediaPipe's WASM runtime into /public so face detection runs fully self-hosted.
import { cpSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/@mediapipe/tasks-vision/wasm";
if (existsSync(src)) {
  mkdirSync("public/mediapipe", { recursive: true });
  cpSync(src, "public/mediapipe", { recursive: true });
  console.log("[postinstall] MediaPipe wasm copied to public/mediapipe");
}
