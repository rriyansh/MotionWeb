// This module is shared by the browser workbench and the Node renderer.
const MAX_FRAMES = 30 * 120;
const MIN_FPS = 15;
const MAX_FPS = 120;
// The exporter samples every frame whose timestamp is inside the clip.
function countScheduledFrames(durationSeconds, fps) {
    return Math.ceil(durationSeconds * fps);
}
export function stepFrameTime(currentMs, durationMs, fps, delta) {
    const last = Math.max(0, countScheduledFrames(durationMs / 1000, fps) - 1);
    const index = Math.min(last, Math.max(0, Math.round(currentMs * fps / 1000) + delta));
    return index * 1000 / fps;
}
export function scheduleFrames(durationSeconds, fps, kernel) {
    if (!Number.isFinite(durationSeconds) || durationSeconds < 1 || durationSeconds > 30 ||
        !Number.isInteger(fps) || fps < MIN_FPS || fps > MAX_FPS) {
        throw new RangeError("Frame schedule requires 1–30 seconds and an integer frame rate of 15–120 fps.");
    }
    const count = countScheduledFrames(durationSeconds, fps);
    if (kernel && count <= MAX_FRAMES) {
        try {
            const { memory, frame_times: write } = kernel.exports;
            if (memory instanceof WebAssembly.Memory && typeof write === "function") {
                const offset = write(count, fps);
                if (typeof offset === "number" && Number.isSafeInteger(offset) && offset > 0 &&
                    offset % 8 === 0 && offset + count * 8 <= memory.buffer.byteLength) {
                    // Copy so another export cannot overwrite this schedule.
                    return new Float64Array(memory.buffer, offset, count).slice();
                }
            }
        }
        catch {
            // Optional accelerator; keep the renderer usable without it.
        }
    }
    const times = new Float64Array(count);
    for (let i = 0; i < count; i++)
        times[i] = i * 1000 / fps;
    return times;
}
