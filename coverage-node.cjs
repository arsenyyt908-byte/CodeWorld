const fs = require("node:fs/promises");
const realFS = require("node:fs");
const {
  MAX_COVERAGE,
  decodeCoverage,
  parseCoverage,
} = require("./coverage.mjs");

// Only the selected report is read. Never read a path supplied by an SF row.
// Limit reads even if the report changes after the initial size check.
async function readCoverage(file, options, signal) {
  if (!(await fs.stat(file)).isFile())
    throw Error("Select a regular LCOV file.");
  const input = await fs.open(
    file,
    realFS.constants.O_RDONLY | (realFS.constants.O_NONBLOCK || 0),
  );
  try {
    const info = await input.stat();
    if (!info.isFile()) throw Error("Select a regular LCOV file.");
    if (info.size > MAX_COVERAGE)
      throw Error("LCOV reports must be at most 16 MiB.");
    const content = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < content.length) {
      signal?.throwIfAborted();
      const { bytesRead } = await input.read(
        content,
        offset,
        content.length - offset,
        offset,
      );
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size)
      throw Error("LCOV file changed while reading. Try again.");
    signal?.throwIfAborted();
    return parseCoverage(decodeCoverage(content.subarray(0, offset)), options);
  } finally {
    await input.close();
  }
}
module.exports = { readCoverage };
