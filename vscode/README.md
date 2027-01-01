# CodeWorld for VS Code

Explore your codebase as a 3D city. Select a tower to open its source, trace imports across districts or compare two Git branches without leaving the editor.

## Jump from a diagnostic to its tower

1. Place the cursor inside an underlined error or warning in a saved local file. Right-click and choose **CodeWorld: Open Problem Map**. From **F1**, the same command opens an overview when the cursor is outside a diagnostic.
2. Select **Errors** or **Warnings** to filter the list. Search by file path or rule. The arrows on a tower move between problems in that file. **Next issue** moves through the map, starting with errors.
3. Choose **Open at line** to select the current range in the editor beside the map. Fix the issue and watch the tower change as your language tools report new results. During a street walk, return to the overview to see pending updates.

Red towers have errors. Amber towers have warnings only. Blue means VS Code has reported neither. Some providers only examine files you open. The extension does not run a linter. It sends relative paths, short source and rule identifiers, severity and positions to the local view. Message text and source code stay in the editor. The map prioritizes files with problems, shows at most 3,500 indexed files and 25,000 findings, and labels partial results. Opening a diagnostic requires a file under 500 KB. Use **Refresh** to rescan after external file changes.

[Try two findings on a single line in the browser demo](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef)

## Walk a dependency

Select a tower and choose **Walk here**. Drag to look around, move with **WASD** and press **/** to find another file. Open **Links** to explore the files a tower imports or the ones that import it.

In **Trace imports**, pick a route and choose **Walk path**. Press **N** for the next building. **Open in VS Code** takes you to the import line when the next step resolves in your saved source. Press **Esc** to return to your route. Street view works without pointer lock. MP4 export is available in the [browser demo](https://arsenyyt908-byte.github.io/CodeWorld/#walk=lib%2Fexpress.js) on compatible devices.

## Open your first city

1. Open a trusted local project in VS Code 1.85 or later.
2. Press **F1** and run **CodeWorld: Open City**. Choose a folder if the workspace has several.
3. Press **/**, type part of a path and hit **Enter** to fly to that file. Choose **Open in VS Code** to edit it.

![A local CodeWorld workspace with import links and the Git heat map](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v3.1.0/docs/vscode.png)

**Git heat** colors towers by how many of the last 50 local Git commits touched each path. **Imports** and **Imported by** let you follow local dependencies. [Try 21 examples](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.1.0/IMPORTS.md). Try **Find & City → Guided flight** to see a district at street level.

## Share a city offline

Press **F1 → CodeWorld: Save Offline City** in a trusted workspace, or right-click a folder in Explorer to export just that folder. Choose **Hide names** or **Keep relative paths** and pick a new HTML filename. The command reads saved text files without requiring Git. It skips the current unsaved buffer and never overwrites an existing file.

The result opens in a browser with clickable towers, import routes, a cycle filter and a printable table. Neither mode embeds source text. **Hide names** replaces paths and file types with numbered labels. Counts, sizes, the folder hierarchy and import links remain visible, so review the file before sharing. For more than 3,500 candidate paths, choose a smaller folder.

[Open a real exported city](https://arsenyyt908-byte.github.io/CodeWorld/city.html) · [Start on a specific import route with the CLI](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.1.0/cli/README.md#save-an-offline-city)

## Find an untested path

1. Generate an LCOV report for the checkout you have open. Press **F1 → CodeWorld: Open Test Coverage** in a trusted local workspace and choose the `.info` or `.lcov` file.
2. Choose **Lines** or, if the report includes branch records, **Branches**. Tower height always represents measured lines. Review missed ranges by file or jump through the list with **Next file**.
3. Select a tower and choose **Open missed line** to open the start of a gap beside the city. After rerunning tests, choose **Refresh** to reread the report.

The report stays local. Navigation requires an exact project-relative or absolute path in the selected workspace. Unmatched files still show coverage. Regenerate the report if your source has moved. The extension does not run project tests.

[See two missed branches in the browser example](https://arsenyyt908-byte.github.io/CodeWorld/#coverage=codeworld&metric=branches&file=folders.mjs&line=113)

## Replay a local Git history

[Try an interactive timeline](https://arsenyyt908-byte.github.io/CodeWorld/history.html) · [Find an equal-size edit](https://arsenyyt908-byte.github.io/CodeWorld/history.html#step=21&changes=same)

Press **F1** and run **CodeWorld: Git Time Machine**. To limit the history to a directory, open the city, focus the directory and press **Time Machine**. The city follows up to 12 recent first-parent commits touching that folder. At least two are required. The combined file list can have up to 3,500 paths.

1. Choose **Changes**. Filter for **Same size** to find changed content or modes without a change in byte length. Removed files open in the preceding snapshot.
2. Select a tower and click a bar in its size chart to visit that version. Choose **Open snapshot** to read the committed file beside the city. This works for regular UTF-8 files smaller than 500 KB.
3. Press **Close** to return to the workspace. Use **Refresh** to pick up saved edits made during replay. Git history stays local. CodeWorld never checks out a branch.

Use the [standalone CLI](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.1.0/cli/README.md#replay-local-history) to export a printable replay or a video in your browser.

## Trace imports

Right-click a saved file in the editor or Explorer and choose **CodeWorld: Trace Imports**. From the command palette the command uses your active file. CodeWorld opens the page containing that file.

[![Five numbered towers show the shortest import path through Express](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v3.1.0/docs/imports.jpg)](https://arsenyyt908-byte.github.io/CodeWorld/#trace=lib/utils.js&via=examples/hello-world/index.js)

**Used by** lists direct and indirect dependents. **Imports** follows dependencies. Search either list and press **Enter** to see a shortest path in import order. Click a step and choose **Open in VS Code**. The editor selects the first matching import of the next file, even if unsaved lines moved it. The final step opens the destination. **Trace from here** starts another search. **Show cycle** reveals a shortest loop through the starting file, when present. Saving refreshes the graph. **Esc** goes back to the results, then closes the trace.

The scan uses the saved, visible files on the loaded page. It recognizes these common patterns.

- JS and TS relative imports, re-exports, literal `import()` and `require()` calls, directory indexes and common `.js` to `.ts` paths.
- Lua and Luau dotted modules, relative paths, `init` modules, `script.Parent`, bracket names and literal `WaitForChild` or `FindFirstChild` chains.
- Python `import` and `from … import`, including relative imports and modules in the project root or `src/`.
- C and C++ quoted includes, relative to the importing file or the project root.
- Go packages under the nearest indexed `go.mod`, Rust modules, Java and Kotlin type imports, C# static imports and type aliases.
- GDScript resources, Zig, Dart, Ruby and PHP paths, HTML scripts and stylesheets, and CSS, Sass and SCSS imports.

[See exact patterns and limits](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.1.0/IMPORTS.md). Go links represent package membership, so a single import can link several files. CodeWorld reads up to 128 distinct import requests and 128 targets per file. It draws up to 430 arcs while searching the whole detected graph on this page. Dynamic expressions, aliases, custom resolvers, build flags and files outside the current view can change the result. The map describes possible dependencies. It cannot predict runtime behavior.

## Explore large workspaces

Right-click a directory in the VS Code Explorer and choose **CodeWorld: Explore Folder in 3D**. The first city shows that folder. Select **Root** in the path above the city to see the rest of the project.

* **Folders → Files** searches the indexed paths across pages. Press **Enter** to fly to the first match. Choose **Focus folder** to see its neighbors.
* **Color** switches between file types and the five largest folders on the page. Other folders share one color.
* **Open in VS Code** uses the full workspace-relative path even when another folder has a file with the same name.

[Try the VS Code 1.100.0 example in your browser](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode&folder=src/vs/editor)

## Compare two revisions

Choose **Compare** and enter two local branches, tags or commit IDs. Start with `HEAD~1` and `HEAD` to see the last commit against its first parent. Switch between **Base**, **Both** and **Head**. Green indicates new files, red indicates removals, orange indicates edits and blue-gray indicates unchanged files.

![Compare two versions of CodeWorld and open the diff for app.js](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v3.1.0/docs/git-diff.png)

Click **Modified** to browse edits. Select a file and choose **Open diff in VS Code** to view read-only snapshots side by side. Added and removed files open individually. Git object IDs and modes catch equal-size edits. Renames appear as removal plus addition. **Exit compare** returns to the saved working files.

## Check change impact

[Try the offline example](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld&file=review.test.mjs) · [See the test files](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld&tests=1)

Run **Compare** in a trusted local Git project and select **Check impact**. Choose a changed file and filter the unchanged files that import it. **Base only** can reveal importers of a removed module. **Head only** checks the new snapshot. If both snapshots match, the list keeps the shorter path, preferring the head on ties.

Choose a row to trace the imports in 3D. **Open in comparison** opens the committed file or both versions in a read-only diff. **← Impact list** restores your filters. **Copy checklist** includes relative paths and distances, up to 200 matches or 64,000 characters. Check paths before sharing.

The extension reads committed Git blobs on demand, up to 64 MiB of scripts, without using uncommitted edits. The viewer receives numeric import links. File and directory names suggest which matches are tests. Static matches help plan reviews and do not establish test coverage.

## Review by lines

After a comparison, choose **Review by lines**. Unchanged paths disappear. The tallest towers have the most lines added and removed. Switch to **Line balance** for a teal-to-coral view of additions and deletions. **Next file** starts with the largest change. Click **Mark viewed** to dim a tower, then open the next file or filter by **Not viewed**. Marks reset when you leave this local review.

![Reviewing the changes between CodeWorld 1.7 and 2.0, with app.js selected](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v3.1.0/docs/editor-review.png)

**Open diff in VS Code** reads both snapshots directly from Git. **Back to compare** restores the full city. If the combined size of changed files on both sides exceeds 64 MiB, or Git cannot supply complete counts, the regular comparison remains available. The **Review by lines** button appears only when there are committed changes with line statistics.

[Watch the 29-second VS Code demo](https://youtube.com/shorts/DXFt10dlDAg) · [Review a public PR in the browser](https://arsenyyt908-byte.github.io/CodeWorld/#pr=luau&color=balance)

## Local data and limits

- The city receives relative paths, file statistics and import links. Source text stays in the editor. There is no upload step.
- The workspace view indexes up to 100,000 supported paths, 50,000 directories or eight million path characters. A partial index is labeled. Each page considers up to 3,500 paths and reads text files smaller than 500 KB each. Import links cover the current page. It skips symlinks and common dependency folders. **Refresh** rescans saved files. Saving a file also refreshes this view.
- Git is optional for the workspace view. Comparisons require local Git history, include only committed files and support up to 3,500 distinct file paths across both snapshots. The text preview accepts regular UTF-8 files smaller than 500 KB.
- Opening a 3D city in VS Code requires WebGL 2 and a trusted local folder. The exported table can also be read without WebGL.

[Try a public Git comparison in your browser](https://arsenyyt908-byte.github.io/CodeWorld/#compare=express) · [Source code](https://github.com/arsenyyt908-byte/CodeWorld) · [Report an issue](https://github.com/arsenyyt908-byte/CodeWorld/issues)
