# CodeWorld CLI

Turn two local commits into a single interactive HTML report. The recipient needs a browser. The printable table also works with JavaScript disabled.

[**Open a real report**](https://arsenyyt908-byte.github.io/CodeWorld/review.html) · [**Download the standalone CLI**](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld-CLI.cjs) · [CodeWorld](../README.md)

## Get started

Use Git and Node.js 22 or newer in a trusted checkout. Save `CodeWorld-CLI.cjs` anywhere on your machine and run it with Node. The distributed file includes its own viewer and requires no npm install.

```sh
node CodeWorld-CLI.cjs --repo ./my-project --base main --head HEAD -o review.html
```

**Table view** lets you filter by path, change type or review progress. Sort the list by changed lines, additions, deletions or filename. Choose a filename to fly straight to it. Mark the file viewed and return to the table to see how much is left. Reloading clears those marks. Printing includes the complete table.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `[folder]` or `--repo` | Current directory | Limit the diff to this Git directory, including its descendants |
| `--base` | `HEAD~1` | Older branch, tag or commit |
| `--head` | `HEAD` | Newer branch, tag or commit |
| `--out`, `-o` | `codeworld-review.html` | New file relative to the current directory. Existing files are never overwritten |
| `--redact` | Off | Replace repository and path names with labels, drop file extensions and commit IDs |
| `--version`, `--help` | | Print version or usage |

Compare one folder and hide its names before sharing.

```sh
node CodeWorld-CLI.cjs ./my-project/src --base v1.0 --head v1.1 --redact -o team-review.html
```

## What leaves your checkout?

The command writes one file. It does not check out branches, upload your data, read uncommitted edits into the report or start a server. Git computes the line counts locally. Opening the report makes no external requests. Its viewer uses a restrictive Content Security Policy.

**Check the report before sharing.** By default it contains the folder name, changed relative paths, revision IDs and line statistics. Redaction keeps the counts, status of each file and top-level grouping, so a recognizable shape may remain. Neither version embeds your source, author names, remote URLs, commit messages or patches. Keep reports out of version control unless you intend to publish them.

## Limits

Only committed changes count. Local renames appear as one deletion and one addition. Submodules are ignored. Git identifies binary files, which have no line totals. The viewer accepts up to 3,500 changed paths regardless of how many unchanged files exist. A large diff can hit the Git timeout or output limit. Try a subdirectory. Missing history in a shallow clone can also prevent a comparison. Identical revisions exit successfully without creating a report.

## From source

From the repository root, run `npm ci`, then `npm run cli` to build `dist/CodeWorld-CLI.cjs`. Run `npm run test:cli` to verify the generated executable, privacy options, printing, browser interaction and fallback table. The suite creates throwaway Git repositories and uses the installed Chrome or Edge.

[MIT license](../LICENSE)
