// The skills the New agent box's / picker lists (triggers.js matches them), and where the cursor's line is. Pure, so tests/ can load it without Herdr.

/** @typedef {{ name: string, description: string }} Skill */

// Lists ~/.claude's skills and commands, and those of the repo holding $0 (when given): one per
// line, its path, a tab, and the first line of its front matter's description (empty without one).
export const LIST_SKILLS = `desc() { awk 'NR==1 && !/^---/ {exit} NR>1 && /^---/ {exit} /^description:/ { sub(/^description:[ \\t]*/, ""); if ($0 ~ /^[>|][-+]?[ \\t]*$/) { getline; sub(/^[ \\t]+/, "") } print; exit }' "$1" 2>/dev/null; }; `
  + `list() { for p in "$1"/skills/*/ "$1"/commands/*.md; do [ -e "$p" ] || continue; f=$p; [ -d "$p" ] && f="$p/SKILL.md"; printf '%s\\t%s\\n' "$p" "$(desc "$f")"; done; }; `
  + `list "$HOME/.claude"; [ -n "$0" ] && top=$(git -C "$0" rev-parse --show-toplevel 2>/dev/null) && list "$top/.claude"; exit 0`;
const SKILL_PATH = /\/(?:skills\/([^/]+)\/|commands\/([^/]+)\.md)$/;
const QUOTES = /^["']|["']$/g;

// The skills in LIST_SKILLS' output, sorted by name, the first of each name kept.
/** @param {string} stdout @returns {Skill[]} */
export function readSkills(stdout) {
  /** @type {Map<string, Skill>} */
  const byName = new Map();
  for (const line of stdout.split("\n")) {
    const [path = "", ...rest] = line.split("\t");
    const m = SKILL_PATH.exec(path.trim());
    const name = m?.[1] ?? m?.[2];
    if (!name || name.startsWith(".") || byName.has(name)) continue;
    byName.set(name, { name, description: rest.join("\t").trim().replace(QUOTES, "").trim() });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Which visual line the cursor is on (0 = the first), counting wrapped lines at charsPerLine.
/** @param {{ text: string, cursor: number, charsPerLine: number }} params */
export function getCaretLine({ text, cursor, charsPerLine }) {
  const per = Math.max(1, Math.floor(charsPerLine));
  const lines = text.slice(0, cursor).split("\n");
  const last = lines.pop() ?? "";
  return lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / per)), 0) + Math.floor(last.length / per);
}
