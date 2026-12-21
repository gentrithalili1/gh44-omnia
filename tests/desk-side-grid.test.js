// The sidebar's shared icon columns (model/sideGrid.js) in every view, and where its two head menus open.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getSidebarTree, getDeskTerminals, SIDE, SIDE_PX, SIDE_STACK, LENS } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { TREE_GRID } from "../gh44-omnia/mods/gh44-desk/model/treeGuides.js";
import { SIDE_COLUMNS, getHeadPad, getLabelGap, getEndPad } from "../gh44-omnia/mods/gh44-desk/model/sideGrid.js";
import { getTokens, SIZE } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getMenuSpot, getMenuPoint, readMenuSpot, isFilterMenu, isViewMenu } from "../gh44-omnia/mods/gh44-desk/model/menus.js";

const { size, space } = getTokens({ appearance: "dark" });
const WEEK = {
  id: "week", name: "This week", rest: "show",
  sections: [
    { id: "s-theme", name: "Theme", color: "rose", parentId: null, rules: [{ field: "space", op: "is", value: "theme" }] },
    { id: "s-sub", name: "Sub", color: "sky", parentId: "s-theme" },
  ],
};
const VIEWS = [LENS.spaces, LENS.status, LENS.lead, WEEK.id];

const rowsIn = (lens, { fold = {}, search = null } = {}) => {
  const input = getDemoInput({ now: 1_800_000_000_000 });
  const extras = getDemoSidebar();
  const world = getDeskWorld(input);
  world.members = world.members.map((m) => (m.id === "t43" ? { ...m, isPinned: true } : m));
  return getSidebarTree({
    side: SIDE.sections, world, terminals: getDeskTerminals(input), ports: extras.ports, closed: extras.closed, git: extras.git,
    fold, tab: null, unseen: null, lens, search, views: [WEEK],
  });
};
const HEADS = ["machine", "group", "stateGroup", "viewSection"];
// Where a section's rows start (parts/sidebar.js bodyPadLeft), and a row's own chevron and icon from there.
const bodyPad = SIDE_COLUMNS.fold - TREE_GRID.mark - size.iconSm / 2;
const foldMidOf = (r) => bodyPad + r.guide.inset + TREE_GRID.mark + size.iconSm / 2;
const markMidOf = (r) => bodyPad + r.guide.inset + (HEADS.includes(r.kind) ? TREE_GRID.headMark : r.guide.iconPad) + size.glyph / 2;

test("columns: every view's top rows put their chevron on 30 and their icon on 43", () => {
  for (const lens of VIEWS) {
    const tops = rowsIn(lens).filter((r) => r.kind !== "section" && r.guide.inset === 0);
    assert.ok(tops.length > 3, lens);
    for (const r of tops) {
      assert.equal(markMidOf(r), SIDE_COLUMNS.mark, `${lens} ${r.key}`);
      if (HEADS.includes(r.kind) || r.hasTwisty) assert.equal(foldMidOf(r), SIDE_COLUMNS.fold, `${lens} ${r.key}`);
    }
  }
});

test("columns: a search's results sit on the same icon column", () => {
  const found = rowsIn(LENS.spaces, { search: { query: "theme", tokens: [] } }).filter((r) => r.kind === "agent" || r.kind === "terminal");
  assert.ok(found.length > 1);
  for (const r of found) assert.equal(markMidOf(r), SIDE_COLUMNS.mark, r.key);
});

test("columns: teams under a group share one icon column; a lone agent's icon sits where a lead's chevron starts", () => {
  for (const lens of VIEWS) {
    const under = rowsIn(lens).filter((r) => r.kind === "agent" && !r.isChild && r.guide.elbow && r.guide.rails.length === 0);
    assert.ok(under.length > 0, lens);
    const iconMids = (/** @type {boolean} */ hasTwisty) => new Set(under.filter((r) => Boolean(r.hasTwisty) === hasTwisty).map((r) => markMidOf(r) - (hasTwisty ? TREE_GRID.chevronSlot : 0)));
    assert.equal(new Set([...iconMids(true), ...iconMids(false)]).size, 1, lens);
  }
});

test("columns: head icons of each size share 22, their labels 36, row ends 21 from the right", () => {
  const field = size.gutter + 1;
  for (const [icon, from] of [[size.iconLg, size.gutter], [size.icon, field], [size.iconSm, size.gutter]]) {
    const pad = getHeadPad({ size: icon, from });
    assert.ok(pad >= 0);
    assert.equal(from + pad + icon / 2, 22);
    assert.equal(from + pad + icon + getLabelGap({ size: icon }), 36);
  }
  // The funnel in its field, the view control's chevron, the collapse button: none leaves its box.
  for (const [box, from] of [[size.ctlHSm, field], [size.iconSm, size.gutter], [size.ctlH, 0]]) {
    const pad = getEndPad({ size: box, from });
    assert.ok(pad >= 0);
    assert.equal(from + pad + box / 2, 21);
  }
  // A closed row's restore button reaches past its row's padding, but not past the row.
  const rowEnd = space.s4 + space.s3;
  assert.ok(getEndPad({ size: size.ctlHSm, from: rowEnd }) >= -space.s3);
});

test("every view has the same Agents head and group heads: one view control, a mark on each, no second icon", () => {
  for (const lens of VIEWS) {
    const rows = rowsIn(lens);
    const controls = rows.filter((r) => r.kind === "section" && r.hasViewMenu);
    assert.deepEqual(controls.map((r) => r.key), ["sec-agents"]);
    assert.ok(controls[0].sub);
    for (const r of rows.filter((x) => x.kind === "stateGroup")) assert.equal(r.hasTile, true, r.key);
    for (const r of rows.filter((x) => x.kind === "stateGroup" || x.kind === "viewSection")) assert.equal("urgent" in r, false, r.key);
  }
});

test("Pinned wears its pin and its rows hang on its line", () => {
  const rows = rowsIn(LENS.spaces);
  const head = rows.find((r) => r.key === "grp-pinned");
  assert.equal(head.icon, "pin");
  const pinned = rows.filter((r) => r.key.startsWith("pin-"));
  assert.ok(pinned.length > 0);
  for (const r of pinned) assert.equal(r.guide.elbow.x, head.guide.stub.x);
  assert.equal(pinned.at(-1).guide.elbow.isLast, true);
});

test("a custom section's square shows its loudest state, open or folded; its rule stays in the tooltip", () => {
  const sectionOf = (fold) => rowsIn(WEEK.id, { fold }).find((r) => r.key === "sc-s-theme");
  const open = sectionOf({});
  assert.equal(open.mark, "blocked");
  assert.equal(open.isBare, false);
  assert.equal(sectionOf({ "sc:s-theme": true }).mark, "blocked");
  assert.match(open.tooltip, /^Theme fills itself: /);
  assert.equal("rules" in open, false);
});

test("the funnel's and the view control's menus end where their button ends, so they stay in the sidebar", () => {
  const box = { left: 210, top: 72.2, width: 24.4, height: 24 };
  const spot = getMenuSpot({ box, pointer: null, isEnd: true });
  assert.deepEqual(spot, { right: 234, y: 100 });
  assert.deepEqual(getMenuPoint({ spot, width: 203 }), { x: 31, y: 100 });
  // A wider second step keeps the same right edge, and never leaves the window.
  assert.deepEqual(getMenuPoint({ spot, width: 220 }), { x: 14, y: 100 });
  assert.deepEqual(getMenuPoint({ spot, width: 300 }), { x: 0, y: 100 });
  assert.deepEqual(getMenuPoint({ spot: { x: 5, y: 6 }, width: 300 }), { x: 5, y: 6 });
  // The spot rides in the overlay's props and a queued action to the next step.
  assert.deepEqual(readMenuSpot(JSON.parse(JSON.stringify(spot))), spot);
  assert.deepEqual(readMenuSpot({ x: 5, y: 6 }), { x: 5, y: 6 });
  for (const bad of [null, undefined, {}, { x: 5 }, { y: 6 }]) assert.equal(readMenuSpot(bad), null);
});

test("the funnel stays lit through both steps of its menu, the view control through its own", () => {
  for (const key of ["filter:pick", "filter:status"]) assert.deepEqual([isFilterMenu(key), isViewMenu(key)], [true, false]);
  assert.deepEqual([isFilterMenu("lens:"), isViewMenu("lens:")], [false, true]);
  for (const key of [null, "agent:t41", "section:week/s-theme"]) assert.deepEqual([isFilterMenu(key), isViewMenu(key)], [false, false]);
});

// macOS draws a window button as a 12px disc this far into the spot traffic_lights gives (measured
// in a scratch window: [16, 20] put the close button's center on 23, 28).
const LIGHT_MID = { x: 7, y: 8 };
// Three discs of 12px, 20px apart (same measure).
const LIGHTS = { count: 3, step: 20, radius: 6 };
const LAYOUT = JSON.parse(readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8"));

test("title row: the traffic lights sit on its middle, the close button on the head icons' column, in the sidebar and the rail", () => {
  const heightOf = (id, node = LAYOUT) => (node.id === id ? node.size.px : (node.children ?? []).map((n) => heightOf(id, n)).find(Boolean));
  const [x, y] = LAYOUT.traffic_lights;
  for (const id of ["sidehead", "railhead", "tabrow"]) assert.equal(y + LIGHT_MID.y, heightOf(id) / 2, id);
  assert.equal(x + LIGHT_MID.x, SIDE_COLUMNS.head);
});

test("the rail and the side stack's min are one width, and the three window buttons fit inside it", () => {
  const side = LAYOUT.children.find((n) => n.id === SIDE_STACK.id);
  assert.deepEqual([side.min, SIDE_PX.rail], [SIZE.railW, SIZE.railW]);
  assert.equal(side.size.px, SIDE_PX.sidebar);
  const end = LAYOUT.traffic_lights[0] + LIGHT_MID.x + (LIGHTS.count - 1) * LIGHTS.step + LIGHTS.radius;
  assert.ok(end < SIZE.railW, `the buttons end at ${end}, the rail at ${SIZE.railW}`);
});
