// Draws the Omnia icons (crew.js) for the agents list, the tab bar, the spaces list, the Overview and
// the Omnia icons dialog: an icon's layers as tinted svgs stacked in one box, with Herdr's native
// motion (spin, loop), so no timer redraws. It follows the dialog's options (style, size, motion) from shared().
// Herdr's motion can't turn a layer by an angle or play once on arrival: error's tilt is its still frame.
// Copied like crew.js into gh44-omnia, gh44-omnia-tabs, gh44-spaces and gh44-running.
import { div, svg } from "gpui-kit";
import { shared, readTextFile, appHome } from "herdr";
import {
  getCrewIcon, getCrewOptions, getCrewPx, getLayerFile, getCrewColors, getFamilyIcon, getFamilyColors, getFamilyTones, OMNIA_ICONS_OPTIONS_STORE, OMNIA_ICONS_STORE, isOmniaIconsOn,
} from "./crew.js";

// The art lives in gh44-agents: without it (gh44-agents not installed) a mod keeps its own icons.
// Until the check answers, too.
const ART_PROBE = "mods/gh44-agents/icons/omnia/pilot-shell.svg";
/** @type {boolean | null} */
let hasArt = null;
readTextFile(`${appHome()}/${ART_PROBE}`).then((text) => { hasArt = text !== null; }, () => { hasArt = false; });
// Whether a mod draws Omnia icons now: the switch is on and the art is there.
export const isOmniaIconsShown = () => hasArt === true && isOmniaIconsOn(shared(OMNIA_ICONS_STORE));

const UNITS = 16;
const HIDDEN = "transparent";

// One layer at a pixel size, in its colour, with its loops: the first on the svg, a second (a
// diagonal's top) on a wrapper the same size.
/** @param {{ layer: import("./crew.js").CrewLayer, px: number, color: string }} params */
const drawLayer = ({ layer: l, px, color }) => {
  const unit = px / UNITS;
  const box = l.box ? l.box.size * unit : px;
  const at = { left: l.box ? l.box.left * unit : 0, top: l.box ? l.box.top * unit : 0 };
  /** @param {any} el @param {import("./crew.js").CrewMotion} m @param {{ left: number, top: number }} pos */
  const move = (el, m, pos) => {
    switch (m.prop) {
      case "spin": return el.spin(m.period);
      case "opacity": return el.loop("opacity", { from: m.from * l.opacity, to: m.to * l.opacity, period: m.period });
      case "left": return el.loop("left", { from: pos.left + m.from * unit, to: pos.left + m.to * unit, period: m.period });
      case "top": return el.loop("top", { from: pos.top + m.from * unit, to: pos.top + m.to * unit, period: m.period });
      default: {
        /** @type {never} */
        const unknownMotion = m;
        return unknownMotion;
      }
    }
  };
  const [first, second] = l.motions;
  const icon = svg(getLayerFile({ layer: l, px })).absolute().size(box).text_color(color)
    .when(l.opacity < 1, (e) => e.opacity(l.opacity));
  if (!second) return (first ? move(icon.left(at.left).top(at.top), first, at) : icon.left(at.left).top(at.top));
  const inner = move(icon.left(0).top(0), first, { left: 0, top: 0 });
  return move(div().absolute().size(box).left(at.left).top(at.top).child(inner), second, at);
};

// The icon's box is its own size, so the gap to a name stays the same at every picked size.
/** @param {{ px: number, children: any[] }} params */
const frame = ({ px, children }) => div().relative().size(px).flex_none().children(children);

// tier: the place's row of CREW_TIERS, scaled by the size option; size: a fixed px instead (the Icons
// dialog's showcase).
/** @param {{ tier?: import("./crew.js").CrewTier, size?: number, picked: import("./crew.js").CrewSize }} params */
const toPx = ({ tier, size, picked }) => (tier ? getCrewPx({ tier, size: picked }) : size ?? getCrewPx({ tier: "row", size: picked }));

/**
 * An agent in the picked style (a ring or a Pilot), at its place's tier and the picked size.
 * @param {Record<string, string>} t
 * @param {{ state: import("./crew.js").CrewState, role?: import("./crew.js").CrewRole, tier?: import("./crew.js").CrewTier, size?: number }} params
 */
export function crewIcon(t, { state, role = "agent", tier, size }) {
  const options = getCrewOptions(shared(OMNIA_ICONS_OPTIONS_STORE));
  const px = toPx({ tier, size, picked: options.size });
  const unit = px / UNITS;
  const icon = getCrewIcon({ state, role, style: options.style, motion: options.motion });
  const colors = getCrewColors(t, { state, style: options.style });
  const draw = (/** @type {import("./crew.js").CrewLayer[]} */ layers) => layers
    .filter((l) => colors[l.tone] !== HIDDEN)
    .map((l) => drawLayer({ layer: l, px, color: colors[l.tone] }));
  const m = icon.bodyMotion;
  const body = div().absolute().left(0).top(0).size(px).children(draw(icon.body))
    .when(m?.prop === "left" || m?.prop === "top", (e) => (m && (m.prop === "left" || m.prop === "top")
      ? e.loop(m.prop, { from: m.from * unit, to: m.to * unit, period: m.period })
      : e));
  return frame({ px, children: [body, ...draw(icon.front), ...draw(icon.badge)] });
}

/**
 * One of the family's marks (machine, space, worktree, PR, terminal, link...), at its place's tier, in its own colour or color (a space's, a worktree's, a terminal's). isActive: a reachable
 * remote's link light and a running terminal's cursor move. spaceState: a space's status, drawn in the
 * picked style on its square (getSpaceStates).
 * @param {Record<string, string>} t
 * @param {{ kind: import("./crew.js").FamilyKind, tier?: import("./crew.js").CrewTier, size?: number, color?: string, isActive?: boolean, spaceState?: import("./crew.js").SpaceState }} params
 */
export function familyIcon(t, { kind, tier, size, color, isActive = false, spaceState = "none" }) {
  const options = getCrewOptions(shared(OMNIA_ICONS_OPTIONS_STORE));
  const px = toPx({ tier, size, picked: options.size });
  /** @type {Record<string, string>} */
  const colors = { main: color ?? getFamilyColors(t)[kind], ...getFamilyTones(t) };
  const layers = getFamilyIcon({ kind, style: options.style, motion: options.motion, isActive, spaceState }).map((l) => drawLayer({ layer: l, px, color: colors[l.tone] }));
  return frame({ px, children: layers });
}
