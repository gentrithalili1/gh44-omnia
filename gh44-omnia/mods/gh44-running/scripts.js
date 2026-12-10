// The Run script picker: package.json scripts of the shown space's project, how to run them, and which
// of them already run. Pure, so tests/ can load it without Herdr.

/** @typedef {"pnpm" | "yarn" | "bun" | "npm"} PackageManager */
/** @typedef {{ name: string, command: string }} Script */
/** @typedef {{ dir: string, label: string, scripts: Script[] }} ScriptPackage */

/** @type {{ file: string, manager: PackageManager }[]} */
const LOCKFILES = [
  { file: "pnpm-lock.yaml", manager: "pnpm" },
  { file: "yarn.lock", manager: "yarn" },
  { file: "bun.lock", manager: "bun" },
  { file: "bun.lockb", manager: "bun" },
  { file: "package-lock.json", manager: "npm" },
];
const MANAGERS = /** @type {const} */ (["pnpm", "yarn", "bun", "npm"]);
// How far up from the focused folder a package.json is looked for.
export const MAX_PACKAGE_DEPTH = 8;
export const MAX_RECENT = 5;

// The folders to look in, nearest first: from the focused folder up to the project's root (the
// space's folder when the focused one is inside it, else as far as MAX_PACKAGE_DEPTH allows).
/** @param {{ cwd: string | null, root: string | null }} params @returns {string[]} */
export const getPackageDirs = ({ cwd, root }) => {
  const start = (cwd || root || "").replace(/\/+$/, "");
  if (!start) return [];
  const top = root && (start === root || start.startsWith(`${root}/`)) ? root.replace(/\/+$/, "") : null;
  const dirs = [];
  let at = start;
  while (at && dirs.length < MAX_PACKAGE_DEPTH) {
    dirs.push(at);
    if (at === top) break;
    const up = at.slice(0, at.lastIndexOf("/"));
    if (!up || up === at) break;
    at = up;
  }
  return dirs;
};

// A package.json's scripts in file order; null when it isn't valid JSON.
/** @param {string} text @returns {{ name: string | null, scripts: Script[], manager: PackageManager | null } | null} */
export const parsePackage = (text) => {
  try {
    const pkg = JSON.parse(text);
    const scripts = Object.entries(pkg?.scripts ?? {})
      .filter(([, command]) => typeof command === "string")
      .map(([name, command]) => ({ name, command: String(command) }));
    const declared = typeof pkg?.packageManager === "string" ? pkg.packageManager.split("@")[0] : null;
    const manager = MANAGERS.find((m) => m === declared) ?? null;
    return { name: typeof pkg?.name === "string" ? pkg.name : null, scripts, manager };
  } catch {
    return null;
  }
};

// The package manager: one a package.json names (packageManager), else the nearest lockfile, else npm.
/** @param {{ declared: (PackageManager | null)[], files: string[][] }} params nearest first @returns {PackageManager} */
export const getPackageManager = ({ declared, files }) => {
  const named = declared.find(Boolean);
  if (named) return named;
  for (const names of files) {
    const lock = LOCKFILES.find((l) => names.includes(l.file));
    if (lock) return lock.manager;
  }
  return "npm";
};

// One word for sh: as is when it is plain, else in single quotes ("a&b" -> 'a&b', "it's" -> 'it'\''s').
const PLAIN_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;
/** @param {string} word */
export const shellQuote = (word) => (PLAIN_WORD.test(word) ? word : `'${word.replaceAll("'", `'\\''`)}'`);

/** @param {{ manager: PackageManager, name: string }} params */
export const getScriptCommand = ({ manager, name }) => `${manager} run ${shellQuote(name)}`;

// What the script's login shell runs: the script, then the shell again, so its output stays.
/** @param {{ command: string, shell: string }} params */
export const getScriptShellCommand = ({ command, shell }) => `${command}; exec ${shellQuote(shell)} -l`;

// Recently run first (most recent on top), then the rest in file order; a filter keeps names or
// commands that contain it.
/** @param {{ scripts: Script[], recent: string[], filter: string }} params @returns {{ recent: Script[], rest: Script[] }} */
export const getScriptList = ({ scripts, recent, filter }) => {
  const needle = filter.trim().toLowerCase();
  const kept = needle ? scripts.filter((s) => s.name.toLowerCase().includes(needle) || s.command.toLowerCase().includes(needle)) : scripts;
  const byName = new Map(kept.map((s) => [s.name, s]));
  const top = recent.map((name) => byName.get(name)).filter(Boolean).slice(0, MAX_RECENT);
  const topNames = new Set(top.map((s) => s.name));
  return { recent: top, rest: kept.filter((s) => !topNames.has(s.name)) };
};

/** @param {{ recent: string[], name: string }} params */
export const addRecent = ({ recent, name }) => [name, ...recent.filter((n) => n !== name)].slice(0, MAX_RECENT);

const escape = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A running terminal runs this script when its title reads like "pnpm run dev", "pnpm dev" or
// "npm run dev" (any manager), or it carries the name the play button gave it.
/** @param {{ title: string, name: string }} params */
export const isScriptTitle = ({ title, name }) =>
  title === name || new RegExp(`(?:^|\\s)(?:${MANAGERS.join("|")})(?:\\s+run)?\\s+${escape(name)}(?:\\s|$)`).test(title);
