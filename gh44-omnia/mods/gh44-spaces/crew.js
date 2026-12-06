// Omnia icons (Crew): Settings › General's "Use Omnia icons". On, every agent is the same astronaut
// helmet whose colour, face and one extra piece tell its state; off, each agent shows its program's
// icon with a status badge, as before. The agents list, the tab bar and the spaces list draw it
// (crewIcon.js). Its art is gh44-agents/icons/crew/*.svg, from the Round 6 Crew design.
// A mod can't import another's, so this file is copied into gh44-omnia, gh44-omnia-tabs and
// gh44-spaces: edit it in gh44-agents and copy it (tests/crew.test.js fails while a copy differs).
// Pure, so tests/ can load it without Herdr.

export const OMNIA_ICONS_STORE = "omnia.icons";
// The Omnia icons dialog's options (CrewOptions), shared by every mod that draws them.
export const OMNIA_ICONS_OPTIONS_STORE = "omnia.icons.options";
export const CREW_FOLDER = "mods/gh44-agents/icons/crew";

/** @typedef {"idle" | "working" | "needs" | "done" | "error" | "closed"} CrewState */
/** @typedef {"agent" | "lead" | "child"} CrewRole */
// The theme colour a layer takes: its state's, the visor's, the face's, or the crown's.
/** @typedef {"state" | "visor" | "eye" | "crown"} CrewTone */
// A layer's own motion: spin (turns around the helmet), glance (eyes scan left and right), or none.
/** @typedef {"spin" | "glance" | null} CrewMotion */
// isOrbit: drawn in the wider box centred on the helmet (ORBIT_BOX), so spin() turns it around the helmet.
// isStroked: it has strokes, so it comes in one file per pixel size (getLayerFile).
/** @typedef {{ name: string, tone: CrewTone, opacity: number, motion: CrewMotion, isOrbit: boolean, isStroked: boolean }} CrewLayer */
// bounce: the whole icon hops (needs you), loop, in 16ths of the icon.
/** @typedef {{ layers: CrewLayer[], bounce: number }} CrewIcon */

// size: -2, +2 or +6px on each place's own icon size (the program icon's): list rows 16, 20, 24.
// 4px steps, since the helmet is 11/16 of its box (the rest holds crown, orbit, hand, flag). motion: full, calm (only working's
// orbit moves) or off (every state's still frame, the reduced-motion path). isVisorTinted: the visor
// takes a dark shade of the state's colour.
/** @typedef {"small" | "medium" | "large"} CrewSize */
/** @typedef {"full" | "calm" | "off"} CrewMotionLevel */
/** @typedef {{ size: CrewSize, motion: CrewMotionLevel, isVisorTinted: boolean }} CrewOptions */
/** @type {{ id: CrewSize, label: string, step: number }[]} */
export const CREW_SIZES = [{ id: "small", label: "Small", step: -2 }, { id: "medium", label: "Medium", step: 2 }, { id: "large", label: "Large", step: 6 }];
/** @type {{ id: CrewMotionLevel, label: string }[]} */
export const CREW_MOTIONS = [{ id: "full", label: "Full" }, { id: "calm", label: "Calm" }, { id: "off", label: "Off" }];
/** @type {CrewOptions} */
export const DEFAULT_CREW_OPTIONS = { size: "medium", motion: "full", isVisorTinted: false };

// The saved options, each one that's missing or unknown at its default.
/** @param {unknown} saved @returns {CrewOptions} */
export const getCrewOptions = (saved) => {
  const s = /** @type {Record<string, unknown>} */ (saved && typeof saved === "object" ? saved : {});
  const size = CREW_SIZES.find((o) => o.id === s.size)?.id ?? DEFAULT_CREW_OPTIONS.size;
  const motion = CREW_MOTIONS.find((o) => o.id === s.motion)?.id ?? DEFAULT_CREW_OPTIONS.motion;
  return { size, motion, isVisorTinted: s.isVisorTinted === true };
};

// A place's icon size (px) at the picked size, at most max (where a bigger one would cover its neighbours).
/** @param {{ base: number, size: CrewSize, max?: number }} params */
export const getCrewPx = ({ base, size, max = Infinity }) => Math.min(max, base + (CREW_SIZES.find((o) => o.id === size)?.step ?? 0));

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
export const BOUNCE = { period: 1600, shift: -1.1 };
// The orbit layers' box: 18 units around the helmet's centre (8, 8.8), from -1, -0.2.
export const ORBIT_BOX = { size: 18, left: -1, top: -0.2 };
// A sub-agent's shell: its state colour as a tint inside an outline.
const CHILD_TINT = 0.28;
// Idle is quiet: a faint foreground shell, nothing happening (closed is the dashed one).
const IDLE_SHELL = { agent: 0.4, childTint: 0.16, childRing: 0.45 };
const ARC_OPACITY = 0.55;
const CLOSED_CROWN_OPACITY = 0.6;

// The layers drawn only with fills: one file draws them at any size.
const FILL_ONLY = new Set(["shell", "shell-tint", "visor", "working-moon", "face-working-eyes"]);
/** @param {string} name @param {Partial<CrewLayer>} [rest] @returns {CrewLayer} */
const layer = (name, rest = {}) => ({
  name, tone: "state", opacity: 1, motion: null, isOrbit: false, isStroked: !FILL_ONLY.has(name.replace(/-(error|done)$/, "")), ...rest,
});

// The pixel sizes a stroked layer is drawn for (crew/<px>/): its strokes stay as wide at every size,
// since Herdr's svg renderer ignores non-scaling-stroke. Other sizes take the nearest.
export const CREW_PX = [12, 14, 16, 18, 20, 22, 24, 26, 28];
// A layer's file at a pixel size.
/** @param {{ layer: CrewLayer, px: number }} params */
export const getLayerFile = ({ layer: l, px }) => {
  if (!l.isStroked) return `${CREW_FOLDER}/${l.name}.svg`;
  const nearest = CREW_PX.reduce((best, p) => (Math.abs(p - px) < Math.abs(best - px) ? p : best));
  return `${CREW_FOLDER}/${nearest}/${l.name}.svg`;
};

// The helmet, visor, face and crown; error's tilted (its still frame), done's moved aside and smaller
// so the planted flag never touches it.
/** @param {{ state: Exclude<CrewState, "closed">, role: CrewRole }} params @returns {CrewLayer[]} */
const getHelmet = ({ state, role }) => {
  const pose = state === "error" || state === "done" ? `-${state}` : "";
  const isIdle = state === "idle";
  const shell = role === "child"
    ? [layer(`shell-tint${pose}`, { opacity: isIdle ? IDLE_SHELL.childTint : CHILD_TINT }), layer(`shell-ring${pose}`, { opacity: isIdle ? IDLE_SHELL.childRing : 1 })]
    : [layer(`shell${pose}`, { opacity: isIdle ? IDLE_SHELL.agent : 1 })];
  const face = state === "working"
    ? [layer("face-working-eyes", { tone: "eye", motion: "glance" }), layer("face-working-mouth", { tone: "eye" })]
    : [layer(`face-${state}`, { tone: "eye" })];
  return [...shell, layer(`visor${pose}`, { tone: "visor" }), ...face, ...(role === "lead" ? [layer(`crown${pose}`, { tone: "crown" })] : [])];
};

// The layers of one Crew icon at a motion level: calm keeps only working's orbit, off keeps none.
/** @param {{ state: CrewState, role: CrewRole, motion?: CrewMotionLevel }} params @returns {CrewIcon} */
export const getCrewIcon = ({ state, role, motion = "full" }) => {
  const icon = getFullCrewIcon({ state, role });
  switch (motion) {
    case "full": return icon;
    case "calm": return { layers: icon.layers.map((l) => (l.motion === "spin" ? l : { ...l, motion: null })), bounce: 0 };
    case "off": return { layers: icon.layers.map((l) => ({ ...l, motion: null })), bounce: 0 };
    default: {
      /** @type {never} */
      const unknownMotion = motion;
      return unknownMotion;
    }
  }
};

// The layers of one Crew icon, back to front: the helmet in every state, and at most one extra piece.
/** @param {{ state: CrewState, role: CrewRole }} params @returns {CrewIcon} */
const getFullCrewIcon = ({ state, role }) => {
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

// The theme colour of each state: a quiet foreground tint idle, cyan working, amber needs you, green
// done, red error.
/** @param {Record<string, string>} t @returns {Record<CrewState, string>} */
export const getStateColors = (t) => ({
  idle: t.foreground, working: t.ansi6, needs: t.ansi3, done: t.done, error: t.ansi1, closed: t.unknown,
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

// a mixed into b by w (0..1), for #rrggbb colours; anything else comes back as b.
/** @param {{ a: string | undefined, b: string, w: number }} params */
const mixHex = ({ a, b, w }) => {
  const hex = /^#([0-9a-f]{6})/i;
  const [ma, mb] = [hex.exec(a ?? ""), hex.exec(b)];
  if (!ma || !mb) return b;
  /** @param {RegExpExecArray} m @param {number} i */
  const ch = (m, i) => parseInt(m[1].slice(i, i + 2), 16);
  return `#${[0, 2, 4].map((i) => Math.round(ch(ma, i) * w + ch(mb, i) * (1 - w)).toString(16).padStart(2, "0")).join("")}`;
};
// How much of the state's colour a tinted visor takes.
const VISOR_TINT = 0.3;

// The visor is always the dark one of the theme's ink and paper, the face the light one. A tinted
// visor mixes the state's colour into it (not idle's or closed's: they stay neutral).
/** @param {Record<string, string>} t @param {{ state?: CrewState, isVisorTinted?: boolean }} [params] @returns {Record<Exclude<CrewTone, "state">, string>} */
export const getFaceColors = (t, { state = "idle", isVisorTinted = false } = {}) => {
  const isLight = (getLuma(t.background) ?? 0) > LIGHT_LUMA;
  const visor = isLight ? t.foreground : t.background;
  const isTinted = isVisorTinted && state !== "idle" && state !== "closed";
  return {
    visor: isTinted ? mixHex({ a: getStateColors(t)[state], b: visor, w: VISOR_TINT }) : visor,
    eye: isLight ? t.background : t.foreground, crown: t.foreground,
  };
};
