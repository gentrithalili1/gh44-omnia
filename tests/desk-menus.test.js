import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getRowMenu, getTermMenu, getGroupMenu, getGroupMembers, getCloseSet, getCloseOrder, getMenuSize, getMenuSpot, getFirstIndex, stepMenu,
  getRenameOutcome, getPaneTitle, parseMenuKey, readMenuDemo, withDemoMenu, withDemoClosed, addDemoClose, dropDemoClose, MENU_COPY, ROW_TOASTS, MENU_SIZE,
} from "../gh44-omnia/mods/gh44-desk/model/menus.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, getDemoSidebar } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const NOW = 1_800_000_000_000;
const world = getDeskWorld(getDemoInput({ now: NOW }));
const members = world.members;
/** @param {string} id */
const member = (id) => /** @type {any} */ (members.find((m) => m.id === id));
/** @param {any[]} items */
const keys = (items) => items.map((e) => (e.kind === "item" ? e.key : e.kind === "rule" ? "-" : `#${e.label}`));
/** @param {any[]} items @param {string} key */
const itemOf = (items, key) => items.find((e) => e.kind === "item" && e.key === key);

test("a lead's row menu: the comp's items in order, with New child and Close the team", () => {
  const items = getRowMenu({ member: member("t41"), members, side: "sections" });
  assert.deepEqual(keys(items), ["open", "rename", "newChild", "-", "pin", "copySession", "-", "stop", "close"]);
  assert.equal(itemOf(items, "newChild").label, "New child of Omnia redesign…");
  assert.equal(itemOf(items, "close").label, "Close the team");
  assert.equal(itemOf(items, "close").isDanger, true);
  assert.equal(itemOf(items, "rename").kbd, "F2");
  assert.equal(itemOf(items, "stop").kbd, "ctrl+c");
  assert.equal(itemOf(items, "open").icon, "terminal");
  assert.deepEqual(itemOf(items, "close").action, { kind: "close", ids: ["t41"] });
});

test("a child's row menu has no New child, closes alone, and Stop is off when done or idle", () => {
  const child = getRowMenu({ member: member("t42"), members, side: "sections" });
  assert.deepEqual(keys(child), ["open", "rename", "-", "pin", "copySession", "-", "stop", "close"]);
  assert.equal(itemOf(child, "close").label, MENU_COPY.close);
  assert.equal(itemOf(child, "stop").isDisabled, true, "done");
  assert.equal(itemOf(getRowMenu({ member: member("t46"), members, side: "sections" }), "stop").isDisabled, true, "idle");
  assert.equal(itemOf(getRowMenu({ member: member("t44"), members, side: "sections" }), "stop").isDisabled, false, "working");
  assert.equal(itemOf(getRowMenu({ member: member("t43"), members, side: "sections" }), "stop").isDisabled, false, "needs you");
});

test("a lone agent closes as Close; a lead by role with no agents yet still offers New child", () => {
  assert.equal(itemOf(getRowMenu({ member: member("t46"), members, side: "sections" }), "close").label, "Close");
  const lone = { ...member("t46"), isLeadRole: true };
  const items = getRowMenu({ member: lone, members, side: "sections" });
  assert.ok(itemOf(items, "newChild"));
  assert.equal(itemOf(items, "close").label, "Close");
});

test("Pin reads Unpin on a pinned agent; Copy session id is off without revive.session", () => {
  const pinned = getRowMenu({ member: { ...member("t46"), isPinned: true }, members, side: "sections" });
  assert.equal(itemOf(pinned, "pin").label, "Unpin");
  assert.deepEqual(itemOf(pinned, "pin").action, { kind: "pin", ids: ["t46"], isOn: false });
  const noSession = getRowMenu({ member: { ...member("t46"), labels: {} }, members, side: "sections" });
  assert.equal(itemOf(noSession, "copySession").isDisabled, true);
  assert.equal(itemOf(getRowMenu({ member: member("t46"), members, side: "sections" }), "copySession").isDisabled, false);
});

test("Merged hides view items: quick views show only in Sections", () => {
  const sections = getRowMenu({ member: member("t41"), members, side: "sections", canQuickView: true });
  assert.ok(itemOf(sections, "quickTeam"));
  assert.equal(itemOf(sections, "quickTeam").label, "Quick view of this team");
  const merged = getRowMenu({ member: member("t41"), members, side: "merged", canQuickView: true });
  assert.equal(itemOf(merged, "quickTeam"), undefined);
  const spaceSections = getGroupMenu({ menuKey: "space:omnia", members, unseen: new Set(), side: "sections", spaceName: "gh44-omnia", canQuickView: true });
  assert.ok(itemOf(spaceSections, "quickSpace"));
  const spaceMerged = getGroupMenu({ menuKey: "space:omnia", members, unseen: new Set(), side: "merged", spaceName: "gh44-omnia", canQuickView: true });
  assert.equal(itemOf(spaceMerged, "quickSpace"), undefined);
  // Until quick views land (2.10) neither layout offers them.
  assert.equal(itemOf(getRowMenu({ member: member("t41"), members, side: "sections" }), "quickTeam"), undefined);
});

test("the terminal menu: Open, Open localhost:port or No port, Restart, Stop", () => {
  const withPort = getTermMenu({ terminal: { id: "tm1", name: "pnpm dev" }, ports: [5173] });
  assert.deepEqual(keys(withPort), ["open", "openPort", "-", "restart", "stop"]);
  assert.equal(itemOf(withPort, "openPort").label, "Open localhost:5173");
  assert.deepEqual(itemOf(withPort, "openPort").action, { kind: "openUrl", url: "http://localhost:5173/" });
  assert.equal(itemOf(withPort, "stop").isDanger, true);
  const noPort = getTermMenu({ terminal: { id: "tm2", name: "watch" }, ports: [] });
  assert.equal(itemOf(noPort, "openPort").label, "No port");
  assert.equal(itemOf(noPort, "openPort").isDisabled, true);
  assert.equal(itemOf(getTermMenu({ terminal: { id: "tm2", name: "w" }, ports: [], canOpen: false }), "open").isDisabled, true);
});

test("group members: a space's agents, a status group's, and Done, not seen from the unseen set", () => {
  assert.deepEqual(getGroupMembers({ menuKey: "space:theme", members, unseen: null }).map((m) => m.id), ["t51", "t52", "t53"]);
  assert.deepEqual(getGroupMembers({ menuKey: "status:done", members, unseen: null }).map((m) => m.id), ["t42", "t62"]);
  assert.deepEqual(getGroupMembers({ menuKey: "status:unseen", members, unseen: new Set(["t42", "t62"]) }).map((m) => m.id), ["t42", "t62"]);
  assert.deepEqual(getGroupMembers({ menuKey: "nope:x", members, unseen: null }), []);
});

test("the group menu: Close done (n) and Mark all seen, off when nothing applies; a space adds New work in it", () => {
  const omnia = getGroupMenu({ menuKey: "space:omnia", members, unseen: new Set(["t42"]), side: "sections", spaceName: "gh44-omnia" });
  assert.deepEqual(keys(omnia), ["closeDone", "markSeen", "-", "newWork"]);
  assert.equal(itemOf(omnia, "closeDone").label, "Close done (1)");
  assert.deepEqual(itemOf(omnia, "closeDone").action, { kind: "close", ids: ["t42"] });
  assert.equal(itemOf(omnia, "markSeen").isDisabled, false);
  assert.equal(itemOf(omnia, "newWork").label, "New work in gh44-omnia…");
  assert.deepEqual(itemOf(omnia, "newWork").action, { kind: "newWork", space: "omnia" });
  const theme = getGroupMenu({ menuKey: "space:theme", members, unseen: new Set(), side: "sections", spaceName: "gh44-theme" });
  assert.equal(itemOf(theme, "closeDone").label, "Close done (0)");
  assert.equal(itemOf(theme, "closeDone").isDisabled, true);
  assert.equal(itemOf(theme, "markSeen").isDisabled, true);
  const status = getGroupMenu({ menuKey: "status:working", members, unseen: new Set(), side: "sections" });
  assert.deepEqual(keys(status), ["closeDone", "markSeen"]);
});

test("a close takes a lead's whole team and lists it once; children end before their lead", () => {
  assert.deepEqual(getCloseSet({ members, ids: ["t41"] }), { gone: ["t41", "t42", "t43", "t44", "t45"], tops: ["t41"] });
  assert.deepEqual(getCloseSet({ members, ids: ["t42", "t62"] }), { gone: ["t42", "t62"], tops: ["t42", "t62"] });
  // A child picked with its lead counts under the lead.
  assert.deepEqual(getCloseSet({ members, ids: ["t42", "t41"] }).tops, ["t41"]);
  assert.deepEqual(getCloseSet({ members, ids: ["gone"] }), { gone: [], tops: [] });
  assert.deepEqual(getCloseOrder({ members, gone: ["t41", "t42", "t43"] }), ["t42", "t43", "t41"]);
});

test("menu sizes follow desk.css: rows 28, rules 9, padding and border, width 228 to 320", () => {
  const items = getRowMenu({ member: member("t41"), members, side: "sections" });
  const size = getMenuSize({ items });
  const frame = 2 * (MENU_SIZE.pad + MENU_SIZE.border);
  assert.equal(size.height, 7 * 28 + 2 * 9 + frame);
  assert.ok(size.width >= 228 && size.width <= 320, String(size.width));
  const long = getMenuSize({ items: [{ kind: "item", key: "x", label: "x".repeat(200), icon: "x", action: { kind: "open" } }] });
  assert.equal(long.width, 320);
  assert.equal(getMenuSize({ items: [{ kind: "head", key: "h", label: "Hi" }] }).height, 25 + frame);
});

test("a menu opens under its ⋯, left edges lined up and 4px down, or at the pointer", () => {
  assert.deepEqual(getMenuSpot({ box: { left: 240.4, top: 100, width: 24, height: 24 }, pointer: null }), { x: 240, y: 128 });
  assert.deepEqual(getMenuSpot({ box: null, pointer: { x: 50.6, y: 70.2 } }), { x: 51, y: 70 });
  assert.equal(getMenuSpot({ box: null, pointer: null }), null);
});

test("keyboard: ↑↓ wrap over enabled items, Home and End jump, a checked item has the keyboard first", () => {
  const items = getRowMenu({ member: member("t42"), members, side: "sections" });
  // open, rename, -, pin, copySession, -, stop (off: done), close
  assert.equal(getFirstIndex({ items }), 0);
  assert.equal(stepMenu({ items, index: 1, step: "down" }), 3, "skips the rule");
  assert.equal(stepMenu({ items, index: 4, step: "down" }), 7, "skips the rule and the disabled Stop");
  assert.equal(stepMenu({ items, index: 7, step: "down" }), 0, "wraps");
  assert.equal(stepMenu({ items, index: 0, step: "up" }), 7, "wraps up");
  assert.equal(stepMenu({ items, index: 3, step: "home" }), 0);
  assert.equal(stepMenu({ items, index: 3, step: "end" }), 7);
  const radio = [{ kind: "item", key: "a", label: "A", icon: "x", isChecked: false, action: { kind: "a" } }, { kind: "item", key: "b", label: "B", icon: "x", isChecked: true, action: { kind: "b" } }];
  assert.equal(getFirstIndex({ items: /** @type {any} */ (radio) }), 1);
  assert.equal(stepMenu({ items: [{ kind: "rule", key: "r" }], index: 0, step: "down" }), -1);
});

test("a rename keeps a new name on ↵ or blur, and nothing on esc, an empty field or the same name", () => {
  assert.deepEqual(getRenameOutcome({ prev: "audit", text: "  audit-2 ", isKeep: true }), { status: "renamed", name: "audit-2" });
  assert.deepEqual(getRenameOutcome({ prev: "audit", text: "audit-2", isKeep: false }), { status: "unchanged" });
  assert.deepEqual(getRenameOutcome({ prev: "audit", text: "   ", isKeep: true }), { status: "unchanged" });
  assert.deepEqual(getRenameOutcome({ prev: "audit", text: "audit", isKeep: true }), { status: "unchanged" });
  assert.equal(getPaneTitle({ n: 2, name: "clean-view" }), "2 · clean-view");
  assert.equal(getPaneTitle({ n: null, name: "Omnia redesign" }), "Omnia redesign");
});

test("toasts are the comp's words", () => {
  assert.equal(ROW_TOASTS.renamed("audit-2"), "Renamed to audit-2 (Herdr pane title, kept on resume).");
  assert.equal(ROW_TOASTS.closed({ name: "audit", count: 1 }), "Closed audit. Reopen from Recently closed.");
  assert.equal(ROW_TOASTS.closed({ name: "Omnia redesign", count: 5 }), "Closed 5 agents. Reopen from Recently closed.");
  assert.equal(ROW_TOASTS.pinned({ isOn: true, name: "audit", count: 1 }), "Pinned audit.");
  assert.equal(ROW_TOASTS.pinned({ isOn: false, name: "audit", count: 2 }), "Unpinned 2 agents.");
  assert.equal(ROW_TOASTS.stopped("1 · audit"), "Sent ctrl+c to 1 · audit. It keeps its session.");
  assert.equal(ROW_TOASTS.copied("1 · audit"), "Copied the session id of 1 · audit (revive.session).");
  assert.equal(ROW_TOASTS.restarted("pnpm dev"), "Restarted pnpm dev (ctrl+c, then the same command).");
  assert.equal(ROW_TOASTS.termStopped("pnpm dev"), "Sent ctrl+c to pnpm dev.");
});

test("menu keys split at the first colon", () => {
  assert.deepEqual(parseMenuKey("agent:t41"), { kind: "agent", value: "t41" });
  assert.deepEqual(parseMenuKey("term:mac/t7"), { kind: "term", value: "mac/t7" });
  assert.deepEqual(parseMenuKey("status"), { kind: "status", value: "" });
});

test("demo mode: renames, pins, stops and closes show in the demo world, and closes in Recently closed", () => {
  const input = getDemoInput({ now: NOW });
  let menu = readMenuDemo(null);
  assert.deepEqual(menu, { names: {}, pinned: {}, stopped: [], closed: [] });
  menu = { ...menu, names: { t42: "audit-2" }, pinned: { t46: true }, stopped: ["t44"] };
  menu = addDemoClose({ menu, close: { id: "t51", name: "State tokens", space: "theme", at: 5, ids: ["t51", "t52", "t53"] } });
  const shown = getDeskWorld(withDemoMenu({ input, menu }));
  const byId = new Map(shown.members.map((m) => [m.id, m]));
  assert.equal(byId.get("t42")?.label, "1 · audit-2");
  assert.equal(byId.get("t46")?.isPinned, true);
  assert.equal(byId.get("t44")?.state, "idle");
  assert.equal(byId.get("t44")?.msg, "Stopped by you");
  for (const id of ["t51", "t52", "t53"]) assert.equal(byId.has(id), false, id);
  const rows = withDemoClosed({ menu, rows: getDemoSidebar().closed });
  assert.deepEqual(rows[0], { id: "t51", name: "State tokens", space: "theme", ago: "now" });
  assert.equal(rows.length, getDemoSidebar().closed.length + 1);
  const back = dropDemoClose({ menu, id: "t51" });
  assert.equal(getDeskWorld(withDemoMenu({ input, menu: back })).members.some((m) => m.id === "t52"), true);
  // An unchanged menu state leaves the world as it was.
  assert.deepEqual(withDemoMenu({ input, menu: {} }).terminals, input.terminals);
});
