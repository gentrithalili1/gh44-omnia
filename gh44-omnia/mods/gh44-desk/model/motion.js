// Pure, so tests/ can load it.
// Motion tokens (base.css --t-fast, --t-base, --t-slow, --ease) and the comp's motion constants
// (05 §10). GPUI animates only opacity, width, height, left and top, with one of four easings:
// the comp's cubic-bezier(0.2, 0, 0, 1) maps to ease-out (spike 0.3).

export const DURATION = { fast: 120, base: 180, slow: 260 };
export const EASING = "ease-out";
// The working glyph's arc turns once every 1.1s (base.css .glyph.working .arc).
export const SPIN_MS = 1100;
// Pop (menus, peek, dialogs): fade in and rise 4px (desk.css @keyframes pop).
const POP_RISE_PX = 4;
// Toast: fade in and rise 6px (desk.css .b-toast).
const TOAST_RISE_PX = 6;
// Transitions never play on mount (spike 0.3, change 17): an entering element mounts at its start
// values and flips to its end values one frame later.
export const FLIP_MS = 16;

/**
 * @typedef {{ fast: number, base: number, slow: number, spinMs: number, popRise: number, toastRise: number,
 *   flipMs: number, easing: string, isReduced: boolean }} Motion
 */

// Durations to use now. Under reduced motion every duration, rise and spin is 0: callers skip
// .transition, the mount flip and .spin entirely when a value is 0 (spike 0.3).
/** @param {{ isReduced?: boolean }} params @returns {Motion} */
export const getMotion = ({ isReduced = false } = {}) => (isReduced
  ? { fast: 0, base: 0, slow: 0, spinMs: 0, popRise: 0, toastRise: 0, flipMs: 0, easing: EASING, isReduced: true }
  : { ...DURATION, spinMs: SPIN_MS, popRise: POP_RISE_PX, toastRise: TOAST_RISE_PX, flipMs: FLIP_MS, easing: EASING, isReduced: false });

// `defaults read com.apple.universalaccess reduceMotion` (no -g, spike 0.3 change 18): stdout "1"
// means on; a missing key (exit 1) or anything else means off.
/** @param {{ code?: number | null, stdout?: string | null }} result */
export const isReducedMotionOutput = (result) => (result?.code ?? 0) === 0 && String(result?.stdout ?? "").trim() === "1";

// A box in layout units: {x, y, width, height} (model/deskLayout.js getRegionBoxes).
/** @typedef {{ x: number, y: number, width: number, height: number }} Box */
