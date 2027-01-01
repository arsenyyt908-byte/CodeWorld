# CodeWorld

**Walk through your code as a 3D city.** Each file is a building. Folders form districts. Follow an import through the streets, open its source or see how the skyline changed across commits.

**[Launch the demo](https://arsenyyt908-byte.github.io/CodeWorld/)** · **[Install in VS Code](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city)** · [Offline VSIX 3.1.0](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-3.1.0.vsix) · [Download the standalone HTML](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld.html) · [Language catalog](LANGUAGES.md) · [Release notes](CHANGELOG.md) · [Русский](README.ru.md)

[**Explore 21 import examples**](https://arsenyyt908-byte.github.io/CodeWorld/examples.html) · [Watch the 35-second walkthrough](https://youtu.be/50AgW774-EE) · [VS Code in 29 seconds](https://youtube.com/shorts/DXFt10dlDAg) · [Offline Git reports](cli/README.md)

## Which tower has two problems on the same line?

[**Open the error**](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef) · [Jump to the warning](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=12&rule=eqeqeq) · [Watch 10 seconds in 1080p60](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-3.1.0-Problem-Map.mp4)

[![The Night Transit problem map opens two findings on line 3 of routes/plan.js](docs/problems.webp)](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef)

In Night Transit, ESLint flags `nightRoute` in column 31 and the `==` comparison in column 12. Both are on line 3. Use **‹** and **›** on the tower to switch between findings. Red means a file has an error, amber means warnings only, and blue means no problems were reported. Taller buildings have more findings.

- **In VS Code**, place the cursor on a diagnostic and right-click **CodeWorld: Open Problem Map**. Use **Open at line** to select its exact range beside the map. To browse the workspace instead, run the command from **F1** with the cursor away from a problem. The map follows the diagnostics reported by VS Code. Language tools may check only open files.
- **In a browser**, drop an [ESLint JSON report](https://eslint.org/docs/latest/use/formatters/#json) into the city or choose **ZIP / Report**. For a project with ESLint configured, add `--format json --output-file codeworld-eslint.json` to your usual ESLint command. The viewer also accepts `json-with-metadata`. Reports stay in the tab. Only the built-in problem example has a public share link.

The map displays up to 3,500 files and 25,000 errors and warnings. Browser reports must be UTF-8 and at most 16 MiB. In larger workspaces, the extension prioritizes files with reported problems and marks a partial view. [How the editor handles local data](vscode/README.md#local-data-and-limits)

[![Follow express.js to application.js and utils.js at street level](docs/street.webp)](https://arsenyyt908-byte.github.io/CodeWorld/#walk=lib%2Fexpress.js)

## Walk through the code

**[Walk through Express](https://arsenyyt908-byte.github.io/CodeWorld/#walk=lib%2Fexpress.js)** · [Follow four Luau files](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau&walk=1) · [Watch the 1080p60 MP4](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.0.0/CodeWorld-3.0.0-Street-View.mp4)

Where does `require(script["Score Counter"])` take you? [Start at the import in Luau](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#luau-2) and choose **Walk from this file**. Open **View source** to read the highlighted line, then press **N** to walk to the counter. The next step leads to the star beside the score.

- **Start anywhere.** Choose **Walk** in the city, **Walk here** on a tower or **Walk path** on an import route. Select a building on the mini-map or press **/** to find one by name.
- **Look around.** Drag or use the arrow keys. Move with **WASD**, hold **Shift** to run and press **E** to select the building in your sights. On a phone, drag the joystick to move, swipe to look and tap a tower. **Esc** returns to the previous view.
- **Follow a link.** The links button lists direct imports and callers when available. In VS Code, **Open in VS Code** jumps to the matching import when CodeWorld can locate it.

### Open a GitHub file in the city

Paste a public GitHub file URL into the [web app](https://arsenyyt908-byte.github.io/CodeWorld/) and choose **Build city**. CodeWorld finds the right page and selects the building. **Share** preserves the commit, path and any line range, including in Street View. The city uses tree metadata. The source opens on GitHub.

Try [the code that picks a place to stand](https://github.com/arsenyyt908-byte/CodeWorld/blob/b10c56e9f2e767b204f11eef57952eb96844082c/street-model.mjs#L122-L132) or [open its tower](https://arsenyyt908-byte.github.io/CodeWorld/#repo=arsenyyt908-byte%2FCodeWorld&ref=b10c56e9f2e767b204f11eef57952eb96844082c&file=street-model.mjs&lines=L122-L132) and select **View lines 122–132 on GitHub**. To pin a file before copying its address, [press **Y** on GitHub](https://docs.github.com/en/repositories/working-with-files/using-files/getting-permanent-links-to-files).

### Save a short video

In a browser with WebCodecs and an H.264 encoder, choose **MP4**. Check the suggested tour of up to four buildings. Choose landscape or portrait, select 1080p60 or 720p30, then **Render MP4 → Download MP4**. CodeWorld renders a silent sequence with fixed timestamps. It records only the city and its captions.

Local projects start with numbered labels. Enable **Show file paths** only if the paths can be shared. Layout and building heights remain visible either way. Street sharing is disabled for private folders and ZIPs. Public links open the selected building, lighting and weather.

[![Save a three-hop import route as an offline city, hide filenames and open the exported table.](docs/portable.webp)](https://arsenyyt908-byte.github.io/CodeWorld/city.html)

## Share a codebase as one offline HTML file

[**Open CodeWorld’s own city**](https://arsenyyt908-byte.github.io/CodeWorld/city.html) · [Try an export with Luau](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau) · [Download the CLI](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-CLI.cjs)

Which file has the most direct importers? Open the city and switch to **Table view**. The table puts `data.mjs` first. Twenty files import it directly. Choose **Trace** to see another twelve that rely on it indirectly. This snapshot covers the 81 JavaScript files in [CodeWorld 2.8](https://github.com/arsenyyt908-byte/CodeWorld/tree/v2.8.0).

1. Open a folder, ZIP or [language example](IMPORTS.md). Pick a tower or a route and choose **Save HTML**.
2. Leave **Hide names** selected or choose **Keep paths**. The preview shows a sample path. Choose **Download HTML**.
3. Open the file in a browser. The city remembers your trace or selection. Search the table, explore a cycle or print the map. The table works without WebGL.

The browser saves only the visible files. Both options exclude source text. **Hide names** preserves line counts, byte sizes, file type groups, folders and import links. A project can still be recognizable from its shape.

In VS Code, run **CodeWorld: Save Offline City** on a trusted folder. From the terminal, run `node CodeWorld-CLI.cjs --city ./my-project -o team.html`. Neither export requires Git. [More options and privacy details](cli/README.md#save-an-offline-city)

## Which line connects two files?

[Open the Luau source](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#luau-2). Why does `require(script["Score Counter"])` land in a file with a space in its name? Follow the highlighted line to that file, then to the palette. Use **Copy link** to share a step, or **Download ZIP** to edit the project locally. The [21 examples](https://arsenyyt908-byte.github.io/CodeWorld/examples.html) work without WebGL. **Open in 3D** shows the route in CodeWorld.

[**Luau**](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau) · [Lua](https://arsenyyt908-byte.github.io/CodeWorld/#imports=lua) · [C++](https://arsenyyt908-byte.github.io/CodeWorld/#imports=cpp) · [Go](https://arsenyyt908-byte.github.io/CodeWorld/#imports=go) · [Rust](https://arsenyyt908-byte.github.io/CodeWorld/#imports=rust) · [C#](https://arsenyyt908-byte.github.io/CodeWorld/#imports=csharp) · [GDScript](https://arsenyyt908-byte.github.io/CodeWorld/#imports=godot) · [All 21 examples](IMPORTS.md)

Open the Luau example and press **View source**. The highlighted line loads `Hud`. Close the reader, choose step 2 and open the source again to see how the script reaches `Score Counter.luau`. Follow the next step to find the palette behind the score.

Choose **Languages → Trace imports** to switch examples. For your own project, open a folder or ZIP, select a tower and choose **Trace imports**. **Open in VS Code** selects the matching line in the editor. The examples also work in the [offline HTML](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld.html).

## How can a line run and still hide a missing test?

[**Inspect line 113 in the city**](https://arsenyyt908-byte.github.io/CodeWorld/#coverage=codeworld&metric=branches&file=folders.mjs&line=113) · [Open the printable report](https://arsenyyt908-byte.github.io/CodeWorld/coverage.html) · [Read the test we added](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.7.0/folders.test.mjs#L222)

The CodeWorld 2.6 module tests ran 2,289 of 2,427 measured lines. They reached line 113 of `folders.mjs` once, with `HEAD`. Switch from **Lines** to **Branches** to see what they skipped. The commit ID check never ran and neither did its error path. In 2.7 we exercise both a valid and a malformed ID. The same line now has zero missed branches.

- **Browser** — Drop `lcov.info` or a `.lcov` file on the city. Each tower represents one file. Height tracks measured lines and color shows the fraction of lines or branches hit. Your report stays on your device.
- **VS Code** — Press **F1 → CodeWorld: Open Test Coverage** and choose a report. **Open missed line** jumps to a matching workspace file.
- **Terminal** — Run `node CodeWorld-CLI.cjs --coverage lcov.info -o report.html`. [Print or redact a report](cli/README.md#explore-test-coverage).

## Which file changed without growing?

[![CodeWorld grows from 13 to 112 files over 21 Git snapshots. Open the interactive timeline.](docs/history.webp)](https://arsenyyt908-byte.github.io/CodeWorld/history.html)

[**Replay CodeWorld’s first 21 snapshots**](https://arsenyyt908-byte.github.io/CodeWorld/history.html) · [Find the equal-size edit](https://arsenyyt908-byte.github.io/CodeWorld/history.html#step=21&changes=same) · [Try it in Express](https://arsenyyt908-byte.github.io/CodeWorld/#replay=express&step=12&changes=same) · [20-second demo in Russian](https://youtube.com/shorts/w1VJ2cS8FjQ) · [Watch the MP4](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.6.0/CodeWorld-2.6.0-Timeline.mp4)

The last snapshot in this demo has 112 files. One changed without gaining or losing a byte. Open **Changes → Same size** and select `package-lock.json`. Click a bar in the file’s size chart to jump to an earlier commit. A gap means the file was absent. **Snapshots** opens the printable table.

**In VS Code**, install [CodeWorld](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city) and run **CodeWorld: Git Time Machine** in a trusted local repository. Pick a tower and choose **Open snapshot** to read its committed contents. You can also focus a folder in the city and press **Time Machine** to replay just that folder.

**From a terminal**, download the [standalone CLI](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-CLI.cjs) and run this inside your project with Git and Node.js 22 or newer.

```sh
node CodeWorld-CLI.cjs --timeline --steps 20 -o history.html
```

Open the one-file report in a browser. The history comes from local commits. Your working files stay untouched. The report contains paths, commit IDs, dates and sizes. Add `--redact` to hide names, IDs and dates. File sizes and top-level grouping remain visible. [More options and limits](cli/README.md#replay-local-history)

## Which unchanged files depend on this change?

[![A five-file path from the Express Hello World example to lib/utils.js. Each tower is numbered in import order.](docs/imports.jpg)](https://arsenyyt908-byte.github.io/CodeWorld/#trace=lib/utils.js&via=examples/hello-world/index.js)

[**Follow a test through three towers**](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld&file=review.test.mjs) · [All 20 matches](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld) · [Six test files](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld&tests=1) · [Printable report](https://arsenyyt908-byte.github.io/CodeWorld/review.html)

The diff between CodeWorld 2.3 and 2.4 lists 30 changed files. Another 20 unchanged files import something that changed. The example traces `review.test.mjs → review.mjs → data.mjs`. Only the last file changed.

1. Compare two ZIPs in the browser or two local commits in [CodeWorld for VS Code](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city). Choose **Check impact**.
2. Pick one changed file or leave all changes selected. Choose **Base only** for old imports, **Head only** for the new snapshot or **Both snapshots** to check both independently.
3. Filter by path, direct or indirect imports, or test names. Select a result to see a shortest path. **← Impact list** keeps your filters. **Copy checklist** copies matching file names and distances as Markdown, up to 200 rows or 64,000 characters.

Scanning is local and starts when requested. Each unchanged file appears once, with the shortest match and preference for the head when distances tie. The [scanner](IMPORTS.md) checks static imports and resolves each version separately, including package names that changed between commits. Test labels come from file and directory names. Use the list to decide what to review. It cannot predict test failures or detect every runtime dependency. The extra scan accepts up to 64 MiB of eligible scripts and 3,500 distinct paths. Regular public GitHub comparisons contain metadata only. The offline example includes a precomputed graph.

## Compare two ZIPs without extracting them

[**Try two real CodeWorld snapshots**](https://arsenyyt908-byte.github.io/CodeWorld/#zip=codeworld) · [Get the standalone HTML](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld.html)

The example uses 21 selected paths from CodeWorld 2.2 and 2.3. Three files were added and five changed. Select **View diff** on the highlighted `build.cjs` tower to see the line that brings the import map's stylesheet into the app.

1. Drag a ZIP onto the city or choose **Open ZIP**. Browse folders, trace imports and click **View source** on a tower. A local folder supports the same viewer.
2. Choose **Compare ZIP** and pick another version, or select both archives together. Check which one is the base. Keep the box checked to ignore a single outer directory such as `project-main/` in each archive.
3. Click a change count to browse paths. **View diff** highlights removed and added lines. Jump between changes with the arrows. **Open base** or **Open head** opens that project at the selected file. **← ZIP comparison** returns to the change.

CodeWorld reads local files in the browser. It never extracts them to disk or sends them to a server. Comparison checks the bytes of supported source files at matching paths, including equal-size edits. Moves appear as a removal and an addition. Permission changes are ignored. Local sharing is disabled.

<details>
<summary>Archive and viewer limits</summary>

- Use a current browser with WebGL 2 and raw Deflate support. Each ZIP can be up to 128 MiB with up to 192 MiB of eligible source data, 65,534 entries and a 16 MiB directory. Standard ZIP32 with UTF-8 paths, Store or Deflate works. Split, encrypted and ZIP64 archives are unsupported.
- The local scanner skips common generated folders, symlinks in ZIPs, unsupported types, files with NUL bytes and files of 500,000 bytes or more. A ZIP comparison accepts up to 3,500 distinct candidate paths. A path excluded by a size or binary check is left out on both sides.
- The read-only viewer handles UTF-8 files of up to 50,000 lines per file. Very large replacements may be grouped into a single change. The browser labels those blocks. The file comparison still checks the full bytes.
- To rebuild the example with both pinned commits available locally, run `node scripts/zip-demo.cjs` and `npm run build`.

</details>

## What depends on a single file?

[**Follow Hello World through Express**](https://arsenyyt908-byte.github.io/CodeWorld/#trace=lib/utils.js&via=examples/hello-world/index.js) · [See all 121 files that use `lib/utils.js`](https://arsenyyt908-byte.github.io/CodeWorld/#trace=lib/utils.js)

Seven files in this Express snapshot import `lib/utils.js` directly. Another 114 reach it through other modules. Choose any result to see a shortest path, ordered from the importer to its dependency.

1. Click **Trace imports** on the demo or open a local folder and select a tower. **Used by** finds files that depend on it. **Imports** follows its dependencies.
2. Search by path, then press **Enter**. Click a step to move the camera. **Show cycle** appears when there is a loop through the starting file.
3. **Copy path** copies the ordered names. **Export PNG** creates a 1920 × 1080 diagram with a path list. **Share** reopens an Express trace. Local folders have no share button. Check any paths visible in a diagram before posting it.

In VS Code, right-click a saved file in the editor or Explorer and choose **CodeWorld: Trace Imports**. You can open any step beside the map. Saving a file refreshes the route.

Tracing uses static matches between visible files on the current page. The Express demo includes a frozen import map. A normal GitHub tree contains only metadata. To trace your own repository, open its local folder or ZIP. [Supported syntax and limits](IMPORTS.md)

## Find one file in VS Code’s 8,299

[Watch the 20-second VS Code Short](https://youtube.com/shorts/b73C2--DQss) · [**Explore the editor’s 1,170 files**](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode&folder=src/vs/editor) · [Jump to the suggestions controller](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode&page=2&file=src/vs/editor/contrib/suggest/browser/suggestController.ts) · [See the whole repository](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode)

[![Six districts inside the VS Code editor with a distinct color for each main folder](docs/folders.png)](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode&folder=src/vs/editor)

1. Choose **Folders**, then **Files**. Search for `suggestController.ts` and press **Enter**. CodeWorld opens the right page and selects its tower.
2. Click **Focus folder** to see its neighbors. The path above the skyline takes you back up. **Color** switches between file types and the five largest folders on screen, with one extra color for the rest.
3. **Share** and **City Card** include the public folder, page and selected file. Public links are disabled for local projects. Use **Save HTML** for an offline copy.

The offline example includes file paths and byte counts from [VS Code 1.100.0](https://github.com/microsoft/vscode/tree/19e0f9e681ecb8e5c09d8784acaa601316ca4571). To explore a live branch, paste [the editor folder URL](https://github.com/microsoft/vscode/tree/release/1.100/src/vs/editor) into the [web app](https://arsenyyt908-byte.github.io/CodeWorld/) and choose **Build city**. CodeWorld recognizes `release/1.100` as the branch and opens `src/vs/editor`. **Share** pins the folder to the commit you viewed.

[GitHub can truncate a recursive listing](https://docs.github.com/en/rest/git/trees#get-a-tree). When that happens, the folder browser can still open individual subtrees. Search covers only the loaded index.

## Which files would you review first?

[**Explore 126 changed files in Luau**](https://arsenyyt908-byte.github.io/CodeWorld/#pr=luau&color=balance) · [Original pull request](https://github.com/luau-lang/luau/pull/3207)

[![A pull request in CodeWorld. Tall towers mark the largest edits, with teal additions and coral deletions.](docs/review.png)](https://arsenyyt908-byte.github.io/CodeWorld/#pr=luau&color=balance)

Paste a public GitHub pull request URL or `owner/repo#123` into **Build city**. Each tower represents one changed path. Height uses the number of lines added plus lines removed on a logarithmic scale. **Line balance** separates additions from deletions. **File status** shows added, modified, deleted and renamed paths.

* Choose **Next file** to start with the largest change. Click **GitHub diff** to read the patch. Mark a file viewed to dim it. **Browse files** can search the previous name of a renamed file.
* **Share** includes the selected path and revision IDs. If the PR moves, CodeWorld warns you and opens the current overview. Your checkmarks stay in this tab when session storage is available. Nothing is submitted to the PR.
* The Luau example works offline. Other PRs use the public GitHub API, which can include patches in the response. CodeWorld keeps the file metadata and line counts. [GitHub lists up to 3,000 changed files](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files). Incomplete results are rejected.

### Take a review offline

[Download CodeWorld CLI](https://github.com/arsenyyt908-byte/CodeWorld/releases/latest/download/CodeWorld-CLI.cjs) and run this inside a trusted Git repository with Node.js 22 installed.

```sh
node CodeWorld-CLI.cjs --base HEAD~1 --head HEAD --out review.html
```

Open `review.html` to explore a 3D city or read a printable table. The report includes relative paths and commit IDs. Add `--redact` to replace names and hide commit IDs. Source code stays out of the report. [See the CodeWorld 2.3 → 2.4 example](https://arsenyyt908-byte.github.io/CodeWorld/review.html) · [CLI options](cli/README.md)

## What changed between two commits?

**[Try the Express comparison](https://arsenyyt908-byte.github.io/CodeWorld/#compare=express)** · [July 2011](https://github.com/expressjs/express/commit/9f2b344be8246f540b9ab6256f8f499d26c38fc0) and [April 2012](https://github.com/expressjs/express/commit/27b1b5e3b38c0eb90d74fd70a29d54f902a4964d) both have **209 files**. Only **52** stayed identical at the same path. Switch between **Base**, **Both** and **Head** to see how the city changed. This demo works offline.

[![Express in Git Compare with 108 added, 108 removed, 49 modified and 52 unchanged paths](docs/compare-en.gif)](https://arsenyyt908-byte.github.io/CodeWorld/#compare=express)

Open **Compare** in the browser, enter a public GitHub repository and pick two branches, tags or commits. Each path keeps its lot. Green marks additions, red marks removals, orange marks edits, and blue-gray marks unchanged files. Select a count to filter the list, then pick a file to fly to it. **Share** pins the comparison to both commits.

Compare checks Git object IDs and modes, so it catches equal-size edits. It compares two snapshots directly. A rename appears as one removal and one addition. Incomplete trees and pairs with more than 3,500 distinct file paths are rejected. The browser reads GitHub metadata and links to the source at each revision.

**[Install CodeWorld in VS Code](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city)** to compare commits in a local repository. Select a modified tower and choose **Open diff in VS Code**. Both snapshots are read-only and your working tree stays untouched.

## CodeWorld in VS Code

1. [Install the extension from the Marketplace](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city) in VS Code 1.85 or later.
2. Open a local project you trust. The command is unavailable in Restricted Mode.
3. Press **F1** and run **CodeWorld: Open City**. Press **/** to find a file by path.

Turn on **Git heat** to see which files changed most often over the last 50 local commits. Select a tower and choose **Open in VS Code**, or follow **Imports** and **Imported by** to explore related modules. [Supported imports and scan limits](vscode/README.md)

[![CodeWorld exploring its own source. The app.js tower shows 10 changes and 5 local imports](docs/vscode.png)](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city)

<details>
<summary>Install with the command line or a VSIX file</summary>

```sh
code --install-extension arsenyyt908-byte.codeworld-city
```

For manual installation, [download the 3.1.0 VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-3.1.0.vsix), press **F1** and run **Extensions: Install from VSIX…**.

</details>

## In the browser

[Watch the walkthrough in Russian](https://youtu.be/Gcm1cvUByDQ)

**Time Machine → Heatmap** counts additions, removals and edits across the loaded snapshots, including edits that preserve byte length. **Find & City → Walk streets** uses WASD and drag to look. Press Esc to exit. **City Score** rewards the number and variety of visible buildings and districts.

### Living City

Choose **Find & City → Guided flight** for an automatic street-to-skyline tour. It also works in VS Code. For manual control in a desktop browser, select **Fly**. Steer with the mouse, use **WASD** to move, **Q/E** to descend or climb, **Shift** to accelerate and **Space** to brake. Aim at a tower and click to inspect it. **Esc** returns to orbit.

Open **Find & City** or press **/**. Type part of a path or repository name and press Enter to fly to the first result. Switch between night, day and a 90-second cycle. Rain adds reflections, Fog softens distant towers. Turn off Traffic with static lighting and clear skies to let the scene rest when idle.

**[City Battle](https://arsenyyt908-byte.github.io/CodeWorld/#battle=arsenyyt908-byte%2Coctocat)** compares two GitHub usernames. The first district belongs to the first username. Tower height uses the same scale on both sides. Each total counts the visible public repositories and their stars and forks, including forked projects. A language filter updates both totals. Share copies a link to the comparison. GitHub request limits apply.

**Explore real projects** · [React](https://arsenyyt908-byte.github.io/CodeWorld/#repo=facebook%2Freact) · [Linux](https://arsenyyt908-byte.github.io/CodeWorld/#repo=torvalds%2Flinux) · [Sodium, a Minecraft mod](https://arsenyyt908-byte.github.io/CodeWorld/#repo=CaffeineMC%2Fsodium)

Large trees are divided into pages of up to 3,500 paths. The folder browser searches across pages. If CodeWorld helps you explore a project, star it on GitHub to find it again.

**[Profile City](https://arsenyyt908-byte.github.io/CodeWorld/#profile=octocat)** · Enter a GitHub username or profile URL. Each public repository becomes a tower scaled by GitHub’s reported size. Districts group repositories by primary language. Select a tower to see stars and forks, then choose **Explore repo** to open its files. Profiles load up to 3,500 repositories in pages of 100.

**Cinematic** flies around the skyline with changing altitude and distance. Drag or scroll to take control.

### Add a City Card to your README

Open a public city, rotate to your preferred angle and click **City Card**. Download the PNG next to your README.md, copy the Markdown and commit both files. The image is a snapshot. Click it to explore the interactive city. Percentages count repositories or files by language. Regenerate the image to refresh it.

[![CodeWorld city for @arsenyyt908-byte](docs/codeworld-city.png)](https://arsenyyt908-byte.github.io/CodeWorld/#profile=arsenyyt908-byte)

**Choose a city** · [Express](https://arsenyyt908-byte.github.io/CodeWorld/) · [Luau scripts](https://arsenyyt908-byte.github.io/CodeWorld/#repo=luau-lang%2Fluau&language=Luau&theme=2) · [Lua in warm colors](https://arsenyyt908-byte.github.io/CodeWorld/#repo=lua%2Flua&theme=3)

Use **Share** to copy a link to a public city with its selected revision, language and palette. Share is hidden for local folders and ZIPs.

## Git Time Machine

[![Watch Express grow from 7 to 216 files across 12 Git snapshots](docs/tour.gif)](https://arsenyyt908-byte.github.io/CodeWorld/)

Press **Time Machine** in the Express demo to watch 12 sampled snapshots from 2009 to 2026 offline. The sample includes file paths, byte counts, dates and commit IDs from [Express](https://github.com/expressjs/express). Select the date to inspect the original commit.

For a public repo the viewer samples up to 12 recent commits from the default branch with up to 13 GitHub API calls. Consecutive snapshots can span merges. Height follows byte size. **Changes** compares Git object IDs and file modes. Renames appear as a removal and an addition. Pick a removed file to see it in the preceding snapshot. Histories require complete trees with at most 3,500 distinct paths. For a local project, use the extension or the CLI.

Select a speed and choose **Export MP4** for a silent video. On supported browsers the encoder writes 60 frames per second at up to 1920 × 1080, or 1080 × 1920 in portrait. Rendering can take longer than playback. Other browsers may offer real-time MP4 or WebM recording at a variable frame rate. Keep the tab visible. Resizing cancels the export.

## Take a 30-second tour

1. [Open the demo](https://arsenyyt908-byte.github.io/CodeWorld/) in Chrome or Edge. For offline use, download CodeWorld.html.
2. Click a tower to inspect the file. Drag to orbit and scroll to move closer.
3. Enter `luau-lang/luau` and choose **Build city**. Open **Languages**, select **Luau**, then compare the layout with **C++**.
4. Choose **Export PNG** to save the skyline for your project's README.

## Two ways to explore

| | Local folder or ZIP | Public GitHub repository |
|---|---|---|
| Input | Choose a local folder or ZIP | Paste a repository URL or `owner/repo` |
| Tower height | Line count | File size in bytes |
| Extra detail | [Import paths and source lines](IMPORTS.md) | Recent revisions and Live mode |
| Network | Works offline, files stay on your device | Requests metadata directly from GitHub |

## Controls and features

* **Languages** shows file counts, filters the city by language and searches the offline catalog by name or extension. Choose All to restore the city. The catalog has 863 language and format entries, including 585 classified as programming languages. Filename and suffix matching is approximate. Shared extensions may use a default or combined label. See [full list](LANGUAGES.md).
* **Open folder** or **Open ZIP** reads supported text files on your computer. No local file contents are uploaded. Height represents line count. Gold arcs connect local modules. The [import guide](IMPORTS.md) covers patterns in 21 languages and formats. Computed imports, custom aliases and build settings can change the result.
* **Build city** accepts owner/repo or a public GitHub repository URL. GitHub mode uses the tree API and height represents byte size. Colors represent file types. Each top-level directory gets a district.
* **History** loads up to 20 recent commits. Choose a revision to rebuild the city. **Live** checks the default branch every two minutes while the tab is visible. Public API rate limits apply.
* Drag to orbit, wheel to zoom, click to inspect. **Fly** captures the pointer. Escape returns to orbit.
* **Export PNG** saves the current view. Add the image to your repository and reference it in Markdown with `![City](codeworld.png)`. Review visible names before sharing.

## Scope

One page displays up to 3,500 files and 430 import arcs. Search covers all detected connections on that page even when only 430 arcs fit. The local scanner examines up to 128 distinct import requests and 128 targets per supported file. Use Cancel to stop indexing or a pending GitHub request. Local mode skips files of 500,000 bytes or more and common dependency and output directories. GitHub trees may be truncated. The offline [Express snapshot](https://github.com/expressjs/express/tree/43fca52d28a422c8be48fd489cbd4f2d6152bab6) contains paths, sizes and 154 local import links. Source links in the timeline follow the selected snapshot. To reproduce the graph, run `node scripts/express-imports.mjs /path/to/express` with a local Express clone containing the pinned commit.

## Development

After a release, run `npm run check:marketplace` to compare the latest stable universal extension in the public VS Code catalog with `package.json`. This read-only check also looks for the manifest, VSIX and signature in the listing. It requires no sign-in and downloads no package.

Build and test the extension with `npm ci` and `npm run test:extension`. To package, run `npx @vscode/vsce package --no-dependencies` inside `dist/vscode`.

Use Node.js 22. Run `npm ci` followed by `npm run build`. Open `dist/index.html` directly or serve the dist folder with a static web server. Run `npm run pages` to refresh the standalone copy and the English and Russian import guides in docs. To rebuild only the guides, use `npm run examples`. Run `npm run test:examples` to verify the generated pages, code, downloads and navigation.

`npm test` builds the app, runs the Node data tests and exercises desktop Chrome using controlled network responses. The default suite needs no live API access. Use `npm run test:online` to check Express and its history against GitHub. Set the environment variable `BROWSER_CHANNEL=msedge` to run the same tests in Edge. Both browser suites require the selected browser to be installed. Run `node test.cjs --preview` after a build to refresh the screenshot.

Use `npm run test:cli` to test the self-contained report generator. Run `npm run demo:reports` with full history to rebuild the four public reports from pinned data. Run `npm run test:street` to check movement, street navigation, local privacy and MP4 export. Run `node comparison.test.cjs --online`, `node review.test.cjs --online` and `node folders.test.cjs --online` after a build for live GitHub comparisons, PR and folder checks. [Rebuild the VS Code snapshot](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.1.0/scripts/vscode-demo.cjs) from its public file tree. The browser and the extension share the snapshot comparison logic in `comparison.mjs`. Navigation lives in `flight.mjs`, the comparison controls in `revisions-ui.mjs`, and the local Git adapter in `vscode/git.js`.

Contributions welcome, particularly language-aware dependency parsers, accessible navigation and file-level CI annotations. Include a test fixture or a screenshot for visual changes.

The catalog comes from linguist-languages 9.6.0. Run `node catalog.mjs` to regenerate languages.json. The bundled page includes MIT and third-party notices.

CodeWorld and Three.js use the MIT license. The web app and offline reports include [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8) for MP4 export under MPL 2.0. The builds include dependency notices. To refresh the equal-size markers in the Express sample, run `node scripts/express-timeline.cjs` with GitHub CLI available.
