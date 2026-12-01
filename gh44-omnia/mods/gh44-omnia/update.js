// Self-update for a gallery install: which release is newest, whether to check or toast, and
// which mod folders a release replaces. Pure.

export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

// "<sha>\trefs/tags/v1.2.3" from git ls-remote --tags.
const VERSION_TAG = /refs\/tags\/v(\d+\.\d+\.\d+)$/;

/** @param {string} output @returns {string[]} */
export function parseVersionTags(output) {
  return output.split("\n").map((line) => line.trim().match(VERSION_TAG)?.[1]).filter((version) => version !== undefined);
}

/** @param {string} version @returns {number[]} */
const toParts = (version) => version.split(".").map(Number);

// Negative when a is older than b, 0 when equal, positive when newer.
/** @param {{ a: string, b: string }} params @returns {number} */
export function compareVersions({ a, b }) {
  const left = toParts(a);
  const right = toParts(b);
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

/** @param {string[]} versions @returns {string | null} */
export function getLatestVersion(versions) {
  return versions.reduce((latest, version) => (latest === null || compareVersions({ a: version, b: latest }) > 0 ? version : latest), /** @type {string | null} */ (null));
}

/** @param {{ checkedAt: number | null, now: number }} params */
export const isCheckDue = ({ checkedAt, now }) => checkedAt === null || now - checkedAt >= UPDATE_CHECK_INTERVAL_MS;

/**
 * linked: a checkout's install.sh linked the mods, so git pull updates them.
 * unknown: no release found yet (never checked, offline, no tags).
 * @typedef {{ status: "linked" } | { status: "unknown" } | { status: "upToDate" } | { status: "available", latest: string }} UpdateState
 */

/** @param {{ current: string, latest: string | null, isLinked: boolean }} params @returns {UpdateState} */
export function getUpdateState({ current, latest, isLinked }) {
  if (isLinked) return { status: "linked" };
  if (latest === null) return { status: "unknown" };
  return compareVersions({ a: latest, b: current }) > 0 ? { status: "available", latest } : { status: "upToDate" };
}

// Toast a new release once, not on every check.
/** @param {{ state: UpdateState, toastedVersion: string | null }} params */
export const shouldToastUpdate = ({ state, toastedVersion }) => state.status === "available" && state.latest !== toastedVersion;

// The first start of a new version after an update says so; a first install stays quiet.
/** @param {{ lastRunVersion: string | null, current: string }} params */
export const isFreshlyUpdated = ({ lastRunVersion, current }) => lastRunVersion !== null && compareVersions({ a: current, b: lastRunVersion }) > 0;

// The release's mods replace the installed folders of the same name; mods new in the release are added.
/** @param {{ releaseMods: string[], installedMods: string[] }} params @returns {{ replace: string[], add: string[] }} */
export function getSwapPlan({ releaseMods, installedMods }) {
  const installed = new Set(installedMods);
  return {
    replace: releaseMods.filter((name) => installed.has(name)),
    add: releaseMods.filter((name) => !installed.has(name)),
  };
}
