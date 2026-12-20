import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canPeek, isOnDesk, getPeekInfo, getPeekHeight, getPeekSpot, isPeekKept, PEEK_OPEN_MS, PEEK_HIDE_MS, PEEK_LINES, PEEK_BOX,
} from "../gh44-omnia/mods/gh44-desk/model/peek.js";
import { getTailLines, getSessionLines } from "../gh44-omnia/mods/gh44-desk/model/tiles.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { DEMO_SHARED } from "../gh44-omnia/mods/gh44-desk/model/demoData.js";

const evidence = (name) => readFileSync(new URL(`../docs/redesign/spikes/data/evidence/${name}`, import.meta.url), "utf8");

const NOW = 1_800_000_000_000;
const world = getDeskWorld({ ...getDemoInput({ now: NOW }), now: NOW });
const member = (id) => world.members.find((m) => m.id === id);

const FREE = { isPeekOn: true, isOnDesk: false, isDragging: false, isNaming: false, isRenaming: false, hasMenu: false, isCollapsed: false };

test("peek timing and size follow the comp", () => {
  assert.equal(PEEK_OPEN_MS, 450);
  assert.equal(PEEK_HIDE_MS, 180);
  assert.equal(PEEK_LINES, 6);
  assert.equal(PEEK_BOX.width, 380);
});

test("canPeek: only with the setting on, off the desk, and nothing else going on", () => {
  assert.equal(canPeek(FREE), true);
  for (const key of ["isOnDesk", "isDragging", "isNaming", "isRenaming", "hasMenu", "isCollapsed"]) {
    assert.equal(canPeek({ ...FREE, [key]: true }), false, key);
  }
  assert.equal(canPeek({ ...FREE, isPeekOn: false }), false);
});

test("isOnDesk: the active tab is the agent's team", () => {
  assert.equal(isOnDesk({ tab: { kind: "team", root: "t41" }, root: "t41" }), true);
  assert.equal(isOnDesk({ tab: { kind: "team", root: "t51" }, root: "t41" }), false);
  assert.equal(isOnDesk({ tab: { kind: "shell", root: null }, root: "t41" }), false);
  assert.equal(isOnDesk({ tab: null, root: "t41" }), false);
});

test("getPeekInfo: a child waiting on a permission", () => {
  const info = getPeekInfo({ member: member("t43"), world });
  assert.equal(info.place, "in Omnia redesign · gh44-omnia");
  assert.equal(info.waitTone, "needs");
  assert.match(info.wait, /^\d+[mhd]$/);
  assert.deepEqual(info.reason, { label: "Permission", tone: "needs" });
  assert.equal(info.note, "Bash · python3 readview.py");
});

test("getPeekInfo: a solo agent shows its space only, no tag, the plain wait color", () => {
  const info = getPeekInfo({ member: member("t46"), world });
  assert.equal(info.place, "gh44-omnia");
  assert.equal(info.waitTone, null);
  assert.equal(info.reason, null);
  assert.equal(info.note, "Turn ended");
});

test("getPeekInfo: a blocked child gets the blocked tone", () => {
  const info = getPeekInfo({ member: member("t53"), world });
  assert.equal(info.place, "in State tokens · gh44-theme");
  assert.equal(info.waitTone, "blocked");
  assert.equal(info.reason?.tone, "blocked");
});

test("getPeekInfo: no space and no lead give an empty place", () => {
  const info = getPeekInfo({ member: { ...member("t46"), space: null }, world });
  assert.equal(info.place, "");
});

test("getPeekHeight: head, note, lines and actions", () => {
  const six = getPeekHeight({ lineCount: 6 });
  // 2 border + 40 head + 8 + 18 note + 8 + 6 × 17.05 + 8 lines + 8 + 24 + 8 + 1 actions
  assert.equal(six, Math.ceil(2 + 40 + 26 + 16 + 6 * 11 * 1.55 + 41));
  assert.equal(getPeekHeight({ lineCount: 10 }), six);
  assert.ok(getPeekHeight({ lineCount: 2 }) < six);
  assert.ok(getPeekHeight({ lineCount: 0 }) < getPeekHeight({ lineCount: 1 }));
});

test("getPeekSpot: beside the sidebar, 10px above the row, inside the window", () => {
  assert.deepEqual(getPeekSpot({ rowTop: 200, sideRight: 272, viewportH: 900, height: 225, zoom: 1 }), { x: 280, y: 190 });
  // Near the top: at least 8px down.
  assert.deepEqual(getPeekSpot({ rowTop: 5, sideRight: 272, viewportH: 900, height: 225, zoom: 1 }), { x: 280, y: 8 });
  // Near the bottom: 36px clear of it.
  assert.deepEqual(getPeekSpot({ rowTop: 800, sideRight: 272, viewportH: 900, height: 225, zoom: 1 }), { x: 280, y: 900 - 225 - 36 });
  // Zoomed: layout lengths scale, window points do not.
  assert.deepEqual(getPeekSpot({ rowTop: 239, sideRight: 242, viewportH: 820, height: 225, zoom: 0.8889 }), { x: 249, y: 230 });
});

test("isPeekKept: the pointer on the peek or on an agent row keeps it", () => {
  assert.equal(isPeekKept({ peek: null }), false);
  assert.equal(isPeekKept({ peek: { isHot: false, rowId: null } }), false);
  assert.equal(isPeekKept({ peek: { isHot: true, rowId: null } }), true);
  assert.equal(isPeekKept({ peek: { isHot: false, rowId: "t46" } }), true);
});

test("peek lines: the last 6 of a live screen, above the permission dialog", () => {
  const lines = getTailLines({ text: evidence("c10-screen-permission.txt"), n: PEEK_LINES });
  assert.ok(lines.length > 0 && lines.length <= PEEK_LINES);
  assert.ok(lines.every((l) => !/^\s*─{4,}/.test(l.text)));
  assert.ok(lines.every((l) => !l.isWorking));
});

test("peek lines: the last 6 of a demo session, the ask line last", () => {
  const lines = getSessionLines({ entries: DEMO_SHARED.sessions?.t43 ?? null, n: PEEK_LINES });
  assert.ok(lines.length > 0 && lines.length <= PEEK_LINES);
  assert.match(lines[lines.length - 1].text, /waiting for you/);
});
