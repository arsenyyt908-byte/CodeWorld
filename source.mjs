// Plain text only. Keep the original line endings so a missing final newline
// or a CRLF-only edit remains visible in a local comparison.
function lines(text) {
  const rows = text?.match(/[^\r\n]+(?:\r\n?|\n)?|\r\n?|\n/g) || [];
  if (rows.length > 50000)
    throw Error("The inline viewer supports up to 50,000 lines per file.");
  return rows;
}

// Find a monotone set of common unique lines for oversized gaps.
function anchors(a, b, startA, endA, startB, endB) {
  function positions(list, start, end) {
    const map = new Map();
    for (let i = start; i < end; i++)
      map.set(list[i], map.has(list[i]) ? -1 : i);
    return map;
  }
  const left = positions(a, startA, endA),
    right = positions(b, startB, endB);
  const tails = [];
  for (const [line, i] of left) {
    const j = right.get(line);
    if (i < 0 || j == null || j < 0) continue;
    let lo = 0,
      hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (tails[mid].j < j) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = { i, j, prev: tails[lo - 1] };
  }
  const result = [];
  for (let p = tails.at(-1); p; p = p.prev) result.push(p);
  return result.reverse();
}

export function sourceRows(before, after, compare = true) {
  const a = compare ? lines(before) : [],
    b = lines(after);
  const rows = [],
    changes = [];
  let added = 0,
    removed = 0,
    coarse = false,
    budget = 750000;
  function push(kind, i, j) {
    if (kind && !rows.at(-1)?.kind) changes.push(rows.length);
    if (kind > 0) added++;
    if (kind < 0) removed++;
    rows.push({
      kind,
      left: i === null ? null : i + 1,
      right: j === null ? null : j + 1,
      text: j === null ? a[i] : b[j],
    });
  }
  function gap(i, endA, j, endB, findAnchors) {
    while (i < endA && j < endB && a[i] === b[j]) push(0, i++, j++);
    let suffix = 0;
    while (i < endA && j < endB && a[endA - 1] === b[endB - 1]) {
      endA--;
      endB--;
      suffix++;
    }
    const h = endA - i,
      w = endB - j;
    if (h && w && h * w <= budget) {
      budget -= h * w;
      const width = w + 1,
        table = new Uint16Array((h + 1) * width);
      for (let x = h - 1; x >= 0; x--)
        for (let y = w - 1; y >= 0; y--) {
          const k = x * width + y;
          table[k] =
            a[i + x] === b[j + y]
              ? table[k + width + 1] + 1
              : Math.max(table[k + width], table[k + 1]);
        }
      while (i < endA && j < endB) {
        const k = (h - endA + i) * width + (w - endB + j);
        if (a[i] === b[j]) push(0, i++, j++);
        else if (table[k + width] >= table[k + 1]) push(-1, i++, null);
        else push(1, null, j++);
      }
    } else if (h && w && findAnchors) {
      const matches = anchors(a, b, i, endA, j, endB);
      for (const point of matches) {
        gap(i, point.i, j, point.j, false);
        push(0, point.i, point.j);
        i = point.i + 1;
        j = point.j + 1;
      }
      gap(i, endA, j, endB, false);
      i = endA;
      j = endB;
    } else if (h && w) coarse = true;
    while (i < endA) push(-1, i++, null);
    while (j < endB) push(1, null, j++);
    for (let k = 0; k < suffix; k++) push(0, endA + k, endB + k);
  }
  if (compare) gap(0, a.length, 0, b.length, true);
  else for (let i = 0; i < b.length; i++) push(0, null, i);
  return { rows, changes, added, removed, coarse };
}

export async function sourceText(index, path, signal) {
  signal.throwIfAborted();
  const entry = index?.entries.find((e) => e.path === path);
  if (!entry) return null;
  const file = entry.file;
  const bytes = index.archive
    ? await file.bytes(signal)
    : new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if (bytes.length !== file.size || bytes.includes(0))
    throw Error("Cannot display the current file. Reopen the project.");
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    throw Error("The inline viewer requires UTF-8 source text.");
  }
}
