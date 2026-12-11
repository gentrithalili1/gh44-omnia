// Dragging a group's header in the agents list: a space group (By space, By machine) moves its
// space in Herdr's own order, one space.move of the dragged space (Herdr keeps only the newest of
// simultaneous layout edits; gh44-spaces' syncOrder brings a checkout's worktrees after it). A
// custom view's section moves among its siblings in the view (views.js moveSection). Pure, so tests/
// can load it without Herdr.

import { getListParent } from "./groupAgents.js";

/** @typedef {import("./groupAgents.js").GroupSpace} GroupSpace */
/** @typedef {import("./views.js").AgentSection} AgentSection */
/** @typedef {import("./drag.js").DropHint} DropHint */
// index: space.move's, from 1. isDown: it lands after the target (moving down), else before it.
/**
 * @typedef {{ status: "move", id: string, index: number, isDown: boolean } | { status: "same" | "otherMachine" }
 *   | { status: "otherParent", isWorktree: boolean }} SpaceGroupMove
 */
// otherSection: a section from another parent.
// to: the index moveSection gets.
/** @typedef {{ status: "move", sectionId: string, to: number, isDown: boolean } | { status: "same" | "otherSection" }} SectionGroupMove */

// spaces: Herdr's, all of them, in order. A checkout group moves among the checkouts of its
// machine, a worktree group among its checkout's worktree groups.
/** @param {{ spaces: GroupSpace[], from: string, to: string }} params @returns {SpaceGroupMove} */
export const getSpaceGroupMove = ({ spaces, from, to }) => {
  const known = new Map(spaces.map((s) => [s.id, s]));
  const source = known.get(from);
  const target = known.get(to);
  if (!source || !target || from === to) return { status: "same" };
  if ((source.machine ?? null) !== (target.machine ?? null)) return { status: "otherMachine" };
  const parent = getListParent({ known, space: source });
  if (parent !== getListParent({ known, space: target })) return { status: "otherParent", isWorktree: parent !== null };
  const order = spaces.map((s) => s.id);
  const isDown = order.indexOf(from) < order.indexOf(to);
  const rest = order.filter((id) => id !== from);
  // Moving down, it goes after the target's worktrees.
  const last = isDown ? spaces.filter((s) => s.id === to || getListParent({ known, space: s }) === to).at(-1)?.id ?? to : to;
  return { status: "move", id: from, index: isDown ? rest.indexOf(last) + 2 : rest.indexOf(to) + 1, isDown };
};

// A section dropped on a sibling's header: before it moving up, after it moving down.
/** @param {{ sections: AgentSection[], from: string, to: string }} params @returns {SectionGroupMove} */
export const getSectionGroupMove = ({ sections, from, to }) => {
  const source = sections.find((s) => s.id === from);
  const target = sections.find((s) => s.id === to);
  if (!source || !target || from === to) return { status: "same" };
  if (source.parentId !== target.parentId) return { status: "otherSection" };
  const siblings = sections.filter((s) => s.parentId === source.parentId);
  const isDown = siblings.indexOf(source) < siblings.indexOf(target);
  const at = siblings.filter((s) => s.id !== from).indexOf(target);
  return { status: "move", sectionId: from, to: isDown ? at + 1 : at, isDown };
};

// What the drag says over a group's header: the move, or why it can't.
/** @param {{ move: SpaceGroupMove | SectionGroupMove, toName: string }} params @returns {DropHint} */
export const getGroupDropHint = ({ move, toName }) => {
  switch (move.status) {
    case "move": return { isAllowed: true, text: `Move ${move.isDown ? "after" : "before"} ${toName}` };
    case "same": return { isAllowed: false, text: "Already here" };
    case "otherMachine": return { isAllowed: false, text: "Spaces stay on their machine" };
    case "otherParent": return { isAllowed: false, text: move.isWorktree ? "Worktrees stay under their checkout" : "Drop on a space beside it" };
    case "otherSection": return { isAllowed: false, text: "Drop on a section beside it" };
    default: {
      /** @type {never} */
      const unknownMove = move;
      return unknownMove;
    }
  }
};
