import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMotionDraft, findScenes, summarizeFrame } from "../public/reference-analysis.mjs";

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
