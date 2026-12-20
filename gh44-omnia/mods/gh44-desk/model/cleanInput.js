// Pure, so tests/ can load it.
// The Clean view's input autocompletes as Claude Code's prompt does (round 7 item 14): / at the start
// of the message picks a skill or command (your skills and commands, the repo's, enabled plugins'
// and Claude Code's own), @ after a space picks a file or folder of the agent's repo. The lists come
// from io/cleanInput.js; the matching reuses the New agent box's (lib/agents/triggers.js).
import { getTriggerQuery, getTriggerMatches } from "../lib/agents/triggers.js";
import { LIST_SKILLS } from "../lib/agents/skills.js";

/** @typedef {import("../lib/agents/skills.js").Skill} Skill */
/** @typedef {{ trigger: "/" | "@", start: number, typed: string }} CleanQuery */

// Claude Code's own commands that make sense typed into a running session.
/** @type {Skill[]} */
export const CLAUDE_COMMANDS = [
  { name: "clear", description: "Clear the conversation and start fresh" },
  { name: "compact", description: "Summarize the conversation to free context" },
  { name: "context", description: "Show what fills the context window" },
  { name: "cost", description: "Show this session's cost and duration" },
  { name: "model", description: "Pick the model" },
  { name: "effort", description: "Set the reasoning effort" },
  { name: "memory", description: "Edit the memory files" },
  { name: "permissions", description: "Show and edit permission rules" },
  { name: "agents", description: "Manage sub agent definitions" },
  { name: "mcp", description: "Manage MCP servers" },
  { name: "hooks", description: "Manage hooks" },
  { name: "review", description: "Review a pull request" },
  { name: "rewind", description: "Go back to an earlier point" },
  { name: "status", description: "Show version, model and account" },
  { name: "usage", description: "Show plan usage" },
  { name: "init", description: "Write a CLAUDE.md for this repo" },
  { name: "help", description: "Show help" },
];

// LIST_SKILLS' desc(): the first line of a SKILL.md or command's front matter description.
const DESC_FN = LIST_SKILLS.slice(0, LIST_SKILLS.indexOf("list() {"));

// Lists the skills and commands of plugins: each argument is `<plugin>=<install path>` (the enabled
// installed plugins), and every plugin synced into ~/.claude/plugins/synced (its folder name, less
// a `~g3` version tail, is the plugin). One per line: `<plugin>:<name>`, a tab, the description.
export const LIST_PLUGIN_SKILLS = `${DESC_FN}`
  + `list() { for p in "$2"/skills/*/ "$2"/commands/*.md; do [ -e "$p" ] || continue; f=$p; [ -d "$p" ] && f="$p/SKILL.md"; n=\${p%/}; n=\${n##*/}; n=\${n%.md}; printf '%s:%s\\t%s\\n' "$1" "$n" "$(desc "$f")"; done; }; `
  + `for a in "$@"; do list "\${a%%=*}" "\${a#*=}"; done; `
  + `for d in "$HOME"/.claude/plugins/synced/*/*/; do [ -d "$d" ] || continue; n=\${d%/}; n=\${n##*/}; list "\${n%%~*}" "\${d%/}"; done; exit 0`;

const QUOTES = /^["']|["']$/g;

// LIST_PLUGIN_SKILLS' output as skills, the first of each name kept.
/** @param {string} stdout @returns {Skill[]} */
export const readPluginSkills = (stdout) => {
  /** @type {Map<string, Skill>} */
  const byName = new Map();
  for (const line of stdout.split("\n")) {
    const [name = "", ...rest] = line.split("\t");
    if (!/^[\w.-]+:[\w.:-]+$/.test(name) || byName.has(name)) continue;
    byName.set(name, { name, description: rest.join("\t").trim().replace(QUOTES, "").trim() });
  }
  return [...byName.values()];
};

/** @param {string} text @returns {any} */
const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

// The installed plugins Claude Code loads (installed_plugins.json, less those settings.json's
// enabledPlugins turns off), as LIST_PLUGIN_SKILLS' arguments.
/** @param {{ installed: string, settings: string }} params @returns {string[]} */
export const getPluginArgs = ({ installed, settings }) => {
  const plugins = parseJson(installed)?.plugins;
  const enabled = parseJson(settings)?.enabledPlugins ?? {};
  if (!plugins || typeof plugins !== "object") return [];
  return Object.entries(plugins).flatMap(([key, installs]) => {
    if (enabled[key] === false || !Array.isArray(installs)) return [];
    const path = installs.find((i) => typeof i?.installPath === "string")?.installPath;
    const plugin = key.split("@")[0];
    return path && plugin ? [`${plugin}=${path}`] : [];
  });
};

// Every / item: your and the repo's skills and commands first, then plugins', then Claude Code's.
/** @param {{ own: Skill[], plugins: Skill[] }} params @returns {Skill[]} */
export const getCleanSkills = ({ own, plugins }) => {
  const seen = new Set();
  return [...own, ...plugins, ...CLAUDE_COMMANDS].filter((s) => {
    if (seen.has(s.name)) return false;
    seen.add(s.name);
    return true;
  });
};

// The / or @ word at the cursor. / only opens at the very start of the message: Claude Code reads a
// command only there, and a path typed later ("see /tmp") is not one.
/** @param {{ text: string, cursor: number }} params @returns {CleanQuery | null} */
export const getCleanQuery = ({ text, cursor }) => {
  const query = getTriggerQuery({ text, cursor });
  if (!query) return null;
  switch (query.trigger) {
    case "/":
      return query.start === 0 ? { trigger: "/", start: 0, typed: query.typed } : null;
    case "@":
      return { trigger: "@", start: query.start, typed: query.typed };
    case "#":
      return null;
    default: {
      /** @type {never} */
      const unknown = query.trigger;
      throw new Error(`unknown trigger: ${unknown}`);
    }
  }
};

// The skills matching what follows the /, best first.
/** @param {{ skills: Skill[], typed: string, limit: number }} params @returns {Skill[]} */
export const getSkillMatches = ({ skills, typed, limit }) => {
  const byName = new Map(skills.map((s) => [s.name, s]));
  return getTriggerMatches({ items: skills.map((s) => ({ kind: "skill", value: s.name, title: s.description })), typed, limit })
    .flatMap((i) => byName.get(i.value) ?? []);
};

// A pick replaces the typed word (and the word characters right after the cursor) with the trigger
// and the value, then a space; the cursor lands after it.
/** @param {{ text: string, cursor: number, query: CleanQuery, value: string }} params */
export const insertCleanPick = ({ text, cursor, query, value }) => {
  const rest = /^\S*/.exec(text.slice(cursor))?.[0].length ?? 0;
  const inserted = `${query.trigger}${value} `;
  return {
    text: `${text.slice(0, query.start)}${inserted}${text.slice(cursor + rest).replace(/^ /, "")}`,
    cursor: query.start + inserted.length,
  };
};
