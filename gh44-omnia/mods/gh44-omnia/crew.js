// Omnia icons (Crew): Settings › General's "Use Omnia icons". On, every agent is the same astronaut
// helmet whose colour, face and one extra piece tell its state; off, each agent shows its program's
// icon with a status badge, as before. The agents list, the tab bar and the spaces list draw it
// (crewIcon.js). Its art is gh44-agents/icons/crew/*.svg, from the Round 6 Crew design.
// A mod can't import another's, so this file is copied into gh44-omnia, gh44-omnia-tabs and
// gh44-spaces: edit it in gh44-agents and copy it (tests/crew.test.js fails while a copy differs).
// Pure, so tests/ can load it without Herdr.

export const OMNIA_ICONS_STORE = "omnia.icons";
export const CREW_FOLDER = "mods/gh44-agents/icons/crew";

/** @typedef {"idle" | "working" | "needs" | "done" | "error" | "closed"} CrewState */
/** @typedef {"agent" | "lead" | "child"} CrewRole */
// The theme colour a layer takes: its state's, the visor's, the face's, or the crown's.
/** @typedef {"state" | "visor" | "eye" | "crown"} CrewTone */
// A layer's own motion: spin (turns around the helmet), glance (eyes scan left and right), snooze
// (the idle face drifts down and up), or none.
/** @typedef {"spin" | "glance" | "snooze" | null} CrewMotion */
// isOrbit: drawn in the wider box centred on the helmet (ORBIT_BOX), so spin() turns it around the helmet.
/** @typedef {{ file: string, tone: CrewTone, opacity: number, motion: CrewMotion, isOrbit: boolean }} CrewLayer */
// bounce: the whole icon hops (needs you), loop, in 16ths of the icon.
/** @typedef {{ layers: CrewLayer[], bounce: number }} CrewIcon */

// Unset means off: Omnia icons are opt-in.
/** @param {unknown} saved */
export const isOmniaIconsOn = (saved) => saved === true;
// The value the switch saves when flipped.
/** @param {unknown} saved */
export const getToggledOmniaIcons = (saved) => !isOmniaIconsOn(saved);

// Herdr's agent status (or a raw hc word: error, closed) as a Crew state.
/** @param {string | null | undefined} status @returns {CrewState} */
export const getCrewState = (status) => {
  switch (status) {
    case "working": return "working";
    case "blocked": return "needs";
    case "done": return "done";
    case "error": return "error";
    case "closed": return "closed";
    default: return "idle";
  }
};

// A sub-agent without a pane reports hc's raw word. It's never done: it reports to its parent, and the
// parent's done is the news. Error is its own state with Omnia icons; without, it counts as blocked.
/** @param {{ status: string, hasErrorState: boolean }} params */
export const getRawKidStatus = ({ status, hasErrorState }) => {
  if (status === "error") return hasErrorState ? "error" : "blocked";
  return status === "done" ? "idle" : status;
};

// Motion timings, from the design's CSS (ms, and 16ths of the icon).
export const SPIN_MS = 2000;
export const GLANCE = { period: 2400, shift: 1 };
export const SNOOZE = { period: 3600, shift: 0.5 };
export const BOUNCE = { period: 1600, shift: -1.1 };
// The orbit layers' box: 18 units around the helmet's centre (8, 8.8), from -1, -0.2.
export const ORBIT_BOX = { size: 18, left: -1, top: -0.2 };
// A sub-agent's shell: its state colour as a tint inside an outline.
const CHILD_TINT = 0.28;
const ARC_OPACITY = 0.55;
const CLOSED_CROWN_OPACITY = 0.6;

/** @param {string} name @param {Partial<CrewLayer>} [rest] @returns {CrewLayer} */
const layer = (name, rest = {}) => ({ file: `${CREW_FOLDER}/${name}.svg`, tone: "state", opacity: 1, motion: null, isOrbit: false, ...rest });

// The helmet, visor, face and crown; error's tilted (its still frame).
/** @param {{ state: Exclude<CrewState, "closed">, role: CrewRole }} params @returns {CrewLayer[]} */
const getHelmet = ({ state, role }) => {
  const tilt = state === "error" ? "-error" : "";
  const shell = role === "child"
    ? [layer(`shell-tint${tilt}`, { opacity: CHILD_TINT }), layer(`shell-ring${tilt}`)]
    : [layer(`shell${tilt}`)];
  const face = state === "working"
    ? [layer("face-working-eyes", { tone: "eye", motion: "glance" }), layer("face-working-mouth", { tone: "eye" })]
    : [layer(`face-${state}`, { tone: "eye", motion: state === "idle" ? "snooze" : null })];
  return [...shell, layer(`visor${tilt}`, { tone: "visor" }), ...face, ...(role === "lead" ? [layer(`crown${tilt}`, { tone: "crown" })] : [])];
};

// The layers of one Crew icon, back to front: the helmet in every state, and at most one extra piece.
/** @param {{ state: CrewState, role: CrewRole }} params @returns {CrewIcon} */
export const getCrewIcon = ({ state, role }) => {
  const kid = role === "child" ? "-child" : "";
  switch (state) {
    case "closed":
      return { layers: [layer("closed"), ...(role === "lead" ? [layer("crown", { tone: "crown", opacity: CLOSED_CROWN_OPACITY })] : [])], bounce: 0 };
    case "working":
      return { layers: [
        layer(`working-arc${kid}`, { opacity: ARC_OPACITY, motion: "spin", isOrbit: true }),
        layer("working-moon", { motion: "spin", isOrbit: true }),
        ...getHelmet({ state, role }),
      ], bounce: 0 };
    case "needs": return { layers: [layer(`needs-hand${kid}`), ...getHelmet({ state, role })], bounce: BOUNCE.shift };
    case "done": return { layers: [layer(`done-flag${kid}`), ...getHelmet({ state, role })], bounce: 0 };
    case "error": return { layers: [...getHelmet({ state, role }), layer("error-sparks")], bounce: 0 };
    case "idle": return { layers: getHelmet({ state, role }), bounce: 0 };
    default: {
      /** @type {never} */
      const unknownState = state;
      return unknownState;
    }
  }
};

// The theme colour of each state: cyan working, amber needs you, green done, red error.
/** @param {Record<string, string>} t @returns {Record<CrewState, string>} */
export const getStateColors = (t) => ({
  idle: t.idle ?? t.muted, working: t.ansi6, needs: t.ansi3, done: t.done, error: t.ansi1, closed: t.unknown,
});

// A #rrggbb colour's relative brightness, 0..1; null for anything else.
/** @param {string | undefined} color */
const getLuma = (color) => {
  const m = /^#([0-9a-f]{6})/i.exec(color ?? "");
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const LIGHT_LUMA = 0.5;

// The visor is always the dark one of the theme's ink and paper, the face the light one.
/** @param {Record<string, string>} t @returns {Record<Exclude<CrewTone, "state">, string>} */
export const getFaceColors = (t) => {
  const isLight = (getLuma(t.background) ?? 0) > LIGHT_LUMA;
  return { visor: isLight ? t.foreground : t.background, eye: isLight ? t.background : t.foreground, crown: t.foreground };
};
