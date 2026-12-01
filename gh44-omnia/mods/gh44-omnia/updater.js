// Self-update I/O: the newest release tag on GitHub, and swapping the installed mod folders for a
// release's. Herdr reloads a mod whose folder changes, so nothing restarts.
import { exec, appHome } from "herdr";
import { OMNIA_REPO } from "./version.js";
import { parseVersionTags, getLatestVersion, getSwapPlan } from "./update.js";

const LS_REMOTE_TIMEOUT_MS = 20_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const ERROR_TAIL_LINES = 3;
// The gallery entry's mods inside the release tarball.
const RELEASE_MODS_PATH = "gh44-omnia/mods";
const SELF_MOD = "gh44-omnia";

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

/** @typedef {{ status: "success", replaced: string[], added: string[] } | { status: "failed", reason: "download" | "swap", message?: string }} UpdateOutcome */

/** @param {string} folder @returns {Promise<string[]>} */
async function listFolders(folder) {
  const r = await exec("find", [folder, "-mindepth", "1", "-maxdepth", "1", "-type", "d"]);
  return r.code === 0 ? r.stdout.split("\n").map((path) => path.trim().split("/").pop() ?? "").filter(Boolean) : [];
}

// Downloads release v<version> and puts its mods in place. A folder that fails to copy gets its old
// contents back, so a failed update leaves a working install.
/** @param {{ version: string }} params @returns {Promise<UpdateOutcome>} */
export async function applyUpdate({ version }) {
  /** @type {string | null} */
  let tmp = null;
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
    const plan = getSwapPlan({ releaseMods: await listFolders(source), installedMods: await listFolders(`${appHome()}/mods`) });
    // This mod goes last: Herdr reloads it once its folder changes, which ends this run.
    const names = [...plan.replace, ...plan.add].sort((a, b) => Number(a === SELF_MOD) - Number(b === SELF_MOD));
    for (const name of names) {
      const swap = await exec("sh", ["-c", [
        'old="$1.update-old"', 'rm -rf "$old"', '[ ! -e "$1" ] || mv "$1" "$old"',
        'if cp -R "$0" "$1"; then rm -rf "$old"; else rm -rf "$1"; [ ! -e "$old" ] || mv "$old" "$1"; exit 1; fi',
      ].join("\n"), `${source}/${name}`, `${appHome()}/mods/${name}`]);
      if (swap.code !== 0) return { status: "failed", reason: "swap", message: `${name}: ${lastLines(swap.stderr)}` };
    }
    return { status: "success", replaced: plan.replace, added: plan.add };
  } catch (error) {
    return { status: "failed", reason: "download", message: String(error) };
  } finally {
    if (tmp) await exec("rm", ["-rf", tmp]);
  }
}
