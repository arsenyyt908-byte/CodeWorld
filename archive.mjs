// Read-only ZIP32 project adapter. The central directory is the only global
// read. A page opens just the selected entries, with no filesystem writes.
// Format reference: https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT
import { projectPath, byPath, MAX_FILES } from "./scope.mjs";
import { localPage, localSource, MAX_SOURCE_BYTES } from "./data.mjs";
import { scanImpact } from "./impact.mjs";

const MiB = 1024 * 1024;
const MAX_DIRECTORY = 16 * MiB,
  MAX_PROJECT = 192 * MiB;
const corrupt = "Invalid or damaged ZIP. Try a fresh copy of the project.";
const unsupported =
  "Choose one standard ZIP without a password. ZIP64 and split archives are unsupported.";
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const crcTable = Uint32Array.from({ length: 256 }, (_, v) => {
  for (let i = 0; i < 8; i++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});

function crc(bytes) {
  let result = 0xffffffff;
  for (const b of bytes) result = (result >>> 8) ^ crcTable[(result ^ b) & 255];
  return (result ^ 0xffffffff) >>> 0;
}

function view(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    u16: (i) => data.getUint16(i, true),
    u32: (i) => data.getUint32(i, true),
  };
}

async function readPart(blob, start, size, signal) {
  signal.throwIfAborted();
  if (start < 0 || size < 0 || start + size > blob.size) throw Error(corrupt);
  const bytes = new Uint8Array(
    await blob.slice(start, start + size).arrayBuffer(),
  );
  signal.throwIfAborted();
  if (bytes.length !== size) throw Error(corrupt);
  return bytes;
}

async function directory(blob, signal) {
  const length = Math.min(blob.size, 65535 + 22);
  const tail = await readPart(blob, blob.size - length, length, signal);
  const { u16, u32 } = view(tail);
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(i) !== 0x06054b50 || i + 22 + u16(i + 20) !== tail.length) continue;
    const total = u16(i + 10),
      bytes = u32(i + 12),
      offset = u32(i + 16);
    if (
      u16(i + 4) ||
      u16(i + 6) ||
      u16(i + 8) !== total ||
      total === 0xffff ||
      bytes === 0xffffffff ||
      offset === 0xffffffff
    )
      throw Error(unsupported);
    if (bytes > MAX_DIRECTORY)
      throw Error("ZIP index is too large. Choose a smaller archive.");
    if (offset + bytes !== blob.size - tail.length + i || bytes < total * 46)
      throw Error(corrupt);
    return {
      total,
      offset,
      bytes: await readPart(blob, offset, bytes, signal),
    };
  }
  throw Error(corrupt);
}

// Deliver small input chunks and enforce the decoded size as we go. Never
// reserve or collect unbounded output based on an archive's claimed sizes.
async function inflate(input, size, signal) {
  let decoder;
  try {
    decoder = new DecompressionStream("deflate-raw");
  } catch {
    throw Error("Update your browser for ZIP compression or use Open folder.");
  }
  let cursor = 0;
  const stream = new ReadableStream({
    pull(controller) {
      signal.throwIfAborted();
      if (cursor >= input.length) return controller.close();
      controller.enqueue(input.subarray(cursor, cursor + 2048));
      cursor += 2048;
    },
  });
  const reader = stream.pipeThrough(decoder, { signal }).getReader();
  const result = new Uint8Array(size);
  let written = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      if (written + value.length > size) throw Error(corrupt);
      result.set(value, written);
      written += value.length;
    }
  } catch {
    await reader.cancel().catch(() => {});
    signal.throwIfAborted();
    throw Error(corrupt);
  } finally {
    reader.releaseLock();
  }
  if (written !== size) throw Error(corrupt);
  return result;
}

async function content(archive, item, signal) {
  const { offset, size, packed, method, name, sum, flags, limit } = item;
  const { u16, u32 } = view(await readPart(archive, offset, 30, signal));
  const nameLength = u16(26);
  const start = offset + 30 + nameLength + u16(28);
  if (
    u32(0) !== 0x04034b50 ||
    u16(6) !== flags ||
    u16(8) !== method ||
    nameLength !== name.length ||
    start + packed > limit ||
    (!(flags & 8) &&
      (u32(14) !== sum || u32(18) !== packed || u32(22) !== size))
  )
    throw Error(corrupt);
  const body = await readPart(
    archive,
    offset + 30,
    start + packed - offset - 30,
    signal,
  );
  if (!name.every((b, i) => b === body[i])) throw Error(corrupt);
  const input = body.subarray(start - offset - 30);
  const result = method === 0 ? input : await inflate(input, size, signal);
  if (result.length !== size || crc(result) !== sum) throw Error(corrupt);
  return result;
}

export async function archiveIndex(
  archive,
  signal,
  progress = () => {},
  { trimRoot = true, allowEmpty = false } = {},
) {
  if (archive.size > 128 * MiB)
    throw Error(
      "ZIP limit is 128 MiB. Open a folder or choose a smaller archive.",
    );
  const { total, bytes, offset: limit } = await directory(archive, signal);
  const { u16, u32 } = view(bytes);
  const out = [],
    seen = new Set(),
    excluded = new Set();
  let i = 0,
    skipped = 0,
    common,
    chars = 0,
    expanded = 0;
  for (let n = 0; n < total; n++) {
    signal.throwIfAborted();
    if (n && n % 1024 === 0) {
      progress(n, total);
      await new Promise((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
    }
    if (i + 46 > bytes.length || u32(i) !== 0x02014b50) throw Error(corrupt);
    const flags = u16(i + 8),
      method = u16(i + 10),
      sum = u32(i + 16);
    const packed = u32(i + 20),
      size = u32(i + 24),
      len = u16(i + 28);
    const end = i + 46 + len + u16(i + 30) + u16(i + 32);
    const mode = u16(i + 40) & 0xf000,
      offset = u32(i + 42);
    if (
      flags & 0x2041 ||
      u16(i + 34) ||
      [size, packed, offset].includes(0xffffffff)
    )
      throw Error(unsupported);
    if (
      !len ||
      len > 4096 ||
      end > bytes.length ||
      offset + 30 + len + packed > limit
    )
      throw Error(corrupt);
    const name = bytes.subarray(i + 46, i + 46 + len);
    const isDirectory = !!(u32(i + 38) & 16) || mode === 0x4000;
    i = end;
    let path;
    try {
      path = utf8.decode(name);
    } catch {
      throw Error(
        "Unsupported ZIP filenames. Save the archive with UTF-8 names.",
      );
    }
    if (path.endsWith("/") || isDirectory) continue;
    if (!projectPath(path) || /(^|\/)[A-Za-z]:/.test(path)) {
      skipped++;
      continue;
    }
    if (seen.has(path))
      throw Error("The ZIP has duplicate paths. Create a new archive.");
    seen.add(path);
    if (
      path.startsWith("__MACOSX/") ||
      /(^|\/)(\.DS_Store|\._[^/]+)$/.test(path)
    )
      continue;
    if ((chars += path.length) > 8000000)
      throw Error("ZIP filenames exceed the index limit.");
    const top = path.includes("/") ? path.split("/", 1)[0] : "";
    common = common === undefined ? top : common === top ? top : "";
    if (!localSource(path)) continue;
    if ((mode && mode !== 0x8000) || size >= MAX_SOURCE_BYTES) {
      excluded.add(path);
      skipped++;
      continue;
    }
    if (method !== 0 && method !== 8)
      throw Error(
        "Use Store or Deflate compression, or open the folder instead.",
      );
    if (packed > MiB || (method === 0 && size !== packed)) throw Error(corrupt);
    if ((expanded += size) > MAX_PROJECT)
      throw Error(
        "This ZIP contains over 192 MiB of source files. Open a smaller archive.",
      );
    const item = { offset, size, packed, method, name, sum, flags, limit };
    const read = (signal) => content(archive, item, signal);
    out.push({
      path,
      file: {
        size,
        bytes: read,
        text: async (signal) => new TextDecoder().decode(await read(signal)),
      },
    });
  }
  if (i !== bytes.length) throw Error(corrupt);
  if (!out.length && !allowEmpty)
    throw Error("No supported source files under 500 KB in this ZIP.");
  const root = trimRoot && common ? common + "/" : "";
  if (root) for (const entry of out) entry.path = entry.path.slice(root.length);
  return {
    entries: out.sort(byPath),
    name:
      (trimRoot && common) ||
      archive.name?.replace(/\.zip$/i, "") ||
      "Local ZIP",
    skipped,
    archive: true,
    source: archive,
    root,
    excluded: new Set(Array.from(excluded, (path) => path.slice(root.length))),
  };
}

export async function openArchive(archive, signal, progress = () => {}) {
  const index = await archiveIndex(archive, signal, (i, n) =>
    progress(i, n, "index"),
  );
  return localPage(index, "", 1, signal, (i, n) => progress(i, n, "files"));
}

// Read only the scripts needed for a requested impact check. The comparison
// itself works without parsing code and never has to keep source text around.
export async function archiveImpact(city, signal, progress) {
  const entries = {};
  for (const side of ["base", "head"])
    entries[side] = new Map(
      city.archiveDiff[side].entries.map(({ path, file }) => [path, file]),
    );
  return scanImpact(
    city.files,
    async (batch) => {
      const data = [];
      for (let i = 0; i < batch.length; i += 6) {
        signal.throwIfAborted();
        data.push(
          ...(await Promise.all(
            batch
              .slice(i, i + 6)
              .map(({ path, side }) => entries[side].get(path).bytes(signal)),
          )),
        );
      }
      return data;
    },
    signal,
    progress,
  );
}

// Compare full bytes in small batches, including files of equal size.
// CRC32 is only an integrity check. A NUL or an excluded file on either
// side removes that path from both snapshots to avoid false additions.
export async function compareArchives(
  before,
  after,
  signal,
  progress = () => {},
  trimRoot = true,
) {
  const index = async (file) =>
    archiveIndex(file, signal, (i, n) => progress(i, n, "index"), {
      trimRoot,
      allowEmpty: true,
    });
  const base = await index(before),
    head = await index(after);
  const rows = new Map();
  for (const [side, data] of [
    ["before", base],
    ["after", head],
  ]) {
    for (const { path, file } of data.entries) {
      if (!rows.has(path)) rows.set(path, { path });
      rows.get(path)[side] = file;
    }
  }
  const paths = Array.from(rows.values())
    .filter(({ path }) => !base.excluded.has(path) && !head.excluded.has(path))
    .sort(byPath);
  if (paths.length > MAX_FILES)
    throw Error("More than 3,500 distinct source paths. Compare smaller ZIPs.");
  const counts = { added: 0, modified: 0, removed: 0, unchanged: 0 },
    files = [];
  let skipped = base.skipped + head.skipped;
  for (let i = 0; i < paths.length; i += 4) {
    signal.throwIfAborted();
    const batch = await Promise.all(
      paths.slice(i, i + 4).map(async ({ path, before, after }) => {
        const [a, b] = await Promise.all([
          before?.bytes(signal),
          after?.bytes(signal),
        ]);
        if (a?.includes(0) || b?.includes(0)) return null;
        const status = !a
          ? "added"
          : !b
            ? "removed"
            : a.length !== b.length || !a.every((v, k) => v === b[k])
              ? "modified"
              : "unchanged";
        return {
          path,
          status,
          before: a?.length ?? null,
          after: b?.length ?? null,
          size: (b ?? a).length,
        };
      }),
    );
    signal.throwIfAborted();
    for (const item of batch) {
      if (!item) {
        skipped++;
        continue;
      }
      files.push(item);
      counts[item.status]++;
    }
    if (i % 40 === 0 || i + 4 >= paths.length)
      progress(Math.min(i + 4, paths.length), paths.length, "compare");
  }
  if (!files.length) throw Error("No comparable source files in these ZIPs.");
  return {
    name: "Local archives",
    local: true,
    files,
    skipped,
    archiveDiff: { base, head },
    comparison: {
      base: { label: before.name || "Base ZIP" },
      head: { label: after.name || "Head ZIP" },
      counts,
    },
  };
}
