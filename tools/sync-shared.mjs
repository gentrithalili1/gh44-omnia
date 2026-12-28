// Copies the cross-mod files from their master in gh44-agents into every other mod that has a copy,
// and the files a Claude Code mod in claude-mods/ shares with a Herdr mod (CLAUDE_COPIES):
// a mod can't import another mod's files. Edit the master, then run node tools/sync-shared.mjs
// (sync.sh runs it too). A mod gets a file the first time by copying it in by hand.
// tests/crew.test.js checks the copies match. Omnia Desk's lib/ copies (DESK_COPIES) are written
// by this script, the first time too; tests/desk-lib-copies.test.js checks them.
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const MODS_DIR = fileURLToPath(new URL("../gh44-omnia/mods/", import.meta.url));
export const MASTER_MOD = "gh44-agents";
export const SHARED_FILES = ["crew.js", "crewIcon.js", "stores.js", "ranks.js", "demoWorld.js", "live.js"];
// Files a Claude Code mod in claude-mods/ copies from a Herdr mod: [master, copy], from gh44-omnia/.
export const CLAUDE_COPIES = [["mods/gh44-omnia/agent-session.js", "claude-mods/gh44-agent-session/hooks/agent-session.js"]];
const ENTRY_DIR = fileURLToPath(new URL("../gh44-omnia/", import.meta.url));
// Pure logic gh44-desk reuses (05 §3.1, Q2): [master, copy], both under gh44-omnia/mods/. Never
// edit a copy: change the master, run this script, run the master's tests. Each master's own
// relative imports are copied too, keeping the folder shape.
export const DESK_COPIES = [
  ...["leads", "closed", "ranks", "names", "newAgent", "triggers", "skills", "views", "stores", "requests", "agentLink", "crew", "handover"]
    .map((name) => [`gh44-agents/${name}.js`, `gh44-desk/lib/agents/${name}.js`]),
  ["gh44-running/running.js", "gh44-desk/lib/running/running.js"],
  ...["spaceColors", "worktreeList", "machineNames", "spaceGit"].map((name) => [`gh44-spaces/${name}.js`, `gh44-desk/lib/spaces/${name}.js`]),
  // machineNames.js imports ./stores.js; gh44-spaces' stores.js is itself a copy of gh44-agents'.
  ["gh44-agents/stores.js", "gh44-desk/lib/spaces/stores.js"],
  ...["diff", "blocks", "comments", "feedback", "agent"].map((name) => [`gh44-omnia/review/${name}.js`, `gh44-desk/lib/review/${name}.js`]),
  ["gh44-omnia/context/transcript-read.js", "gh44-desk/lib/context/transcript-read.js"],
  ["gh44-omnia/guards.js", "gh44-desk/lib/omnia/guards.js"],
  ["gh44-omnia/repos-folder.js", "gh44-desk/lib/omnia/repos-folder.js"],
  ["gh44-omnia/time.js", "gh44-desk/lib/omnia/time.js"],
  ["gh44-omnia/worktree-path.js", "gh44-desk/lib/omnia/worktree-path.js"],
  // The GitHub panel tab: the old GitHub tab's filters, saved sets and gh reads.
  ...["filters", "saved-filters", "github"].map((name) => [`gh44-omnia/${name}.js`, `gh44-desk/lib/omnia/${name}.js`]),
];

// The mods that carry a copy of file, master left out.
/** @param {string} file @returns {string[]} */
export const getCopyMods = (file) => readdirSync(MODS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== MASTER_MOD && existsSync(`${MODS_DIR}${d.name}/${file}`))
  .map((d) => d.name)
  .sort();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const file of SHARED_FILES) {
    const master = readFileSync(`${MODS_DIR}${MASTER_MOD}/${file}`, "utf8");
    const changed = getCopyMods(file).filter((mod) => {
      const path = `${MODS_DIR}${mod}/${file}`;
      if (readFileSync(path, "utf8") === master) return false;
      writeFileSync(path, master);
      return true;
    });
    console.log(`${file}: ${changed.length ? `copied to ${changed.join(", ")}` : "copies match"}`);
  }
  for (const [master, copy] of CLAUDE_COPIES) {
    const text = readFileSync(`${ENTRY_DIR}${master}`, "utf8");
    const isSame = readFileSync(`${ENTRY_DIR}${copy}`, "utf8") === text;
    if (!isSame) writeFileSync(`${ENTRY_DIR}${copy}`, text);
    console.log(`${master}: ${isSame ? "copy matches" : `copied to ${copy}`}`);
  }
  const deskChanged = DESK_COPIES.filter(([master, copy]) => {
    const text = readFileSync(`${MODS_DIR}${master}`, "utf8");
    const path = `${MODS_DIR}${copy}`;
    if (existsSync(path) && readFileSync(path, "utf8") === text) return false;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    return true;
  });
  console.log(`gh44-desk/lib: ${deskChanged.length ? `copied ${deskChanged.map(([, copy]) => copy).join(", ")}` : "copies match"}`);
}
