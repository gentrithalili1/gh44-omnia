// Astronaut agent icons (Settings › Appearance › Agent icons, Q24, A18): lib/agents/crew.js's Pilot
// layers drawn from the art that ships with gh44-desk (ui/icons/crew/, a copy of gh44-agents'
// icons/omnia Pilot and badge files), so Desk needs no other mod installed. Needs you bobs, blocked
// shakes, working spins its badge and the lead's glint pulses: crew.js PILOT_MOTION through Herdr's
// loop and spin. Under reduced motion every layer holds still. Same drawing as gh44-agents/crewIcon.js.
import { div, svg } from "gpui-kit";
import { theme } from "herdr";
import { getCrewIcon, getCrewColors, getLayerFile } from "../lib/agents/crew.js";
import { ICON_DIR } from "./icons.js";

/** @typedef {import("../lib/agents/crew.js").CrewLayer} CrewLayer */
/** @typedef {import("../lib/agents/crew.js").CrewMotion} CrewMotion */
/** @typedef {import("../model/motion.js").Motion} Motion */

// crew.js names files under gh44-agents; Desk's copies keep the same names and folders.
const AGENTS_ART = "mods/gh44-agents/icons/omnia";
const DESK_ART = `${ICON_DIR}/crew`;
const UNITS = 16;
const HIDDEN = "transparent";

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

// One agent as a Pilot at `size` px. state: crew.js's (model/settings.js getCrewState maps Desk's);
// role: "lead" wears the gold suit and crown, "child" only the head, "agent" the plain suit.
/**
 * @param {{ id: string, state: import("../model/settings.js").CrewState, role?: "agent" | "lead" | "child", size: number, motion: Motion }} params
 */
export const pilot = ({ id, state, role = "agent", size, motion }) => {
  const t = /** @type {Record<string, string>} */ (theme() ?? {});
  const isStill = motion.isReduced;
  const unit = size / UNITS;
  const look = getCrewIcon({ state, role, style: "astronaut" });
  const colors = getCrewColors(t, { state, style: "astronaut" });
  /** @param {CrewLayer[]} layers @param {string} part */
  const draw = (layers, part) => layers
    .filter((l) => colors[l.tone] !== HIDDEN)
    .map((l, i) => drawLayer({ id: `${id}-${part}${i}`, layer: l, px: size, color: colors[l.tone], isStill }));
  const m = isStill ? null : look.bodyMotion;
  const body = div().id(`${id}-body`).absolute().left(0).top(0).size(size).children(draw(look.body, "b"))
    .when(m?.prop === "left" || m?.prop === "top", (/** @type {any} */ e) => (m && (m.prop === "left" || m.prop === "top")
      ? e.loop(m.prop, { from: m.from * unit, to: m.to * unit, period: m.period })
      : e));
  return div().id(id).relative().size(size).flex_none().children([body, ...draw(look.front, "f"), ...draw(look.badge, "g")]);
};
