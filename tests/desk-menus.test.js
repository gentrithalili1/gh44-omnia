import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getRowMenu, getSelectionMenu, getTermMenu, getGroupMenu, getSpaceMenu, getSpaceFacts, getCheckoutMenu, getWorktreeMenu, parseWorktreeMenuValue, getMachineMenu, getClosedMenu, withoutHidden, getGroupMembers, getCloseSet, getCloseAsk, getSpaceCloseAsk, getCloseOrder, getMenuSize, getMenuSpot, getFirstIndex, stepMenu,
  getRenameOutcome, getPaneTitle, parseMenuKey, getPaneMenu, getPaneMenuKey, parsePaneMenuValue, getSplitLead, PANE_COMMANDS, readMenuDemo, withDemoMenu, withDemoClosed, addDemoClose, dropDemoClose, MENU_COPY, ROW_TOASTS, MENU_SIZE,
} from "../gh44-omnia/mods/gh44-desk/model/menus.js";
import { getWorktreeMenuKey } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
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

test("a lead's row menu: gh44-omnia's New agent… first, then the row's items, Close the team last", () => {
  const items = getRowMenu({ member: member("t41"), members, side: "sections" });
  assert.deepEqual(keys(items), ["newAgent", "-", "open", "rename", "-", "pin", "copySession", "-", "stop", "close"]);
  assert.equal(itemOf(items, "newAgent").label, "New agent…");
  assert.deepEqual(itemOf(items, "newAgent").action, { kind: "newChild", id: "t41" });
  assert.equal(itemOf(items, "rename").label, "Rename…");
  assert.equal(itemOf(items, "pin").label, "Pin to the top");
  assert.equal(itemOf(items, "close").label, "Close the team");
  assert.equal(itemOf(items, "close").isDanger, true);
  assert.equal(itemOf(items, "rename").kbd, "F2");
  assert.equal(itemOf(items, "stop").kbd, "ctrl+c");
  assert.equal(itemOf(items, "open").icon, "terminal");
  assert.deepEqual(itemOf(items, "close").action, { kind: "close", ids: ["t41"] });
});

test("a child's row menu has no New agent…, closes alone, and Stop is off when done or idle", () => {
  const child = getRowMenu({ member: member("t42"), members, side: "sections" });
  assert.deepEqual(keys(child), ["open", "rename", "-", "pin", "copySession", "-", "stop", "close"]);
  assert.equal(itemOf(child, "close").label, MENU_COPY.close);
  assert.equal(itemOf(child, "stop").isDisabled, true, "done");
  assert.equal(itemOf(getRowMenu({ member: member("t46"), members, side: "sections" }), "stop").isDisabled, true, "idle");
  assert.equal(itemOf(getRowMenu({ member: member("t44"), members, side: "sections" }), "stop").isDisabled, false, "working");
  assert.equal(itemOf(getRowMenu({ member: member("t43"), members, side: "sections" }), "stop").isDisabled, false, "needs you");
});

test("a lone agent closes as Close; a lead by role with no agents yet still offers New agent…", () => {
  assert.equal(itemOf(getRowMenu({ member: member("t46"), members, side: "sections" }), "close").label, "Close");
  const lone = { ...member("t46"), isLeadRole: true };
  const items = getRowMenu({ member: lone, members, side: "sections" });
  assert.ok(itemOf(items, "newAgent"));
  assert.equal(itemOf(items, "close").label, "Close");
  // A child with agents of its own leads them: New agent… under it, Close the team.
  const sub = getRowMenu({ member: member("t42"), members: [...members, { ...member("t46"), id: "t99", lead: "t42" }], side: "sections" });
  assert.deepEqual(itemOf(sub, "newAgent").action, { kind: "newChild", id: "t42" });
  assert.equal(itemOf(sub, "close").label, "Close the team");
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
  const spaceSections = getSpaceMenu({ space: "omnia", members, side: "sections", canQuickView: true });
  assert.ok(itemOf(spaceSections, "quickSpace"));
  const spaceMerged = getSpaceMenu({ space: "omnia", members, side: "merged", canQuickView: true });
  assert.equal(itemOf(spaceMerged, "quickSpace"), undefined);
  // Until quick views land (2.10) neither layout offers them.
  assert.equal(itemOf(getRowMenu({ member: member("t41"), members, side: "sections" }), "quickTeam"), undefined);
});

test("the terminal menu: Open, Rename… with a pane, one Open localhost per port, Restart, Stop, Close", () => {
  const withPort = getTermMenu({ terminal: { id: "tm1", name: "pnpm dev" }, ports: [5173, 6006], canRename: true });
  assert.deepEqual(keys(withPort), ["open", "rename", "openPort-5173", "openPort-6006", "-", "restart", "stop", "close"]);
  assert.equal(itemOf(withPort, "rename").label, "Rename…");
  assert.deepEqual(itemOf(withPort, "rename").action, { kind: "renameTerm", id: "tm1" });
  assert.equal(itemOf(withPort, "openPort-5173").label, "Open localhost:5173");
  assert.deepEqual(itemOf(withPort, "openPort-6006").action, { kind: "openUrl", url: "http://localhost:6006/" });
  assert.equal(itemOf(withPort, "stop").isDanger, false);
  assert.equal(itemOf(withPort, "close").isDanger, true);
  assert.deepEqual(itemOf(withPort, "close").action, { kind: "closeTerm", id: "tm1" });
  // No pane: nothing to rename; no ports: no port items, none disabled.
  assert.deepEqual(keys(getTermMenu({ terminal: { id: "tm2", name: "watch" }, ports: [] })), ["open", "-", "restart", "stop", "close"]);
  assert.equal(itemOf(getTermMenu({ terminal: { id: "tm2", name: "w" }, ports: [], canOpen: false }), "open").isDisabled, true);
});

test("a space's menu: gh44-omnia's items, the worktree ones by its git, then Desk's, Close space last", () => {
  const plain = getSpaceMenu({ space: "omnia", members, side: "sections" });
  assert.deepEqual(keys(plain), ["newAgent", "newTab", "-", "rename", "closeDone", "-", "closeSpace"]);
  assert.deepEqual(itemOf(plain, "newAgent").action, { kind: "newWork", space: "omnia" });
  assert.deepEqual(itemOf(plain, "newTab").action, { kind: "newTab", space: "omnia" });
  assert.deepEqual(itemOf(plain, "rename").action, { kind: "renameSpace", space: "omnia" });
  assert.equal(itemOf(plain, "closeDone").label, "Close done (1)");
  assert.deepEqual(itemOf(plain, "closeDone").action, { kind: "close", ids: ["t42"] });
  assert.equal(itemOf(plain, "closeSpace").label, "Close space");
  assert.equal(itemOf(plain, "closeSpace").isDanger, true);
  const repo = getSpaceMenu({ space: "omnia", members, side: "sections", facts: getSpaceFacts({ repo: "/r", isLinked: false }) });
  assert.deepEqual(keys(repo), ["newAgent", "newTab", "manageWorktrees", "-", "rename", "closeDone", "-", "closeSpace"]);
  assert.deepEqual(itemOf(repo, "manageWorktrees").action, { kind: "worktree", space: "omnia", step: "manage" });
  assert.equal(itemOf(repo, "openSpace"), undefined);
  assert.deepEqual(getSpaceFacts(null), { isRepo: false, isLinked: false });
});

test("a worktree row's menu and a linked worktree's: Worktrees and branches… too, and Remove worktree… when linked", () => {
  const linked = getSpaceMenu({ space: "omnia", members, side: "sections", facts: getSpaceFacts({ repo: "/r", isLinked: true }) });
  assert.deepEqual(keys(linked), ["newAgent", "newTab", "manageWorktrees", "-", "rename", "closeDone", "-", "removeWorktree", "closeSpace"]);
  assert.deepEqual(itemOf(linked, "removeWorktree").action, { kind: "worktree", space: "omnia", step: "remove" });
  // The repo's own checkout as a worktree row shares its space with the space row: the row decides.
  const row = getSpaceMenu({ space: "omnia", members, side: "sections", facts: getSpaceFacts({ repo: "/r", isLinked: false }), isWorktreeRow: true });
  assert.deepEqual(keys(row), ["newAgent", "newTab", "manageWorktrees", "-", "rename", "closeDone", "-", "closeSpace"]);
  assert.deepEqual(itemOf(row, "newAgent").action, { kind: "newWork", space: "omnia", checkout: "current" });
});

test("the menu of a worktree not open as a space: New agent…, New tab, Worktrees and branches…, Remove worktree…, all on its folder", () => {
  const key = getWorktreeMenuKey({ space: "omnia", folder: "/w/a:b", isMain: false });
  const { kind, value } = parseMenuKey(key);
  assert.equal(kind, "wtfolder");
  const at = { space: "omnia", folder: "/w/a:b" };
  assert.deepEqual(parseWorktreeMenuValue(value), { ...at, isMain: false });
  const menu = getWorktreeMenu(parseWorktreeMenuValue(value));
  assert.deepEqual(keys(menu), ["newAgent", "newTab", "manageWorktrees", "-", "removeWorktree"]);
  assert.deepEqual(itemOf(menu, "manageWorktrees").action, { kind: "worktree", ...at, step: "manage" });
  assert.deepEqual(itemOf(menu, "newAgent").action, { kind: "worktreeAgent", ...at });
  assert.deepEqual(itemOf(menu, "newTab").action, { kind: "worktreeTab", ...at });
  assert.deepEqual(itemOf(menu, "removeWorktree").action, { kind: "worktree", ...at, step: "remove" });
  assert.deepEqual(keys(getWorktreeMenu({ ...at, isMain: true })), ["newAgent", "newTab", "manageWorktrees"]);
});

test("a main checkout's stand-in menu: New agent… and New tab in the checkout, the worktree items on its first worktree's space", () => {
  const stand = getCheckoutMenu({ folder: "/c/gh44-omnia", kids: ["omnia"], members });
  assert.deepEqual(keys(stand), ["newAgent", "newTab", "manageWorktrees", "-", "rename", "closeDone"]);
  assert.deepEqual(itemOf(stand, "rename").action, { kind: "renameCheckout", space: "omnia", folder: "/c/gh44-omnia" });
  assert.deepEqual(itemOf(stand, "newAgent").action, { kind: "worktreeAgent", space: "omnia", folder: "/c/gh44-omnia", isMain: true });
  assert.deepEqual(itemOf(stand, "newTab").action, { kind: "worktreeTab", space: "omnia", folder: "/c/gh44-omnia" });
  assert.deepEqual(itemOf(stand, "manageWorktrees").action, { kind: "worktree", space: "omnia", step: "manage" });
  // No worktree space open: no worktree items, and no rule to lead the menu.
  assert.deepEqual(keys(getCheckoutMenu({ folder: "/c/gh44-omnia", kids: [], members })), ["closeDone"]);
});

test("a machine's menu: New space and New agent… there, Rename…, Collapse all with more than one machine", () => {
  const one = getMachineMenu({ machine: "local", machines: ["local"], fold: {} });
  assert.deepEqual(keys(one), ["newSpace", "newAgent", "-", "rename"]);
  assert.deepEqual(itemOf(one, "newSpace").action, { kind: "newSpace", machine: "local" });
  assert.deepEqual(itemOf(one, "newAgent").action, { kind: "newWorkOn", machine: "local" });
  assert.deepEqual(itemOf(one, "rename").action, { kind: "renameMachine", machine: "local" });
  const two = getMachineMenu({ machine: "mini", machines: ["local", "mini"], fold: { "mc:local": true } });
  assert.equal(itemOf(two, "foldAll").label, "Collapse all");
  assert.deepEqual(itemOf(two, "foldAll").action, { kind: "foldMachines", machines: ["local", "mini"], isFolded: true });
  const folded = getMachineMenu({ machine: "mini", machines: ["local", "mini"], fold: { "mc:local": true, "mc:mini": true } });
  assert.equal(itemOf(folded, "foldAll").label, "Expand all");
  assert.equal(itemOf(folded, "foldAll").action.isFolded, false);
});

test("a Recently closed row's menu: Reopen (a team: all n, only the lead), Copy session id, Remove from list", () => {
  const solo = getClosedMenu({ row: { id: "t11", name: "solo", space: "s2", ago: "2m", session: "abcdef123456", count: 1 } });
  assert.deepEqual(keys(solo), ["reopen", "-", "copySession", "remove"]);
  assert.equal(itemOf(solo, "reopen").label, "Reopen");
  assert.deepEqual(itemOf(solo, "reopen").action, { kind: "reopenClosed", id: "t11", name: "solo", scope: "all" });
  assert.equal(itemOf(solo, "copySession").kbd, "abcdef12");
  assert.deepEqual(itemOf(solo, "copySession").action, { kind: "copyClosedSession", session: "abcdef123456", name: "solo" });
  assert.deepEqual(itemOf(solo, "remove").action, { kind: "hideClosed", key: "abcdef123456" });
  const team = getClosedMenu({ row: { id: "t9", name: "lead", space: "s1", ago: "3h", session: "s-9", count: 3 } });
  assert.deepEqual(keys(team), ["reopen", "reopenLead", "-", "copySession", "remove"]);
  assert.equal(itemOf(team, "reopen").label, "Reopen all 3");
  assert.equal(itemOf(team, "reopenLead").label, "Reopen only the lead");
  assert.equal(itemOf(team, "reopenLead").action.scope, "one");
  // A demo row has no session: Copy is off and Remove hides it by id.
  const demo = getClosedMenu({ row: { id: "t39", name: "spike", space: "omnia", ago: "3h" } });
  assert.equal(itemOf(demo, "copySession").isDisabled, true);
  assert.deepEqual(itemOf(demo, "remove").action, { kind: "hideClosed", key: "t39" });
  const rows = [{ id: "t9", name: "a", space: null, ago: "1m", session: "s-9" }, { id: "t39", name: "b", space: null, ago: "3h" }];
  assert.deepEqual(withoutHidden({ rows, hidden: ["s-9"] }).map((r) => r.id), ["t39"]);
  assert.deepEqual(withoutHidden({ rows, hidden: ["t39"] }).map((r) => r.id), ["t9"]);
  assert.equal(withoutHidden({ rows, hidden: null }), rows);
});

test("group members: a space's agents, a status group's whole teams", () => {
  assert.deepEqual(getGroupMembers({ menuKey: "space:theme", members }).map((m) => m.id), ["t51", "t52", "t53"]);
  // audit is done, but clean-view needs you: Omnia redesign's whole team is in Needs you.
  assert.deepEqual(getGroupMembers({ menuKey: "status:needs", members }).map((m) => m.id), ["t41", "t42", "t43", "t44", "t45", "t61"]);
  assert.deepEqual(getGroupMembers({ menuKey: "status:done", members }).map((m) => m.id), ["t62"]);
  assert.deepEqual(getGroupMembers({ menuKey: "nope:x", members }), []);
});

test("the group menu: Close done (n), off when nothing applies", () => {
  const done = getGroupMenu({ menuKey: "status:needs", members });
  assert.deepEqual(keys(done), ["closeDone"]);
  assert.equal(itemOf(done, "closeDone").label, "Close done (1)");
  const theme = getSpaceMenu({ space: "theme", members, side: "sections" });
  assert.equal(itemOf(theme, "closeDone").label, "Close done (0)");
  assert.equal(itemOf(theme, "closeDone").isDisabled, true);
  const status = getGroupMenu({ menuKey: "status:working", members });
  assert.deepEqual(keys(status), ["closeDone"]);
});

test("a close takes a lead's whole team and lists it once; children end before their lead", () => {
  assert.deepEqual(getCloseSet({ members, ids: ["t41"] }), { gone: ["t41", "t42", "t43", "t44", "t45"], tops: ["t41"] });
  assert.deepEqual(getCloseSet({ members, ids: ["t42", "t62"] }), { gone: ["t42", "t62"], tops: ["t42", "t62"] });
  // A child picked with its lead counts under the lead.
  assert.deepEqual(getCloseSet({ members, ids: ["t42", "t41"] }).tops, ["t41"]);
  assert.deepEqual(getCloseSet({ members, ids: ["gone"] }), { gone: [], tops: [] });
});

test("round 8 item 6: a Close asks first, naming who stops with its state and the sub agents it also ends", () => {
  const word = (/** @type {string} */ id) => `${member(id).label} (${({ working: "Working", quiet: "Working", needs: "Needs you", blocked: "Blocked", done: "Done", idle: "Idle" })[member(id).state]})`;
  assert.deepEqual(getCloseAsk({ members, ids: ["t42"] }), { title: "Close this agent?", detail: `${word("t42")} will stop.` });
  assert.deepEqual(getCloseAsk({ members, ids: ["t41"] }), { title: "Close this agent?", detail: `${word("t41")} will stop. This also ends 4 sub agents.` });
  assert.deepEqual(getCloseAsk({ members, ids: ["t42", "t62"] }), { title: "Close 2 agents?", detail: `${word("t42")}, ${word("t62")} will stop.` });
  assert.deepEqual(getCloseAsk({ members, ids: ["t41", "t62"] }), { title: "Close 6 agents?", detail: `${word("t41")}, ${word("t62")} will stop. This also ends 4 sub agents.` });
  assert.equal(getCloseAsk({ members, ids: ["gone"] }), null);
  assert.deepEqual(getCloseOrder({ members, gone: ["t41", "t42", "t43"] }), ["t42", "t43", "t41"]);
});

test("a selection's menu has only Close; its confirm and toast count agents and terminals", () => {
  const menu = getSelectionMenu({ ids: ["t42", "t62", "tm1"], counts: { agents: 2, terminals: 1 } });
  assert.deepEqual(keys(menu), ["close"]);
  assert.equal(itemOf(menu, "close").label, "Close 2 agents and 1 terminal");
  assert.deepEqual(itemOf(menu, "close").action, { kind: "close", ids: ["t42", "t62", "tm1"] });
  assert.deepEqual(getSelectionMenu({ ids: [], counts: { agents: 0, terminals: 0 } }), []);
  const terminals = [{ name: "pnpm dev" }, { name: "tail" }];
  assert.deepEqual(getCloseAsk({ members, ids: ["tm1", "tm2"], terminals }), { title: "Close 2 terminals?", detail: "pnpm dev, tail will stop." });
  const mixed = getCloseAsk({ members, ids: ["t42", "tm1"], terminals: terminals.slice(0, 1) });
  assert.equal(mixed?.title, "Close 1 agent and 1 terminal?");
  assert.match(mixed?.detail ?? "", /, pnpm dev will stop\.$/);
  assert.equal(ROW_TOASTS.closedSelected({ agents: 1, terminals: 2 }), "Closed 1 agent and 2 terminals. Undo reopens only the agents.");
  assert.equal(ROW_TOASTS.closedSelected({ agents: 0, terminals: 2 }), "Closed 2 terminals.");
});

test("menu sizes follow desk.css: rows 28, rules 9, padding and border, width 228 to 320", () => {
  const items = getRowMenu({ member: member("t41"), members, side: "sections" });
  const size = getMenuSize({ items });
  const frame = 2 * (MENU_SIZE.pad + MENU_SIZE.border);
  assert.equal(size.height, 7 * 28 + 3 * 9 + frame);
  assert.ok(size.width >= 228 && size.width <= 320, String(size.width));
  const long = getMenuSize({ items: [{ kind: "item", key: "x", label: "x".repeat(200), icon: "x", action: { kind: "open" } }] });
  assert.equal(long.width, 320);
  assert.equal(getMenuSize({ items: [{ kind: "head", key: "h", label: "Hi" }] }).height, 25 + frame);
});

test("a menu opens under a box (the keyboard's row), left edges lined up and 4px down, or at the pointer", () => {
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
  assert.equal(ROW_TOASTS.closed({ name: "audit", count: 1 }), "Closed audit. Reopen from search, is:closed.");
  assert.equal(ROW_TOASTS.closed({ name: "Omnia redesign", count: 5 }), "Closed 5 agents. Reopen from search, is:closed.");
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
  const team = [{ id: "t51", name: "State tokens", lead: null }, { id: "t52", name: "1 · tokens", lead: "t51" }, { id: "t53", name: "1 · tokens-dark", lead: "t52" }];
  menu = addDemoClose({ menu, close: { id: "t51", name: "State tokens", space: "theme", at: 5, ids: ["t51", "t52", "t53"], team } });
  const shown = getDeskWorld(withDemoMenu({ input, menu }));
  const byId = new Map(shown.members.map((m) => [m.id, m]));
  assert.equal(byId.get("t42")?.label, "1 · audit-2");
  assert.equal(byId.get("t46")?.isPinned, true);
  assert.equal(byId.get("t44")?.state, "idle");
  assert.equal(byId.get("t44")?.msg, "Stopped by you");
  for (const id of ["t51", "t52", "t53"]) assert.equal(byId.has(id), false, id);
  const rows = withDemoClosed({ menu, rows: getDemoSidebar().closed });
  // Round 9: the closed lead, then its team nested under it.
  assert.deepEqual(rows.slice(0, 3), [
    { id: "t51", name: "State tokens", space: "theme", ago: "now", count: 3, top: "t51", nest: 0, isLead: true },
    { id: "t52", name: "1 · tokens", space: "theme", ago: "now", top: "t51", nest: 1, isLead: true },
    { id: "t53", name: "1 · tokens-dark", space: "theme", ago: "now", top: "t51", nest: 2, isLead: false },
  ]);
  assert.equal(rows.length, getDemoSidebar().closed.length + 3);
  // Remove from list on the close takes its team's rows with it.
  assert.deepEqual(withoutHidden({ rows, hidden: ["t51"] }).map((r) => r.id), getDemoSidebar().closed.map((r) => r.id));
  const back = dropDemoClose({ menu, id: "t51" });
  assert.equal(getDeskWorld(withDemoMenu({ input, menu: back })).members.some((m) => m.id === "t52"), true);
  // An unchanged menu state leaves the world as it was.
  assert.deepEqual(withDemoMenu({ input, menu: {} }).terminals, input.terminals);
});

test("a pane menu's Close pane closes that pane as a window (model/paneClose.js), an agent's or a plain one's", () => {
  const plain = getPaneMenu({ pane: "p1", terminal: "t9", isInTab: true, isToProgram: false, parent: null, lead: null });
  assert.deepEqual(itemOf(plain, "closePane").action, { kind: "closePane", pane: "p1" });
});

test("a pane menu outside a team: Herdr's items, Split right and Split down", () => {
  const items = getPaneMenu({ pane: "p1", terminal: "t9", isInTab: true, isToProgram: false, parent: null, lead: null });
  assert.deepEqual(keys(items), ["rename", "splitRight", "splitDown", "zoom", "rightClicks", "-", "closePane"]);
  assert.equal(itemOf(items, "splitRight").label, "Split right");
  assert.equal(itemOf(items, "splitDown").label, "Split down");
  assert.deepEqual(itemOf(items, "splitDown").action, { kind: "herdrPane", command: "pane.split", args: { direction: "down", pane: "p1" } });
  assert.deepEqual(itemOf(items, "rightClicks").action, { kind: "herdrPane", command: "terminal.right_click", args: { terminal: "t9", to: "program" } });
  for (const e of items) if (e.kind === "item" && e.action.kind === "herdrPane") assert.ok(PANE_COMMANDS.includes(String(e.action.command)), e.key);
});

test("a pane menu in a team tab: New sub agent… under the lead in place of the splits", () => {
  const items = getPaneMenu({ pane: "p1", terminal: "t42", isInTab: true, isToProgram: true, parent: { name: "lead" }, lead: "t41" });
  assert.deepEqual(keys(items), ["rename", "newSubAgent", "zoom", "rightClicks", "sendBack", "-", "closePane"]);
  assert.equal(itemOf(items, "newSubAgent").label, "New sub agent…");
  assert.deepEqual(itemOf(items, "newSubAgent").action, { kind: "newChild", id: "t41" });
  assert.equal(itemOf(items, "rightClicks").label, "Use Herdr right-click menu");
  assert.equal(itemOf(items, "sendBack").label, "Send back to lead");
});

test("a layout block's terminal has no pane to split, zoom or close", () => {
  assert.deepEqual(keys(getPaneMenu({ pane: "b1", terminal: "t9", isInTab: false, isToProgram: false, parent: null, lead: "t41" })), ["rightClicks"]);
});

test("the pane menu key carries the pane and its terminal", () => {
  const key = getPaneMenuKey({ pane: "p1", terminal: "t42" });
  const { kind, value } = parseMenuKey(key);
  assert.equal(kind, "pane");
  assert.deepEqual(parsePaneMenuValue(value), { pane: "p1", terminal: "t42" });
});

test("a split's lead: a lead's pane itself, a sub agent's its lead, a team tab's lead, else none", () => {
  const team = { kind: "team", root: "t41" };
  assert.equal(getSplitLead({ members, member: member("t41"), tab: team }), "t41");
  assert.equal(getSplitLead({ members, member: member("t42"), tab: team }), "t41");
  assert.equal(getSplitLead({ members, member: null, tab: team }), "t41", "a shell split in a team tab");
  assert.equal(getSplitLead({ members, member: member("t46"), tab: { kind: "team", root: "t46" } }), null, "a lone agent");
  assert.equal(getSplitLead({ members, member: null, tab: { kind: "shell", term: "t9" } }), null, "a terminal's tab");
  assert.equal(getSplitLead({ members, member: { ...member("t42"), lead: "gone" }, tab: null }), null, "a lead no longer there");
});

test("Close space asks with the space's name, the agents and terminals that stop, or that nothing runs in it", () => {
  const { space } = member("t41");
  const ask = getSpaceCloseAsk({ name: "gh44-omnia", space, members, terminals: [{ name: "pnpm dev" }] });
  assert.equal(ask.title, "Close gh44-omnia?");
  assert.match(ask.detail, /Omnia redesign \(.+\).*, pnpm dev will stop\. This also ends \d+ sub agents\./);
  assert.deepEqual(getSpaceCloseAsk({ name: "app", space: "none", members, terminals: [] }), { title: "Close app?", detail: "Nothing is running in it." });
});
