// Omnia icons: Settings › General's "Use Omnia icons". On, every agent is the same small Pilot
// (cream helmet, periwinkle suit, a visor lit in its state's colour) whose face, light and motion tell
// its state, and the agents list's other marks join the set (machine, space, worktree, PR, link...);
// off, each agent shows its program's icon with a status badge, as before. The agents list, the tab
// bar, the spaces list and the Overview draw them (crewIcon.js). Art: gh44-agents/icons/omnia/*.svg,
// from the round 7 design (Pilot direction and its other icons).
// A mod can't import another's, so this file is copied into gh44-omnia, gh44-omnia-tabs and
// gh44-spaces: edit it in gh44-agents and copy it (tests/crew.test.js fails while a copy differs).
// Pure, so tests/ can load it without Herdr.

export const OMNIA_ICONS_STORE = "omnia.icons";
// The Omnia icons dialog's options (CrewOptions), shared by every mod that draws them.
export const OMNIA_ICONS_OPTIONS_STORE = "omnia.icons.options";
export const CREW_FOLDER = "mods/gh44-agents/icons/omnia";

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
// back, body, front: drawn in that order; only body takes the state's whole-body loop (bodyMotion).
/** @typedef {{ back: CrewLayer[], body: CrewLayer[], front: CrewLayer[], bodyMotion: CrewMotion | null }} CrewIcon */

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
export const DEFAULT_CREW_OPTIONS = { size: "medium", motion: "full" };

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
// comes in crew/<px>/, its strokes as wide at every size (Herdr's svg renderer ignores non-scaling-stroke).
const FILL_ONLY = new Set([
  "pilot-suit", "pilot-bulb", "pilot-crown-glint", "pilot-stripes", "pilot-shell", "pilot-visor", "pilot-scan", "pilot-hand", "pilot-eyes-working",
  "pilot-orbit-moon", "pilot-confetti-1", "pilot-confetti-2", "pilot-confetti-3", "pilot-confetti-4", "pilot-confetti-5",
  "machine-dots", "machine-beacon", "space-moon", "worktree-pod", "pr-merged-core", "leads-glint",
  "team-mate", "team-lead", "team-visor", "nolead-helmet", "nolead-visor", "link-signal", "thread-dots",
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

// The Pilot's motion, from the design (ms, and 16ths of the icon). Loops go from, to and back.
export const PILOT_MOTION = {
  idle: loop("top", -0.35, 0.35, 3200),
  needs: loop("top", 0, -1.2, 900),
  done: loop("top", 0, -1.4, 2200),
  error: loop("left", -0.45, 0.45, 420),
};
// The spun pieces' boxes: the orbit and confetti turn around the Pilot's centre (8, 8.2).
export const ORBIT_BOX = { size: 19.2, left: -1.6, top: -1.4 };
const ORBIT_SPIN = 2000;
const CONFETTI_SPIN = 3200;
const ARC_OPACITY = 0.55;
const SHINE_OPACITY = 0.7;
const SCAN_OPACITY = 0.55;
const CLOSED_CROWN_OPACITY = 0.6;
// Lights: idle's antenna breathes, working's pulses, needs you's blinks.
/** @type {Partial<Record<CrewState, CrewMotion>>} */
const BULB_MOTION = { idle: loop("opacity", 0.45, 1, 3200), working: loop("opacity", 0.3, 1, 900), needs: loop("opacity", 0.3, 1, 700) };
const GLINT_MOTION = loop("opacity", 0.35, 1, 2400);
const CONFETTI_TONES = ["done", "glow", "needs", "merged", "working"];

// The Pilot itself: suit (not a sub-agent's, a lead's with gold epaulettes), shell, visor, face, antenna or a lead's crown, needs
// you's raised hand. Error's pieces are its tilted twins (the tilt is its still frame).
/** @param {{ state: Exclude<CrewState, "closed">, role: CrewRole }} params @returns {CrewLayer[]} */
const getPilotBody = ({ state, role }) => {
  const pose = state === "error" ? "-error" : "";
  const isChild = role === "child";
  const bulbMotion = BULB_MOTION[state];
  const face = state === "working"
    ? [layer("pilot-eyes-working", { tone: "eye" }), layer("pilot-mouth-working", { tone: "eye" })]
    : [layer(`pilot-face-${state}`, { tone: "eye" })];
  return [
    ...(isChild ? [] : [layer(`pilot-suit${pose}`, { tone: "suit" })]),
    // A lead's gold epaulettes, on the suit (so never a sub-agent's).
    ...(role === "lead" ? [layer(`pilot-stripes${pose}`, { tone: "crown" })] : []),
    layer(`pilot-shell${pose}`, { tone: "shell" }),
    layer(`pilot-line${pose}`, { tone: "line" }),
    layer(`pilot-visor${pose}`, { tone: "visor" }),
    layer(`pilot-shine${pose}`, { tone: "shine", opacity: SHINE_OPACITY }),
    ...(state === "working" ? [layer("pilot-scan", { tone: "shine", opacity: SCAN_OPACITY, motions: [loop("left", -1.6, 1.6, 1400)] })] : []),
    ...face,
    ...(role === "lead"
      ? [layer(`pilot-crown${pose}`, { tone: "crown" }), layer(`pilot-crown-glint${pose}`, { tone: "glint", motions: [GLINT_MOTION] })]
      : [layer(`pilot-antenna${pose}`, { tone: "suit" }), layer(`pilot-bulb${pose}`, { tone: "light", motions: bulbMotion ? [bulbMotion] : [] })]),
    ...(state === "needs" && !isChild ? [layer("pilot-arm", { tone: "suit" }), layer("pilot-hand", { tone: "shell" }), layer("pilot-hand-line", { tone: "line" })] : []),
  ];
};

// The layers of one Pilot, before the motion level: the body with its state's loop, working's orbit
// and done's confetti behind it, error's sparks and done's twinkle in front.
/** @param {{ state: CrewState, role: CrewRole }} params @returns {CrewIcon} */
const getFullCrewIcon = ({ state, role }) => {
  switch (state) {
    case "closed":
      return {
        back: [], front: [], bodyMotion: null,
        body: [layer("pilot-closed", { tone: "state" }), ...(role === "lead" ? [layer("pilot-crown", { tone: "crown", opacity: CLOSED_CROWN_OPACITY })] : [])],
      };
    case "working":
      return {
        back: [
          layer("pilot-orbit-arc", { tone: "state", opacity: ARC_OPACITY, box: ORBIT_BOX, motions: [spin(ORBIT_SPIN)] }),
          layer("pilot-orbit-moon", { tone: "state", box: ORBIT_BOX, motions: [spin(ORBIT_SPIN)] }),
        ],
        body: getPilotBody({ state, role }), front: [], bodyMotion: null,
      };
    case "done":
      return {
        back: CONFETTI_TONES.map((tone, i) => layer(`pilot-confetti-${i + 1}`, { tone, box: ORBIT_BOX, motions: [spin(CONFETTI_SPIN)] })),
        body: getPilotBody({ state, role }),
        front: [layer("pilot-twinkle", { tone: "state", motions: [loop("opacity", 0.2, 1, 900)] })],
        bodyMotion: PILOT_MOTION.done,
      };
    case "error":
      return {
        back: [], body: getPilotBody({ state, role }), bodyMotion: PILOT_MOTION.error,
        front: [layer("pilot-sparks", { tone: "state", motions: [loop("opacity", 0.15, 1, 600)] })],
      };
    case "needs": return { back: [], body: getPilotBody({ state, role }), front: [], bodyMotion: PILOT_MOTION.needs };
    case "idle": return { back: [], body: getPilotBody({ state, role }), front: [], bodyMotion: PILOT_MOTION.idle };
    default: {
      /** @type {never} */
      const unknownState = state;
      return unknownState;
    }
  }
};

/** @param {CrewLayer[]} layers @returns {CrewLayer[]} */
const still = (layers) => layers.map((l) => ({ ...l, motions: [] }));

// The layers of one Pilot at a motion level: calm keeps only working's motion, off keeps none.
/** @param {{ state: CrewState, role: CrewRole, motion?: CrewMotionLevel }} params @returns {CrewIcon} */
export const getCrewIcon = ({ state, role, motion = "full" }) => {
  const icon = getFullCrewIcon({ state, role });
  const isStill = motion === "off" || (motion === "calm" && state !== "working");
  switch (motion) {
    case "full": return icon;
    case "calm":
    case "off":
      return isStill ? { back: still(icon.back), body: still(icon.body), front: still(icon.front), bodyMotion: null } : icon;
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
export const NEEDS_ORANGE = { dark: "#ff8a3d", light: "#c85a00" };
export const CROWN_GOLD = { dark: "#f7c948", light: "#c99a06" };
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
// outline on dark.
export const PILOT_PALETTE = {
  dark: { shell: "#ece6da", line: "transparent", suit: "#8a96b8" },
  light: { shell: "#ffffff", line: "#b9c0cf", suit: "#6f7fa6" },
  navy: "#1b2640", glow: "#9ff3e8", shine: "#ffffff",
};

// Every tone of a Pilot in a state: its palette, the visor and light lit in the state's colour (idle's
// stay navy and glow), the face glowing on navy or navy on colour, the crown gold with a glint.
/** @param {Record<string, string>} t @param {{ state: CrewState }} params @returns {Record<CrewTone, string>} */
export const getPilotColors = (t, { state }) => {
  const states = getStateColors(t);
  const isIdle = state === "idle";
  return {
    ...(isLightTheme(t) ? PILOT_PALETTE.light : PILOT_PALETTE.dark),
    navy: PILOT_PALETTE.navy, glow: PILOT_PALETTE.glow, shine: PILOT_PALETTE.shine,
    state: states[state],
    visor: isIdle ? PILOT_PALETTE.navy : states[state],
    eye: isIdle ? PILOT_PALETTE.glow : PILOT_PALETTE.navy,
    light: isIdle ? PILOT_PALETTE.glow : states[state],
    crown: getCrownGold(t), glint: GLINT,
    done: states.done, needs: states.needs, working: states.working, merged: t.ansi5,
  };
};

// ---- The family: the agents list's other marks, round 7 ----

/** @typedef {"machine" | "remote" | "space" | "worktree" | "pr-open" | "pr-merged" | "pr-closed" | "leads" | "team" | "nolead" | "link" | "ticket" | "thread"} FamilyKind */
// The family icons with a moving piece, from the design. "main" is the icon's colour (its place's,
// or getFamilyColors's), "visor" the dark one of the theme's ink and paper.
/** @type {Record<FamilyKind, CrewLayer[]>} */
const FAMILY = {
  machine: [layer("machine-body"), layer("machine-dots", { tone: "visor" }), layer("machine-beacon", { motions: [loop("opacity", 0.25, 1, 2400)] })],
  remote: [layer("remote-body"), layer("remote-signal", { motions: [loop("opacity", 0.15, 1, 2000)] })],
  space: [layer("space-ring"), layer("space-planet"), layer("space-moon", { box: { size: 16.8, left: -0.4, top: 0.2 }, motions: [spin(9000)] })],
  worktree: [layer("worktree-branch"), layer("worktree-pod", { motions: [loop("left", 0, 0.7, 3000)] })],
  "pr-open": [layer("pr-open-path"), layer("pr-open-arrow", { motions: [loop("left", 0, 0.8, 1800), loop("top", 0, -0.8, 1800)] })],
  "pr-merged": [layer("pr-merged-ring", { motions: [loop("opacity", 0.15, 0.4, 2600)] }), layer("pr-merged-core")],
  "pr-closed": [layer("pr-closed")],
  leads: [layer("leads-crown"), layer("leads-glint", { motions: [loop("opacity", 0, 1, 2600)] })],
  team: [layer("team-mate", { opacity: 0.5, motions: [loop("top", 0, -0.6, 2600)] }), layer("team-lead"), layer("team-visor", { tone: "visor" })],
  nolead: [layer("nolead-crown", { motions: [loop("opacity", 0.3, 0.85, 3000)] }), layer("nolead-helmet"), layer("nolead-visor", { tone: "visor" })],
  link: [layer("link-tether"), layer("link-signal", { motions: [loop("left", -1.2, 1.2, 2200), loop("top", 1.2, -1.2, 2200)] })],
  ticket: [layer("ticket-patch"), layer("ticket-star", { motions: [loop("opacity", 0.45, 1, 2600)] })],
  thread: [layer("thread-bubble"), layer("thread-dots", { motions: [loop("opacity", 0.25, 1, 1800)] })],
};
export const FAMILY_KINDS = /** @type {FamilyKind[]} */ (Object.keys(FAMILY));

// A family icon's layers at a motion level: calm and off keep them still (only working agents move).
// A loop's from stands in for its still frame; opacity loops rest at full.
/** @param {{ kind: FamilyKind, motion?: CrewMotionLevel }} params @returns {CrewLayer[]} */
export const getFamilyIcon = ({ kind, motion = "full" }) => (motion === "full" ? FAMILY[kind] : still(FAMILY[kind]));

// Each family icon's own colour (the space's comes from its space): muted for machines and links,
// merged purple for worktrees and merged PRs, green for open ones, dim for closed and no lead, the
// leads' crown gold.
/** @param {Record<string, string>} t @returns {Record<FamilyKind, string>} */
export const getFamilyColors = (t) => ({
  machine: t.muted, remote: t.muted, space: t.ansi6, worktree: t.ansi5, "pr-open": t.done, "pr-merged": t.ansi5,
  "pr-closed": t.dim, leads: getCrownGold(t), team: t.foreground, nolead: t.dim, link: t.muted, ticket: t.muted, thread: t.muted,
});

// The family's visor: the dark one of the theme's ink and paper.
/** @param {Record<string, string>} t */
export const getFamilyVisor = (t) => (isLightTheme(t) ? t.foreground : t.background);
