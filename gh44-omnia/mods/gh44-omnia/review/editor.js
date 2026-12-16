// Open in editor: which editor opens a file (the reviewEditor setting, then a GUI $VISUAL / $EDITOR, then
// the first of zed, cursor, code installed), its label, the command that opens a file at a line, and
// the line a hunk opens at. Never the macOS default app: it can be a browser for .js. Pure, so tests/ can load it without Herdr.

/** @typedef {import("./diff.js").DiffFile} DiffFile */

// The reviewEditor setting's value that picks on its own.
export const AUTO_EDITOR = "auto";
// The editor CLIs looked for, in this order.
export const KNOWN_EDITORS = ["zed", "cursor", "code"];
/** @type {Record<string, string>} */
const EDITOR_LABELS = { zed: "Zed", cursor: "Cursor", code: "VS Code" };
// Editors that run in a terminal: Review has none to run them in, so they are skipped.
const TERMINAL_EDITORS = ["vi", "vim", "nvim", "nano", "pico", "hx", "helix", "micro", "kak", "joe", "ne", "mg", "ed", "emacsclient"];
const EMACS = "emacs";
// emacs without a window: a terminal editor too.
const NO_WINDOW_FLAGS = ["-nw", "-t", "--no-window-system", "--tty"];
// The marked lines the login shell prints, so its own output (a greeting, say) is told apart.
export const EDITOR_ENV_MARKS = ["OMNIA_VISUAL=", "OMNIA_EDITOR="];

// A name that can be a CLI (no space): "subl" is, "Sublime Text" is not.
export const CLI_NAME = /^[\w.+-]+$/;

// "/usr/local/bin/code --wait" -> "code".
/** @param {string} command */
const toEditorName = (command) => command.trim().split(/\s+/)[0]?.split("/").pop() ?? "";

/** @param {string} command */
const isTerminalEditor = (command) => {
  const [first = "", ...flags] = command.trim().split(/\s+/);
  const name = first.split("/").pop() ?? "";
  if (name === EMACS) return flags.some((flag) => NO_WINDOW_FLAGS.includes(flag));
  return TERMINAL_EDITORS.includes(name);
};

// The editor's name: the setting unless "auto"; else the first GUI one in env ($VISUAL, $EDITOR), a known one only when installed;
// else the first installed of KNOWN_EDITORS. null: none.
/** @param {{ setting: string, env: string[], installed: string[] }} params @returns {string | null} */
export function pickEditor({ setting, env, installed }) {
  if (setting !== AUTO_EDITOR) return setting;
  for (const command of env) {
    const name = toEditorName(command);
    if (!name || isTerminalEditor(command)) continue;
    if (!KNOWN_EDITORS.includes(name) || installed.includes(name)) return name;
  }
  return KNOWN_EDITORS.find((name) => installed.includes(name)) ?? null;
}

// "Open in Zed": a known editor's name, else as it is.
/** @param {string} editor */
export const getEditorLabel = (editor) => EDITOR_LABELS[editor] ?? editor;

// zed path:line; cursor and code -g path:line; another editor's CLI with the path; with no CLI found, its app by name. No line for either.
// program: the editor's CLI as found; null: none found (a known editor then runs by its name).
/** @param {{ editor: string, program: string | null, path: string, line: number }} params @returns {{ program: string, args: string[] }} */
export function toOpenCommand({ editor, program, path, line }) {
  const at = `${path}:${line}`;
  switch (editor) {
    case "zed": return { program: program ?? editor, args: [at] };
    case "cursor": case "code": return { program: program ?? editor, args: ["-g", at] };
    default: return program ? { program, args: [path] } : { program: "open", args: ["-a", editor, path] };
  }
}

// $VISUAL and $EDITOR from the login shell's marked lines; "" when unset.
/** @param {string} output @returns {string[]} */
export function readEditorEnv(output) {
  const lines = output.split("\n");
  return EDITOR_ENV_MARKS.map((mark) => lines.filter((line) => line.startsWith(mark)).at(-1)?.slice(mark.length).trim() ?? "");
}

// The line a hunk opens at (hunk null: the file's first change): its first block's first new line,
// or for a removed-only block the line where the lines were.
/** @param {{ file: DiffFile, hunk: number | null }} params */
export function getOpenLine({ file, hunk }) {
  const block = file.blocks.find((b) => hunk === null || b.hunk === hunk);
  return Math.max(1, block?.newAt ?? 1);
}
