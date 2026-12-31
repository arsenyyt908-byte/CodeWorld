# Trace an import back to its source

[**Explore 21 examples in your browser**](https://arsenyyt908-byte.github.io/CodeWorld/examples.html) · [На русском](https://arsenyyt908-byte.github.io/CodeWorld/examples.ru.html)

The source guide highlights the line that leads to the next file. Choose a tower to read its code. **Copy link** shares that exact file, and **Download ZIP** saves every file in the example. Follow [a Go package with two source files](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#go), [a Rust module](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#rust-2) or [a C++ header](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#cpp-2). No WebGL is required to read or download the examples.

To start a 3D walk at the file you are reading, choose **Walk from this file**. Try [the import in Hud/init.luau](https://arsenyyt908-byte.github.io/CodeWorld/examples.html#luau-2), press **N** to reach `Score Counter.luau` and **Esc** to see the full route.

[Open the Luau example](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau) and choose **View source**. The launch script waits for `Hud`. Close the source, choose step 2 and open the source again. The highlighted `require` explains how `Hud/init.luau` reaches a file named `Score Counter.luau`. The last step opens the destination itself.

To try this with your own code, choose **Open folder** or **Open ZIP**, pick a tower and select **Trace imports**. **Imports** follows dependencies and **Used by** follows callers. Select a result to see a shortest path in import order. In VS Code, right-click a saved file and choose **CodeWorld: Trace Imports**. Select **Open in VS Code** on a step to jump to the import in your editor.

## Try a language

Choose **Languages → Trace imports** in the web app or standalone HTML. Each example contains a small set of original sources. The scanner reads these files locally, just as it reads a folder. The links below open the same routes on the website.

| Example | What the scanner follows |
| --- | --- |
| [Luau](https://arsenyyt908-byte.github.io/CodeWorld/#imports=luau) | `script.Parent`, dot and bracket names, `WaitForChild("Name")` with optional numeric timeout and `FindFirstChild("Name")`. Follows literal chains, including `init.luau` folders. |
| [Lua](https://arsenyyt908-byte.github.io/CodeWorld/#imports=lua) | Relative and dotted `require` paths, including `init.lua` directories. |
| [Go](https://arsenyyt908-byte.github.io/CodeWorld/#imports=go) | Single and grouped imports within the nearest indexed `go.mod`. Each link goes to a non-test file in the imported package. Build tags, `replace` and workspaces can change the actual set. |
| [Rust](https://arsenyyt908-byte.github.io/CodeWorld/#imports=rust) | Top-level `mod`, `#[path]` and common `use crate::`, `self::` and `super::` prefixes. Looks for `.rs` or `mod.rs` and stops if both match. |
| [C#](https://arsenyyt908-byte.github.io/CodeWorld/#imports=csharp) | `using static` and type aliases that match a unique namespace and filename. A plain namespace import creates no link. |
| [Java](https://arsenyyt908-byte.github.io/CodeWorld/#imports=java) | Explicit types and static members matched by package and filename. Package wildcards are skipped. |
| [Kotlin](https://arsenyyt908-byte.github.io/CodeWorld/#imports=kotlin) | Explicit imports, including `as` aliases. Java and Kotlin share a package index. Duplicate qualified names are skipped. |
| [Zig](https://arsenyyt908-byte.github.io/CodeWorld/#imports=zig) | `@import("path.zig")` relative to the caller. Named packages are skipped. |
| [GDScript](https://arsenyyt908-byte.github.io/CodeWorld/#imports=godot) | Literal `extends`, `preload()` and `load()` paths. Resolves `res://` from the nearest indexed `project.godot`, falling back to the project root. |
| [Dart](https://arsenyyt908-byte.github.io/CodeWorld/#imports=dart) | Local `import`, `export` and `part` paths. Skips `dart:` and `package:` URIs. |
| [Ruby](https://arsenyyt908-byte.github.io/CodeWorld/#imports=ruby) | Literal `require_relative`, with or without parentheses and the `.rb` suffix. |
| [PHP](https://arsenyyt908-byte.github.io/CodeWorld/#imports=php) | Literal `include` and `require`, including `_once` and `__DIR__` joined to a string. |
| [HTML](https://arsenyyt908-byte.github.io/CodeWorld/#imports=html) | Relative script sources and stylesheet links. Ignores inline scripts, comments and remote URLs. |
| [CSS](https://arsenyyt908-byte.github.io/CodeWorld/#imports=css) | Local `@import` with a string or `url()`. Ignores query strings and fragments. |
| [SCSS](https://arsenyyt908-byte.github.io/CodeWorld/#imports=scss) | `@use`, `@forward` and `@import`. Looks for files, partials and directory indexes. Skips ambiguous matches. |
| [Sass](https://arsenyyt908-byte.github.io/CodeWorld/#imports=sass) | The same local rules as SCSS, including indented syntax and partials. |
| [JavaScript](https://arsenyyt908-byte.github.io/CodeWorld/#imports=js) | Relative imports, re-exports, literal `import()` and `require()` calls, and directory indexes. |
| [TypeScript](https://arsenyyt908-byte.github.io/CodeWorld/#imports=ts) | Relative JavaScript patterns, TypeScript suffixes and common `.js` to `.ts` paths. |
| [Python](https://arsenyyt908-byte.github.io/CodeWorld/#imports=python) | `import` and `from … import`, relative packages and common project-root or `src/` modules. |
| [C](https://arsenyyt908-byte.github.io/CodeWorld/#imports=c) | Quoted `#include` paths relative to the current file or the project root. |
| [C++](https://arsenyyt908-byte.github.io/CodeWorld/#imports=cpp) | Quoted headers, including relative paths. System headers, macros and compiler include paths are skipped. |

## How to read a route

- A tower represents a file. In [the Go example](https://arsenyyt908-byte.github.io/CodeWorld/#imports=go), both files in the grid package can receive links from one import. This does not imply that the caller uses every symbol in both files.
- Each intermediate step opens at the first matching reference to the next file, when the scanner can locate it. If the open buffer changed and the reference disappeared, the editor opens the file without selecting an unrelated line.
- The [language catalog](LANGUAGES.md) identifies files by name. Import tracing covers a smaller set of patterns. It reads text without compiling code, running a project or downloading modules. Dynamic names, custom aliases, build settings and dependencies outside the current page can change the result.
- The scanner considers up to 128 distinct import requests and 128 resolved targets per file. It resolves against the loaded page before applying a language filter. Tracing searches all detected links between visible files even when the city draws only 430 arcs. For a missing link, try clearing filters and including the relevant module root.
- **Share** on a built-in example copies a link to that public example. Local folders and ZIPs have no share link. Copying a path manually can reveal filenames.

## Send a route without sharing the source

Choose **Save HTML** while a route is open in a local folder, ZIP or language example. The file preserves the visible towers and the selected trace. Choose **Hide names** to replace paths and extensions with numbered labels. Counts, sizes, import links and folder grouping remain visible. **Keep paths** includes the original relative paths.

[Open a real export](https://arsenyyt908-byte.github.io/CodeWorld/city.html) · [Export a route from the CLI](cli/README.md#save-an-offline-city)

## Check a change

Compare two ZIPs, two local Git revisions in VS Code or [two commits with the CLI](cli/README.md). **Check impact** resolves each snapshot separately. A change to a package declaration can redirect a link even when the importing file stayed identical. The results are review hints. They cannot tell you whether your tests will pass.

### Language references

[Go modules](https://go.dev/ref/mod#go-mod-file-module) · [Rust modules](https://doc.rust-lang.org/reference/items/modules.html) · [C# using directives](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/using-directive) · [Kotlin imports](https://kotlinlang.org/docs/packages.html) · [Godot resources](https://docs.godotengine.org/en/stable/tutorials/scripting/resources.html) · [Sass modules](https://sass-lang.com/documentation/at-rules/use/)
