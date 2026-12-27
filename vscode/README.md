# CodeWorld for VS Code

Explore your codebase as a 3D city. Select a tower to open its source, trace imports across districts or compare two Git branches without leaving the editor.

## Open your first city

1. Open a trusted local project in VS Code 1.85 or later.
2. Press **F1** and run **CodeWorld: Open City**. Choose a folder if the workspace has several.
3. Press **/**, type part of a path and hit **Enter** to fly to that file. Choose **Open in VS Code** to edit it.

![A local CodeWorld workspace with import links and the Git heat map](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v2.0.0/docs/vscode.png)

**Git heat** colors towers by how many of the last 50 local Git commits touched each path. **Imports** and **Imported by** link common relative dependencies in JavaScript, TypeScript, Lua and Luau. Try **Find & City → Guided flight** to see a district at street level.

## Compare two revisions

Choose **Compare** and enter two local branches, tags or commit IDs. Start with `HEAD~1` and `HEAD` to see the last commit against its first parent. Switch between **Base**, **Both** and **Head**. Green indicates new files, red indicates removals, orange indicates edits and blue-gray indicates unchanged files.

![Compare two versions of CodeWorld and open the diff for app.js](https://raw.githubusercontent.com/arsenyyt908-byte/CodeWorld/v2.0.0/docs/git-diff.png)

Click **Modified** to browse edits. Select a file and choose **Open diff in VS Code** to view read-only snapshots side by side. Added and removed files open individually. Git object IDs and modes catch equal-size edits. Renames appear as removal plus addition. **Exit compare** returns to the saved working files.

## Local data and limits

- The city receives relative paths, file statistics and import links. Source text stays in the editor. There is no upload step.
- The workspace view reads up to 3,500 supported text files smaller than 500 KB each. It skips symlinks and common dependency folders. **Refresh** rescans saved files. Saving a file also refreshes this view.
- Git is optional for the workspace view. Comparisons require local Git history, include only committed files and support up to 3,500 distinct file paths across both snapshots. The text preview accepts regular UTF-8 files smaller than 500 KB.
- WebGL 2 and a trusted local folder are required.

[Try a public Git comparison in your browser](https://arsenyyt908-byte.github.io/CodeWorld/#compare=express) · [Source code](https://github.com/arsenyyt908-byte/CodeWorld) · [Report an issue](https://github.com/arsenyyt908-byte/CodeWorld/issues)
