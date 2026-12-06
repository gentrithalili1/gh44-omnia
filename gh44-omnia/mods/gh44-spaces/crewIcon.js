// Draws a Crew icon (crew.js) for the agents list, the tab bar, the spaces list and the Omnia icons
// dialog: its layers as tinted svgs stacked in one box, with Herdr's native motion (spin, loop), so no
// timer redraws. It follows the dialog's options (size, motion, visor tint) from shared().
// Herdr's motion can't turn a layer by an angle or play once on arrival: done's hop and flag rise and
// error's tilt show their still frame. Copied like crew.js into gh44-omnia, gh44-omnia-tabs and gh44-spaces.
import { div, svg } from "gpui-kit";
import { shared } from "herdr";
import {
  getCrewIcon, getCrewOptions, getCrewPx, getLayerFile, getStateColors, getFaceColors, OMNIA_ICONS_OPTIONS_STORE, ORBIT_BOX, SPIN_MS, GLANCE, BOUNCE,
} from "./crew.js";

const UNITS = 16;

// size: the place's own size (px). The box keeps it, so names line up as with program icons; the
// helmet, made larger by the size option (up to max), sits centred over it.
/**
 * @param {Record<string, string>} t
 * @param {{ state: import("./crew.js").CrewState, role?: import("./crew.js").CrewRole, size: number, max?: number }} params
 */
export function crewIcon(t, { state, role = "agent", size: base, max = Infinity }) {
  const options = getCrewOptions(shared(OMNIA_ICONS_OPTIONS_STORE));
  const size = getCrewPx({ base, size: options.size, max });
  const icon = getCrewIcon({ state, role, motion: options.motion });
  const unit = size / UNITS;
  const colors = { ...getFaceColors(t, { state, isVisorTinted: options.isVisorTinted }), state: getStateColors(t)[state] };
  const layers = icon.layers.map((l) => {
    const box = l.isOrbit ? ORBIT_BOX.size * unit : size;
    const el = svg(getLayerFile({ layer: l, px: size })).absolute().size(box).text_color(colors[l.tone])
      .left(l.isOrbit ? ORBIT_BOX.left * unit : 0).top(l.isOrbit ? ORBIT_BOX.top * unit : 0)
      .when(l.opacity < 1, (e) => e.opacity(l.opacity));
    switch (l.motion) {
      case "spin": return el.spin(SPIN_MS);
      case "glance": return el.loop("left", { from: -GLANCE.shift * unit, to: GLANCE.shift * unit, period: GLANCE.period });
      case null: return el;
      default: {
        /** @type {never} */
        const unknownMotion = l.motion;
        return unknownMotion;
      }
    }
  });
  const inset = (base - size) / 2;
  const body = div().absolute().left(inset).top(inset).size(size).children(layers)
    .when(icon.bounce !== 0, (e) => e.loop("top", { from: inset, to: inset + icon.bounce * unit, period: BOUNCE.period }));
  return div().relative().size(base).flex_none().child(body);
}
