// Pure, so tests/ can load it.
// The morph (slice 7.1, Q10, A10; desk.js morph()): the comp wraps a tab switch, a member onto the
// stage, a layout change and a diff opening or closing in a View Transition, and every island and
// tile carries `view-transition-name: v-<member>` (the diff island `v-diff`). So a member's island
// flies from its tile to the stage and back, regions only in the new state fade in and regions
// only in the old one fade out, 260ms ease-out. GPUI has no View Transitions: Desk opens a
// full-window ghost overlay (spike C11) whose boxes tween left, top, width and height from each
// region's old box to its new one. This file names the regions of a canvas state, with boxes from
// the layout geometry (model/deskLayout.js getRegionBoxes; no pointer needed, so keyboard
// morphs get one too), and plans the ghosts between two states.
import { getCanvasShape, getStageFocus, NODE, GRID_PREFIX, TILES_LINK_PX } from "./deskLayout.js";
import { getTileMembers } from "./tiles.js";
import { getFlightBox, isSameBox } from "./motion.js";
import { SIZE } from "./tokens.js";

/** @typedef {import("./motion.js").Box} Box */
/** @typedef {"member" | "diff" | "shell"} RegionKind */
/** @typedef {{ name: string, kind: RegionKind, id: string, box: Box, isStage: boolean }} Region */
/** @typedef {"enter" | "exit" | "move"} GhostKind */
/** @typedef {Region & { ghost: GhostKind, from: Box, to: Box }} Ghost */
/** @typedef {{ ghosts: Ghost[], at: number, duration: number }} Flight */

export const REGION_KINDS = ["member", "diff", "shell"];
export const GHOST_KINDS = ["enter", "exit", "move"];
// The diff island's name (desk.js view-transition-name: v-diff).
export const DIFF_REGION = "diff";
const SHELL_PREFIX = "shell:";

// What makes a morph: the comp calls morph() when the shown tab, the stage member, the tab's
// layout or its diff changes (openAgent, focusMember, setLayout, closeTab, the tab click, ⌘1 to
// ⌘9, a file click, closing the diff). Team growth, the right island and the clean view do not.
/** @param {{ tab: { id: string, kind: string, root?: string, term?: string, layout?: string, diff?: any, focus?: string | null } | null, team: { id: string }[] }} params */
export const getMorphKey = ({ tab, team }) => {
  if (!tab) return "none";
  if (tab.kind === "shell") return `shell|${tab.id}`;
  if (tab.kind !== "team" || team.length === 0) return `tab|${tab.id}`;
  const diff = tab.diff && typeof tab.diff === "object" ? String(tab.diff.path ?? "") : "";
  return `team|${tab.id}|${tab.layout ?? "stage"}|${getStageFocus({ tab: /** @type {any} */ (tab), team })}|${diff}`;
};

// The tiles' boxes inside the tiles block: the band before them (the 8px gap, 20px when linked)
// then `count` equal tiles 8px apart, across in the strip, down in the column (parts/tiles.js).
/** @param {{ block: Box, count: number, orientation: "strip" | "column", isLinked?: boolean }} params @returns {Box[]} */
export const getTileBoxes = ({ block, count, orientation, isLinked = false }) => {
  if (count <= 0) return [];
  const band = SIZE.gap + (isLinked ? TILES_LINK_PX : 0);
  const gaps = SIZE.gap * (count - 1);
  if (orientation === "strip") {
    const width = Math.max(0, (block.width - gaps) / count);
    return Array.from({ length: count }, (_, i) => ({ x: block.x + i * (width + SIZE.gap), y: block.y + band, width, height: Math.max(0, block.height - band) }));
  }
  const height = Math.max(0, (block.height - gaps) / count);
  return Array.from({ length: count }, (_, i) => ({ x: block.x + band, y: block.y + i * (height + SIZE.gap), width: Math.max(0, block.width - band), height }));
};

// Every named region the canvas shows for this state, with its box (from getRegionBoxes over the
// layout this state writes). The stage island is the stage member's (or the diff's, or the shell's);
// each tile and grid island its member's. team: the tab's members with their `lead`.
/**
 * @param {{ boxes: Record<string, Box>, tab: any, team: { id: string, lead?: string | null }[], isRightOpen: boolean }} params
 * @returns {Region[]}
 */
export const getMorphRegions = ({ boxes, tab, team, isRightOpen }) => {
  const { shape, orientation, hasTiles, isLinked } = getCanvasShape({ tab, team, isRightOpen });
  const stageBox = boxes[NODE.stageIsland];
  /** @type {Region[]} */
  const regions = [];
  switch (shape) {
    case "empty":
      return regions;
    case "shell":
      if (stageBox) regions.push({ name: `${SHELL_PREFIX}${tab.term}`, kind: "shell", id: String(tab.term), box: stageBox, isStage: true });
      return regions;
    case "stage":
    case "focus": {
      const focus = getStageFocus({ tab, team });
      if (stageBox) {
        regions.push(tab.diff
          ? { name: DIFF_REGION, kind: "diff", id: String(tab.diff?.path ?? ""), box: stageBox, isStage: true }
          : { name: focus, kind: "member", id: focus, box: stageBox, isStage: true });
      }
      const block = boxes[NODE.tiles];
      if (!hasTiles || !block || !orientation) return regions;
      const members = getTileMembers({ members: /** @type {any[]} */ (team.map((m) => ({ ...m, lead: m.lead ?? null }))), root: tab.root, focus: tab.diff ? "" : focus });
      const tiles = getTileBoxes({ block, count: members.length, orientation, isLinked });
      members.forEach((m, i) => regions.push({ name: m.id, kind: "member", id: m.id, box: tiles[i], isStage: false }));
      return regions;
    }
    case "grid":
      if (tab.diff && stageBox) regions.push({ name: DIFF_REGION, kind: "diff", id: String(tab.diff?.path ?? ""), box: stageBox, isStage: true });
      for (const m of team) {
        const box = boxes[`${GRID_PREFIX}${m.id}`];
        if (box) regions.push({ name: m.id, kind: "member", id: m.id, box, isStage: false });
      }
      return regions;
    default:
      throw new Error(`unknown canvas shape: ${shape}`);
  }
};

// The regions as they are now while a morph still flies: a region a ghost is moving sits where
// that ghost is, so a morph that cuts in starts from there (the comp skips the running transition).
/** @param {{ regions: Region[], flight: Flight | null, now: number }} params @returns {Region[]} */
export const withFlight = ({ regions, flight, now }) => {
  if (!flight) return regions;
  const elapsed = now - flight.at;
  if (elapsed >= flight.duration) return regions;
  const flying = new Map(flight.ghosts.filter((g) => g.ghost === "move").map((g) => [g.name, g]));
  return regions.map((r) => {
    const g = flying.get(r.name);
    return g ? { ...r, box: getFlightBox({ from: g.from, to: g.to, elapsed: Math.max(0, elapsed), duration: flight.duration }) } : r;
  });
};

// The ghosts from one state to the next, in drawing order: regions that appear (they fade out over
// their new box, so the new content fades in), regions that went (their old box fades out on top,
// a crossfade with what appears there), then regions that moved, the one landing on the stage
// last (on top). Regions in the same place draw nothing.
/** @param {{ before: Region[], after: Region[] }} params @returns {Ghost[]} */
export const getMorphPlan = ({ before, after }) => {
  const old = new Map(before.map((r) => [r.name, r]));
  const next = new Set(after.map((r) => r.name));
  /** @type {Ghost[]} */
  const enters = [];
  /** @type {Ghost[]} */
  const moves = [];
  for (const r of after) {
    const was = old.get(r.name);
    if (!was) enters.push({ ...r, ghost: "enter", from: r.box, to: r.box });
    else if (!isSameBox(was.box, r.box)) moves.push({ ...r, ghost: "move", from: was.box, to: r.box });
  }
  const exits = before.filter((r) => !next.has(r.name)).map((r) => /** @type {Ghost} */ ({ ...r, ghost: "exit", from: r.box, to: r.box }));
  moves.sort((a, b) => Number(a.isStage) - Number(b.isStage));
  return [...enters, ...exits, ...moves];
};

// Render checks slow the morph down to catch the ghost mid-flight (the morph-slow scene): the
// factor holds for a minute, so it never leaks into later use.
export const MORPH_SLOW_MS = 60_000;
export const MORPH_SLOW_MAX = 40;
/** @param {{ slow: unknown, now: number }} params @returns {number} */
export const getMorphSlowFactor = ({ slow, now }) => {
  const s = /** @type {any} */ (slow);
  if (!s || typeof s !== "object" || !Number.isFinite(Number(s.factor)) || !Number.isFinite(Number(s.at))) return 1;
  if (now - Number(s.at) > MORPH_SLOW_MS) return 1;
  return Math.min(MORPH_SLOW_MAX, Math.max(1, Number(s.factor)));
};
