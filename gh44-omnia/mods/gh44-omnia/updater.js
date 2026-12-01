// Self-update I/O: the newest release tag on GitHub, and swapping our installed mod folders for a
// release's. Herdr reloads a mod whose folder changes, so nothing restarts.
import { exec, appHome } from "herdr";
import { OMNIA_REPO } from "./version.js";
import { parseVersionTags, getLatestVersion, getSwapPlan, readOmniaVersion, MOD_MARKER } from "./update.js";

const LS_REMOTE_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const ERROR_TAIL_LINES = 3;
// The gallery entry's mods inside the release tarball.
const RELEASE_MODS_PATH = "gh44-omnia/mods";

// Runs detached, since replacing this mod's folder reloads it and would end the run. Copies every
// release mod to a hidden .<name>.new first; only when all copied does it swap each in with two mv's,
// so a failed copy leaves the install as it was. Then it removes the old folders and the download.
// $1: download folder, $2: release mods, $3: installed mods, then the mod names.
const SWAP_SCRIPT = `
tmp=$1 src=$2 mods=$3; shift 3
for name in "$@"; do
  rm -rf "$mods/.$name.new" "$mods/.$name.old"
  if ! cp -R "$src/$name" "$mods/.$name.new"; then
    for n in "$@"; do rm -rf "$mods/.$n.new"; done; rm -rf "$tmp"; exit 1
  fi
done
for name in "$@"; do mv "$mods/$name" "$mods/.$name.old" && mv "$mods/.$name.new" "$mods/$name"; done
for name in "$@"; do rm -rf "$mods/.$name.old"; done
rm -rf "$tmp"
`;

/** @param {string} output */
const lastLines = (output) => output.trim().split("\n").slice(-ERROR_TAIL_LINES).join("\n");

// The newest vX.Y.Z tag. null: offline, or no release yet.
/** @returns {Promise<string | null>} */
export async function loadLatestVersion() {
  try {
    const r = await exec("git", ["ls-remote", "--tags", "--refs", `https://github.com/${OMNIA_REPO}.git`], { timeout: LS_REMOTE_TIMEOUT_MS });
    return r.code === 0 ? getLatestVersion(parseVersionTags(r.stdout)) : null;
  } catch {
    return null;
  }
}

/** @typedef {{ status: "started", count: number } | { status: "failed", reason: "download" | "mismatch" | "start", message?: string }} UpdateOutcome */

/** @param {string} folder @returns {Promise<string[]>} */
async function listFolders(folder) {
  const r = await exec("sh", ["-c", 'for d in "$0"/*/; do [ -d "$d" ] && basename "$d"; done', folder]);
  return r.code === 0 ? r.stdout.split("\n").map((name) => name.trim()).filter(Boolean) : [];
}

// Our installed mods: the folders that carry MOD_MARKER.
/** @param {string[]} names @returns {Promise<string[]>} */
async function filterOurMods(names) {
  const checks = await Promise.all(names.map((name) => exec("test", ["-f", `${appHome()}/mods/${name}/${MOD_MARKER}`])));
  return names.filter((_name, index) => checks[index].code === 0);
}

// Downloads release v<version> and starts the swap of our mod folders for its ones.
/** @param {{ version: string }} params @returns {Promise<UpdateOutcome>} */
export async function applyUpdate({ version }) {
  /** @type {string | null} */
  let tmp = null;
  let isHandedOver = false;
  try {
    const made = await exec("mktemp", ["-d"]);
    if (made.code !== 0) return { status: "failed", reason: "download", message: lastLines(made.stderr) };
    tmp = made.stdout.trim();
    const url = `https://codeload.github.com/${OMNIA_REPO}/tar.gz/refs/tags/v${version}`;
    const download = await exec("sh", ["-c", 'curl -fsSL "$0" | tar -xz -C "$1"', url, tmp], { timeout: DOWNLOAD_TIMEOUT_MS });
    if (download.code !== 0) return { status: "failed", reason: "download", message: lastLines(download.stderr) };
    const [root] = await listFolders(tmp);
    if (!root) return { status: "failed", reason: "download" };
    const source = `${tmp}/${root}/${RELEASE_MODS_PATH}`;
    // A tag whose version.js wasn't bumped would offer the same update forever.
    const shipped = await exec("cat", [`${source}/gh44-omnia/version.js`]);
    if (shipped.code !== 0 || readOmniaVersion(shipped.stdout) !== version) return { status: "failed", reason: "mismatch" };
    const names = getSwapPlan({ releaseMods: await listFolders(source), ourInstalledMods: await filterOurMods(await listFolders(`${appHome()}/mods`)) });
    const start = await exec("sh", ["-c", 'nohup sh -c "$0" sh "$@" >/dev/null 2>&1 &', SWAP_SCRIPT, tmp, source, `${appHome()}/mods`, ...names]);
    if (start.code !== 0) return { status: "failed", reason: "start", message: lastLines(start.stderr) };
    isHandedOver = true;
    return { status: "started", count: names.length };
  } catch (error) {
    return { status: "failed", reason: "download", message: String(error) };
  } finally {
    if (tmp && !isHandedOver) await exec("rm", ["-rf", tmp]);
  }
}
