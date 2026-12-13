import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTimelineKernel } from "../lib/timeline-kernel.mjs";
import { scheduleFrames, stepFrameTime } from "../public/timeline.mjs";

test("preview stepping clamps to the first and last frames", () => {
  assert.equal(stepFrameTime(0, 1000, 30, -1), 0);
  assert.equal(stepFrameTime(1000, 1000, 30, 1), 29 * 1000 / 30);
  assert.equal(stepFrameTime(500, 1000, 30, 1), 16 * 1000 / 30);
});

test("preview can reach the final exported frame of a fractional clip", () => {
  for (const [duration, fps] of [[1.01, 30], [1.005, 60], [12.005, 24]]) {
    const schedule = scheduleFrames(duration, fps);
    const final = schedule.at(-1);
    assert.equal(stepFrameTime(schedule.at(-2), duration * 1000, fps, 1), final);
    assert.equal(stepFrameTime(final, duration * 1000, fps, 1), final);
  }
});

test("Rust and TypeScript use the same deterministic millisecond timestamps", async () => {
  const kernel = await loadTimelineKernel();
  assert.ok(kernel instanceof WebAssembly.Instance);
  assert.notEqual(kernel.exports.frame_times(3600, 120), 0);
  assert.equal(kernel.exports.frame_times(3601, 120), 0);
  assert.equal(kernel.exports.frame_times(1, 0), 0);
  for (const fps of [15, 24, 30, 59, 60, 120]) {
    for (const duration of [1, 1.431, 12.05, 30]) {
      assert.deepEqual(scheduleFrames(duration, fps, kernel), scheduleFrames(duration, fps));
    }
  }
});

test("schedules are isolated from subsequent requests", async () => {
  const kernel = await loadTimelineKernel();
  const first = scheduleFrames(2, 30, kernel);
  scheduleFrames(3, 60, kernel);
  assert.deepEqual(first, scheduleFrames(2, 30));
});

test("invalid options are rejected and a WASM module without the kernel export falls back", async () => {
  for (const [duration, fps] of [[NaN, 30], [31, 30], [1, 0], [1, 120.5]]) {
    assert.throws(() => scheduleFrames(duration, fps), RangeError);
  }
  const { instance } = await WebAssembly.instantiate(Uint8Array.of(0,97,115,109,1,0,0,0));
  assert.deepEqual(scheduleFrames(1, 30, instance), scheduleFrames(1, 30));
});
