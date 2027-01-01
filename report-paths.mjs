import { projectPath } from "./scope.mjs";

export function sourceName(raw, format = "LCOV") {
  if (
    typeof raw !== "string" ||
    !raw ||
    raw.length > 4096 ||
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(raw)
  )
    throw Error("Invalid source path in " + format + ".");
  // These are labels only. They are not file system instructions.
  const value = raw.replaceAll("\\", "/");
  const root = value.match(/^(?:[a-zA-Z]:\/|\/\/[^/]+\/|\/)/)?.[0] || "";
  const parts = value
    .slice(root.length)
    .split("/")
    .filter((p) => p && p !== ".");
  if (!parts.length || parts.includes("..") || /^(?:[a-z]+:)/i.test(parts[0]))
    throw Error(
      "Use project-relative or absolute " + format + " paths without '..'.",
    );
  return { root, parts, id: root + parts.join("/") };
}

// Strip a shared machine-specific prefix only from absolute paths. Keep the
// original identity for merging and editor lookups, never serialize it.
export function labels(records, redact, format = "LCOV") {
  const roots = new Map(),
    groups = new Map();
  for (const { root, parts } of records)
    if (root) {
      const group = roots.get(root);
      if (!group)
        roots.set(root, { common: parts.slice(0, -1), num: roots.size + 1 });
      else {
        let n = 0;
        while (
          n < group.common.length &&
          n < parts.length - 1 &&
          group.common[n] === parts[n]
        )
          n++;
        group.common.length = n;
      }
    }
  const used = new Set();
  return records.map(({ root, parts }, i) => {
    const bucket = roots.get(root);
    const prefix = bucket && roots.size > 1 ? "Root " + bucket.num + "/" : "";
    let path = prefix + parts.slice(bucket?.common.length || 0).join("/");
    if (!projectPath(path) || used.has(path))
      throw Error(
        format +
          " paths overlap. Export the report with consistent project-relative paths.",
      );
    used.add(path);
    if (!redact) return path;
    const group = path.includes("/") ? path.split("/", 1)[0] : "";
    if (group && !groups.has(group))
      groups.set(
        group,
        "District " + String(groups.size + 1).padStart(2, "0") + "/",
      );
    return (groups.get(group) || "") + "File " + String(i + 1).padStart(4, "0");
  });
}
