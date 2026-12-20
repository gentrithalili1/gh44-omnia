import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getEnterStep, getClaimedPane, getCleanEntry, getCleanPaneOf, getCleanPaneProps, getLeaveFollowUp, getInPlaceReturns, withCleanPane, withLeaving,
  CLEAN_PENDING_MS,
} from "../gh44-omnia/mods/gh44-desk/model/cleanPane.js";
import { getCleanPaneMember, getPaneAddress, getPaneMember, getMemberPane } from "../gh44-omnia/mods/gh44-desk/model/paneHead.js";

const NOW = 1_000_000_000;
const term = (pane, terminal, tab = "tb1", extra = {}) => ({ pane, terminal, tab, mod: null, zoomed: false, ...extra });
const desk = (pane, tab = "tb1", extra = {}) => ({ pane, terminal: null, tab, mod: "gh44-desk", zoomed: false, ...extra });
// A team tab: the lead t1 on top, t2 and t3 below; a lone agent t9 in its own tab.
const team = [term("p1", "t1"), term("p2", "t2"), term("p3", "t3"), term("p9", "t9", "tb9")];

test("clean pane props: the clean part, shown, and the member's own pane", () => {
  assert.deepEqual(getCleanPaneProps({ member: "t2", pane: "p2" }), { part: "clean", member: "t2", slot: true, from: "p2" });
});

test("round 8: Clean switches every pane in place, a sub agent's, a lead's and a lone one", () => {
  assert.deepEqual(getEnterStep({ cleanPanes: {}, panes: team, member: "t2", pane: "p2" }), { kind: "split", pane: "p2", wasZoomed: false, isInPlace: true });
  assert.deepEqual(getEnterStep({ cleanPanes: {}, panes: team, member: "t1", pane: "p1" }), { kind: "split", pane: "p1", wasZoomed: false, isInPlace: true });
  assert.deepEqual(getEnterStep({ cleanPanes: {}, panes: team, member: "t9", pane: "p9" }), { kind: "split", pane: "p9", wasZoomed: false, isInPlace: true });
});

test("round 8: Clean on a full-screen pane remembers the zoom for its clean pane (the split ends it)", () => {
  const panes = team.map((p) => (p.pane === "p1" ? { ...p, zoomed: true } : p));
  assert.deepEqual(getEnterStep({ cleanPanes: {}, panes, member: "t1", pane: "p1" }), { kind: "split", pane: "p1", wasZoomed: true, isInPlace: true });
});

test("Clean again shows the member's open clean pane instead of a second split", () => {
  const panes = [...team, desk("c2")];
  const cleanPanes = { c2: { member: "t2", pane: "p2", wasZoomed: false } };
  assert.deepEqual(getEnterStep({ cleanPanes, panes, member: "t2", pane: "p2" }), { kind: "show", pane: "c2", isZoomNeeded: true });
  const zoomed = panes.map((p) => (p.pane === "c2" ? { ...p, zoomed: true } : p));
  assert.deepEqual(getEnterStep({ cleanPanes, panes: zoomed, member: "t2", pane: "p2" }), { kind: "show", pane: "c2", isZoomNeeded: false });
});

test("Clean on a pane that is gone does nothing", () => {
  assert.equal(getEnterStep({ cleanPanes: {}, panes: team, member: "t2", pane: "gone" }), null);
});

test("a closed clean pane no longer counts: entry and lookup read only live panes", () => {
  const cleanPanes = { c2: { member: "t2", pane: "p2", wasZoomed: false } };
  assert.equal(getCleanEntry({ cleanPanes, panes: team, pane: "c2" }), null);
  assert.equal(getCleanPaneOf({ cleanPanes, panes: team, member: "t2" }), null);
  assert.deepEqual(getCleanEntry({ cleanPanes, panes: [...team, desk("c2")], pane: "c2" }), cleanPanes.c2);
  assert.equal(getCleanPaneOf({ cleanPanes, panes: [...team, desk("c2")], member: "t2" }), "c2");
  assert.equal(getCleanEntry({ cleanPanes: null, panes: team, pane: "p1" }), null);
});

test("the split's pane is the new gh44-desk pane in the member's tab, not a slot or another tab's", () => {
  const pending = { member: "t2", pane: "p2", before: team.map((p) => p.pane), wasZoomed: false, at: NOW };
  const panes = [...team, desk("omnia-slot:t4"), desk("c9", "tb9"), desk("c2")];
  assert.equal(getClaimedPane({ cleanPanes: {}, pending, panes, member: "t2", pane: "p2", now: NOW + 50 }), "c2");
});

test("before the split lands, nothing is claimed", () => {
  const pending = { member: "t2", pane: "p2", before: team.map((p) => p.pane), wasZoomed: false, at: NOW };
  assert.equal(getClaimedPane({ cleanPanes: {}, pending, panes: team, member: "t2", pane: "p2", now: NOW }), null);
});

test("a gh44-desk pane that was there before the split is not the new one", () => {
  const before = [...team, desk("old")];
  const pending = { member: "t2", pane: "p2", before: before.map((p) => p.pane), wasZoomed: false, at: NOW };
  assert.equal(getClaimedPane({ cleanPanes: {}, pending, panes: before, member: "t2", pane: "p2", now: NOW }), null);
  assert.equal(getClaimedPane({ cleanPanes: {}, pending, panes: [...before, desk("c2")], member: "t2", pane: "p2", now: NOW }), "c2");
});

test("without a fresh pending split, the tab's only unclaimed gh44-desk pane is claimed; two are not", () => {
  const stale = { member: "t2", pane: "p2", before: [], wasZoomed: false, at: NOW - CLEAN_PENDING_MS - 1 };
  const one = [...team, desk("c2"), desk("c3")];
  const cleanPanes = { c3: { member: "t3", pane: "p3", wasZoomed: false } };
  assert.equal(getClaimedPane({ cleanPanes, pending: stale, panes: one, member: "t2", pane: "p2", now: NOW }), "c2");
  assert.equal(getClaimedPane({ cleanPanes: {}, pending: null, panes: one, member: "t2", pane: "p2", now: NOW }), null);
  assert.equal(getClaimedPane({ cleanPanes: {}, pending: null, panes: one, member: "t2", pane: "gone", now: NOW }), null);
});

test("the map keeps one clean pane per member and drops closed ones", () => {
  const cleanPanes = { c2: { member: "t2", pane: "p2", wasZoomed: false }, gone: { member: "t3", pane: "p3", wasZoomed: false } };
  const panes = [...team, desk("c2"), desk("n2")];
  assert.deepEqual(withCleanPane({ cleanPanes, panes }), { c2: cleanPanes.c2 });
  assert.deepEqual(withCleanPane({ cleanPanes, panes, pane: "n2", entry: { member: "t2", pane: "p2", wasZoomed: true } }), { n2: { member: "t2", pane: "p2", wasZoomed: true } });
  assert.deepEqual(withCleanPane({ cleanPanes: null, panes }), {});
});

test("Terminal on a clean pane from before round 8 focuses the member's pane and puts back its zoom", () => {
  const entry = { member: "t2", pane: "p2", wasZoomed: false };
  const zoomed = team.map((p) => (p.pane === "p2" ? { ...p, zoomed: true } : p));
  assert.deepEqual(getLeaveFollowUp({ entry, panes: team }), { focus: "p2", rezoom: null });
  assert.deepEqual(getLeaveFollowUp({ entry: { ...entry, wasZoomed: true }, panes: team }), { focus: "p2", rezoom: "p2" });
  assert.deepEqual(getLeaveFollowUp({ entry: { ...entry, wasZoomed: true }, panes: zoomed }), { focus: "p2", rezoom: null });
  assert.equal(getLeaveFollowUp({ entry: { ...entry, pane: "gone" }, panes: team }), null);
});

test("the head reads a clean pane as its member's, and a member shows in its clean pane first", () => {
  const cleanPanes = { c2: { member: "t2", pane: "p2", wasZoomed: false } };
  const members = [{ id: "t1", pane: "p1" }, { id: "t2", pane: "p2" }];
  const cleanPane = { pane: "c2", terminal: null, tab: "tb1", mod: "gh44-desk" };
  assert.equal(getCleanPaneMember({ pane: cleanPane, cleanPanes }), "t2");
  assert.equal(getCleanPaneMember({ pane: { ...cleanPane, terminal: "t9" }, cleanPanes }), null);
  assert.equal(getCleanPaneMember({ pane: cleanPane, cleanPanes: null }), null);
  assert.equal(getPaneAddress(cleanPane, cleanPanes), "t2");
  assert.equal(getPaneMember({ members, pane: cleanPane, cleanPanes })?.id, "t2");
  assert.equal(getPaneMember({ members, pane: cleanPane }), null);
  // pane.focus on the member's own pane would take the zoom from its clean pane (spiked).
  const panes = [...team, desk("c2")];
  assert.equal(getMemberPane({ panes, member: members[1], cleanPanes }), "c2");
  assert.equal(getMemberPane({ panes: team, member: members[1], cleanPanes }), "p2");
  assert.equal(getMemberPane({ panes, member: members[0], cleanPanes }), "p1");
});

test("round 7: an in-place clean pane says so in its props, and Clean again focuses it, never zooms it", () => {
  assert.deepEqual(getCleanPaneProps({ member: "t2", pane: "p2", isInPlace: true }), { part: "clean", member: "t2", slot: true, from: "p2", isInPlace: true });
  // Its clean pane again: focused, never zoomed.
  const cleanPanes = { c2: { member: "t2", pane: "p2", wasZoomed: false, isInPlace: true } };
  const parked = [term("p1", "t1"), desk("c2"), term("p3", "t3")];
  assert.deepEqual(getEnterStep({ cleanPanes, panes: parked, member: "t2", pane: "p2" }), { kind: "show", pane: "c2", isZoomNeeded: false });
});

test("round 7: Terminal on an in-place clean pane waits for the terminal's pane, then closes the clean pane", () => {
  const entry = { member: "t2", pane: "p2", wasZoomed: false, isInPlace: true };
  assert.equal(withLeaving({ cleanPanes: { c9: { member: "t9", pane: "p9", wasZoomed: false } }, cleanPane: "c9" }), null);
  const leaving = withLeaving({ cleanPanes: { c2: entry }, cleanPane: "c2" });
  assert.equal(leaving?.c2.isLeaving, true);
  const parked = [term("p1", "t1"), desk("c2"), term("p3", "t3")];
  assert.deepEqual(getInPlaceReturns({ cleanPanes: leaving, panes: parked }), []);
  assert.deepEqual(getInPlaceReturns({ cleanPanes: { c2: entry }, panes: [...parked, term("p7", "t2")] }), [], "not leaving");
  assert.deepEqual(getInPlaceReturns({ cleanPanes: leaving, panes: [...parked, term("p7", "t2")] }), [{ cleanPane: "c2", pane: "p7", isZoomed: false }]);
  assert.deepEqual(getInPlaceReturns({ cleanPanes: leaving, panes: [...parked, term("p7", "t2", "tb2")] }), [], "another tab's pane");
});

test("round 8: Terminal on a full-screen clean pane gives the terminal's pane the full screen back", () => {
  const entry = { member: "t1", pane: "p1", wasZoomed: false, isInPlace: true };
  const leaving = withLeaving({ cleanPanes: { c1: entry }, cleanPane: "c1", isZoomed: true });
  assert.equal(leaving?.c1.isZoomedOnLeave, true);
  const back = [desk("c1"), term("p2", "t2"), term("p3", "t3"), term("p7", "t1")];
  assert.deepEqual(getInPlaceReturns({ cleanPanes: leaving, panes: back }), [{ cleanPane: "c1", pane: "p7", isZoomed: true }]);
});
