// Omnia icons: Settings › General › Icons' "Use Omnia icons". On, every agent shows its state in one of two
// styles: Minimalist (a status ring around a small core, the default) or Astronaut (a small Pilot whose
// eyes, pose and one badge bottom right tell its state), and the other marks join a plain set (machine,
// space, worktree, PR, terminal, link...); off, each agent shows its program's icon with a status badge, as before. The
// agents list, the tab bar, the spaces and terminals lists and the Overview draw them (crewIcon.js).
// Art: gh44-agents/icons/omnia/*.svg (masters; tools/size-omnia-icons.mjs makes the per-size copies),
// from the round 11 design.
// A mod can't import another's, so this file is copied into gh44-omnia, gh44-omnia-tabs, gh44-spaces
// and gh44-running: edit it in gh44-agents and copy it (tests/crew.test.js fails while a copy differs).
// Pure, so tests/ can load it without Herdr.

export const OMNIA_ICONS_STORE = "omnia.icons";
// The Omnia icons dialog's options (CrewOptions), shared by every mod that draws them.
export const OMNIA_ICONS_OPTIONS_STORE = "omnia.icons.options";
const CREW_FOLDER = "mods/gh44-agents/icons/omnia";

/** @typedef {"idle" | "working" | "needs" | "done" | "error" | "closed"} CrewState */
/** @typedef {"agent" | "lead" | "child"} CrewRole */
// The colour a layer takes (getCrewColors, getFamilyColors).
/** @typedef {string} CrewTone */
// A layer's own loop: spin turns it around its box's centre; left, top (16ths of the icon) and opacity
// go from, to and back.
/** @typedef {{ prop: "spin", period: number } | { prop: "left" | "top" | "opacity", from: number, to: number, period: number }} CrewMotion */
// box: the layer's box in 16ths of the icon, when it isn't the icon's own (a spun piece's box is
// centred on what it turns around). isStroked: it has strokes, so it comes in one file per pixel size.
// motions: one or two loops (a diagonal one is a left and a top).
/** @typedef {{ size: number, left: number, top: number }} CrewBox */
/** @typedef {{ name: string, tone: CrewTone, opacity: number, motions: CrewMotion[], box: CrewBox | null, isStroked: boolean }} CrewLayer */
// body, front, badge: drawn in that order. body takes the state's whole-body loop (bodyMotion); the
// badge (every state but idle and closed) never moves with the body.
/** @typedef {{ body: CrewLayer[], front: CrewLayer[], badge: CrewLayer[], bodyMotion: CrewMotion | null }} CrewIcon */

// size: -2, +2 or +6px on each place's own icon size (the program icon's): list rows 16, 20, 24.
// motion: full, calm (only working moves) or off (every state's still frame, the reduced-motion path).
/** @typedef {"small" | "medium" | "large"} CrewSize */
/** @typedef {"full" | "calm" | "off"} CrewMotionLevel */
// style: Minimalist (a status ring around a small core, the default) or Astronaut (the Pilot).
/** @typedef {"minimal" | "astronaut"} CrewStyle */
/** @typedef {{ style: CrewStyle, size: CrewSize, motion: CrewMotionLevel }} CrewOptions */
/** @type {{ id: CrewStyle, label: string }[]} */
export const CREW_STYLES = [{ id: "minimal", label: "Minimalist" }, { id: "astronaut", label: "Astronaut" }];
/** @type {{ id: CrewSize, label: string, step: number }[]} */
export const CREW_SIZES = [{ id: "small", label: "Small", step: -2 }, { id: "medium", label: "Medium", step: 2 }, { id: "large", label: "Large", step: 6 }];
/** @type {{ id: CrewMotionLevel, label: string }[]} */
export const CREW_MOTIONS = [{ id: "full", label: "Full" }, { id: "calm", label: "Calm" }, { id: "off", label: "Off" }];
/** @type {CrewOptions} */
const DEFAULT_CREW_OPTIONS = { style: "minimal", size: "medium", motion: "full" };

// The saved options, each one that's missing or unknown at its default.
/** @param {unknown} saved @returns {CrewOptions} */
export const getCrewOptions = (saved) => {
  const s = /** @type {Record<string, unknown>} */ (saved && typeof saved === "object" ? saved : {});
  const style = CREW_STYLES.find((o) => o.id === s.style)?.id ?? DEFAULT_CREW_OPTIONS.style;
  const size = CREW_SIZES.find((o) => o.id === s.size)?.id ?? DEFAULT_CREW_OPTIONS.size;
  const motion = CREW_MOTIONS.find((o) => o.id === s.motion)?.id ?? DEFAULT_CREW_OPTIONS.motion;
  return { style, size, motion };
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

// The layers drawn only with fills: one file draws them at any size. Every other layer has strokes and
// comes in icons/omnia/<px>/, its strokes as wide at every size (Herdr's svg renderer ignores non-scaling-stroke).
const FILL_ONLY = new Set([
  "pilot-suit", "pilot-shell", "pilot-visor", "pilot-crown-glint", "pilot-bulb", "pilot-face-idle", "pilot-eyes-working", "pilot-face-needs",
  "pilot-keyboard", "pilot-typing-left", "pilot-typing-right", "badge-disc", "ring-core", "remote-light", "space", "space-screen",
]);
/** @param {string} name @param {Partial<CrewLayer>} [rest] @returns {CrewLayer} */
const layer = (name, rest = {}) => ({
  name, tone: "main", opacity: 1, motions: [], box: null, isStroked: !FILL_ONLY.has(name.replace(/-error$/, "")), ...rest,
});
/** @param {number} period @returns {CrewMotion} */
const spin = (period) => ({ prop: "spin", period });
/** @param {"left" | "top" | "opacity"} prop @param {number} from @param {number} to @param {number} period @returns {CrewMotion} */
const loop = (prop, from, to, period) => ({ prop, from, to, period });

// The pixel sizes a stroked layer is drawn for. Other sizes take the nearest.
export const CREW_PX = [12, 14, 16, 18, 20, 22, 24, 26, 28];
// A layer's file at a pixel size.
/** @param {{ layer: CrewLayer, px: number }} params */
export const getLayerFile = ({ layer: l, px }) => {
  if (!l.isStroked) return `${CREW_FOLDER}/${l.name}.svg`;
  const nearest = CREW_PX.reduce((best, p) => (Math.abs(p - px) < Math.abs(best - px) ? p : best));
  return `${CREW_FOLDER}/${nearest}/${l.name}.svg`;
};

// A switch's default over every state: a new state breaks the build here.
/** @param {never} state @returns {never} */
const unknownState = (state) => state;

// ---- Minimalist: a status ring around a small core ----

// The ring's arc turns around the ring's centre (8, 9): its box is centred there.
const RING_BOX = { size: 16, left: 0, top: 1 };
const RING_IDLE_OPACITY = 0.55;
const RING_TRACK_OPACITY = 0.22;
const CLOSED_CROWN_OPACITY = 0.5;

// Idle: a faint ring around a muted core. Working: the arc spins around a lit core. Needs you: the ring
// pulses around an orange core. Done and error: a closed ring with a check or an x. Closed: dashed and
// hollow. A lead wears the crown on top (faded when closed).
/** @param {{ state: CrewState, role: CrewRole }} params @returns {CrewIcon} */
const getMinimalIcon = ({ state, role }) => {
  /** @returns {CrewLayer[]} */
  const getMark = () => {
    switch (state) {
      case "idle": return [layer("ring-idle", { tone: "state", opacity: RING_IDLE_OPACITY }), layer("ring-core", { tone: "core" })];
      case "working": return [
        layer("ring", { tone: "state", opacity: RING_TRACK_OPACITY }),
        layer("ring-arc", { tone: "state", box: RING_BOX, motions: [spin(1100)] }),
        layer("ring-core", { tone: "core" }),
      ];
      case "needs": return [layer("ring-needs", { tone: "state", motions: [loop("opacity", 0.3, 1, 900)] }), layer("ring-core", { tone: "core" })];
      case "done": return [layer("ring", { tone: "state" }), layer("ring-check", { tone: "state" })];
      case "error": return [layer("ring", { tone: "state" }), layer("ring-x", { tone: "state" })];
      case "closed": return [layer("ring-closed", { tone: "state" }), layer("ring-core-closed", { tone: "state" })];
      default: return unknownState(state);
    }
  };
  const crown = role === "lead" ? [layer("ring-crown", { tone: "crown", opacity: state === "closed" ? CLOSED_CROWN_OPACITY : 1 })] : [];
  return { body: [...getMark(), ...crown], front: [], badge: [], bodyMotion: null };
};

// ---- Astronaut: the Pilot, whose eyes, pose and one badge bottom right show its state ----

// The Pilot's body loops, from the design (ms, and 16ths of the icon). Loops go from, to and back.
export const PILOT_MOTION = {
  needs: loop("top", 0, -1.1, 900),
  error: loop("left", -0.45, 0.45, 420),
};
// At this size and under, working's typing is the keyboard alone: no hands.
export const SMALL_PX = 13;
// The badge's loader turns around the badge's centre (12.25, 12.25): its box is centred there.
const BADGE_BOX = { size: 7, left: 8.75, top: 8.75 };
const TRACK_OPACITY = 0.35;
// Only idle's antenna light moves: it breathes.
const BULB_MOTION = loop("opacity", 0.45, 1, 3200);
const GLINT_MOTION = loop("opacity", 0.35, 1, 2400);
const TYPING_PERIOD = 440;
const TYPING_LIFT = -1;

// The Pilot's head: helmet, visor, eyes, antenna or crown. Error tilts it (its twins in -error);
// closed is idle's in greys, without the glint.
/** @param {{ state: CrewState, role: CrewRole }} params @returns {CrewLayer[]} */
const getPilotHead = ({ state, role }) => {
  const pose = state === "error" ? "-error" : "";
  const isClosed = state === "closed";
  /** @returns {CrewLayer} */
  const getFace = () => {
    switch (state) {
      case "idle":
      case "closed": return layer("pilot-face-idle", { tone: "eye" });
      case "working": return layer("pilot-eyes-working", { tone: "eye" });
      case "needs":
      case "done":
      case "error": return layer(`pilot-face-${state}`, { tone: "eye" });
      default: return unknownState(state);
    }
  };
  return [
    layer(`pilot-shell${pose}`, { tone: "shell" }),
    layer(`pilot-line${pose}`, { tone: "line" }),
    layer(`pilot-visor${pose}`, { tone: "visor" }),
    getFace(),
    ...(role === "lead"
      ? [layer(`pilot-crown${pose}`, { tone: "crown" }), ...(isClosed ? [] : [layer(`pilot-crown-glint${pose}`, { tone: "glint", motions: [GLINT_MOTION] })])]
      : [layer(`pilot-antenna${pose}`, { tone: "suit" }), layer(`pilot-bulb${pose}`, { tone: "light", motions: state === "idle" ? [BULB_MOTION] : [] })]),
  ];
};

// Working's keyboard in front (navy, its rim in the suit's colour), and from 14px up two hands typing in opposite phase.
/** @param {{ px: number }} params @returns {CrewLayer[]} */
const getKeyboard = ({ px }) => [
  layer("pilot-keyboard", { tone: "navy" }),
  layer("pilot-keyboard-rim", { tone: "suit" }),
  ...(px <= SMALL_PX ? [] : [["left", 0, TYPING_LIFT], ["right", TYPING_LIFT, 0]].flatMap(([side, from, to]) => {
    const motions = [loop("top", /** @type {number} */ (from), /** @type {number} */ (to), TYPING_PERIOD)];
    return [layer(`pilot-typing-${side}`, { tone: "shell", motions }), layer(`pilot-typing-${side}-line`, { tone: "line", motions })];
  })),
];

// The badge slot, bottom right: a solid disc in the state's colour, no outline, with a mark in ink.
// Working's loader spins; needs you's !, done's check, error's x hold still. Idle and closed have none.
/** @param {{ state: CrewState }} params @returns {CrewLayer[]} */
const getBadge = ({ state }) => {
  /** @param {CrewLayer[]} mark @returns {CrewLayer[]} */
  const solid = (mark) => [layer("badge-disc", { tone: "state" }), ...mark];
  switch (state) {
    case "idle":
    case "closed": return [];
    case "working": return solid([
      layer("badge-track", { tone: "ink", opacity: TRACK_OPACITY }),
      layer("badge-arc", { tone: "ink", box: BADGE_BOX, motions: [spin(900)] }),
    ]);
    case "needs": return solid([layer("badge-bang", { tone: "ink" })]);
    case "done": return solid([layer("badge-check", { tone: "ink" })]);
    case "error": return solid([layer("badge-x", { tone: "ink" })]);
    default: return unknownState(state);
  }
};

// Needs you hops, error jitters; the rest hold still (idle too: only its light breathes).
/** @param {CrewState} state @returns {CrewMotion | null} */
const getBodyMotion = (state) => {
  switch (state) {
    case "needs":
    case "error": return PILOT_MOTION[state];
    case "idle":
    case "working":
    case "done":
    case "closed": return null;
    default: return unknownState(state);
  }
};

// The layers of one Pilot: its body (suit, head) with the state's loop, working's keyboard in front,
// the badge over all.
/** @param {{ state: CrewState, role: CrewRole, px: number }} params @returns {CrewIcon} */
const getAstronautIcon = ({ state, role, px }) => ({
  body: [...(role === "child" ? [] : [layer("pilot-suit", { tone: "suit" })]), ...getPilotHead({ state, role })],
  front: state === "working" ? getKeyboard({ px }) : [],
  badge: getBadge({ state }),
  bodyMotion: getBodyMotion(state),
});

/** @param {CrewLayer[]} layers @returns {CrewLayer[]} */
const still = (layers) => layers.map((l) => ({ ...l, motions: [] }));
/** @param {CrewIcon} icon @returns {CrewIcon} */
const stillIcon = (icon) => ({ ...icon, body: still(icon.body), front: still(icon.front), badge: still(icon.badge), bodyMotion: null });

// The layers of one agent icon in a style, before the motion level. Closed never moves.
/** @param {{ state: CrewState, role: CrewRole, style: CrewStyle, px: number }} params @returns {CrewIcon} */
const getFullCrewIcon = ({ state, role, style, px }) => {
  const icon = style === "astronaut" ? getAstronautIcon({ state, role, px }) : getMinimalIcon({ state, role });
  return state === "closed" ? stillIcon(icon) : icon;
};

// The layers of one agent icon at a style, motion level and pixel size: calm keeps only working's
// motion, off keeps none.
/** @param {{ state: CrewState, role: CrewRole, style?: CrewStyle, motion?: CrewMotionLevel, px?: number }} params @returns {CrewIcon} */
export const getCrewIcon = ({ state, role, style = DEFAULT_CREW_OPTIONS.style, motion = "full", px = 20 }) => {
  const icon = getFullCrewIcon({ state, role, style, px });
  switch (motion) {
    case "full": return icon;
    case "calm": return state === "working" ? icon : stillIcon(icon);
    case "off": return stillIcon(icon);
    default: {
      /** @type {never} */
      const unknownMotion = motion;
      return unknownMotion;
    }
  }
};

// A #rrggbb colour's relative brightness, 0..1; null for anything else.
/** @param {string | undefined} color */
const getLuma = (color) => {
  const m = /^#([0-9a-f]{6})/i.exec(color ?? "");
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const LIGHT_LUMA = 0.5;
/** @param {Record<string, string>} t */
const isLightTheme = (t) => (getLuma(t.background) ?? 0) > LIGHT_LUMA;
/** @param {Record<string, string>} t @param {{ dark: string, light: string }} pair */
const pick = (t, pair) => (isLightTheme(t) ? pair.light : pair.dark);

// Fixed hex, dark and light, each at least 4:1 on the panel: working blue (apart from done's green),
// needs you's orange-amber (apart from a lead's gold crown and error's red), done green, error red; the
// badge mark's ink (white); the crown's gold and glint.
const STATE_HEX = {
  working: { dark: "#5b9cff", light: "#2563eb" },
  needs: { dark: "#ff8a3d", light: "#c85a00" },
  done: { dark: "#4fbf86", light: "#1f7a4d" },
  error: { dark: "#ef5d5d", light: "#cf3535" },
};
// White marks on every badge, in dark and light themes alike.
const BADGE_INK = "#ffffff";
const CROWN_GOLD = { dark: "#f7c948", light: "#c99a06" };
const GLINT = "#fffbe6";
/** @param {Record<string, string>} t */
export const getCrownGold = (t) => pick(t, CROWN_GOLD);

// The colour of each state: the foreground idle, the fixed hex working to error, the theme's unknown closed.
/** @param {Record<string, string>} t @returns {Record<CrewState, string>} */
export const getStateColors = (t) => ({
  idle: t.foreground, working: pick(t, STATE_HEX.working), needs: pick(t, STATE_HEX.needs), done: pick(t, STATE_HEX.done),
  error: pick(t, STATE_HEX.error), closed: t.unknown,
});

// The Pilot's own palette, fixed, dark or light by the background: a white helmet in both, outlined on
// light so it keeps its edge ("transparent" hides the outline on dark). Closed is drawn in its greys only.
export const PILOT_PALETTE = {
  dark: { shell: "#ffffff", line: "transparent", suit: "#8a96b8" },
  light: { shell: "#ffffff", line: "#b9c0cf", suit: "#6f7fa6" },
  navy: "#1b2640", glow: "#9ff3e8", white: "#ffffff", workingEye: "#e8ecf4",
  closed: {
    dark: { shell: "#6b7076", suit: "#4f545a", visor: "#2a2e33", ink: "#9aa0a6" },
    light: { shell: "#d5d8dc", suit: "#a6abb1", visor: "#7d8288", ink: "#eef0f2" },
  },
};

// Every tone of an agent icon in a state. Minimalist: the ring in the state's colour, the core muted
// idle, the foreground working, orange needs you; the crown gold. Astronaut: its palette, the visor and
// light lit in the state's colour (idle's navy and glow, working's navy and suit), the eyes glowing on
// navy, pale on navy working or navy on colour, the crown gold with a glint, the badge in the state's
// colour with an ink mark; closed in greys.
/** @param {Record<string, string>} t @param {{ state: CrewState, style?: CrewStyle }} params @returns {Record<CrewTone, string>} */
export const getCrewColors = (t, { state, style = DEFAULT_CREW_OPTIONS.style }) => {
  const states = getStateColors(t);
  const common = { state: states[state], crown: getCrownGold(t), background: t.background, ink: BADGE_INK };
  if (style === "minimal") return { ...common, core: state === "idle" ? t.muted : state === "working" ? t.foreground : states[state] };
  const isIdle = state === "idle";
  // Working stays neutral: navy visor, pale eyes, the bulb in the suit's colour; only its badge is blue.
  const isNeutral = isIdle || state === "working";
  const palette = isLightTheme(t) ? PILOT_PALETTE.light : PILOT_PALETTE.dark;
  const base = {
    ...common, ...palette,
    navy: PILOT_PALETTE.navy, glint: GLINT,
    visor: isNeutral ? PILOT_PALETTE.navy : states[state],
    eye: isIdle ? PILOT_PALETTE.glow : state === "working" ? PILOT_PALETTE.workingEye : PILOT_PALETTE.navy,
    light: isIdle ? PILOT_PALETTE.glow : state === "working" ? palette.suit : states[state],
  };
  if (state !== "closed") return base;
  const grey = isLightTheme(t) ? PILOT_PALETTE.closed.light : PILOT_PALETTE.closed.dark;
  return { ...base, shell: grey.shell, suit: grey.suit, visor: grey.visor, eye: grey.ink, light: grey.ink, crown: grey.suit, line: "transparent", state: grey.suit };
};

// ---- The family: the agents list's other marks, round 8 (plain, one colour each) ----

/** @typedef {"machine" | "remote" | "space" | "worktree" | "pr-open" | "pr-merged" | "pr-closed" | "leads" | "nolead" | "link" | "ticket" | "thread" | "terminal"} FamilyKind */
// A space's status: its loudest live agent's (needs you > error > working > done > idle), "none"
// without one.
/** @typedef {"needs" | "error" | "working" | "done" | "idle" | "none"} SpaceState */
/** @type {SpaceState[]} */
const SPACE_LOUDNESS = ["needs", "error", "working", "done", "idle"];
// Each space's status from Herdr's live agents (agents()): space id -> state. A space missing is "none".
/** @param {{ agents: { space: string, status: string }[] }} params @returns {Map<string, SpaceState>} */
export const getSpaceStates = ({ agents }) => {
  /** @type {Map<string, SpaceState>} */
  const states = new Map();
  for (const a of agents) {
    const state = getCrewState(a.status);
    if (state === "closed") continue;
    const now = states.get(a.space);
    if (!now || SPACE_LOUDNESS.indexOf(state) < SPACE_LOUDNESS.indexOf(now)) states.set(a.space, state);
  }
  return states;
};

// The white mark on a space's square, by style. Minimalist: a ring (faint idle, an arc spinning working,
// pulsing needs you, a tick done, an x error, dashed none). Astronaut: a navy console screen with a
// readout (a flat line idle, a blip running across working, blinking needs you, a tick done, a zigzag
// error, a faint line none).
/** @param {{ state: SpaceState, style: CrewStyle }} params @returns {CrewLayer[]} */
const getSpaceMark = ({ state, style }) => {
  const white = (/** @type {string} */ name, /** @type {Partial<CrewLayer>} */ rest = {}) => layer(name, { tone: "white", ...rest });
  const blink = loop("opacity", 0.2, 1, 700);
  if (style === "minimal") {
    switch (state) {
      case "idle": return [white("space-ring-idle", { opacity: 0.7 })];
      case "working": return [white("space-ring-idle", { opacity: 0.3 }), white("space-ring-arc", { motions: [spin(1100)] })];
      case "needs": return [white("space-ring-needs", { motions: [blink] })];
      case "done": return [white("space-ring-tick")];
      case "error": return [white("space-ring-x")];
      case "none": return [white("space-ring-none", { opacity: 0.35 })];
      default: return unknownState(state);
    }
  }
  /** @returns {CrewLayer[]} */
  const getReadout = () => {
    switch (state) {
      case "idle": return [white("space-line", { opacity: 0.7 })];
      case "working": return [white("space-line", { opacity: 0.3 }), white("space-blip", { motions: [loop("left", 0, 2.4, 1400)] })];
      case "needs": return [white("space-line-needs", { motions: [blink] })];
      case "done": return [white("space-console-tick")];
      case "error": return [white("space-zigzag")];
      case "none": return [white("space-line", { opacity: 0.25 })];
      default: return unknownState(state);
    }
  };
  return [layer("space-screen", { tone: "navy" }), ...getReadout()];
};

// "main" is the icon's colour (its place's, or getFamilyColors's). Only the remote's link light (while
// reachable), a running terminal's cursor and a space's status mark move: isActive, spaceState.
/** @param {{ kind: FamilyKind, isActive: boolean, style: CrewStyle, spaceState: SpaceState }} params @returns {CrewLayer[]} */
const getFamilyLayers = ({ kind, isActive, style, spaceState }) => {
  switch (kind) {
    case "remote": return [layer("remote"), layer("remote-light", { tone: "link", motions: isActive ? [loop("opacity", 0.3, 1, 2400)] : [] })];
    case "space": return [layer("space"), ...getSpaceMark({ state: spaceState, style })];
    case "terminal": return [layer("terminal"), ...(isActive ? [layer("terminal-cursor", { motions: [loop("opacity", 0.1, 1, 1000)] })] : [])];
    case "machine":
    case "worktree":
    case "pr-open":
    case "pr-merged":
    case "pr-closed":
    case "leads":
    case "nolead":
    case "link":
    case "ticket":
    case "thread": return [layer(kind)];
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
};
/** @type {FamilyKind[]} */
export const FAMILY_KINDS = ["machine", "remote", "space", "worktree", "pr-open", "pr-merged", "pr-closed", "leads", "nolead", "link", "ticket", "thread", "terminal"];

// A family icon's layers at a style and motion level: calm keeps only a working space's motion, off
// keeps none. spaceState: a space's status (getSpaceStates).
/** @param {{ kind: FamilyKind, style?: CrewStyle, motion?: CrewMotionLevel, isActive?: boolean, spaceState?: SpaceState }} params @returns {CrewLayer[]} */
export const getFamilyIcon = ({ kind, style = DEFAULT_CREW_OPTIONS.style, motion = "full", isActive = false, spaceState = "none" }) => {
  const layers = getFamilyLayers({ kind, isActive, style, spaceState });
  switch (motion) {
    case "full": return layers;
    case "calm": return kind === "space" && spaceState === "working" ? layers : still(layers);
    case "off": return still(layers);
    default: {
      /** @type {never} */
      const unknownMotion = motion;
      return unknownMotion;
    }
  }
};

// Each family icon's own colour (a space's and a worktree's come from their place): muted for machines,
// branches and links, green for open PRs, purple for merged ones, dim for closed and no lead, gold leads.
/** @param {Record<string, string>} t @returns {Record<FamilyKind, string>} */
export const getFamilyColors = (t) => ({
  machine: t.muted, remote: t.muted, space: t.ansi6, worktree: t.muted, "pr-open": t.done, "pr-merged": t.ansi5,
  "pr-closed": t.dim, leads: getCrownGold(t), nolead: t.dim, link: t.muted, ticket: t.muted, thread: t.muted, terminal: t.dim,
});

// The family's other tones: the remote's link light (green), a space's mark (white) and console (navy).
/** @param {Record<string, string>} t */
export const getFamilyTones = (t) => ({ link: t.done, white: PILOT_PALETTE.white, navy: PILOT_PALETTE.navy });
