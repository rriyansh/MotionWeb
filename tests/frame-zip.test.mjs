import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { openFrameZip } from "../lib/frame-zip.mjs";

test("writes a readable ZIP32 frame directory with matching local entries", async () => {
  const temp = await mkdtemp(join(tmpdir(), "motionweb-frame-zip-"));
  try {
    const archive = join(temp, "frames.zip");
    const zip = await openFrameZip(archive);
    const frames = [Buffer.from("123456789"), Buffer.from("abc")];
    try {
      for (const [index, frame] of frames.entries()) await zip.frame(index, frame);
      await zip.finish();
    } finally {
      await zip.close();
    }
    const file = await readFile(archive);
    const end = file.length - 22;
    assert.equal(file.readUInt32LE(end), 0x06054b50);
    assert.equal(file.readUInt16LE(end + 10), frames.length);
    let offset = file.readUInt32LE(end + 16);
    assert.equal(offset + file.readUInt32LE(end + 12), end);
    for (const [index, frame] of frames.entries()) {
      assert.equal(file.readUInt32LE(offset), 0x02014b50);
      assert.equal(file.readUInt16LE(offset + 10), 0); // stored, not compressed
      const checksum = [0xcbf43926, 0x352441c2][index];
      assert.equal(file.readUInt32LE(offset + 16), checksum);
      const local = file.readUInt32LE(offset + 42);
      assert.equal(file.readUInt32LE(local), 0x04034b50);
      assert.equal(file.readUInt32LE(local + 14), checksum);
      assert.equal(file.readUInt32LE(local + 18), frame.length);
      const name = `frame-${String(index).padStart(6, "0")}.png`;
      const length = file.readUInt16LE(offset + 28);
      assert.equal(file.toString("ascii", offset + 46, offset + 46 + length), name);
      assert.equal(file.toString("ascii", local + 30, local + 30 + length), name);
      assert.deepEqual(file.subarray(local + 30 + length, local + 30 + length + frame.length), frame);
      offset += 46 + length;
    }
    assert.equal(offset, end);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test("reserves space for the directory before writing a frame", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "motionweb-frame-limit-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const archive = join(temp, "small.zip");
  // One 2-byte frame exactly fits: two 16-byte names, headers (30 + 46), and a 22-byte footer.
  const zip = await openFrameZip(archive, { byteLimit: 132 });
  try {
    await zip.frame(0, Buffer.from("AB"));
    const length = (await stat(archive)).size;
    await assert.rejects(zip.frame(1, Buffer.from("CD")), /size limit/);
    assert.equal((await stat(archive)).size, length);
    await zip.finish();
  } finally {
    await zip.close();
  }
  const bytes = await readFile(archive);
  assert.equal(bytes.length, 132);
  assert.equal(bytes.readUInt16LE(bytes.length - 12), 1);
});
