// Electron on Windows can drop empty environment values on the way to
// the extension host. Git still expects a value for every numbered key.
// Restore the empty strings only in the environment for read-only Git calls.
function localGitEnv(parent = process.env) {
  const env = {
    ...parent,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
    GIT_ALLOW_PROTOCOL: "",
  };
  for (const key of Object.keys(parent)) {
    const index = /^GIT_CONFIG_KEY_(\d+)$/.exec(key)?.[1];
    if (index !== undefined && Number(index) < Number(parent.GIT_CONFIG_COUNT))
      env["GIT_CONFIG_VALUE_" + index] ??= "";
  }
  return env;
}
module.exports = { localGitEnv };
