// Finding a prompt in the terminal's rows, and a prompt as you typed it. Pure.

// Claude Code shows a prompt as "❯ text" (older versions "> text"), a slash command as "❯ /name args".
const PROMPT_MARK = /^\s*[❯>]\s/;
const MAX_NEEDLE = 32;

// The part of a prompt to look for on screen: its first line, spaces collapsed, cut to fit one row.
/** @param {string} prompt */
export const toPromptNeedle = (prompt) => (prompt.split("\n").find((line) => line.trim()) ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NEEDLE);

// The row (from the top) of a prompt in the terminal's rows: the last row that shows a prompt mark and
// holds the needle, after skipping `skip` such rows from the bottom (the same prompt sent again
// later). null: not in the rows.
/** @param {{ rows: string[], needle: string, skip: number }} params @returns {number | null} */
export function findPromptRow({ rows, needle, skip }) {
  if (!needle) return null;
  let left = skip;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!PROMPT_MARK.test(row) || !row.replace(/\s+/g, " ").includes(needle)) continue;
    if (left === 0) return i;
    left--;
  }
  return null;
}

// How many rows hold this prompt: the ones to skip on the next page.
/** @param {{ rows: string[], needle: string }} params */
export const countPromptRows = ({ rows, needle }) => rows.filter((row) => PROMPT_MARK.test(row) && row.replace(/\s+/g, " ").includes(needle)).length;

// The rows a page up brought in: the screen's rows above what was on top before. Claude Code keeps
// its input box and status line at the bottom: those rows, the same on both screens, are left out.
/** @param {{ before: string[], after: string[] }} params @returns {string[]} */
export function getNewRows({ before, after }) {
  let footer = 0;
  while (footer < after.length && footer < before.length && after[after.length - 1 - footer] === before[before.length - 1 - footer]) footer++;
  if (footer === after.length) return [];
  const old = before.slice(0, before.length - footer);
  const next = after.slice(0, after.length - footer);
  // The largest overlap: the new screen's last rows are the old screen's first ones.
  for (let overlap = Math.min(old.length, next.length); overlap > 0; overlap--) {
    if (next.slice(next.length - overlap).every((row, i) => row === old[i])) return next.slice(0, next.length - overlap);
  }
  return next;
}

// One page of the search for a prompt: `fresh` are the rows that page brought in at the screen's top
// (the whole screen before the first page), `left` the same prompts still to skip. "found": the
// prompt's row on screen, so it lands in the part a page brings in, the top half. "top": the page
// brought nothing new, the chat's start. "more": page up again, `left` less this page's copies.
/**
 * @param {{ fresh: string[], needle: string, left: number }} params
 * @returns {{ status: "found", row: number } | { status: "top" } | { status: "more", left: number }}
 */
export function readPromptPage({ fresh, needle, left }) {
  if (fresh.length === 0) return { status: "top" };
  const row = findPromptRow({ rows: fresh, needle, skip: left });
  if (row !== null) return { status: "found", row };
  return { status: "more", left: left - countPromptRows({ rows: fresh, needle }) };
}

// A message that is all one tag: a note from another agent (<hc from=…>), a paste (<pasted_content>),
// or Claude Code's own (<task-notification>…).
const WRAPPED = /^\s*<([a-z][\w-]*)\b[^>]*>([\s\S]*?)<\/\1\b[^>]*>\s*$/;
const PASTED = "pasted_content";
// A note from another agent (a lead's task for its child): its text.
export const HC_NOTE = /^\s*<hc\b[^>]*>([\s\S]*?)<\/hc>\s*$/;

// A prompt as you typed it: a paste's text without its tag. null: not yours (another agent's note,
// Claude Code's own message).
/** @param {string} prompt @returns {string | null} */
export function toTypedPrompt(prompt) {
  const wrapped = WRAPPED.exec(prompt);
  if (!wrapped) return prompt;
  if (wrapped[1] !== PASTED) return null;
  // A paste of another agent's note is that note.
  const text = wrapped[2].trim();
  return text ? toTypedPrompt(text) : null;
}

// How many later prompts share this one's needle: the rows to skip from the bottom to reach it.
/** @param {{ prompts: string[], index: number }} params */
export const countLaterSamePrompts = ({ prompts, index }) => {
  const needle = toPromptNeedle(prompts[index] ?? "");
  return prompts.slice(index + 1).filter((prompt) => toPromptNeedle(prompt) === needle).length;
};
