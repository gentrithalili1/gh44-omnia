// The Clean view input's / and @ lists (round 7 item 14; model/cleanInput.js): the skills and
// commands Claude Code offers in the agent's folder, and the files of its repo (git ls-files). Read
// on the first / or @ and kept per folder for every clean copy, read again once older than
// FRESH_MS. Thin: returns what it read, the part draws it.
import { exec, terminals } from "herdr";
import { LIST_SKILLS, readSkills } from "../lib/agents/skills.js";
import { readRepoPathSteps } from "../lib/agents/triggers.js";
import { LIST_PLUGIN_SKILLS, readPluginSkills, getPluginArgs, getCleanSkills } from "../model/cleanInput.js";

/** @typedef {import("../lib/agents/skills.js").Skill} Skill */
/** @typedef {{ status: "loading", at: number } | { status: "error", at: number } | { status: "success", at: number, value: any }} Loaded */

const SKILLS_MS = 10_000;
const PATHS_MS = 15_000;
const FRESH_MS = 60_000;
const READ_PLUGIN_FILES = `cat "$HOME/.claude/plugins/installed_plugins.json" 2>/dev/null; printf '\\n\\036\\n'; cat "$HOME/.claude/settings.json" 2>/dev/null; exit 0`;
const FILE_SEPARATOR = "\n\u001e\n";

/** @type {{ skills: Map<string, Loaded>, paths: Map<string, Loaded> }} */
const CACHE = { skills: new Map(), paths: new Map() };

// The member's folder: Claude's own (the foreground program's), else its terminal's. Local only.
/** @param {{ id: string }} params @returns {string | null} */
export const readMemberFolder = ({ id }) => {
  if (id.includes("/")) return null;
  const t = /** @type {any[]} */ (terminals() ?? []).find((x) => String(x.address) === id);
  const cwd = t?.foreground?.cwd ?? t?.cwd ?? null;
  return typeof cwd === "string" && cwd ? cwd : null;
};

/** @param {{ map: Map<string, Loaded>, folder: string }} params */
const isFresh = ({ map, folder }) => {
  const got = map.get(folder);
  return Boolean(got) && Date.now() - (got?.at ?? 0) < FRESH_MS;
};

/** @param {string} folder @returns {Promise<Skill[]>} */
const loadSkills = async (folder) => {
  const [own, files] = await Promise.all([
    exec("sh", ["-c", LIST_SKILLS, folder], { timeout: SKILLS_MS }),
    exec("sh", ["-c", READ_PLUGIN_FILES], { timeout: SKILLS_MS }),
  ]);
  const [installed = "", settings = ""] = String(files.stdout ?? "").split(FILE_SEPARATOR);
  const plugins = await exec("sh", ["-c", LIST_PLUGIN_SKILLS, "sh", ...getPluginArgs({ installed, settings })], { timeout: SKILLS_MS });
  return getCleanSkills({
    own: own.code === 0 ? readSkills(String(own.stdout ?? "")) : [],
    plugins: plugins.code === 0 ? readPluginSkills(String(plugins.stdout ?? "")) : [],
  });
};

/** @param {{ folder: string, cx: any }} params */
const loadPaths = async ({ folder, cx }) => {
  const r = await exec("git", ["ls-files"], { cwd: folder, timeout: PATHS_MS });
  if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim() || `git ls-files exited ${r.code}`);
  // The index is built in steps, so a big repo does not hold the frame.
  const steps = readRepoPathSteps(String(r.stdout ?? ""));
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await cx.sleep(0);
  }
};

/**
 * Read the list a trigger needs for this folder when it is missing or old; cx.notify() when it lands.
 * @param {{ trigger: "/" | "@", folder: string, cx: any }} params
 */
export const loadCleanList = ({ trigger, folder, cx }) => {
  const map = trigger === "/" ? CACHE.skills : CACHE.paths;
  if (isFresh({ map, folder })) return;
  const before = map.get(folder);
  // A stale list stays shown while it is read again.
  if (before?.status !== "success") map.set(folder, { status: "loading", at: Date.now() });
  else map.set(folder, { ...before, at: Date.now() });
  cx.spawn(async (/** @type {any} */ acx) => {
    try {
      const value = trigger === "/" ? await loadSkills(folder) : await loadPaths({ folder, cx: acx });
      map.set(folder, { status: "success", at: Date.now(), value });
    } catch (error) {
      console.log(`gh44-desk: clean input could not list ${trigger === "/" ? "skills" : "files"} in ${folder}: ${error}`);
      if (before?.status !== "success") map.set(folder, { status: "error", at: Date.now() });
    }
    acx.notify();
  });
};

// What was read for this folder: the skills, or the path index (lib/agents/triggers.js).
/** @param {{ trigger: "/" | "@", folder: string }} params @returns {any | null} */
export const readCleanList = ({ trigger, folder }) => {
  const got = (trigger === "/" ? CACHE.skills : CACHE.paths).get(folder);
  return got?.status === "success" ? got.value : null;
};
