// Omnia icons: Settings › General's "Use Omnia icons". On, every agent is the same small Pilot
// (cream helmet, periwinkle suit, a visor lit in its state's colour) whose face, pose and one badge
// bottom right tell its state, and the other marks join a plain set (machine, space, worktree, PR,
// terminal, link...); off, each agent shows its program's icon with a status badge, as before. The
// agents list, the tab bar, the spaces and terminals lists and the Overview draw them (crewIcon.js).
// Art: gh44-agents/icons/omnia/*.svg (masters; tools/size-omnia-icons.mjs makes the per-size copies),
// from the round 9 design.
// A mod can't import another's, so this file is copied into gh44-omnia, gh44-omnia-tabs, gh44-spaces
// and gh44-running: edit it in gh44-agents and copy it (tests/crew.test.js fails while a copy differs).
// Pure, so tests/ can load it without Herdr.

export const OMNIA_ICONS_STORE = "omnia.icons";
// The Omnia icons dialog's options (CrewOptions), shared by every mod that draws them.
export const OMNIA_ICONS_OPTIONS_STORE = "omnia.icons.options";
const CREW_FOLDER = "mods/gh44-agents/icons/omnia";

/** @typedef {"idle" | "working" | "needs" | "done" | "error" | "closed"} CrewState */
/** @typedef {"agent" | "lead" | "child"} CrewRole */
// The colour a layer takes (getPilotColors, getFamilyColors).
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
/** @typedef {{ size: CrewSize, motion: CrewMotionLevel }} CrewOptions */
/** @type {{ id: CrewSize, label: string, step: number }[]} */
export const CREW_SIZES = [{ id: "small", label: "Small", step: -2 }, { id: "medium", label: "Medium", step: 2 }, { id: "large", label: "Large", step: 6 }];
/** @type {{ id: CrewMotionLevel, label: string }[]} */
export const CREW_MOTIONS = [{ id: "full", label: "Full" }, { id: "calm", label: "Calm" }, { id: "off", label: "Off" }];
/** @type {CrewOptions} */
const DEFAULT_CREW_OPTIONS = { size: "medium", motion: "full" };

// The saved options, each one that's missing or unknown at its default.
/** @param {unknown} saved @returns {CrewOptions} */
export const getCrewOptions = (saved) => {
  const s = /** @type {Record<string, unknown>} */ (saved && typeof saved === "object" ? saved : {});
  const size = CREW_SIZES.find((o) => o.id === s.size)?.id ?? DEFAULT_CREW_OPTIONS.size;
  const motion = CREW_MOTIONS.find((o) => o.id === s.motion)?.id ?? DEFAULT_CREW_OPTIONS.motion;
  return { size, motion };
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
  "pilot-suit", "pilot-stripes", "pilot-shell", "pilot-visor", "pilot-crown-glint", "pilot-bulb", "pilot-hand", "pilot-eyes-working",
  "pilot-keyboard", "pilot-typing-left", "pilot-typing-right", "badge-disc", "remote-light", "space",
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

// The Pilot's body loops, from the design (ms, and 16ths of the icon). Loops go from, to and back.
export const PILOT_MOTION = {
  idle: loop("top", -0.35, 0.35, 3200),
  needs: loop("top", 0, -1.1, 900),
  error: loop("left", -0.45, 0.45, 420),
};
// At this size and under, working's typing is the keyboard alone: no keys, no hands.
export const SMALL_PX = 13;
// The badge's loader turns around the badge's centre (12.7, 12.5): its box is centred there.
const BADGE_BOX = { size: 4, left: 10.7, top: 10.5 };
const SHINE_OPACITY = 0.7;
const CODE_OPACITY = 0.75;
const TRACK_OPACITY = 0.35;
// Lights: idle's antenna breathes, working's pulses, needs you's blinks.
/** @type {Partial<Record<CrewState, CrewMotion>>} */
const BULB_MOTION = { idle: loop("opacity", 0.45, 1, 3200), working: loop("opacity", 0.3, 1, 900), needs: loop("opacity", 0.3, 1, 700) };
const GLINT_MOTION = loop("opacity", 0.35, 1, 2400);
const TYPING_PERIOD = 440;
const TYPING_LIFT = -0.9;

// The Pilot's head: helmet, visor, face, antenna or crown, and needs you's raised hand. Error tilts it
// (its twins in -error); closed is idle's in greys, without shine or glint.
/** @param {{ state: CrewState, role: CrewRole }} params @returns {CrewLayer[]} */
const getPilotHead = ({ state, role }) => {
  const pose = state === "error" ? "-error" : "";
  const isClosed = state === "closed";
  const bulbMotion = BULB_MOTION[state];
  /** @returns {CrewLayer[]} */
  const getFace = () => {
    switch (state) {
      case "idle":
      case "closed": return [layer("pilot-face-idle", { tone: "eye" })];
      case "working": return [
        layer("pilot-code", { tone: "eye", opacity: CODE_OPACITY, motions: [loop("left", -0.55, 0.55, 1100)] }),
        layer("pilot-eyes-working", { tone: "eye" }),
      ];
      case "needs":
      case "done":
      case "error": return [layer(`pilot-face-${state}`, { tone: "eye" })];
      default: {
        /** @type {never} */
        const unknownState = state;
        return unknownState;
      }
    }
  };
  return [
    ...(state === "needs" && role !== "child" ? [layer("pilot-arm", { tone: "suit" }), layer("pilot-hand", { tone: "shell" }), layer("pilot-hand-line", { tone: "line" })] : []),
    layer(`pilot-shell${pose}`, { tone: "shell" }),
    layer(`pilot-line${pose}`, { tone: "line" }),
    layer(`pilot-visor${pose}`, { tone: "visor" }),
    ...(isClosed ? [] : [layer(`pilot-shine${pose}`, { tone: "shine", opacity: SHINE_OPACITY })]),
    ...getFace(),
    ...(role === "lead"
      ? [layer(`pilot-crown${pose}`, { tone: "crown" }), ...(isClosed ? [] : [layer(`pilot-crown-glint${pose}`, { tone: "glint", motions: [GLINT_MOTION] })])]
      : [layer(`pilot-antenna${pose}`, { tone: "suit" }), layer(`pilot-bulb${pose}`, { tone: "light", motions: bulbMotion ? [bulbMotion] : [] })]),
  ];
};

// Working's keyboard in front, and from 14px up its keys and two hands typing in opposite phase.
/** @param {{ px: number }} params @returns {CrewLayer[]} */
const getKeyboard = ({ px }) => [
  layer("pilot-keyboard", { tone: "navy" }),
  layer("pilot-keyboard-rim", { tone: "state" }),
  ...(px <= SMALL_PX ? [] : [
    layer("pilot-keys", { tone: "state" }),
    ...[["left", 0, TYPING_LIFT], ["right", TYPING_LIFT, 0]].flatMap(([side, from, to]) => {
      const motions = [loop("top", /** @type {number} */ (from), /** @type {number} */ (to), TYPING_PERIOD)];
      return [layer(`pilot-typing-${side}`, { tone: "shell", motions }), layer(`pilot-typing-${side}-line`, { tone: "line", motions })];
    }),
  ]),
];

// The badge slot, bottom right, the same for every state: a disc in the state's colour, a navy rim and
// a white mark. Working's loader spins; needs you's whole badge pulses. Idle and closed have none.
/** @param {{ state: CrewState }} params @returns {CrewLayer[]} */
const getBadge = ({ state }) => {
  if (state === "idle" || state === "closed") return [];
  const pulse = state === "needs" ? [loop("opacity", 0.6, 1, 700)] : [];
  /** @returns {CrewLayer[]} */
  const getMark = () => {
    switch (state) {
      case "idle":
      case "closed": return [];
      case "working": return [
        layer("badge-track", { tone: "white", opacity: TRACK_OPACITY }),
        layer("badge-arc", { tone: "white", box: BADGE_BOX, motions: [spin(900)] }),
      ];
      case "needs": return [layer("badge-bang", { tone: "white", motions: pulse })];
      case "done": return [layer("badge-check", { tone: "white" })];
      case "error": return [layer("badge-x", { tone: "white" })];
      default: {
        /** @type {never} */
        const unknownState = state;
        return unknownState;
      }
    }
  };
  return [layer("badge-disc", { tone: "badge", motions: pulse }), layer("badge-rim", { tone: "navy", motions: pulse }), ...getMark()];
};

// The layers of one Pilot, before the motion level: its body (suit, stripes, head) with the state's
// loop, working's keyboard and error's sparks in front, the badge over all.
/** @param {{ state: CrewState, role: CrewRole, px: number }} params @returns {CrewIcon} */
const getFullCrewIcon = ({ state, role, px }) => {
  const body = [
    ...(role === "child" ? [] : [layer("pilot-suit", { tone: "suit" })]),
    ...(role === "lead" && state !== "closed" ? [layer("pilot-stripes", { tone: "crown" })] : []),
    ...getPilotHead({ state, role }),
  ];
  const front = [
    ...(state === "working" ? getKeyboard({ px }) : []),
    ...(state === "error" ? [layer("pilot-sparks", { tone: "state", motions: [loop("opacity", 0.15, 1, 600)] })] : []),
  ];
  /** @type {CrewIcon} */
  const icon = { body, front, badge: getBadge({ state }), bodyMotion: getBodyMotion(state) };
  // Closed doesn't move at all.
  return state === "closed" ? stillIcon(icon) : icon;
};

// Idle hovers, needs you hops, error jitters; the rest hold still.
/** @param {CrewState} state @returns {CrewMotion | null} */
const getBodyMotion = (state) => {
  switch (state) {
    case "idle":
    case "needs":
    case "error": return PILOT_MOTION[state];
    case "working":
    case "done":
    case "closed": return null;
    default: {
      /** @type {never} */
      const unknownState = state;
      return unknownState;
    }
  }
};

/** @param {CrewLayer[]} layers @returns {CrewLayer[]} */
const still = (layers) => layers.map((l) => ({ ...l, motions: [] }));
/** @param {CrewIcon} icon @returns {CrewIcon} */
const stillIcon = (icon) => ({ ...icon, body: still(icon.body), front: still(icon.front), badge: still(icon.badge), bodyMotion: null });

// The layers of one Pilot at a motion level and pixel size: calm keeps only working's motion, off keeps none.
/** @param {{ state: CrewState, role: CrewRole, motion?: CrewMotionLevel, px?: number }} params @returns {CrewIcon} */
export const getCrewIcon = ({ state, role, motion = "full", px = 20 }) => {
  const icon = getFullCrewIcon({ state, role, px });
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

// Fixed hex, dark and light: needs you's orange-amber, kept apart from a lead's gold crown (about 20°
// of hue) and from error's red; the crown's glint.
const NEEDS_ORANGE = { dark: "#ff8a3d", light: "#c85a00" };
const CROWN_GOLD = { dark: "#f7c948", light: "#c99a06" };
const GLINT = "#fffbe6";
/** @param {Record<string, string>} t */
export const getCrownGold = (t) => (isLightTheme(t) ? CROWN_GOLD.light : CROWN_GOLD.dark);

// The colour of each state: a quiet foreground tint idle, the theme's cyan working, orange-amber needs
// you, the theme's green done and red error.
/** @param {Record<string, string>} t @returns {Record<CrewState, string>} */
export const getStateColors = (t) => ({
  idle: t.foreground, working: t.ansi6, needs: isLightTheme(t) ? NEEDS_ORANGE.light : NEEDS_ORANGE.dark, done: t.done, error: t.ansi1, closed: t.unknown,
});

// The Pilot's own palette, fixed, dark or light by the background. "transparent" hides the shell's
// outline on dark. Closed is drawn in its greys only.
export const PILOT_PALETTE = {
  dark: { shell: "#ece6da", line: "transparent", suit: "#8a96b8" },
  light: { shell: "#ffffff", line: "#b9c0cf", suit: "#6f7fa6" },
  navy: "#1b2640", glow: "#9ff3e8", shine: "#ffffff", white: "#ffffff",
  closed: {
    dark: { shell: "#6b7076", suit: "#4f545a", visor: "#2a2e33", ink: "#9aa0a6" },
    light: { shell: "#d5d8dc", suit: "#a6abb1", visor: "#7d8288", ink: "#eef0f2" },
  },
};

// Every tone of a Pilot in a state: its palette, the visor and light lit in the state's colour (idle's
// stay navy and glow), the face glowing on navy or navy on colour, the crown gold with a glint, the
// badge in the state's colour. Closed: greys only.
/** @param {Record<string, string>} t @param {{ state: CrewState }} params @returns {Record<CrewTone, string>} */
export const getPilotColors = (t, { state }) => {
  const states = getStateColors(t);
  const isLight = isLightTheme(t);
  const isIdle = state === "idle";
  const base = {
    ...(isLight ? PILOT_PALETTE.light : PILOT_PALETTE.dark),
    navy: PILOT_PALETTE.navy, shine: PILOT_PALETTE.shine, white: PILOT_PALETTE.white, glint: GLINT,
    state: states[state],
    visor: isIdle ? PILOT_PALETTE.navy : states[state],
    eye: isIdle ? PILOT_PALETTE.glow : PILOT_PALETTE.navy,
    light: isIdle ? PILOT_PALETTE.glow : states[state],
    crown: getCrownGold(t),
    badge: states[state],
  };
  if (state !== "closed") return base;
  const grey = isLight ? PILOT_PALETTE.closed.light : PILOT_PALETTE.closed.dark;
  return {
    ...base, shell: grey.shell, suit: grey.suit, visor: grey.visor, eye: grey.ink, light: grey.ink, crown: grey.suit,
    line: "transparent", state: grey.suit, badge: grey.suit,
  };
};

// ---- The family: the agents list's other marks, round 8 (plain, one colour each) ----

/** @typedef {"machine" | "remote" | "space" | "worktree" | "pr-open" | "pr-merged" | "pr-closed" | "leads" | "nolead" | "link" | "ticket" | "thread" | "terminal"} FamilyKind */
// "main" is the icon's colour (its place's, or getFamilyColors's). Only the remote's link light (while
// reachable) and a running terminal's cursor move: isActive.
/** @param {{ kind: FamilyKind, isActive: boolean }} params @returns {CrewLayer[]} */
const getFamilyLayers = ({ kind, isActive }) => {
  switch (kind) {
    case "remote": return [layer("remote"), layer("remote-light", { tone: "link", motions: isActive ? [loop("opacity", 0.3, 1, 2400)] : [] })];
    case "space": return [layer("space"), layer("space-highlight", { tone: "white", opacity: 0.55 })];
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

// A family icon's layers at a motion level: calm and off keep them still (only working agents move).
/** @param {{ kind: FamilyKind, motion?: CrewMotionLevel, isActive?: boolean }} params @returns {CrewLayer[]} */
export const getFamilyIcon = ({ kind, motion = "full", isActive = false }) => {
  const layers = getFamilyLayers({ kind, isActive });
  return motion === "full" ? layers : still(layers);
};

// Each family icon's own colour (a space's and a worktree's come from their place): muted for machines,
// branches and links, green for open PRs, purple for merged ones, dim for closed and no lead, gold leads.
/** @param {Record<string, string>} t @returns {Record<FamilyKind, string>} */
export const getFamilyColors = (t) => ({
  machine: t.muted, remote: t.muted, space: t.ansi6, worktree: t.muted, "pr-open": t.done, "pr-merged": t.ansi5,
  "pr-closed": t.dim, leads: getCrownGold(t), nolead: t.dim, link: t.muted, ticket: t.muted, thread: t.muted, terminal: t.dim,
});

// The family's other tones: the remote's link light (green) and the space's highlight (white).
/** @param {Record<string, string>} t */
export const getFamilyTones = (t) => ({ link: t.done, white: PILOT_PALETTE.white });
