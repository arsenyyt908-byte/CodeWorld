# CodeWorld CLI

Turn a local folder, an LCOV report or a Git comparison into a single HTML file. You can also replay a project's history. The recipient needs a browser. The printable table also works with JavaScript disabled.

[**Explore an offline city**](https://arsenyyt908-byte.github.io/CodeWorld/city.html) · [**Open a Git report**](https://arsenyyt908-byte.github.io/CodeWorld/review.html) · [**Download the standalone CLI**](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld-CLI.cjs) · [CodeWorld](../README.md)

## Get started

Use Node.js 22 or newer. Git reports also require Git and a trusted checkout. Save `CodeWorld-CLI.cjs` anywhere on your machine and run it with Node. The distributed file includes its own viewer and requires no npm install.

```sh
node CodeWorld-CLI.cjs --repo ./my-project --base main --head HEAD -o review.html
```

**Table view** lets you filter by path, change type or review progress. Sort the list by changed lines, additions, deletions or filename. Choose a filename to fly straight to it. Mark the file viewed and return to the table to see how much is left. Reloading clears those marks. Printing includes the complete table.

## Save an offline city

Run the standalone CLI with Node.js 22 or newer. This mode reads saved files and works outside Git. The first command hides all file and folder names. The second keeps relative paths and opens a shortest path from the first file to the second.

```sh
node CodeWorld-CLI.cjs --city ./my-project -o team.html
node CodeWorld-CLI.cjs --city ./CodeWorld --names --focus app.js --to module-imports.mjs -o map.html
```

- **Open** the result in a browser. Click a tower to trace its imports. Under **Table view**, sort by **Most used** to find files with many direct importers. Choose **In a cycle** and click **Trace cycle** to see a loop. A loop is a review hint and may be intentional.
- **Choose a starting point.** Supply `--focus <file>` alone to select a tower. Add `--to <file>` for a route in import order. Both paths are relative to the scanned folder. If the route is unavailable, the command exits without writing a file.
- **Check before sharing.** The default output replaces paths and extensions with numbered labels. Files of the same type keep a common color group. The viewer retains nesting, line counts, byte sizes, the detected links and any starting selection. A project can still be recognizable from its structure. Use `--names` only if the relative paths are safe to share. Both modes exclude source text, absolute project paths and unresolved module names.
- **Scope.** The CLI scans supported saved files under the chosen directory, including untracked files. It skips symlinks, common dependency and build directories, files containing NUL bytes and files of 500,000 bytes or more. For more than 3,500 candidate paths, choose a smaller folder. [Import rules](../IMPORTS.md) describe the static scan. The browser also supports exporting one visible page or a filtered view.
- **Offline viewing.** Search and sort work with JavaScript even without WebGL. The printable table is readable when JavaScript is disabled. Printing includes all rows.

[Explore 81 JavaScript files from CodeWorld 2.8](https://arsenyyt908-byte.github.io/CodeWorld/city.html). This example keeps public relative paths so you can follow the route through `data.mjs` and `imports.mjs`.

## Explore test coverage

Use an existing [LCOV tracefile](https://man.archlinux.org/man/geninfo.1) from your test runner. Coverage mode needs Node.js 22 or newer and the downloaded CLI. You can run it outside a Git repository. It reads the report locally and never executes your project.

```sh
node CodeWorld-CLI.cjs --coverage lcov.info -o report.html
node CodeWorld-CLI.cjs --coverage coverage/coverage.lcov --redact -o team.html
```

[Open the printable 16-file example](https://arsenyyt908-byte.github.io/CodeWorld/coverage.html) or [inspect two missed branches on line 113](https://arsenyyt908-byte.github.io/CodeWorld/#coverage=codeworld&metric=branches&file=folders.mjs&line=113).

**Lines** counts each measured source line once. **Branches** counts the outcomes recorded by the test runner and appears when the report has branch records. A line can run while a branch on it stays untested. The city and the printable table show files in the report. Gray means there is no measurement for that metric. A file absent from the report cannot be counted.

Choose a file to step through missed ranges. In branch mode the range shows the number of missed outcomes for that line. **Table view** provides a printable alternative, including when JavaScript or WebGL is unavailable.

- Supply UTF-8 LCOV, up to 16 MiB, 3,500 files and 500,000 combined `DA` and `BRDA` rows. Include `SF` source paths and `DA` line measurements. Summary totals alone cannot locate gaps.
- Use relative or absolute paths without parent segments (`..`). Repeated records for the same file merge. Any hit counts once, even if several tests ran that line or branch. Use one checkout and a consistent instrumenter so branch identifiers agree.
- The exported file contains labels, totals, missed ranges and branch counts. It omits source text and test names. Use `--redact` to replace path names before sharing. Line numbers, counts and district groupings remain visible.
- Only `--out` and `--redact` can accompany `--coverage`. The default destination is `codeworld-coverage.html`. Choose a new filename for each export.

### Reproduce the example

From the current source tree, run `npm run test:coverage` to write `dist/lcov.info` for the root module tests. Drop that file onto CodeWorld. This run covers the modules loaded by those tests. Browser, CLI and extension tests run separately.

The bundled demo preserves the earlier gaps so anyone can repeat the comparison. In a separate checkout of the `v2.6.0` tag, use Node.js 22.22.0, run `npm ci`, then run the following [Node test coverage](https://nodejs.org/download/docs/v22.14.0/api/test.html#collecting-code-coverage) command.

```sh
node --experimental-test-coverage --test-coverage-exclude="**/*.test.mjs" --test --test-reporter=lcov --test-reporter-destination=base.info data.test.mjs v2.test.mjs review.test.mjs folders.test.mjs trace.test.mjs archive.test.mjs source.test.mjs impact.test.mjs history.test.mjs
```

Back in the current source tree, run `node scripts/coverage-demo.cjs /path/to/base.info` to rebuild the pinned fixture. Node versions and coverage providers can instrument branches differently.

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

This optional check reads committed scripts from both snapshots, up to 64 MiB combined and 3,500 paths in the union. Unchanged scripts are read once. The scanner skips binaries, non-UTF-8 sources, large scripts, symlinks and common generated directories. It resolves [static imports](../IMPORTS.md) separately for each snapshot. A single Go import can link multiple files in the same package. The scan caps import requests and resolved files at 128 each per source. Test counts are based on file and folder names. A match suggests something to check. The command does not run tests.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `[folder]` or `--repo` | Current directory | Choose a directory for the local scan or Git report |
| `--city` | Off | Save one offline city from the working folder. Output defaults to `codeworld-city.html` |
| `--names` | Off | Include relative paths in city mode only. Cannot be combined with `--redact` |
| `--focus <path>` | Off | Select this file in city mode |
| `--to <path>` | Off | Follow imports from the focus file in city mode |
| `--base` | `HEAD~1` | Older branch, tag or commit |
| `--head` | `HEAD` | Newer branch, tag or commit |
| `--out`, `-o` | `codeworld-review.html`, `codeworld-history.html` or `codeworld-coverage.html` | New file relative to the current directory. Existing files are never overwritten |
| `--coverage <file>` | Off | Export measured lines and branches from LCOV. Accepts only output and redaction options |
| `--timeline` | Off | Export Git history. Incompatible with `--base` and `--impact` |
| `--steps` | 12 | Timeline only. Maximum number of snapshots, from 2 to 32 |
| `--impact` | Off | Include unchanged dependents in the report, or only totals when redacted |
| `--redact` | On for cities, off for Git and LCOV | Replace repository and path names with labels, drop file extensions, commit IDs and timeline dates |
| `--version`, `--help` | | Print version or usage |

Compare one folder and hide its names before sharing.

```sh
node CodeWorld-CLI.cjs ./my-project/src --base v1.0 --head v1.1 --redact -o team-review.html
```

## What leaves your checkout?

For working folders, see [Save an offline city](#save-an-offline-city) for the default privacy settings. For LCOV files, see [Explore test coverage](#explore-test-coverage) for exactly what the exported report contains.

For Git analysis, the command writes one file. It does not check out branches, upload your data, read uncommitted edits into the report or start a server. Git computes the line counts locally. Opening the report makes no external requests. Its viewer uses a restrictive Content Security Policy.

**Check the report before sharing.** By default it contains the folder name, changed relative paths, revision IDs and line statistics. With `--impact` the report also includes matching unchanged paths. Redaction keeps the counts, status of each file and top-level grouping, so a recognizable shape may remain. Neither version embeds your source, author names, remote URLs, commit messages or patches. Keep reports out of version control unless you intend to publish them.

## Limits

In Git mode, only committed changes count. Local renames appear as one deletion and one addition. Submodules are ignored. Git identifies binary files, which have no line totals. The default report accepts up to 3,500 changed paths regardless of how many unchanged files exist. A large diff can hit the Git timeout or output limit. Try a subdirectory. Missing history in a shallow clone can also prevent a comparison. Identical revisions exit successfully without creating a report.

## From source

From the repository root, run `npm ci`, then `npm run cli` to build `dist/CodeWorld-CLI.cjs`. Run `npm run test:cli` to verify the generated executable, privacy options, printing, browser interaction and fallback table. The suite creates throwaway Git repositories and uses the installed Chrome or Edge.

[MIT license](../LICENSE)
