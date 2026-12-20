// Shell tabs at work (slice 3.6): the shown terminal's ports for its head, and Open, which opens
// localhost in the browser. Thin.
import { exec, checking } from "herdr";
import { readPorts } from "./ports.js";

// How often a shell tab's head looks at its ports again (the sidebar's pace, io/ports.js).
export const SHELL_PORTS_MS = 5_000;

/** @typedef {{ status: "opened" } | { status: "skipped" } | { status: "failed", reason: string }} OpenOutcome */

// The ports one terminal listens on. roots: its shell pid once known (io/ports.js keeps it).
/** @param {{ term: string, machine: string | null, roots: Map<string, number> }} params @returns {Promise<number[]>} */
export const readShellPorts = async ({ term, machine, roots }) => {
  const ports = await readPorts({ terminals: [{ id: term, machine }], roots });
  return ports[term] ?? [];
};

// Open a page in the person's browser (macOS `open`). Nothing under check.
/** @param {{ url: string }} params @returns {Promise<OpenOutcome>} */
export const openUrl = async ({ url }) => {
  if (checking()) return { status: "skipped" };
  try {
    const result = await exec("open", [url]);
    if (result.code === 0) return { status: "opened" };
    return { status: "failed", reason: String(result.stderr ?? "").trim() || `open exited ${result.code}` };
  } catch (error) {
    return { status: "failed", reason: String(error) };
  }
};
