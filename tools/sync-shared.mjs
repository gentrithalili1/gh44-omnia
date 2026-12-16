// Copies the cross-mod files from their master in gh44-agents into every other mod that has a copy,
// and the files a Claude Code mod in claude-mods/ shares with a Herdr mod (CLAUDE_COPIES):
// a mod can't import another mod's files. Edit the master, then run node tools/sync-shared.mjs
// (sync.sh runs it too). A mod gets a file the first time by copying it in by hand.
// tests/crew.test.js checks the copies match.
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const MODS_DIR = fileURLToPath(new URL("../gh44-omnia/mods/", import.meta.url));
export const MASTER_MOD = "gh44-agents";
export const SHARED_FILES = ["crew.js", "crewIcon.js", "stores.js", "ranks.js", "demoWorld.js", "live.js"];
// Files a Claude Code mod in claude-mods/ copies from a Herdr mod: [master, copy], from gh44-omnia/.
export const CLAUDE_COPIES = [["mods/gh44-omnia/agent-session.js", "claude-mods/gh44-agent-session/hooks/agent-session.js"]];
const ENTRY_DIR = fileURLToPath(new URL("../gh44-omnia/", import.meta.url));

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
}
