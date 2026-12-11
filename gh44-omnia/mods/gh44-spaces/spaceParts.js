// Pieces the spaces list, its menus, its name boxes and its machine headers share.

import { isOmniaIconsShown } from "./crewIcon.js";

export const COLORS_STORE = "space.colors";
// localStorage keys: machines being reconnected, and the folded machine groups.
export const RECONNECTING_STORE = "machines.reconnecting";
export const FOLDED_STORE = "machines.folded";
// shared(): the machine menu's Collapse all, handed to the list copy ({ id }), which owns the folds.
export const FOLD_ALL_REQUEST = "spaces.foldAll";
export const MONO_FONT = "Lilex";
export const icon = (name) => `mods/gh44-spaces/icons/${name}.svg`;
export const chromeIcon = (name) => `mods/workspace-chrome/${name}.svg`;
export const stop = (_e, cx) => cx.stop_propagation();
export const RAIL_CELL = 32;

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;
export function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

// Settings › General › Icons' "Use Omnia icons": a space that speaks up shows the Crew helmet instead.
// Omnia icons take their tier's size (crew.js CREW_TIERS): rows, the machine header, the rail.
export const isCrewOn = () => isOmniaIconsShown();
