import { open } from "node:fs/promises";
import * as zlib from "node:zlib";

// Store PNGs without recompressing them. An explicit size limit keeps this ZIP32.
const LIMIT = 1024 * 1024 * 1024;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  return value;
});

function crc32(buffer) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buffer);
  let state = 0xffffffff;
  for (const byte of buffer) state = (state >>> 8) ^ crcTable[(state ^ byte) & 0xff];
  return (state ^ 0xffffffff) >>> 0;
}

export async function openFrameZip(path) {
  const file = await open(path, "wx");
  const entries = [];
  let offset = 0;

  async function append(buffer) {
    if (offset + buffer.length > LIMIT) throw new Error("PNG archive exceeds the 1 GiB export limit.");
    let cursor = 0;
    while (cursor < buffer.length) {
      const { bytesWritten } = await file.write(buffer, cursor, buffer.length - cursor);
      if (!bytesWritten) throw new Error("Writing the PNG archive made no progress.");
      cursor += bytesWritten;
    }
    offset += buffer.length;
  }

  return {
    async frame(index, png) {
      const name = Buffer.from(`frame-${String(index).padStart(6, "0")}.png`);
      const checksum = crc32(png);
      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(33, 12); // January 1, 1980, ZIP/DOS format.
      header.writeUInt32LE(checksum, 14);
      header.writeUInt32LE(png.length, 18);
      header.writeUInt32LE(png.length, 22);
      header.writeUInt16LE(name.length, 26);
      entries.push({ name, checksum, size: png.length, offset });
      await append(header);
      await append(name);
      await append(png);
    },
    async finish() {
      const directory = offset;
      for (const entry of entries) {
        const header = Buffer.alloc(46);
        header.writeUInt32LE(0x02014b50, 0);
        header.writeUInt16LE(20, 4);
        header.writeUInt16LE(20, 6);
        header.writeUInt16LE(33, 14);
        header.writeUInt32LE(entry.checksum, 16);
        header.writeUInt32LE(entry.size, 20);
        header.writeUInt32LE(entry.size, 24);
        header.writeUInt16LE(entry.name.length, 28);
        header.writeUInt32LE(entry.offset, 42);
        await append(header);
        await append(entry.name);
      }
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(entries.length, 8);
      end.writeUInt16LE(entries.length, 10);
      end.writeUInt32LE(offset - directory, 12);
      end.writeUInt32LE(directory, 16);
      await append(end);
    },
    close: () => file.close(),
  };
}
