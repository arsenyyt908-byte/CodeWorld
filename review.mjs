import { api, repository } from "./data.mjs";
import { objectId } from "./comparison.mjs";

const LIMIT = 3000;
const pageSize = 100;
export const reviewStates = [
  "added",
  "modified",
  "removed",
  "renamed",
  "copied",
];
export const balanceColors = [
  "#ff586e",
  "#f59c4d",
  "#ac93fc",
  "#4abafb",
  "#3ce9b8",
];
export function balanceRatio(file) {
  const total = file.additions + file.deletions;
  return total ? file.additions / total : 0.5;
}

function number(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw Error("Invalid change counts.");
  return value;
}
function filename(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.includes("\0") ||
    value.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw Error("Invalid file path in review.");
  }
  return value;
}
// Accept only the repository coordinates. No user-supplied host, query or
// fragment is sent to GitHub. A malformed PR link must never load HEAD instead.
export function pullSpec(input) {
  if (typeof input !== "string") return null;
  const text = input.trim();
  const match =
    /^(?:(?:https?:\/\/)?github\.com\/)?([\w.-]+\/[\w.-]+)(?:#([1-9]\d*)|\/pull\/([1-9]\d*)(?:\/(?:files|changes|commits|checks))?\/?(?:[?#].*)?)$/i.exec(
      text,
    );
  if (!match) {
    if (/\/pull(?:\/|$)|^[\w.-]+\/[\w.-]+#/i.test(text))
      throw Error("Use a public GitHub PR URL or owner/repo#123.");
    return null;
  }
  const id = Number(match[2] || match[3]);
  if (!Number.isSafeInteger(id)) throw Error("Invalid pull request number.");
  const name = repository(match[1]);
  return { name, id };
}

function pullInfo(spec, pull) {
  if (
    !pull ||
    pull.number !== spec.id ||
    pull.base?.repo?.full_name?.toLowerCase() !== spec.name.toLowerCase()
  )
    throw Error("Unexpected pull request. Try its current GitHub URL.");
  const count = number(pull.changed_files);
  if (!count) throw Error("This pull request has no file changes.");
  if (count > LIMIT)
    throw Error(
      "GitHub lists at most 3,000 changed files. Try a smaller pull request.",
    );
  return {
    number: spec.id,
    base: objectId(pull.base.sha),
    head: objectId(pull.head?.sha),
    state: pull.merged ? "Merged" : pull.state === "closed" ? "Closed" : "Open",
    count,
    additions: number(pull.additions),
    deletions: number(pull.deletions),
  };
}
export function lineReview(name, meta, files, local = false) {
  const seen = new Set(),
    counts = {};
  let additions = 0,
    deletions = 0;
  if (!files.length) throw Error("No changed files to review.");
  const rows = files.map((file) => {
    const { path, status, previous, binary } = file;
    if (!reviewStates.includes(status) || seen.has(filename(path)))
      throw Error("Invalid or duplicate file change.");
    seen.add(path);
    const add = number(file.additions),
      del = number(file.deletions);
    additions += add;
    deletions += del;
    counts[status] = (counts[status] || 0) + 1;
    return {
      path,
      status,
      additions: add,
      deletions: del,
      size: number(add + del),
      ...(previous ? { previous: filename(previous) } : {}),
      ...(binary ? { binary: true } : {}),
    };
  });
  rows.sort(
    (a, b) =>
      b.size - a.size || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
  );
  if (
    !local &&
    (meta.count !== rows.length ||
      additions !== meta.additions ||
      deletions !== meta.deletions)
  )
    throw Error("GitHub returned an incomplete change list. Try again.");
  const ref = (sha) => ({ label: sha, sha: objectId(sha) });
  return {
    name,
    local,
    files: rows,
    review: { ...meta, additions, deletions },
    comparison: { base: ref(meta.base), head: ref(meta.head), counts },
  };
}

export function localReview(city) {
  const files = city.files.filter((f) => f.status !== "unchanged");
  const { base, head } = city.comparison;
  return lineReview(city.name, { base: base.sha, head: head.sha }, files, true);
}

// Project away patches, raw URLs, identities and all other fields before
// retaining a page. Only public file names and change statistics are displayed.
function changedFile(row) {
  return {
    path: row?.filename,
    status: row?.status === "changed" ? "modified" : row?.status,
    additions: row?.additions,
    deletions: row?.deletions,
    previous: row?.previous_filename,
  };
}
export async function fetchPull(spec, signal, request = api) {
  if (
    !spec ||
    !Number.isSafeInteger(spec.id) ||
    spec.id < 1 ||
    repository(spec.name) !== spec.name
  )
    throw Error("Invalid pull request.");
  const url = "pulls/" + spec.id;
  const info = async () =>
    pullInfo(spec, await request(spec.name, url, signal));
  const meta = await info();
  const files = [];
  for (let page = 1; files.length < meta.count; page++) {
    signal?.throwIfAborted();
    const rows = await request(
      spec.name,
      url + "/files?per_page=" + pageSize + "&page=" + page,
      signal,
    );
    if (
      !Array.isArray(rows) ||
      rows.length !== Math.min(meta.count - files.length, pageSize)
    )
      throw Error(
        "The pull request changed or is incomplete. Reload the review.",
      );
    for (const row of rows) files.push(changedFile(row));
  }
  signal?.throwIfAborted();
  const end = await info();
  if (
    end.head !== meta.head ||
    end.base !== meta.base ||
    end.count !== meta.count
  )
    throw Error("The pull request changed while loading. Try again.");
  return lineReview(spec.name, end, files);
}
export function reviewTarget(city) {
  return city.name + "#" + city.review.number;
}
export function pullUrl(city) {
  return "https://github.com/" + city.name + "/pull/" + city.review.number;
}
export function serializeReview(city, selected, params) {
  if (city.local) return;
  if (city.sampleReview) params.set("pr", "luau");
  else {
    params.set("pr", reviewTarget(city));
    params.set("from", city.review.base);
    params.set("to", city.review.head);
  }
  if (selected && city.files.some((f) => f.path === selected))
    params.set("file", selected);
}
export function reviewProgress(city, storage) {
  const paths = new Set(city.files.map((f) => f.path));
  let seen = new Set();
  const id = city.local
    ? null
    : [
        "codeworld",
        "viewed",
        reviewTarget(city),
        city.review.base,
        city.review.head,
      ].join(":");
  if (id && storage) {
    try {
      const data = JSON.parse(storage.getItem(id));
      if (Array.isArray(data)) seen = new Set(data.filter((p) => paths.has(p)));
    } catch {
      /* Storage can be disabled or stale. Keep the review in memory. */
    }
  }
  return {
    seen,
    toggle(path) {
      if (!paths.has(path)) return;
      if (seen.has(path)) seen.delete(path);
      else seen.add(path);
      if (id && storage)
        try {
          storage.setItem(id, JSON.stringify([...seen]));
        } catch {}
    },
    next(after) {
      const current = city.files.findIndex((f) => f.path === after);
      for (let step = 1; step <= city.files.length; step++) {
        const f = city.files[(current + step) % city.files.length];
        if (!seen.has(f.path)) return f;
      }
    },
  };
}
