// The /skill suggestions in the New agent box's first task. Pure, so tests/ can load it without Herdr.

// Lists ~/.claude's skills and commands, and those of the repo holding $0 (when given), one path per line.
export const LIST_SKILLS = 'list() { for p in "$1"/skills/*/ "$1"/commands/*.md; do [ -e "$p" ] && echo "$p"; done; }; '
  + 'list "$HOME/.claude"; [ -n "$0" ] && top=$(git -C "$0" rev-parse --show-toplevel 2>/dev/null) && list "$top/.claude"; exit 0';
const SKILL_PATH = /\/(?:skills\/([^/]+)\/|commands\/([^/]+)\.md)$/;

// The skill names in LIST_SKILLS' output, sorted, without repeats.
/** @param {string} stdout @returns {string[]} */
export function readSkillNames(stdout) {
  const names = stdout.split("\n").map((line) => SKILL_PATH.exec(line.trim())).map((m) => m?.[1] ?? m?.[2]);
  return [...new Set(names.filter((name) => typeof name === "string" && !name.startsWith(".")))].sort();
}

// The /word being typed right before the cursor: where its slash is and what follows it; null when none.
/** @param {{ text: string, cursor: number }} params @returns {{ start: number, typed: string } | null} */
export function getSkillQuery({ text, cursor }) {
  const m = /(?:^|\s)\/([\w:.-]*)$/.exec(text.slice(0, cursor));
  return m ? { start: cursor - m[1].length - 1, typed: m[1] } : null;
}

// Skills matching what is typed: names starting with it first, then names holding it.
/** @param {{ skills: string[], typed: string, limit: number }} params @returns {string[]} */
export function getSkillMatches({ skills, typed, limit }) {
  const q = typed.toLowerCase();
  const starts = skills.filter((s) => s.toLowerCase().startsWith(q));
  const holds = skills.filter((s) => !s.toLowerCase().startsWith(q) && s.toLowerCase().includes(q));
  return [...starts, ...holds].slice(0, limit);
}

// The text with the /word at the cursor replaced by "/<name> ", and the cursor after it.
/** @param {{ text: string, cursor: number, start: number, name: string }} params @returns {{ text: string, cursor: number }} */
export function insertSkill({ text, cursor, start, name }) {
  const inserted = `/${name} `;
  const rest = text.slice(cursor).replace(/^\S*\s?/, "");
  return { text: `${text.slice(0, start)}${inserted}${rest}`, cursor: start + inserted.length };
}
