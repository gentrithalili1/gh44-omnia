// What a drag in the agents list does where the pointer is: one answer for the ring, the drop line
// and the pointer while it hovers, and for the move its release makes (worked out again then, from
// the state at the release). Anything but a move shows nothing: no ring, no line, a not-allowed
// pointer, and the ghost says why. Pure, so tests/ can load it without Herdr.

import { getAgentDrop } from "./views.js";
import { getRankDrop } from "./ranks.js";
import { getLeadMove, getParentOf } from "./leads.js";
import { getDropHint, getStaysUnderHint } from "./drag.js";
import { getSpaceGroupMove, getSectionGroupMove, getGroupDropHint } from "./groupDrag.js";

/** @typedef {import("./common.js").DropSection} DropSection */
/** @typedef {import("./ranks.js").RankedRow} RankedRow */
/** @typedef {import("./groupAgents.js").GroupSpace} GroupSpace */
/** @typedef {import("./views.js").AgentView} AgentView */
/** @typedef {import("./leads.js").ParentedTerminal} ParentedTerminal */
// A header that drags: a space group (id: its space) or a custom view's section (id: its section).
/**
 * @typedef {{ kind: "space", id: string, groupId: string, title: string }
 *   | { kind: "section", viewId: string, id: string, groupId: string, title: string }} DragGroup
 */
// The lead a dragged agent stays under (By lead's group, or nested under a lead's row).
/** @typedef {{ address: string, name: string }} LockLead */
// What is dragged: an agent's row (lead: the lead it stays under), or a header that reorders.
/** @typedef {{ kind: "agent", address: string, lead: LockLead | null } | { kind: "group", item: DragGroup }} DragSource */
// Where the pointer is:
// - lead: a lead's group, row or sub-row (to).
// - header: a group's header; section: a custom view's section it fills, group: it reorders.
// - sectionSlot: between a section's rows (slot: before which row). A section never changes an
//   agent's space, so it has none.
// - rankSlot: between a group's rows in By space / By lead / By machine; to: the row is a lead's,
//   which takes an agent from elsewhere under it; space: the row's space.
/**
 * @typedef {{ kind: "lead", to: string }
 *   | { kind: "header", section: DropSection | null, group: DragGroup | null }
 *   | { kind: "sectionSlot", section: DropSection, slot: number }
 *   | { kind: "rankSlot", rows: RankedRow[], slot: number, to: string | null, space: string | null }} DropTarget
 */
// to (sectionOrder): the index moveSection gets; index (space): space.move's, from 1.
/**
 * @typedef {{ kind: "lead", agent: string, to: string | null }
 *   | { kind: "section", agent: string, viewId: string, sectionId: string | null, rank: number | null }
 *   | { kind: "rank", agent: string, ranks: { id: string, rank: number }[] }
 *   | { kind: "space", id: string, index: number }
 *   | { kind: "sectionOrder", viewId: string, sectionId: string, to: number }} DropMove
 */
// notSibling: an agent over another group's row (no lead's): the row passes the pointer on.
/**
 * @typedef {"staysUnder" | "otherSpace" | "notSibling" | "notHeader" | "same" | "cycle" | "remote" | "unknown"
 *   | "otherMachine" | "otherParent" | "otherSection"} DropRefusal
 */
/** @typedef {{ status: "move", move: DropMove, text: string } | { status: "refused", reason: DropRefusal, text: string }} AgentDrop */
// The list's state a drop reads: Herdr's terminals and spaces, the custom views, each agent's
// name and space.
/**
 * @typedef {{ terminals: ParentedTerminal[], spaces: GroupSpace[], views: AgentView[], nameOf: (address: string) => string,
 *   spaceOf: (address: string) => string | null }} DropState
 */

// An agent's space: its own, else (a sub-agent without a pane) its nearest ancestor's that has one.
// seen: a lead label loop can't spin.
/** @param {{ address: string, terminals: ParentedTerminal[], spaceOf: (address: string) => string | null }} params @returns {string | null} */
export const getAgentSpace = ({ address, terminals, spaceOf }) => {
  const byAddress = new Map(terminals.map((t) => [t.address, t]));
  /** @type {Set<string>} */
  const seen = new Set();
  for (let at = /** @type {string | null} */ (address); at && !seen.has(at); at = getParentOf(byAddress.get(at) ?? { address: at })) {
    const space = spaceOf(at);
    if (space) return space;
    seen.add(at);
  }
  return null;
};

/** @param {DropRefusal} reason @param {string} text @returns {AgentDrop} */
const refuse = (reason, text) => ({ status: "refused", reason, text });

// A header dragged onto another header: its move (groupDrag.js), or why it can't.
/** @param {DropState & { item: DragGroup, target: DropTarget }} params @returns {AgentDrop} */
const getGroupDrop = ({ item, target, spaces, views }) => {
  const notHeader = refuse("notHeader", item.kind === "space" ? "Drop on another space's header" : "Drop on another section's header");
  if (target.kind !== "header" || !target.group || target.group.kind !== item.kind) return notHeader;
  const group = target.group;
  if (item.kind === "space") {
    const move = getSpaceGroupMove({ spaces, from: item.id, to: group.id });
    const { text } = getGroupDropHint({ move, toName: group.title });
    return move.status === "move" ? { status: "move", move: { kind: "space", id: move.id, index: move.index }, text } : refuse(move.status, text);
  }
  if (group.kind !== "section" || group.viewId !== item.viewId) return notHeader;
  const sections = views.find((v) => v.id === item.viewId)?.sections ?? [];
  const move = getSectionGroupMove({ sections, from: item.id, to: group.id });
  const { text } = getGroupDropHint({ move, toName: group.title });
  return move.status === "move" ? { status: "move", move: { kind: "sectionOrder", viewId: item.viewId, sectionId: move.sectionId, to: move.to }, text } : refuse(move.status, text);
};

// An agent under a lead (to), or out of its lead (to: null).
/** @param {DropState & { agent: string, to: string | null }} params @returns {AgentDrop} */
const getLeadDrop = ({ agent, to, terminals, nameOf }) => {
  const move = getLeadMove({ terminals, agent, to });
  const from = move.status === "move" ? move.from : getParentOf(terminals.find((k) => k.address === agent) ?? { address: "" });
  const { text } = getDropHint({ move, toName: to ? nameOf(to) : null, fromName: from ? nameOf(from) : null });
  return move.status === "move" ? { status: "move", move: { kind: "lead", agent, to }, text } : refuse(move.status, text);
};

// An agent into a section: on its header (slot: null, appended) or between its rows.
/** @param {{ agent: string, section: DropSection, slot: number | null }} params @returns {AgentDrop} */
const getSectionDrop = ({ agent, section, slot }) => {
  const { hint, rank } = getAgentDrop({ rows: section.rows, agent, slot, sectionName: section.name, isUnsorted: section.isUnsorted });
  return hint.isAllowed
    ? { status: "move", move: { kind: "section", agent, viewId: section.viewId, sectionId: section.sectionId, rank }, text: hint.text }
    : refuse("same", hint.text);
};

// The space a target sits in; null: none (a section, a status's header).
/** @param {{ target: DropTarget, spaceOf: (address: string) => string | null }} params */
const getTargetSpace = ({ target, spaceOf }) => {
  switch (target.kind) {
    case "lead": return spaceOf(target.to);
    case "header": return target.group?.kind === "space" ? target.group.id : null;
    case "sectionSlot": return null;
    case "rankSlot": return target.space;
    default: {
      /** @type {never} */
      const unknownTarget = target;
      return unknownTarget;
    }
  }
};

// A dragged agent over a target. It never leaves its space; a lead's agent moves only among its
// lead's agents.
/** @param {DropState & { source: { address: string, lead: LockLead | null }, target: DropTarget }} params @returns {AgentDrop} */
const getAgentTargetDrop = ({ source, target, ...state }) => {
  const agent = source.address;
  const spaceOf = (/** @type {string} */ address) => getAgentSpace({ address, terminals: state.terminals, spaceOf: state.spaceOf });
  const space = spaceOf(agent);
  const targetSpace = getTargetSpace({ target, spaceOf });
  if (space && targetSpace && targetSpace !== space) {
    const spaceName = state.spaces.find((s) => s.id === space)?.name ?? space;
    return refuse("otherSpace", `Stays in ${spaceName}`);
  }
  const isSibling = target.kind === "rankSlot" && target.rows.some((r) => r.id === agent);
  if (source.lead && !isSibling) return refuse("staysUnder", getStaysUnderHint({ leadName: source.lead.name }).text);
  switch (target.kind) {
    case "lead": return getLeadDrop({ ...state, agent, to: target.to });
    case "header": return target.section ? getSectionDrop({ agent, section: target.section, slot: null }) : getLeadDrop({ ...state, agent, to: null });
    case "sectionSlot": return getSectionDrop({ agent, section: target.section, slot: target.slot });
    case "rankSlot": {
      if (!isSibling) return target.to ? getLeadDrop({ ...state, agent, to: target.to }) : refuse("notSibling", "Drop between its group's agents");
      const drop = getRankDrop({ rows: target.rows, id: agent, slot: target.slot });
      return drop.status === "move" ? { status: "move", move: { kind: "rank", agent, ranks: drop.ranks }, text: "Move here" } : refuse("same", "Already here");
    }
    default: {
      /** @type {never} */
      const unknownTarget = target;
      return unknownTarget;
    }
  }
};

// What a drop of source on target does: the move, or why not.
/** @param {DropState & { source: DragSource, target: DropTarget }} params @returns {AgentDrop} */
export const getDrop = ({ source, target, ...state }) => {
  switch (source.kind) {
    case "group": return getGroupDrop({ ...state, item: source.item, target });
    case "agent": return getAgentTargetDrop({ ...state, source, target });
    default: {
      /** @type {never} */
      const unknownSource = source;
      return unknownSource;
    }
  }
};
