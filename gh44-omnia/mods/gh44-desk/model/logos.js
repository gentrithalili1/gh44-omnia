// Pure, so tests/ can load it.
// Agent icons on Logos (docs/redesign/spikes/status-dots, C): an agent shows its program's own icon
// from Herdr's program table, a lead's with a crown on it, and its state is a mark beside the icon,
// the marks of Herdr's agents list (mods/agents status()) in Desk's colors.

/** @typedef {{ key: string, icon: string, tint: boolean }} DeskLogo */

// px at zoom 1. A logo is Herdr's 16px in Desk's 14px icon cell, so the icon columns stay.
export const LOGO_SIZE = { logo: 16, crownW: 10, crownH: 6, spinInset: 2, dot: 7, ring: 1.5, tileRadius: 4, bang: 10.5, cross: 10 };

/** @type {DeskLogo} */
export const PLAIN_LOGO = { key: "agent", icon: "icons/agent.svg", tint: true };
// Recently closed holds only Claude sessions (io/closed.js).
/** @type {DeskLogo} */
export const CLOSED_LOGO = { key: "claude", icon: "icons/claude.svg", tint: false };

// The agent's program as Herdr reports it; a plain agent for one Herdr does not know as an agent.
/** @param {{ key?: string, icon?: string | null, tint?: boolean, agent?: unknown } | null | undefined} program @returns {DeskLogo} */
export const getLogo = (program) => (program?.agent && program.icon
  ? { key: program.key ?? PLAIN_LOGO.key, icon: program.icon, tint: program.tint === true }
  : PLAIN_LOGO);

// Where a crown sits on each logo: top, the art's top edge in its 16px box; drop, how far the logo
// moves down to make room. A logo not listed fills its box.
const FULL_SEAT = { top: 0, drop: 2 };
/** @type {Record<string, { top: number, drop: number }>} */
const SEATS = { claude: { top: 3, drop: 1 } };

/** @param {string} key @returns {{ crownTop: number, drop: number }} both from the logo box's top */
export const getCrownSeat = (key) => {
  const { top, drop } = SEATS[key] ?? FULL_SEAT;
  return { crownTop: top + drop - LOGO_SIZE.crownH, drop };
};

/**
 * @typedef {{ kind: "spinner" | "dot" | "ring", role: "working" | "done" | "idle" }
 *   | { kind: "bang" | "cross", role: "needsText" | "blockedText", fill: "needsSubtle" | "blockedSubtle" }} StateMark
 */

// Shape carries the state, color repeats it; an unknown state draws as idle (model/glyphs.js).
/** @param {string} state @returns {StateMark} */
export const getStateMark = (state) => {
  switch (state) {
    case "working":
    case "quiet":
      return { kind: "spinner", role: "working" };
    case "needs":
      return { kind: "bang", role: "needsText", fill: "needsSubtle" };
    case "blocked":
      return { kind: "cross", role: "blockedText", fill: "blockedSubtle" };
    case "done":
      return { kind: "dot", role: "done" };
    default:
      return { kind: "ring", role: "idle" };
  }
};

// An agent finished and not seen yet reads as done, so its row needs no second dot.
/** @param {{ state: string, isUnseen: boolean }} params */
export const getSeenState = ({ state, isUnseen }) => (isUnseen && state === "idle" ? "done" : state);
