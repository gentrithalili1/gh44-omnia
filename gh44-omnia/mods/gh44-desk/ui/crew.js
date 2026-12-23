// gh44-omnia's agent icons (lib/agents/crew.js) in Desk: an agent's ring (Minimalist, Settings ›
// Appearance › Agent icons on plain) or Pilot (Astronauts, Q24, A18), and a space's square with the
// white mark of the most urgent state under it. Drawn from the art that ships with gh44-desk
// (ui/icons/crew/, a copy of gh44-agents' whole icons/omnia), so Desk needs no other mod installed.
// The working arc spins, needs you pulses or bobs, an error shakes: crew.js's loops through Herdr's
// loop and spin. Under reduced motion every layer holds still. Same drawing as gh44-agents/crewIcon.js.
import { div, svg } from "gpui-kit";
import { theme } from "herdr";
import { getCrewIcon, getCrewColors, getLayerFile, getFamilyIcon, getFamilyTones, getFamilyColors } from "../lib/agents/crew.js";
import { getCrewState, isAstronauts } from "../model/settings.js";
import { readStore } from "../io/shared.js";
import { ICON_DIR } from "./icons.js";

/** @typedef {import("../lib/agents/crew.js").CrewLayer} CrewLayer */
/** @typedef {import("../lib/agents/crew.js").CrewMotion} CrewMotion */
/** @typedef {import("../model/motion.js").Motion} Motion */

// crew.js names files under gh44-agents; Desk's copies keep the same names and folders.
const AGENTS_ART = "mods/gh44-agents/icons/omnia";
const DESK_ART = `${ICON_DIR}/crew`;
const UNITS = 16;
const HIDDEN = "transparent";
// The layers of a space's status ring (lib/agents/crew.js getSpaceMark).
const SPACE_RING = "space-ring";
// An agent's status ring in the minimal style (lib/agents/crew.js getMinimalIcon); the crown stays.
const AGENT_RING = "ring";
const CROWN = "ring-crown";

/** @param {CrewLayer} layer @param {number} px */
const fileOf = (layer, px) => getLayerFile({ layer, px }).replace(AGENTS_ART, DESK_ART);

// The whole number nearest `value` that is even (parity 0) or odd (parity 1): a spinning layer
// turns on whole pixels, or it shimmers.
/** @param {{ value: number, parity: number }} params */
const snapToParity = ({ value, parity }) => {
  const below = Math.floor(value);
  const base = below % 2 === parity ? below : below - 1;
  return value - base <= 1 ? base : base + 2;
};

/** @param {{ id: string, layer: CrewLayer, px: number, color: string, isStill: boolean }} params */
const drawLayer = ({ id, layer: l, px, color, isStill }) => {
  const unit = px / UNITS;
  const exactBox = l.box ? l.box.size * unit : px;
  const exactAt = { left: l.box ? l.box.left * unit : 0, top: l.box ? l.box.top * unit : 0 };
  const motions = isStill ? [] : l.motions;
  const isSpinning = motions.some((m) => m.prop === "spin");
  const box = isSpinning ? snapToParity({ value: exactBox, parity: Math.round(px) % 2 }) : exactBox;
  const at = isSpinning
    ? { left: Math.round(exactAt.left + (exactBox - box) / 2), top: Math.round(exactAt.top + (exactBox - box) / 2) }
    : exactAt;
  /** @param {any} el @param {CrewMotion} m @param {{ left: number, top: number }} pos */
  const move = (el, m, pos) => {
    switch (m.prop) {
      case "spin": return el.spin(m.period);
      case "opacity": return el.loop("opacity", { from: m.from * l.opacity, to: m.to * l.opacity, period: m.period });
      case "left": return el.loop("left", { from: pos.left + m.from * unit, to: pos.left + m.to * unit, period: m.period });
      case "top": return el.loop("top", { from: pos.top + m.from * unit, to: pos.top + m.to * unit, period: m.period });
      default: throw new Error(`unknown crew motion: ${JSON.stringify(m)}`);
    }
  };
  const [first, second] = motions;
  const el = svg(fileOf(l, px)).id(id).absolute().size(box).text_color(color)
    .when(l.opacity < 1, (/** @type {any} */ e) => e.opacity(l.opacity));
  if (!second) return first ? move(el.left(at.left).top(at.top), first, at) : el.left(at.left).top(at.top);
  const inner = move(el.left(0).top(0), first, { left: 0, top: 0 });
  return move(div().id(`${id}-w`).absolute().size(box).left(at.left).top(at.top).child(inner), second, at);
};

/** @returns {import("../lib/agents/crew.js").CrewStyle} */
const getStyle = () => (isAstronauts(readStore("settings")) ? "astronaut" : "minimal");

// One agent at `size` px in the picked style: a ring, or a Pilot. state: crew.js's (model/settings.js
// getCrewState maps Desk's); role: "lead" wears the crown (and the Pilot's gold suit), "child" only
// the Pilot's head, "agent" the plain one.
/**
 * isBare: no status ring, only the crown (a folded lead whose team is all idle); the Pilot shows no
 * badge when idle anyway.
 * @param {{ id: string, state: import("../model/settings.js").CrewState, role?: "agent" | "lead" | "child", size: number, motion: Motion, isBare?: boolean }} params
 */
export const crewMark = ({ id, state, role = "agent", size, motion, isBare = false }) => {
  const t = /** @type {Record<string, string>} */ (theme() ?? {});
  const isStill = motion.isReduced;
  const unit = size / UNITS;
  const style = getStyle();
  const look = getCrewIcon({ state, role, style });
  const colors = getCrewColors(t, { state, style });
  /** @param {CrewLayer[]} layers @param {string} part */
  const draw = (layers, part) => layers
    .filter((l) => colors[l.tone] !== HIDDEN)
    .filter((l) => !isBare || l.name === CROWN || !l.name.startsWith(AGENT_RING))
    .map((l, i) => drawLayer({ id: `${id}-${part}${i}`, layer: l, px: size, color: colors[l.tone], isStill }));
  const m = isStill ? null : look.bodyMotion;
  const body = div().id(`${id}-body`).absolute().left(0).top(0).size(size).children(draw(look.body, "b"))
    .when(m?.prop === "left" || m?.prop === "top", (/** @type {any} */ e) => (m && (m.prop === "left" || m.prop === "top")
      ? e.loop(m.prop, { from: m.from * unit, to: m.to * unit, period: m.period })
      : e));
  return div().id(id).relative().size(size).flex_none().children([body, ...draw(look.front, "f"), ...draw(look.badge, "g")]);
};

// A space's square in its `color` with the white space-ring of `state`, the most urgent Desk state
// under it (null: no agents, the faint dashed ring), as gh44-spaces and gh44-agents draw it.
// isBare: the square alone, no ring (a folded group whose agents are all idle).
/** @param {{ id: string, color: string, state: string | null, size: number, motion: Motion, isBare?: boolean }} params */
export const spaceMark = ({ id, color, state, size, motion, isBare = false }) => {
  const t = /** @type {Record<string, string>} */ (theme() ?? {});
  const crewState = state ? getCrewState(state) : null;
  const spaceState = !crewState || crewState === "closed" ? "none" : crewState;
  /** @type {Record<string, string>} */
  const colors = { main: color, ...getFamilyTones(t) };
  const layers = getFamilyIcon({ kind: "space", style: getStyle(), spaceState })
    .filter((l) => !isBare || !l.name.startsWith(SPACE_RING))
    .map((l, i) => drawLayer({ id: `${id}-${i}`, layer: l, px: size, color: colors[l.tone], isStill: motion.isReduced }));
  return div().id(id).relative().size(size).flex_none().children(layers);
};

// One of gh44-agents' family icons in its own colour (lib/agents/crew.js getFamilyColors): By
// leader's No lead head wears "nolead", as gh44-agents' No lead group.
/** @param {{ id: string, kind: import("../lib/agents/crew.js").FamilyKind, size: number, motion: Motion }} params */
export const familyMark = ({ id, kind, size, motion }) => {
  const t = /** @type {Record<string, string>} */ (theme() ?? {});
  /** @type {Record<string, string>} */
  const colors = { main: getFamilyColors(t)[kind], ...getFamilyTones(t) };
  const layers = getFamilyIcon({ kind, style: getStyle() })
    .map((l, i) => drawLayer({ id: `${id}-${i}`, layer: l, px: size, color: colors[l.tone], isStill: motion.isReduced }));
  return div().id(id).relative().size(size).flex_none().children(layers);
};
