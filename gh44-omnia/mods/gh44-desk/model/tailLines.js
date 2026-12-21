// Pure, so tests/ can load it.
// An agent's last lines for the rail's peek: from its `hc read` screen text, or from its session in
// the demo world.
// Claude Code's spinner glyphs, in front of the working line ("✻ Working… (4m 12s · esc to interrupt)").
const SPINNER = /^\s*[●✻✢✳✶✽·*⏺]\s+\S.*…/;
// A solid rule across the screen: Claude Code's input box edges and the line over a prompt dialog.
const RULE = /^\s*─{4,}\s*$/;
// hc's own note under a read ("[hc] only its screen: …").
const HC_NOTE = /^\[hc\]/;
// hc marks a user prompt with a bar ("▏   ❯ Fix it").
const PROMPT_BAR = /^\s*▏\s*/;
// The input box sits in the last lines of the screen: two rules this close are its top and bottom.
const INPUT_BOX_SPAN = 6;

/** @typedef {{ text: string, isWorking: boolean }} TailLine */

// Where the conversation ends on a screen: above Claude Code's input box, or above the rule over
// a permission or question dialog. The whole screen when there is no rule.
/** @param {string[]} lines */
const getContentEnd = (lines) => {
  const rules = lines.map((l, i) => (RULE.test(l) ? i : -1)).filter((i) => i >= 0);
  if (rules.length === 0) return lines.length;
  const last = rules[rules.length - 1];
  const before = rules.length > 1 ? rules[rules.length - 2] : -1;
  return before >= 0 && last - before <= INPUT_BOX_SPAN ? before : last;
};

// The last `n` lines worth showing from a terminal's screen text (`hc read`): no input box, no
// footer, no blank lines, no hc note. With isWorking, the last spinner line is the working line
// (drawn in the working color).
/** @param {{ text: string, n: number, isWorking?: boolean }} params @returns {TailLine[]} */
export const getTailLines = ({ text, n, isWorking = false }) => {
  if (n <= 0) return [];
  const all = String(text ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => !HC_NOTE.test(l));
  const content = all.slice(0, getContentEnd(all))
    .map((l) => l.replace(PROMPT_BAR, ""))
    .filter((l) => l.trim() !== "" && !RULE.test(l));
  const tail = content.slice(-n);
  let working = -1;
  if (isWorking) {
    for (let i = tail.length - 1; i >= 0; i -= 1) {
      if (SPINNER.test(tail[i])) {
        working = i;
        break;
      }
    }
  }
  return tail.map((l, i) => ({ text: l, isWorking: i === working }));
};

// The comp strips markdown from a reply for these lines (desk.js plain).
/** @param {string} s */
const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^- /gm, "").replace(/\*(.+?)\*/g, "$1");

/** @typedef {{ k: string, text?: string, name?: string, arg?: string, out?: string[], tool?: string }} SessionEntry */

// A demo member's last lines from its comp session (desk.js lines()).
/** @param {{ entries: SessionEntry[] | null | undefined, n: number }} params @returns {TailLine[]} */
export const getSessionLines = ({ entries, n }) => {
  if (n <= 0) return [];
  /** @type {TailLine[]} */
  const out = [];
  /** @param {string} text @param {boolean} [isWorking] */
  const push = (text, isWorking = false) => out.push({ text, isWorking });
  for (const e of entries ?? []) {
    switch (e.k) {
      case "user":
      case "report":
        push(`> ${e.text ?? ""}`);
        break;
      case "think":
        push(`✻ ${e.text ?? ""}`);
        break;
      case "say":
        for (const line of plain(e.text ?? "").split(/\n+/)) if (line.trim()) push(`⏺ ${line}`);
        break;
      case "tool":
        push(`⏺ ${e.name ?? ""}(${e.arg ?? ""})`);
        for (const o of (e.out ?? []).slice(0, 1)) push(`  ⎿  ${o}`);
        break;
      case "ask":
        push(`? ${e.tool ?? ""} command · waiting for you`);
        break;
      case "status":
        push(`✻ ${e.text ?? ""}`, true);
        break;
      default:
        break;
    }
  }
  return out.slice(-n);
};
