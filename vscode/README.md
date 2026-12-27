# CodeWorld for VS Code

Open a trusted local folder and run **CodeWorld: Open City** from the Command Palette. Select a tower and choose **Open in VS Code**. Press **/** to search by path. Expand **Imports** or **Imported by** to follow supported relative imports in JavaScript, TypeScript, Lua and Luau.

**Git heat** colors towers by how many of the last 50 local Git commits touched each path. Blue indicates no changes and red marks the busiest visible paths. Renames count by path. Git is optional. **Refresh** rescans saved files. Saving a file also refreshes the city.

The extension reads at most 3,500 supported text files smaller than 500 KB each, skips symlinks and common dependency folders, and needs WebGL 2. Open one workspace folder per panel. No source text is sent to the webview or a remote service.
