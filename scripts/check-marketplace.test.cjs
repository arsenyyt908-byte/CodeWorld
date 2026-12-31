const test = require("node:test");
const assert = require("node:assert/strict");
const { version } = require("../package.json");
const { checkMarketplace, extension } = require("./check-marketplace.cjs");

function catalog(update = () => {}) {
  const build = {
    version,
    flags: "validated",
    properties: [],
    files: [
      "Microsoft.VisualStudio.Code.Manifest",
      "Microsoft.VisualStudio.Services.VSIXPackage",
      "Microsoft.VisualStudio.Services.VsixSignature",
    ].map((assetType) => ({
      assetType,
      source: "https://example.com/" + assetType,
    })),
  };
  const item = {
    publisher: { publisherName: "arsenyyt908-byte" },
    extensionName: "codeworld-city",
    flags: "validated, public",
    versions: [build],
  };
  update(build, item);
  return async (url, options) => {
    assert.equal(
      url,
      "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery",
    );
    assert.equal(options.method, "POST");
    const query = JSON.parse(options.body);
    assert.equal(query.filters[0].criteria[0].value, extension);
    return Response.json({ results: [{ extensions: [item] }] });
  };
}
test("check uses the public extension built by this project", async () => {
  const built = require("../dist/vscode/package.json");
  assert.equal(extension, built.publisher + "." + built.name);
  assert.equal(await checkMarketplace(catalog()), built.version);
  assert.equal(
    await checkMarketplace(
      catalog((v, e) => {
        e.flags = 260;
        v.flags = 1;
      }),
    ),
    built.version,
  );
});
test("a preview or platform build does not displace the stable universal VSIX", async () => {
  assert.equal(
    await checkMarketplace(
      catalog((v, e) =>
        e.versions.unshift(
          {
            ...v,
            version: "9.9.9",
            properties: [
              { key: "Microsoft.VisualStudio.Code.PreRelease", value: "true" },
            ],
          },
          { ...v, version: "9.9.8", targetPlatform: "win32-x64" },
        ),
      ),
    ),
    version,
  );
  await assert.rejects(
    checkMarketplace(
      catalog((v) =>
        v.properties.push({
          key: "Microsoft.VisualStudio.Code.PreRelease",
          value: true,
        }),
      ),
    ),
    /No stable/,
  );
});
test("a changed listing does not prove the expected version is available", async () => {
  await assert.rejects(
    checkMarketplace(catalog((v) => (v.version = "0.0.1"))),
    /differs.*0\.0\.1/,
  );
  await assert.rejects(
    checkMarketplace(catalog((v) => (v.flags = "none"))),
    /did not confirm/,
  );
  await assert.rejects(
    checkMarketplace(
      catalog((v, e) => (e.flags = "validated, public, unpublished")),
    ),
    /public, validated/,
  );
  await assert.rejects(
    checkMarketplace(catalog((v, e) => (e.publisher.publisherName = "other"))),
    /public, validated/,
  );
});
test("missing assets or an unavailable feed cannot report success", async () => {
  for (let i = 0; i < 3; i++)
    await assert.rejects(
      checkMarketplace(catalog((v) => v.files.splice(i, 1))),
      /Missing Marketplace assets/,
    );
  await assert.rejects(
    checkMarketplace(async () => new Response("", { status: 503 })),
    /HTTP 503/,
  );
});
