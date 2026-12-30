// In-memory ZIP32 writer shared by the example downloads and test fixtures.
const { crc32, deflateRawSync } = require("node:zlib");

module.exports = function zip(entries, comment = "") {
  const bodies = [],
    directory = [];
  let offset = 0;
  for (const [path, text = "", opts = {}] of entries) {
    const name = Buffer.from(path),
      raw = Buffer.from(text);
    const method = opts.method ?? 8,
      compressed = method === 8 ? deflateRawSync(raw) : raw;
    const flags = opts.flags ?? 0x800 | (opts.descriptor ? 8 : 0);
    const crc = opts.crc ?? crc32(raw);
    const local = Buffer.alloc(30),
      central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(33, 12); // Stable DOS date, 1980-01-01.
    local.writeUInt16LE(name.length, 26);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(0x314, 4);
    local.copy(central, 6, 4, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(opts.size ?? raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(opts.mode ?? 0x81a4, 40);
    central.writeUInt32LE(offset, 42);
    const suffix = Buffer.alloc(opts.descriptor ? 16 : 0);
    if (opts.descriptor) {
      suffix.writeUInt32LE(0x08074b50);
      central.copy(suffix, 4, 16, 28);
    } else central.copy(local, 14, 16, 28);
    bodies.push(local, name, compressed, suffix);
    offset += local.length + name.length + compressed.length + suffix.length;
    directory.push(central, name);
  }
  const index = Buffer.concat(directory),
    end = Buffer.alloc(22),
    tail = Buffer.from(comment);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(tail.length, 20);
  return Buffer.concat([...bodies, index, end, tail]);
};
