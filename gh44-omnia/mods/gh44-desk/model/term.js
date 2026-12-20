// Pure, so tests/ can load it.
// A demo session as Claude Code prints it in a terminal (comps/shared/session.js renderTerminal):
// parts/term.js draws these entries in Grid islands of the demo world (slice 3.2).

/**
 * @typedef {{ kind: "user", text: string, isReport: boolean }
 *   | { kind: "think", text: string }
 *   | { kind: "say", lines: string[] }
 *   | { kind: "tool", name: string, arg: string, out: string[] }
 *   | { kind: "ask", tool: string, command: string, options: string[] }
 *   | { kind: "status", text: string }} TermEntry
 * @typedef {{ k: string, text?: string, name?: string, arg?: string, out?: string[], tool?: string, cmd?: string }} SessionEntry
 */

// A reply as the terminal shows it: bold and italics lose their marks, code keeps its backticks
// (renderTerminal strips <code> back to `), and every line after the first is indented 2.
/** @param {string} text @returns {string[]} */
export const getSayLines = (text) => text
  .replace(/\*\*(.+?)\*\*/g, "$1")
  .replace(/(^|[^*])\*(?!\s)(.+?)\*/g, "$1$2")
  .split("\n")
  .map((line, i) => (i === 0 ? line : `  ${line}`));

// A tool's output under it: "  ⎿  " before the first line, 5 spaces before the rest.
/** @param {string[]} out */
const getToolOut = (out) => out.map((line, i) => `  ${i === 0 ? "⎿  " : "   "}${line}`);

// Claude Code's permission options for a command (the comp names the command's program).
/** @param {string} command */
const getAskOptions = (command) => {
  const program = command.trim().split(/\s+/)[0] || "this";
  return ["❯ 1. Yes", `  2. Yes, and don't ask again for ${program} commands`, "  3. No, and tell Claude what to do differently (esc)"];
};

/** @param {SessionEntry[]} entries @returns {TermEntry[]} */
export const getTermEntries = (entries) => entries.flatMap((e) => {
  switch (e.k) {
    case "user":
      return [{ kind: "user", text: e.text ?? "", isReport: false }];
    case "report":
      return [{ kind: "user", text: e.text ?? "", isReport: true }];
    case "think":
      return [{ kind: "think", text: e.text ?? "" }];
    case "say":
      return [{ kind: "say", lines: getSayLines(e.text ?? "") }];
    case "tool":
      return [{ kind: "tool", name: e.name ?? "", arg: e.arg ?? "", out: getToolOut(e.out ?? []) }];
    case "ask":
      return [{ kind: "ask", tool: e.tool ?? "", command: e.cmd ?? "", options: getAskOptions(e.cmd ?? "") }];
    case "status":
      return [{ kind: "status", text: e.text ?? "" }];
    default:
      // The comp's session kinds the terminal does not print (renderTerminal's default).
      return [];
  }
});
