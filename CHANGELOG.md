# CodeWorld 3.1.0 Stable

[**Explore the problem map**](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef) · [**Install in VS Code**](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city) · [Watch 10 seconds in 1080p60](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-3.1.0-Problem-Map.mp4) · [Download VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.1.0/CodeWorld-3.1.0.vsix) · [На русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.1.0/README.ru.md)

ESLint found eight errors and eight warnings across nine files in Night Transit. Try [column 31](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef) and [column 12](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=12&rule=eqeqeq) of the same line. The selected tower shows the rule and exact position.

[![From a red tower to two different findings on line 3](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v3.1.0/docs/problems.webp)](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef)

### Live problem map for VS Code

- Place the cursor on an error or warning in a trusted local project, right-click and choose **CodeWorld: Open Problem Map**. Use **Open at line** to select its current range beside the map.
- Choose **Errors** or **Warnings** to filter the list. Red means errors, amber means warnings only and blue means no problems reported. Height reflects the number of findings. The map follows the diagnostics VS Code receives. Some tools only check open documents.

### Browser and standalone HTML

- Drop an ESLint `json` or `json-with-metadata` report into the browser or open it with **ZIP / Report**. The report stays local. You can share a link to a specific finding in the built-in example.
- Paste a public GitHub file link with a line range to open its tower. **Share** pins the commit and selected lines. File and folder links also recognize branches such as `release/1.100`.
- On smaller screens the street map, export controls and file cards leave more room for the city. Both language guides now link to the extension and the selected example file.

### Downloads

Open **CodeWorld.html** for the standalone viewer. The **Stable ZIP** includes that viewer, the **VSIX**, the standalone CLI, documentation and examples. The video is a separate download. The problem map supports up to 3,500 files and 25,000 findings. ESLint JSON reports must be UTF-8 and at most 16 MiB.

**По-русски** — [открой карту ошибок](https://arsenyyt908-byte.github.io/CodeWorld/#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef). В VS Code поставь курсор на подчёркнутый участок и выбери **CodeWorld: Open Problem Map** в контекстном меню. Кнопка **Open at line** вернёт тебя к нужной строке и выделит участок кода.

# CodeWorld 3.0.0 Stable

[**Walk through Express**](https://arsenyyt908-byte.github.io/CodeWorld/#walk=lib%2Fexpress.js) · [Try Luau](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau&walk=1) · [Watch the 1080p60 tour](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.0.0/CodeWorld-3.0.0-Street-View.mp4) · [Install the VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v3.0.0/CodeWorld-3.0.0.vsix) · [На русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v3.0.0/README.ru.md)

Start at `lib/express.js` and follow the imports to `application.js` and `utils.js`. Each building is a file. You can read the code, pick a different route on the map or record a short tour.

[![A street-level tour of three files in Express](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v3.0.0/docs/street.webp)](https://arsenyyt908-byte.github.io/CodeWorld/#walk=lib%2Fexpress.js)

### Explore on foot

- Choose **Walk** in the city, **Walk here** on a building or **Walk path** on an import route. Use **WASD** to move, drag to look around and press **E** to select a tower. On a phone, use the joystick, swipe to look and tap a building.
- Press **N** to follow the next connection, **/** to find another file and **Esc** to return to the overview. The mini-map shows your position. **Arrive now** skips the walk, and reduced motion skips it automatically.
- Open [the second Luau example step](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#luau-2) and choose **Walk from this file**. **View source** highlights the line that loads `Score Counter.luau`. In the VS Code extension, **Open in VS Code** jumps to the matching import when available.
- Try the day, night, rain and fog controls. A shared link to a built-in example remembers the starting building, light and weather. Local folders and ZIPs have no public walk link.

### Export a tour

Choose **MP4** in a browser with WebCodecs and H.264 encoding. Preview a route of up to four buildings, choose portrait or landscape, then render a silent 1080p60 or 720p30 video. Local projects use numbered labels unless you enable **Show file paths**. CodeWorld renders the city and its captions directly without recording your screen.

### Downloads

Open **CodeWorld.html** for the standalone app, use **CodeWorld-CLI.cjs** for Git reports or install the **VSIX** through **Extensions → Install from VSIX** in VS Code. The **Stable ZIP** includes all three, the guides and offline examples. The MP4 is a separate download.

**По-русски.** [Открой пример Luau](https://arsenyyt908-byte.github.io/CodeWorld/examples.ru.html#luau-2) и нажми «Начать прогулку». Клавиша **N** ведёт к следующему файлу. Для записи ролика открой **MP4** в браузере. В локальных проектах имена файлов по умолчанию скрыты.

# CodeWorld 2.9.0 Stable

[**Explore the offline city**](https://arsenyyt908-byte.github.io/CodeWorld/city.html) · [Try the Luau example](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau) · [Download the VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.9.0/CodeWorld-2.9.0.vsix) · [На русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.9.0/README.ru.md)

Send a teammate an interactive map in one HTML file. It opens on the tower or import route you selected. They can explore folders, trace dependencies and print a table without installing CodeWorld or connecting to the internet.

[![Hide paths, save an import route and explore the result offline](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v2.9.0/docs/portable.webp)](https://arsenyyt908-byte.github.io/CodeWorld/city.html)

### Try it

- **Browser.** Open a local folder, ZIP or language example. Choose **Save HTML**, check the sample path and press **Download HTML**. Filters and the current page determine which files are included.
- **VS Code.** Run **CodeWorld: Save Offline City** or right-click a folder in Explorer. The command scans saved files and lets you choose a new destination.
- **CLI.** Run `node CodeWorld-CLI.cjs --city ./my-project -o team.html`. Add `--focus app.js --to lib/map.js` with two paths from your own project to open on a specific route. Git is optional. [Full CLI guide](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.9.0/cli/README.md#save-an-offline-city)

### What travels with the file

Names and extensions are hidden by default. **Keep paths** or the CLI flag `--names` includes relative paths. Both modes omit source text and unresolved imports. Sizes, line counts, type groups, folder structure and static links remain visible. Review the result before sharing.

The table ranks files by direct importers. Use **In a cycle** to find loops, or **Trace** to follow indirect links. The [public example](https://arsenyyt908-byte.github.io/CodeWorld/city.html) covers 81 JavaScript files in CodeWorld 2.8. Twenty files import `data.mjs` directly and twelve more reach it indirectly.

The interactive view uses WebGL 2. Search and sorting still work with JavaScript when WebGL is unavailable. The complete table is readable and printable even with scripts disabled.

# CodeWorld 2.8.0 Stable

[**Trace Luau in your browser**](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau) · [Try Go](https://arsenyyt908-byte.github.io/CodeWorld/#imports=go) · [Try C#](https://arsenyyt908-byte.github.io/CodeWorld/#imports=csharp) · [All 21 examples](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.8.0/IMPORTS.md) · [На русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.8.0/README.ru.md)

Why does a launch script depend on a color palette? Open the Luau example and follow four towers from `Launch.client.luau` to `Palette.luau`. Choose a numbered step and press **View source** to see the exact line that loads the next file.

- **21 working examples.** Switch languages directly in the trace panel or through **Languages → Trace imports**. All 73 sample files are included in the standalone HTML. Sharing an example restores its route.
- **14 more languages and formats.** Local scans now recognize common patterns in Go, Rust, C#, Java, Kotlin, Zig, Dart, GDScript, PHP, Ruby, HTML, CSS, SCSS and Sass. Luau also supports literal bracket names and chained `WaitForChild` and `FindFirstChild` calls.
- **Jump to an import.** The browser highlights the first matching reference in a local folder or ZIP, even on later pages. In VS Code, **Open in VS Code** selects that line in the current buffer.
- **Check impact across revisions.** The CLI, VS Code and ZIP comparison resolve imports against each snapshot independently. Go imports link to local package files. The scanner skips ambiguous matches such as duplicate qualified type names.

The scanner reads static references on the current page. Dynamic imports, build options and custom aliases can change the results. The examples use small original projects. Local files stay on your machine.

[Download the standalone HTML](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.8.0/CodeWorld.html) · [Install the VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.8.0/CodeWorld-2.8.0.vsix) · [Get the CLI](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.8.0/CodeWorld-CLI.cjs) · [Full ZIP](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.8.0/CodeWorld-2.8.0-Stable.zip)

# CodeWorld 2.7.0 Stable

[**See two missed branches on line 113**](https://arsenyyt908-byte.github.io/CodeWorld/#coverage=codeworld&metric=branches&file=folders.mjs&line=113) · [Browse the printable report](https://arsenyyt908-byte.github.io/CodeWorld/coverage.html) · [Download the VS Code extension](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.7.0/CodeWorld-2.7.0.vsix) · [На русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.7.0/README.ru.md)

The module tests for CodeWorld 2.6 ran line 113 of `folders.mjs` once. They passed `HEAD`, so the rest of the condition never ran. Switch to **Branches** to see the two gaps. [The new test](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.7.0/folders.test.mjs#L222) passes a malformed commit ID, verifies rejection before any network request and checks a valid ID. The new run records no missed branches on that line.

### Try it with your own report

- **In the browser**, drop an LCOV file on CodeWorld. A tower's height shows measured lines. Switch between line and branch coverage without losing your place. Rank files by misses or by coverage and step through each gap.
- **In VS Code**, install the attached VSIX and run **CodeWorld: Open Test Coverage** in a trusted local workspace. Select a gap to open the matching source. Refresh after running your tests.
- **In a terminal**, run `node CodeWorld-CLI.cjs --coverage lcov.info -o report.html` with Node.js 22 or newer. The standalone report includes a printable table. Add `--redact` to replace path names. Counts, line numbers and district groupings remain visible.

The sample is pinned to the earlier run of 16 measured files. It shows 2,289 of 2,427 lines and 987 of 1,067 branches hit. Only files reported by the test runner count. Local reports stay on your device.

### Also in this release

- More defensive handling of incomplete GitHub profile entries and revisions.
- Regression tests for truncated folder listings, archive errors and source previews.
- `npm run test:coverage` writes a fresh module report to `dist/lcov.info`. [Reproduction steps and format limits](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.7.0/cli/README.md#explore-test-coverage).

# CodeWorld 2.6.0 Stable

[**Replay the first 21 CodeWorld commits**](https://arsenyyt908-byte.github.io/CodeWorld/history.html) · [Find an equal-size edit](https://arsenyyt908-byte.github.io/CodeWorld/history.html#step=21&changes=same) · [Download the VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.6.0/CodeWorld-2.6.0.vsix) · [Watch the 14.5-second MP4](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.6.0/CodeWorld-2.6.0-Timeline.mp4)

CodeWorld grew from 13 files to 112 by version 2.5. Along the way, 20 edits kept a file’s byte count unchanged. Select **Changes → Same size** on the last snapshot to find one. Click a bar in the file’s size chart to jump to a different commit.

- **VS Code** · Run **CodeWorld: Git Time Machine** to replay the last 12 commits touching your folder. Read a historical file beside the city without switching branches.
- **CLI** · Run `node CodeWorld-CLI.cjs --timeline --steps 20 -o history.html` in a local Git project. The result is a stand-alone replay with a printable table. Use `--redact` to hide names, dates and commit IDs. Sizes and top-level groups remain visible.
- **Browser** · The [Express example](https://arsenyyt908-byte.github.io/CodeWorld/#replay=express&step=12&changes=same) and live GitHub history now detect equal-size edits. Source links follow the selected revision.
- **Video** · Export silent MP4 at 60 fps up to 1920 × 1080 or 1080 × 1920 with supported WebCodecs encoders. Other browsers can use real-time recording where available.

Local history follows the first parent. It needs at least two commits touching the selected directory and supports 3,500 distinct paths. The CLI accepts 2–32 snapshots. [English guide](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.6.0/README.md) · [Инструкция на русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.6.0/README.ru.md)

# CodeWorld 2.5.0 Stable

[**Follow the three-file path**](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld&file=review.test.mjs) · [See six related tests](https://arsenyyt908-byte.github.io/CodeWorld/#impact=codeworld&tests=1) · [Open the report](https://arsenyyt908-byte.github.io/CodeWorld/review.html) · [Download the VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.5.0/CodeWorld-2.5.0.vsix)

Which tests would you check after changing `data.mjs`? The [diff from 2.3 to 2.4](https://github.com/arsenyyt908-byte/CodeWorld/compare/v2.3.0...v2.4.0) includes 30 changed files. Another 20 unchanged files depend on the changes through imports. Six have test names. Try `review.test.mjs → review.mjs → data.mjs`.

- **Check impact** after comparing two ZIPs in the browser or two local commits in VS Code. Filter by changed file, snapshot, path or test name.
- **Follow a result** through numbered towers. Base and head are scanned separately. Removed modules can still show up in base paths.
- **Copy a Markdown checklist** of the filtered matches. It includes file paths. Check them before sharing.
- **Generate a portable report** with `node CodeWorld-CLI.cjs --impact -o impact.html`. Add `--redact` to hide names and keep impact totals only.

The extra scan is local and runs on request. Static imports and test names are hints for review. CodeWorld does not run tests. Limits include 3,500 paths, 64 MiB of eligible scripts and files below 500,000 bytes. [English guide](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.5.0/README.md) · [Инструкция на русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.5.0/README.ru.md)

# CodeWorld 2.4.0 Stable

[**Try the ZIP comparison**](https://arsenyyt908-byte.github.io/CodeWorld/#zip=codeworld) · [Open the city](https://arsenyyt908-byte.github.io/CodeWorld/) · [Download the standalone HTML](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.4.0/CodeWorld.html)

What changed between two downloaded copies of a project? Drop both ZIPs onto CodeWorld and check their order. Each file becomes a tower. Pick a modified one and choose **View diff** to jump straight to the edited lines.

- **Open one ZIP.** Explore folders, follow imports and read a file without extracting the archive. **View source** also works for local folders.
- **Compare two ZIPs.** CodeWorld compares bytes at each path, so edits that keep the same file size are visible. Turn off automatic root removal if the outer directory names matter.
- **Inspect both versions.** **Open base** and **Open head** take you into each version. Return to the selected file with **← ZIP comparison**.
- **Try it offline.** The demo includes 21 selected paths from CodeWorld 2.2 and 2.3. Three files were added and five changed. Click **View diff** for `build.cjs` to see what brought in the new stylesheet.

This update is for the browser and standalone HTML. Local archives stay on your device. Use standard ZIP32 with UTF-8 names, Store or Deflate, up to 128 MiB per archive. Comparisons cover up to 3,500 eligible paths. The reader skips generated folders, files with NUL bytes and files of 500,000 bytes or more. [Full limits and instructions](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.4.0/README.md#compare-two-zips-without-extracting-them) · [Инструкция на русском](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.4.0/README.ru.md)

# CodeWorld 2.3.0 Stable

[**Explore a four-hop import path**](https://arsenyyt908-byte.github.io/CodeWorld/#trace=lib/utils.js&via=examples/hello-world/index.js) · [See the 121 dependents](https://arsenyyt908-byte.github.io/CodeWorld/#trace=lib/utils.js) · [Download the VSIX](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.3.0/CodeWorld-2.3.0.vsix)

What uses `lib/utils.js` in Express? Seven files import it directly. Another 114 reach it through other modules. Follow the Hello World example across five numbered towers, then pick another file to see how it connects.

- **Trace imports.** Explore in either direction, search by path and see a shortest route in import order. Find circular imports through the selected file.
- **Open a file from VS Code.** Right-click a saved file and choose **CodeWorld: Trace Imports**. Open any step beside the city. Saving refreshes the route.
- **Explore more languages.** Follow basic Python imports and quoted C/C++ includes. JS and TS now resolve more local imports, including directory indexes. Lua and Luau use the same navigation.
- **Take the map with you.** Copy a path or export a 1920 × 1080 PNG in the browser. Share a link to an Express route. Local paths stay out of share links.

The [pinned Express snapshot](https://github.com/expressjs/express/tree/43fca52d28a422c8be48fd489cbd4f2d6152bab6) works offline. Open a local folder to scan your own project. Static matches cover the visible files on the current page. The search includes all detected connections even when the city draws only 430 arcs.

# CodeWorld 2.2.0 Stable

[**Explore VS Code in 3D**](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode&folder=src/vs/editor) · [Jump to one file on page two](https://arsenyyt908-byte.github.io/CodeWorld/#example=vscode&page=2&file=src/vs/editor/contrib/suggest/browser/suggestController.ts) · [Install the extension](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city)

The [VS Code 1.100.0 snapshot](https://github.com/microsoft/vscode/tree/19e0f9e681ecb8e5c09d8784acaa601316ca4571) contains 8,299 files. Can you find the one that controls suggestions in the editor? Open **Folders → Files**, type `suggestController.ts` and press **Enter**.

- **Explore across pages.** Browse up to 3,500 paths per page. Search the loaded index, jump to a file, then use **Focus folder** to see its neighbors.
- **Color by folder.** The five largest districts each get their own color. Switch back to file types with one click.
- **Open GitHub folders.** Paste a GitHub folder URL. Share the public folder, page and selection at a pinned revision. Incomplete GitHub trees are labeled and can be explored one subtree at a time.
- **Start in VS Code.** Right-click a workspace folder and select **CodeWorld: Explore Folder in 3D**. Follow the path back to the root and open a file beside the city.
- **Work offline.** The sample includes paths and sizes only. Local folders are processed on your machine. Local paths are excluded from shared links.

The page limit applies to the project explorer. Comparisons and Git history still require a complete set of up to 3,500 paths.

# CodeWorld 2.1.0 Stable

[**Review a real Luau pull request**](https://arsenyyt908-byte.github.io/CodeWorld/#pr=luau&color=balance) · [**Explore an offline Git report**](https://arsenyyt908-byte.github.io/CodeWorld/review.html) · [Install for VS Code](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city)

Which file would you open first in a change touching 126 paths? [Luau #3207](https://github.com/luau-lang/luau/pull/3207) added 6,749 lines and removed 1,349. In CodeWorld, the biggest changes become the tallest towers.

- **Browser** · Paste a public GitHub PR URL or `owner/repo#123`. Filter the changed files, search renamed paths and jump to a GitHub diff. Public links warn you if the revisions have changed.
- **VS Code** · Choose **Compare → Review by lines** to inspect local commits. **Mark viewed** dims a tower. **Next file** skips files you have already checked. Open committed snapshots side by side without switching branches.
- **Command line** · Download `CodeWorld-CLI.cjs` and run `node CodeWorld-CLI.cjs --out review.html` inside a trusted repository with Node.js 22 and Git. The new file includes a 3D view and a printable table. Use `--redact` to replace repository and file names and remove revision IDs.
- **Mobile** · The city fits beside or below the panel as you rotate your screen. File details leave more room to see the selected tower.

The Luau demo works offline. Other public pull requests use GitHub's [file listing API](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files) and require complete results. Viewed marks are local to your review. CodeWorld never submits an approval to GitHub.

[CLI guide](https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.1.0/cli/README.md) · [English walkthrough](https://youtu.be/50AgW774-EE) · [VS Code Short](https://youtube.com/shorts/DXFt10dlDAg)

# CodeWorld 2.0.0 Stable

**[Explore two Express snapshots in 3D](https://arsenyyt908-byte.github.io/CodeWorld/#compare=express)** · [Standalone HTML](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.0.0/CodeWorld.html) · [VS Code extension 2.0.0](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v2.0.0/CodeWorld-2.0.0.vsix)

Two snapshots of Express have 209 files each. Only 52 files stayed identical at the same path. Switch between **Base**, **Both** and **Head**, then click a count to inspect the files behind it. The example runs offline.

- **Compare branches, tags or commits.** Green marks additions, red marks removals, orange marks edits, and blue-gray marks unchanged files. Git object IDs and modes catch changes even when the file size stays the same.
- **Review a change in VS Code.** Run **CodeWorld: Open City** in a trusted local folder, choose **Compare** and select a modified file. **Open diff in VS Code** shows both snapshots side by side without switching branches.
- **Share a public comparison.** Browser links preserve both commit IDs and the selected view.
- **Fly through your code.** Try **Find & City → Guided flight** in either edition. Use **Fly** in a desktop browser for mouse steering, WASD movement, Q/E altitude, Shift boost and Space braking. Click a tower to inspect it.

Comparisons cover up to 3,500 distinct paths across two complete trees. A rename counts as one removal and one addition. Local previews require a regular UTF-8 text file smaller than 500 KB.

To install the VSIX manually, open VS Code 1.85 or newer, press **F1** and run **Extensions: Install from VSIX…**.

# CodeWorld 1.7.0 Stable

[Launch CodeWorld](https://arsenyyt908-byte.github.io/CodeWorld/) · [Install for VS Code](https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city) · [Download VSIX 1.7.0](https://github.com/arsenyyt908-byte/CodeWorld/releases/download/v1.7.0/CodeWorld-1.7.0.vsix)

- In VS Code 1.85+, open a trusted local folder, press **F1** and run **CodeWorld: Open City**.
- Open source files from towers, jump between supported local imports and see changes across up to 50 local Git commits.
- In the browser, switch on Heatmap during Time Machine to see changes in file size and presence.
- Walk at street level with WASD, or check City Score under Find & City.

# CodeWorld 1.6.0 Stable

[Try City Battle](https://arsenyyt908-byte.github.io/CodeWorld/#battle=arsenyyt908-byte%2Coctocat) · [Launch CodeWorld](https://arsenyyt908-byte.github.io/CodeWorld/)

- Compare two public GitHub profiles in adjacent districts. Filter by language and share the comparison.
- Press / to find a tower and fly to it.
- Open Find & City for traffic, rain with stylized reflections, fog and day/night lighting.
- Explore varied tower shapes and marked roads. Traffic defaults to off when reduced motion is enabled.
- Local folders and the demo work offline. Profile comparisons require GitHub access.

# CodeWorld 1.5.0 Stable

[Try City Card](https://arsenyyt908-byte.github.io/CodeWorld/#profile=octocat)

- Create a 1280 × 640 PNG with the skyline, name, district count and top languages of a public repository or profile.
- Download the snapshot and copy README Markdown linking to the interactive city with the selected theme, language and revision.
- Local folders stay private. City Card is hidden for local folders and during timeline playback.

# CodeWorld 1.4.0 Stable

[Explore a profile](https://arsenyyt908-byte.github.io/CodeWorld/#profile=octocat) · [Open the demo](https://arsenyyt908-byte.github.io/CodeWorld/)

- Turn a GitHub username into a city of up to 3,500 public repositories grouped by language.
- Inspect stars and forks, open the file view or share a filtered profile.
- Start a cinematic flight with neon roof lighting and moving aerial lights. Drag or scroll to take over.
- Download CodeWorld.html for offline use with local folders and the bundled demo. GitHub profiles require a connection.

# CodeWorld 1.3.0 Stable

- Play Git history on fixed building lots with pause, seek, replay and speed controls.
- Explore twelve offline Express snapshots or load recent GitHub commits.
- Record dated skyline videos in compatible browsers.

# CodeWorld 1.2.0 Stable

- Copy links to public repositories, selected commits, language filters and palettes. Local folders stay private.
- Open example projects directly from either README and return to the GitHub project from the viewer.
- Add a rendered tour of Express and a preview for shared links.

# CodeWorld 1.1.0 Stable

- Search and filter files with the Languages panel. Lua and Luau are separate categories.
- Recognize 863 catalog entries by filename or extension, using linguist-languages 9.6.0.
- Draw common Lua and Luau require links in local projects. Dynamic calls and custom module mappings may be missed.
- Tested against lua/lua and luau-lang/luau and a mixed local project.

# CodeWorld 1.0.0 Stable

The first stable local distribution is a single HTML file for desktop Chrome and Edge. Open CodeWorld.html directly in a browser. No server, installer, account or access token is needed.

## Changes

- Cancel long operations and open another project without waiting for outdated responses.
- Keep the existing scene if a request fails. Handle network timeouts, missing repositories and unavailable revisions.
- Fit the overview to tower bounds and viewport dimensions. Keep zoom and file selection when switching themes.
- Use one instanced mesh for all district platforms. Skip redrawing the scene while the camera is still.
- Index local files in batches, resolve relative imports and report partial results. Hide remote controls in local mode.
- Export PNG asynchronously and display a fallback when WebGL 2 is unavailable.

## Verification

The local release passed five data tests and automated browser scenarios on Windows with Chrome 159.0.8154.113 and Edge 159.0.4402.78. Both browsers loaded expressjs/express from the public API and opened a historical revision. Controlled browser fixtures cover failed and cancelled requests, manual Live refresh, a 3,501-file input, repeat folder selection and switching to local files during a pending request. Other checks cover wheel zoom, tower selection, theme changes, flight controls, PNG output and a 390 × 844 viewport.

## Known limits

Desktop browsers with WebGL 2 are the target. The narrow layout was exercised using a simulated viewport. Physical phones and other browsers remain untested. The viewer displays up to 3,500 files and 430 relative import links. Commit history covers the latest 20 entries. GitHub availability and anonymous API limits can affect remote views. Local import detection is heuristic.
