const template = require("./template.cjs");
const esbuild = require("esbuild");
async function buildCLI() {
  esbuild.buildSync({
    entryPoints: ["cli/main.cjs"],
    platform: "node",
    target: "node20",
    bundle: true,
    format: "cjs",
    banner: {
      js: "#!/usr/bin/env node\n/* CodeWorld CLI | MIT | https://github.com/arsenyyt908-byte/CodeWorld */",
    },
    outfile: "dist/CodeWorld-CLI.cjs",
    define: {
      __CODEWORLD_TEMPLATE__: JSON.stringify(
        await template(require("../build.cjs")),
      ),
    },
  });
}
buildCLI();
