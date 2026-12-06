// Pasted images reach a new agent after it starts: it opens with no first message, each image goes
// to its prompt as a paste (Claude numbers them [Image #1], [Image #2]… in paste order), then the
// task is sent with its image references renumbered to match. Pure, so tests/ can load it without Herdr.

import { IMAGE_ID } from "./newAgent.js";

/** @typedef {import("gpui-base").InlineTokenSpan} InlineTokenSpan */
// An image to paste: its token's number in the box, and the number Claude gives it.
/** @typedef {{ number: number, as: number }} HandoverImage */

// The images to paste, in their order in the task, and the text to send after them: the task with
// each image token's text renumbered as Claude numbers its pastes.
/** @param {{ task: string, spans: InlineTokenSpan[] }} params @returns {{ images: HandoverImage[], text: string }} */
export function getImageHandover({ task, spans }) {
  const tokens = spans
    .flatMap((s) => {
      const m = IMAGE_ID.exec(s.token.id);
      return m ? [{ range: s.range, number: Number(m[1]) }] : [];
    })
    .sort((a, b) => a.range.start - b.range.start);
  const images = tokens.map((x, i) => ({ number: x.number, as: i + 1 }));
  let text = task;
  // From the end, so earlier ranges stay put.
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const { range } = tokens[i];
    text = `${text.slice(0, range.start)}[Image #${i + 1}]${text.slice(range.end)}`;
  }
  return { images, text };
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

// The images Claude did not get, as the sent text names them: all from the first not delivered.
/** @param {{ images: HandoverImage[], delivered: number }} params */
export const getMissedImages = ({ images, delivered }) => images.slice(delivered).map((x) => `[Image #${x.as}]`).join(", ");
