const { version } = require("../package.json");
const extension = "arsenyyt908-byte.codeworld-city";
const api =
  "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery";
const listing =
  "https://marketplace.visualstudio.com/items?itemName=" + extension;
const assets = [
  "Microsoft.VisualStudio.Code.Manifest",
  "Microsoft.VisualStudio.Services.VSIXPackage",
  "Microsoft.VisualStudio.Services.VsixSignature",
];

// The gallery can serialize these enums as names or integer masks.
// The bit for "validated" is different on an extension and a version.
function hasFlag(item, flag, mask) {
  if (typeof item?.flags === "number") return Boolean(item.flags & mask);
  return String(item?.flags ?? "")
    .toLowerCase()
    .split(",")
    .some((value) => value.trim() === flag);
}

function stableBuild(v) {
  const pre = v.properties?.some(
    (p) =>
      p.key === "Microsoft.VisualStudio.Code.PreRelease" &&
      String(p.value).toLowerCase() === "true",
  );
  return !pre && (!v.targetPlatform || v.targetPlatform === "universal");
}

// The listing description can update while the package is still being
// verified. Check the version and the assets actually offered by the feed.
async function checkMarketplace(request = fetch) {
  const res = await request(api, {
    method: "POST",
    headers: {
      Accept: "application/json;api-version=3.0-preview.1",
      "Content-Type": "application/json",
      "Cache-Control": "no-cache",
    },
    body: JSON.stringify({
      filters: [
        {
          criteria: [{ filterType: 7, value: extension }],
          pageNumber: 1,
          pageSize: 1,
        },
      ],
      assetTypes: [],
      flags: 1 | 2 | 16, // versions, assets and version properties
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok)
    throw Error("Marketplace query failed (HTTP " + res.status + ").");
  const result = await res.json();
  const item = result.results?.[0]?.extensions?.find(
    (e) => e.publisher?.publisherName + "." + e.extensionName === extension,
  );
  if (
    !hasFlag(item, "public", 256) ||
    !hasFlag(item, "validated", 4) ||
    hasFlag(item, "disabled", 1) ||
    hasFlag(item, "unpublished", 4096)
  )
    throw Error(extension + " is missing from the public, validated listings.");
  const build = item.versions?.find(stableBuild);
  if (!build)
    throw Error("No stable universal build is listed for " + extension + ".");
  if (build.version !== version)
    throw Error(
      "Local version " +
        version +
        " differs from the public stable version " +
        build.version +
        ".",
    );
  if (!hasFlag(build, "validated", 1))
    throw Error(
      "The catalog did not confirm validation of version " +
        version +
        " (flags " +
        (build.flags ?? "missing") +
        ").",
    );
  const missing = assets.filter(
    (type) =>
      !build.files?.some(
        (f) => f.assetType === type && f.source?.startsWith("https://"),
      ),
  );
  if (missing.length)
    throw Error(
      "Missing Marketplace assets for " + version + " — " + missing.join(", "),
    );
  return version;
}

if (require.main === module) {
  checkMarketplace()
    .then((v) => {
      console.log(extension + " " + v + " is public and validated.");
      console.log("Marketplace lists the manifest, VSIX and signature.");
      console.log(listing);
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
module.exports = { checkMarketplace, extension };
