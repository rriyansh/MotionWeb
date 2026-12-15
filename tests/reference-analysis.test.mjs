import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeVideo, buildMotionDraft, findScenes, summarizeFrame } from "../public/reference-analysis.mjs";

function solid(time, r, g, b) {
  const data = Uint8Array.from({ length: 16 }, (_, i) => [r, g, b, 255][i % 4]);
  return { time, ...summarizeFrame(data, 2, 2) };
}

test("frame summaries quantize color and find a centered uniform frame", () => {
  const frame = solid(0, 0, 255, 0);
  assert.deepEqual(frame.palette, ["#10f010"]);
  assert.equal(frame.x, 0.5);
  assert.equal(frame.y, 0.5);
  assert.throws(() => summarizeFrame(Uint8Array.from([0, 0, 0]), 1, 1), /shape/);
});

test("scene detection preserves an unchanging timeline", () => {
  const result = findScenes([solid(0, 10, 10, 10), solid(1, 10, 10, 10)], 2);
  assert.equal(result.length, 1);
  assert.deepEqual([result[0].start, result[0].end, result[0].motion], [0, 2, 0]);
});

test("scene cuts form a contiguous timeline instead of duplicating sampled timestamps", () => {
  const result = findScenes([
    solid(0.1, 0, 0, 0), solid(0.8, 0, 0, 0), solid(1.2, 255, 255, 255), solid(1.8, 255, 255, 255)
  ], 2);
  assert.deepEqual(result.map(({ start, end }) => [start, end]), [[0, 1], [1, 2]]);
});

test("generated motion draft includes editable HTML/CSS without the original video", () => {
  const result = buildMotionDraft({
    durationUsed: 2, width: 120, height: 300,
    scenes: findScenes([solid(0.0, 0, 0, 0), solid(0.66, 255, 255, 255)], 2)
  });
  assert.equal(result.aspectRatio, "9:16");
  assert.equal(result.duration, 2);
  assert.match(result.html, /Scene 2/);
  assert.match(result.css, /@keyframes ref-motion-2/);
  assert.doesNotMatch(result.html + result.css, /data:|blob:|<video|<script/u);
});

test("reference sampling reuses a decoded frame already at the target timestamp", { timeout: 1000 }, async (t) => {
  const video = new EventTarget();
  video.duration = 1;
  video.videoWidth = 128;
  video.videoHeight = 72;
  video.HAVE_CURRENT_DATA = 2;
  video.readyState = 2;
  let position = 0.25 / 6;
  let seeks = 0;
  Object.defineProperties(video, {
    src: { set() { video.dispatchEvent(new Event("loadedmetadata")); } },
    currentTime: {
      get() { return position; },
      set(value) {
        if (position === value) throw new Error("Redundant seek on an already presented frame");
        position = value;
        seeks++;
        video.dispatchEvent(new Event("seeked"));
      },
    },
  });
  video.removeAttribute = () => {};
  video.load = () => {};
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else delete globalThis.document;
  });
  const canvas = {
    getContext: () => ({
      drawImage() {},
      getImageData: () => ({ data: new Uint8ClampedArray(64 * 36 * 4) }),
    }),
  };
  globalThis.document = { createElement: (name) => name === "video" ? video : canvas };
  const file = new File(["fixture"], "reference.mp4");
  const result = await analyzeVideo(file);
  assert.equal(result.sampleCount, 6);
  assert.equal(seeks, 5);
});
