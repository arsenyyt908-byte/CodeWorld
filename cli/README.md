# CodeWorld CLI

Compare two local commits or replay a project's history in one interactive HTML file. The recipient needs a browser. The printable table also works with JavaScript disabled.

[**Open a real report**](https://arsenyyt908-byte.github.io/CodeWorld/review.html) · [**Download the standalone CLI**](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld-CLI.cjs) · [CodeWorld](../README.md)

## Get started

Use Git and Node.js 22 or newer in a trusted checkout. Save `CodeWorld-CLI.cjs` anywhere on your machine and run it with Node. The distributed file includes its own viewer and requires no npm install.

```sh
node CodeWorld-CLI.cjs --repo ./my-project --base main --head HEAD -o review.html
```

**Table view** lets you filter by path, change type or review progress. Sort the list by changed lines, additions, deletions or filename. Choose a filename to fly straight to it. Mark the file viewed and return to the table to see how much is left. Reloading clears those marks. Printing includes the complete table.

## Replay local history

[Watch CodeWorld grow from 13 to 112 files](https://arsenyyt908-byte.github.io/CodeWorld/history.html) · [Jump to a change that kept the same size](https://arsenyyt908-byte.github.io/CodeWorld/history.html#step=21&changes=same)

```sh
node CodeWorld-CLI.cjs --timeline --steps 20 --head main -o history.html
node CodeWorld-CLI.cjs ./src --timeline --redact -o masked.html
```

The timeline follows the first parent of the selected head. It uses up to 12 recent commits touching this directory by default. Use `--steps` for 2 to 32. Two commits and at least one tracked file are required. The union of paths must fit within 3,500 files. The first snapshot is a starting point. Each later snapshot compares named paths, Git object IDs and file modes with the preceding one. A rename appears as a removal and an addition. Submodules are ignored. A shallow clone may contain fewer snapshots.

Open **Snapshots** to see the table, then click a revision. Choose **Changes** to search additions, edits and removals. Select **Same size** to find edits where byte length stayed constant. Click a bar in a file's size chart to jump to another snapshot. A removed file opens in the preceding snapshot.

Timeline reports include all relative paths that appeared in the selected history, their sizes, commit IDs and dates. They omit source, commit messages, author names and remote URLs. Add `--redact` to replace paths with stable labels and hide dates and commit IDs. The sequence, sizes and district structure can still be recognizable. Check before sharing.

## Include unchanged dependents

```sh
node CodeWorld-CLI.cjs --base main --head HEAD --impact -o impact.html
```

Choose **Change impact** in the city or scroll to the impact list in **Table view**. The report lists unchanged files with a static import path to a changed file. Click the changed path to select its tower. Each row includes the snapshot and distance. On equal distances the report prefers the head. With `--redact`, only impact totals are included.

This optional check reads committed scripts from both snapshots, up to 64 MiB combined and 3,500 paths in the union. Unchanged scripts are read once. The scanner skips binaries, non-UTF-8 sources, large scripts, symlinks and common generated directories. It checks static imports in JS, TS, Python, C/C++, Lua and Luau. Test counts are based on file and folder names. A match suggests something to check. The command does not run tests.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `[folder]` or `--repo` | Current directory | Limit the diff to this Git directory, including its descendants |
| `--base` | `HEAD~1` | Older branch, tag or commit |
| `--head` | `HEAD` | Newer branch, tag or commit |
| `--out`, `-o` | `codeworld-review.html` or `codeworld-history.html` | New file relative to the current directory. Existing files are never overwritten |
| `--timeline` | Off | Export Git history. Incompatible with `--base` and `--impact` |
| `--steps` | 12 | Timeline only. Maximum number of snapshots, from 2 to 32 |
| `--impact` | Off | Include unchanged dependents in the report, or only totals when redacted |
| `--redact` | Off | Replace repository and path names with labels, drop file extensions, commit IDs and timeline dates |
| `--version`, `--help` | | Print version or usage |

Compare one folder and hide its names before sharing.

```sh
node CodeWorld-CLI.cjs ./my-project/src --base v1.0 --head v1.1 --redact -o team-review.html
```

## What leaves your checkout?

The command writes one file. It does not check out branches, upload your data, read uncommitted edits into the report or start a server. Git computes the line counts locally. Opening the report makes no external requests. Its viewer uses a restrictive Content Security Policy.

**Check the report before sharing.** By default it contains the folder name, changed relative paths, revision IDs and line statistics. With `--impact` the report also includes matching unchanged paths. Redaction keeps the counts, status of each file and top-level grouping, so a recognizable shape may remain. Neither version embeds your source, author names, remote URLs, commit messages or patches. Keep reports out of version control unless you intend to publish them.

## Limits

Only committed changes count. Local renames appear as one deletion and one addition. Submodules are ignored. Git identifies binary files, which have no line totals. The default report accepts up to 3,500 changed paths regardless of how many unchanged files exist. A large diff can hit the Git timeout or output limit. Try a subdirectory. Missing history in a shallow clone can also prevent a comparison. Identical revisions exit successfully without creating a report.

## From source

From the repository root, run `npm ci`, then `npm run cli` to build `dist/CodeWorld-CLI.cjs`. Run `npm run test:cli` to verify the generated executable, privacy options, printing, browser interaction and fallback table. The suite creates throwaway Git repositories and uses the installed Chrome or Edge.

[MIT license](../LICENSE)
