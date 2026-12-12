export const AUDIO_TYPES = ['beat', 'whoosh', 'click'];
export const MAX_AUDIO_CUES = 64;
export const SAMPLE_RATE = 48000;
const length = { beat: 0.4, whoosh: 0.48, click: 0.095 };

export function validateAudioCues(value, duration) {
  if (!Array.isArray(value) || value.length > MAX_AUDIO_CUES) throw new Error('Use at most 64 audio cues.');
  return value.map((cue) => {
    if (!cue || !AUDIO_TYPES.includes(cue.type) || !Number.isFinite(cue.time) ||
        cue.time < 0 || cue.time >= duration || !Number.isFinite(cue.gain) ||
        cue.gain < 0 || cue.gain > 1) throw new Error('Invalid audio cue: use a known effect, an in-range time and volume from 0 to 100%.');
    return { type: cue.type, time: cue.time, gain: cue.gain };
  }).sort((a, b) => a.time - b.time);
}

export function synthesizeTrack(cues, duration, rate = SAMPLE_RATE) {
  if (!Number.isFinite(duration) || duration < 0.01 || duration > 30 ||
      !Number.isInteger(rate) || rate < 8000 || rate > 96000) throw new Error('Invalid audio buffer size.');
  const out = new Float32Array(Math.ceil(duration * rate));
  for (const cue of validateAudioCues(cues, duration)) {
    const start = Math.round(cue.time * rate);
    const size = Math.min(out.length - start, Math.floor(length[cue.type] * rate));
    let seed = 4317, filter = 0;
    for (let i = 0; i < size; i++) {
      const t = i / rate;
      const progress = t / length[cue.type];
      const envelope = Math.min(1, t / 0.004) * Math.min(1, (1 - progress) / 0.08);
      let sample;
      if (cue.type === 'beat') sample = Math.sin(2 * Math.PI * (51 * t + 6.2 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 11);
      else if (cue.type === 'click') sample = (Math.sin(2 * Math.PI * 920 * t) + 0.5 * Math.sin(2 * Math.PI * 1570 * t)) * Math.exp(-t * 54) / 1.5;
      else {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        filter += (0.05 + 0.55 * progress) * (noise - filter);
        sample = filter * Math.sin(Math.PI * progress) * 0.8;
      }
      out[start + i] += sample * cue.gain * envelope * 0.76;
    }
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    if (Math.abs(a) > 0.8) out[i] = Math.sign(a) * (0.8 + 0.2 * Math.tanh((Math.abs(a) - 0.8) / 0.2));
  }
  return out;
}

export function encodeWav(samples, rate = SAMPLE_RATE) {
  const data = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(data);
  const tag = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); view.setUint32(4, data.byteLength - 8, true); tag(8, 'WAVE');
  tag(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true));
  return new Uint8Array(data);
}
