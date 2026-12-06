// Draws a Crew icon (crew.js) for the agents list, the tab bar and the spaces list: its layers as
// tinted svgs stacked in one box, with Herdr's native motion (spin, loop), so no timer redraws.
// Herdr's motion can't turn a layer by an angle or play once on arrival: done's hop and flag rise and
// error's tilt show their still frame. Copied like crew.js into gh44-omnia-tabs and gh44-spaces.
import { div, svg } from "gpui-kit";
import { getCrewIcon, getStateColors, getFaceColors, ORBIT_BOX, SPIN_MS, GLANCE, SNOOZE, BOUNCE } from "./crew.js";

const UNITS = 16;

/**
 * @param {Record<string, string>} t
 * @param {{ state: import("./crew.js").CrewState, role?: import("./crew.js").CrewRole, size: number }} params
 */
export function crewIcon(t, { state, role = "agent", size }) {
  const icon = getCrewIcon({ state, role });
  const unit = size / UNITS;
  const colors = { ...getFaceColors(t), state: getStateColors(t)[state] };
  const layers = icon.layers.map((l) => {
    const box = l.isOrbit ? ORBIT_BOX.size * unit : size;
    const el = svg(l.file).absolute().size(box).text_color(colors[l.tone])
      .left(l.isOrbit ? ORBIT_BOX.left * unit : 0).top(l.isOrbit ? ORBIT_BOX.top * unit : 0)
      .when(l.opacity < 1, (e) => e.opacity(l.opacity));
    switch (l.motion) {
      case "spin": return el.spin(SPIN_MS);
      case "glance": return el.loop("left", { from: -GLANCE.shift * unit, to: GLANCE.shift * unit, period: GLANCE.period });
      case "snooze": return el.loop("top", { from: 0, to: SNOOZE.shift * unit, period: SNOOZE.period });
      case null: return el;
      default: {
        /** @type {never} */
        const unknownMotion = l.motion;
        return unknownMotion;
      }
    }
  });
  const body = div().absolute().left(0).top(0).size(size).children(layers)
    .when(icon.bounce !== 0, (e) => e.loop("top", { from: 0, to: icon.bounce * unit, period: BOUNCE.period }));
  return div().relative().size(size).flex_none().child(body);
}
