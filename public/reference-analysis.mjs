const FILE_LIMIT = 100 * 1024 * 1024;
const MAX_DURATION = 180;
const WIDTH = 64;
const HEIGHT = 36;
const SAMPLE_LIMIT = 48;

function mediaEvent(target, name, signal, run = () => {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const finish = (error) => {
      clearTimeout(timer);
      target.removeEventListener(name, onSuccess);
      target.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve();
    };
    const onSuccess = () => finish();
    const onError = () => finish(new Error("This browser cannot decode the video. Try H.264 MP4 or VP8/VP9 WebM."));
    const onAbort = () => finish(signal.reason);
    const timer = setTimeout(() => finish(new Error("Video decoding timed out. Try a shorter clip or another codec.")), 8000);
    target.addEventListener(name, onSuccess, { once: true });
    target.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    try { run(); } catch (error) { finish(error); }
  });
}

export function summarizeFrame(bytes, width, height) {
  const samples = width * height;
  if (!samples || bytes.length !== samples * 4) throw new Error("Unexpected video frame shape.");
  const histogram = new Uint32Array(512);
  const values = new Uint8Array(samples);
  let mass = 0;
  let xMass = 0;
  let yMass = 0;
  for (let i = 0; i < samples; i++) {
    const j = i * 4;
    const r = bytes[j], g = bytes[j + 1], b = bytes[j + 2];
    const luma = (r * 54 + g * 183 + b * 19) >> 8;
    values[i] = luma;
    const bucket = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    histogram[bucket]++;
    const weight = Math.max(Math.abs(r - g), Math.abs(g - b), luma / 3);
    mass += weight;
    xMass += (i % width + 0.5) * weight;
    yMass += (Math.floor(i / width) + 0.5) * weight;
  }
  const palette = Array.from(histogram, (count, index) => ({ count, index }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || a.index - b.index)
    .slice(0, 4)
    .map(({ index }) => "#" + [index >> 6, (index >> 3) & 7, index & 7]
      .map((n) => (n * 32 + 16).toString(16).padStart(2, "0")).join(""));
  return {
    histogram, values, palette,
    x: mass ? xMass / (mass * width) : 0.5,
    y: mass ? yMass / (mass * height) : 0.5,
  };
}

function compare(a, b) {
  let paletteDelta = 0;
  let lumaDelta = 0;
  for (let i = 0; i < a.histogram.length; i++) paletteDelta += Math.abs(a.histogram[i] - b.histogram[i]);
  for (let i = 0; i < a.values.length; i++) lumaDelta += Math.abs(a.values[i] - b.values[i]);
  const count = a.values.length;
  return { color: paletteDelta / (2 * count), motion: lumaDelta / (255 * count) };
}

export function findScenes(frames, duration) {
  if (!frames.length || !Number.isFinite(duration) || duration <= 0) throw new Error("No playable samples found.");
  const markers = [0];
  const transitions = [];
  for (let i = 1; i < frames.length; i++) {
    const change = compare(frames[i - 1], frames[i]);
    transitions[i] = change;
    const split = (frames[i - 1].time + frames[i].time) * 0.5;
    if ((change.color >= 0.48 && change.motion >= 0.10 || change.motion >= 0.29) &&
        split >= 0.30 && split - frames[markers.at(-1)].time >= 0.3 && duration - split >= 0.25 &&
        markers.length < 12) {
      markers.push(i);
    }
  }
  const scenes = markers.map((from, index) => {
    const to = (markers[index + 1] ?? frames.length) - 1;
    const start = index === 0 ? 0 : (frames[from - 1].time + frames[from].time) * 0.5;
    const end = index === markers.length - 1 ? duration : (frames[to].time + frames[to + 1].time) * 0.5;
    const first = frames[from], last = frames[to];
    const motion = transitions.slice(from + 1, to + 1).reduce((sum, v) => sum + v.motion, 0) / Math.max(1, to - from);
    return {
      start, end, palette: frames[Math.floor((from + to) / 2)].palette,
      x: first.x, y: first.y, dx: last.x - first.x, dy: last.y - first.y, motion,
    };
  });
  return scenes;
}

export async function analyzeVideo(file, { signal, progress = () => {} } = {}) {
  if (!file || !/\.(?:mp4|webm|mov)$/i.test(file.name) || !file.size || file.size > FILE_LIMIT) {
    throw new Error("Choose a non-empty MP4, WebM, or MOV file up to 100 MiB.");
  }
  signal?.throwIfAborted();
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.playsInline = true;
  try {
    await mediaEvent(video, "loadedmetadata", signal, () => { video.src = url; });
    const { duration, videoWidth: width, videoHeight: height } = video;
    if (!Number.isFinite(duration) || duration < 0.1 || duration > MAX_DURATION || !width || !height) {
      throw new Error("Select a decodable video between 0.1 and 180 seconds.");
    }
    if (width > 8192 || height > 8192 || width * height > 3840 * 2160 * 2) {
      throw new Error("Video resolution exceeds the local analyzer's decoding limit.");
    }
    const durationUsed = Math.min(30, duration);
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("2D canvas is unavailable.");
    const count = Math.min(SAMPLE_LIMIT, Math.max(4, Math.ceil(durationUsed * 6)));
    const frames = [];
    for (let i = 0; i < count; i++) {
      signal?.throwIfAborted();
      const time = durationUsed * (i + 0.25) / count;
      // Reuse a decoded frame at the requested timestamp instead of forcing another seek.
      const hasFrame = !video.seeking && video.currentTime === time && video.readyState >= video.HAVE_CURRENT_DATA;
      if (!hasFrame) await mediaEvent(video, "seeked", signal, () => { video.currentTime = time; });
      if (video.readyState < video.HAVE_CURRENT_DATA) await mediaEvent(video, "loadeddata", signal);
      context.drawImage(video, 0, 0, WIDTH, HEIGHT);
      frames.push({ time, ...summarizeFrame(context.getImageData(0, 0, WIDTH, HEIGHT).data, WIDTH, HEIGHT) });
      progress((i + 1) / count);
    }
    return { duration, durationUsed, width, height, sampleCount: count, scenes: findScenes(frames, durationUsed) };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

const COLOR = /^#[\da-f]{6}$/i;
const clamp = (n, low, high) => Math.max(low, Math.min(high, Number.isFinite(n) ? n : 0));

export function buildMotionDraft(result) {
  const duration = clamp(Math.round(result.durationUsed * 10) / 10, 1, 30);
  const total = result.durationUsed;
  const colors = (scene) => scene.palette.filter((c) => COLOR.test(c));
  const percent = (n) => clamp(n * 100, 0, 100).toFixed(1) + "%";
  const offset = (n) => clamp(n * 28, -15, 15).toFixed(1) + "vmin";
  const key = (n) => clamp(n / total * 100, 0, 100).toFixed(5) + "%";
  const css = [`.ref-composition{position:absolute;inset:0;font:700 5vmin system-ui,sans-serif}
.ref-scene{position:absolute;inset:0;display:grid;align-content:end;padding:7vmin;overflow:hidden;opacity:0}
.ref-scene h1{position:relative;color:#fff;text-shadow:0 2px 12px #000;margin:0}
.ref-shape{position:absolute;width:42vmin;height:42vmin;border-radius:20%;mix-blend-mode:screen;opacity:.8}
.ref-swatches{position:relative;display:flex;gap:1vmin;padding-top:2vmin}
.ref-swatches i{width:4vmin;height:1.1vmin;border-radius:1vmin;border:1px solid #ffffff55}`];
  const html = ['<main class="ref-composition">'];
  for (const [i, scene] of result.scenes.entries()) {
    const n = i + 1;
    const palette = colors(scene);
    const start = scene.start;
    const end = scene.end;
    const fade = Math.min(0.14, (end - start) / 4);
    const show = i === 0 ? "0%" : `0%,${key(start)}`;
    const opaqueFrom = i === 0 ? "0.00001%" : key(start + fade);
    const opaqueTo = i === result.scenes.length - 1 ? "100%" : key(end - fade);
    const stop = i === result.scenes.length - 1 ? "" : `${key(end)},100%{opacity:0}`;
    css.push(`.ref-scene-${n}{background:linear-gradient(135deg,${palette[0] || "#101010"},${palette[1] || "#202020"});animation:ref-scene-${n} ${duration}s linear both infinite}
@keyframes ref-scene-${n}{${show}{opacity:${i === 0 ? 1 : 0}} ${opaqueFrom},${opaqueTo}{opacity:1} ${stop}}
.ref-scene-${n} .ref-shape{top:${percent(scene.y * 0.55)};left:${percent(scene.x * 0.55)};background:${palette[2] || palette[1] || "#d0d0d0"};animation:ref-motion-${n} ${duration}s linear both infinite}
@keyframes ref-motion-${n}{${key(start)}{transform:translate(0,0)} ${key(end)}{transform:translate(${offset(scene.dx)},${offset(scene.dy)})}}`);
    html.push(`  <section class="ref-scene ref-scene-${n}" data-mw-scene="${n}" data-mw-start="${start.toFixed(4)}" data-mw-end="${end.toFixed(4)}">`,
      '    <div class="ref-shape" aria-hidden="true"></div>',
      `    <h1>Scene ${n}</h1>`,
      `    <div class="ref-swatches" aria-hidden="true">${palette.map((c) => `<i style="background:${c}"></i>`).join("")}</div>`,
      '  </section>');
  }
  html.push('</main>');
  const ratio = result.width / result.height;
  return { html: html.join("\n"), css: css.join("\n\n"), duration, aspectRatio: ratio > 1.13 ? "16:9" : ratio < 0.88 ? "9:16" : "1:1" };
}
