import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeWav, synthesizeTrack, validateAudioCues } from '../public/audio-studio.mjs';

test('procedural cues keep deterministic timing and bounded PCM samples', () => {
  const cues = [{ type: 'beat', time: 0.25, gain: 0.7 }, { type: 'whoosh', time: 0.55, gain: 0.9 }];
  const samples = synthesizeTrack(cues, 1);
  assert.equal(samples.length, 48000);
  assert(samples.slice(0, 12000).every((s) => s === 0));
  assert(samples.slice(12010, 16000).some((s) => Math.abs(s) > 0.05));
  assert.deepEqual(samples, synthesizeTrack(cues, 1));
  assert(samples.every((s) => Number.isFinite(s) && Math.abs(s) <= 1));
  const wav = Buffer.from(encodeWav(samples));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt32LE(24), 48000);
  assert.equal(wav.byteLength, 44 + 48000 * 2);
});

test('cues reject loose types, invalid effects, bounds, and unsupported track size', () => {
  const cue = { type: 'click', time: 0.5, gain: 1 };
  for (const change of [{ type: 'external' }, { time: 1 }, { time: '0.5' }, { gain: 2 }, { gain: NaN }]) {
    assert.throws(() => validateAudioCues([{ ...cue, ...change }], 1), /Invalid audio cue/);
  }
  assert.throws(() => validateAudioCues(Array(65).fill(cue), 1), /64 audio cues/);
  assert.throws(() => synthesizeTrack([], 31), /Invalid audio buffer/);
});
