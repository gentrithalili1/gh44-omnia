// The /skill suggestions in the New agent box's first task. Pure, so tests/ can load it without Herdr.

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

// The /word being typed right before the cursor: where its slash is and what follows it; null when none.
/** @param {{ text: string, cursor: number }} params @returns {{ start: number, typed: string } | null} */
export function getSkillQuery({ text, cursor }) {
  const m = /(?:^|\s)\/([\w:.-]*)$/.exec(text.slice(0, cursor));
  return m ? { start: cursor - m[1].length - 1, typed: m[1] } : null;
}

// Where a name's words start: after - _ : . or a space, and at a capital in camelCase.
const WORD_START = /(?:^|[-_:.\s])([a-z0-9])|([A-Z])/g;

/** @param {string} name @param {string} q lowercase */
const hasWordStart = (name, q) => [...name.matchAll(WORD_START)].some((m) => name.slice(m.index + (m[1] ? m[0].length - 1 : 0)).toLowerCase().startsWith(q));

// Skills matching what is typed: names starting with it first, then a word in the name starting
// with it, then names holding it; each tier keeps the skills' order.
/** @param {{ skills: Skill[], typed: string, limit: number }} params @returns {Skill[]} */
export function getSkillMatches({ skills, typed, limit }) {
  const q = typed.toLowerCase();
  /** @param {Skill} s */
  const tier = (s) => {
    const name = s.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (hasWordStart(s.name, q)) return 1;
    return name.includes(q) ? 2 : -1;
  };
  const ranked = skills.map((s) => ({ s, at: tier(s) })).filter((x) => x.at !== -1);
  return [0, 1, 2].flatMap((at) => ranked.filter((x) => x.at === at).map((x) => x.s)).slice(0, limit);
}

// Which visual line the cursor is on (0 = the first), counting wrapped lines at charsPerLine.
/** @param {{ text: string, cursor: number, charsPerLine: number }} params */
export function getCaretLine({ text, cursor, charsPerLine }) {
  const per = Math.max(1, Math.floor(charsPerLine));
  const lines = text.slice(0, cursor).split("\n");
  const last = lines.pop() ?? "";
  return lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / per)), 0) + Math.floor(last.length / per);
}

// The text with the /word at the cursor replaced by "/<name> ", and the cursor after it.
/** @param {{ text: string, cursor: number, start: number, name: string }} params @returns {{ text: string, cursor: number }} */
export function insertSkill({ text, cursor, start, name }) {
  const inserted = `/${name} `;
  const rest = text.slice(cursor).replace(/^\S*\s?/, "");
  return { text: `${text.slice(0, start)}${inserted}${rest}`, cursor: start + inserted.length };
}
