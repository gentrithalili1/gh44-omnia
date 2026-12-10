// Pasted images reach a new agent as files: the box writes each PNG to a temporary folder and its
// task names each image by path ([Image #1: /…/image-1.png]), so Claude opens it with Read and a
// lead can hand the same path to its children. Pure, so tests/ can load it without Herdr.

import { IMAGE_ID } from "./newAgent.js";
import { overlaps } from "./triggers.js";

/** @typedef {import("gpui-base").InlineTokenSpan} InlineTokenSpan */
/** @typedef {import("gpui-base").InputRange} InputRange */
// An image in the task: its number in the box, its number in order of the task, and where it is.
/** @typedef {{ number: number, as: number, range: InputRange }} ImageRef */

const IMAGE_TEXT = /\[Image #(\d+)\]/g;
export const IMAGE_NOTE = "Each [Image #n: path] is an image I pasted: open it with Read.";

// The task's images in their order: each image token, and each [Image #n] typed as text whose
// picture the box still holds (numbers), since a token can turn back into its text in the box.
/** @param {{ task: string, spans: InlineTokenSpan[], numbers: number[] }} params @returns {ImageRef[]} */
export function getImageRefs({ task, spans, numbers }) {
  const tokens = spans.flatMap((s) => {
    const m = IMAGE_ID.exec(s.token.id);
    return m ? [{ range: s.range, number: Number(m[1]) }] : [];
  });
  const held = new Set(numbers);
  const texts = [...task.matchAll(IMAGE_TEXT)].flatMap((m) => {
    const range = { start: m.index, end: m.index + m[0].length };
    const isFree = !spans.some((s) => overlaps({ a: s.range, b: range }));
    return isFree && held.has(Number(m[1])) ? [{ range, number: Number(m[1]) }] : [];
  });
  return [...tokens, ...texts]
    .filter((x) => held.has(x.number))
    .sort((a, b) => a.range.start - b.range.start)
    .map((x, i) => ({ ...x, as: i + 1 }));
}

// The task Claude gets: each image named with its file (files[i] for refs[i]), trimmed, and a note
// on how to open them.
/** @param {{ task: string, refs: ImageRef[], files: string[] }} params */
export function getImageTask({ task, refs, files }) {
  if (refs.length === 0) return task.trim();
  let text = task;
  // From the end, so earlier ranges stay put.
  for (let i = refs.length - 1; i >= 0; i -= 1) {
    const { range, as } = refs[i];
    text = `${text.slice(0, range.start)}[Image #${as}: ${files[i]}]${text.slice(range.end)}`;
  }
  return `${text.trim()}\n\n${IMAGE_NOTE}`;
}

// How a start's new agent is known: the address its start printed (omnia-child), its tab in its
// space (not one of the space's tabs before the start), or the folder it opened in (omnia-work, a row).
/** @typedef {{ kind: "address", address: string } | { kind: "tab", space: string, knownTabs: string[] } | { kind: "folder", folder: string }} AgentMatch */
/** @typedef {{ address: string, space: string | null, tab: string | null, cwd: string | null, isLocal: boolean }} SeenNewAgent */

/** @param {string | null} path */
const trimFolder = (path) => path?.replace(/\/+$/, "") ?? null;

// The agent a start made, matched exactly; null until it shows. Only an agent on this computer
// that was not there before the start (known) can be it.
/** @param {{ known: string[], agents: SeenNewAgent[], match: AgentMatch }} params @returns {string | null} */
export const getNewAgent = ({ known, agents, match }) => {
  if (match.kind === "address") return agents.find((a) => a.address === match.address)?.address ?? null;
  const before = new Set(known);
  const fresh = agents.filter((a) => !before.has(a.address) && a.isLocal);
  switch (match.kind) {
    case "tab": return fresh.find((a) => a.space === match.space && a.tab !== null && !match.knownTabs.includes(a.tab))?.address ?? null;
    case "folder": return fresh.find((a) => trimFolder(a.cwd) === trimFolder(match.folder))?.address ?? null;
    default: {
      /** @type {never} */
      const unknownMatch = match;
      return unknownMatch;
    }
  }
};
