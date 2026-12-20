import { test } from "node:test";
import assert from "node:assert/strict";
import { getPaneModeStep, getSwitchedPane, withSlotAgents, getPaneModeWrite } from "../gh44-omnia/mods/gh44-desk/model/cleanPane.js";
import { getPaneAddress, getPaneMember, getMemberPane } from "../gh44-omnia/mods/gh44-desk/model/paneHead.js";
import { getDeskWorld, getMember } from "../gh44-omnia/mods/gh44-desk/model/world.js";

const term = (pane, terminal, tab = "tb1", extra = {}) => ({ pane, terminal, tab, mod: null, zoomed: false, ...extra });
const slot = (member, tab = "tb1", extra = {}) => ({ pane: `omnia-slot:${member}`, terminal: null, tab, mod: "gh44-desk", zoomed: false, ...extra });
const isMember = (t) => (["t1", "t2", "t3"].includes(t) ? t : null);

test("round 8: Clean or Terminal on a pane: a member's terminal pane goes to Clean, its slot back, any other pane neither", () => {
  assert.deepEqual(getPaneModeStep({ pane: term("p2", "t2"), memberOfTerminal: isMember }), { kind: "clean", member: "t2", isZoomed: false });
  assert.deepEqual(getPaneModeStep({ pane: slot("t2"), memberOfTerminal: isMember }), { kind: "term", member: "t2", isZoomed: false });
  // A full-screen pane: the one that takes its place is full screen too.
  assert.deepEqual(getPaneModeStep({ pane: term("p1", "t1", "tb1", { zoomed: true }), memberOfTerminal: isMember }), { kind: "clean", member: "t1", isZoomed: true });
  assert.equal(getPaneModeStep({ pane: term("p7", "t7"), memberOfTerminal: isMember }), null);
  assert.equal(getPaneModeStep({ pane: { pane: "omnia-links:t1", terminal: null, tab: "tb1", mod: "gh44-desk" }, memberOfTerminal: isMember }), null);
  assert.equal(getPaneModeStep({ pane: null, memberOfTerminal: isMember }), null);
});

test("round 8: after the write, the member shows through its slot (Clean) or its terminal's pane (Terminal), once Herdr lists it", () => {
  const before = [term("p1", "t1"), term("p2", "t2")];
  assert.equal(getSwitchedPane({ panes: before, kind: "clean", member: "t2" }), null);
  const inClean = [term("p1", "t1"), slot("t2")];
  assert.equal(getSwitchedPane({ panes: inClean, kind: "clean", member: "t2" })?.pane, "omnia-slot:t2");
  assert.equal(getSwitchedPane({ panes: inClean, kind: "term", member: "t2" }), null);
  assert.equal(getSwitchedPane({ panes: [term("p1", "t1"), term("adopt:p:t2", "t2")], kind: "term", member: "t2" })?.pane, "adopt:p:t2");
});

test("round 8: a slot that kept its terminal's adopted block id is the member's slot too", () => {
  const kept = { pane: "adopt:p:t2", terminal: null, tab: "tb1", mod: "gh44-desk", zoomed: false };
  assert.equal(getPaneAddress(kept), "t2");
  assert.deepEqual(getPaneModeStep({ pane: kept, memberOfTerminal: isMember }), { kind: "term", member: "t2", isZoomed: false });
  assert.equal(getSwitchedPane({ panes: [term("p1", "t1"), kept], kind: "clean", member: "t2" }), kept);
  assert.equal(getMemberPane({ panes: [kept], member: { id: "t2", pane: null } }), "adopt:p:t2");
  // The same id holding the terminal is its terminal pane, not a slot.
  assert.deepEqual(getPaneModeStep({ pane: term("adopt:p:t2", "t2"), memberOfTerminal: isMember }), { kind: "clean", member: "t2", isZoomed: false });
  assert.deepEqual(withSlotAgents({ agents: [], panes: [kept], last: { t2: { address: "t2", pane: "adopt:p:t2", tab: "tb1" } } }), [{ address: "t2", pane: null, tab: "tb1", focused: false }]);
});

test("a slot stands for its member: its address, its member, the member's pane", () => {
  const members = [{ id: "t1", pane: "p1" }, { id: "t2", pane: null }];
  assert.equal(getPaneAddress(slot("t2")), "t2");
  assert.equal(getPaneMember({ members: /** @type {any} */ (members), pane: slot("t2") })?.id, "t2");
  assert.equal(getMemberPane({ panes: [term("p1", "t1"), slot("t2")], member: members[1] }), "omnia-slot:t2");
  assert.equal(getMemberPane({ panes: [term("p1", "t1")], member: members[1] }), null);
});

test("round 8: a member in Clean is listed again from the last agents() entry Desk saw, without a pane, in its slot's tab", () => {
  const lead = { address: "t1", pane: "p1", space: "s1", tab: "tb1", title: "session title", pane_name: "My lead", pinned: true, focused: true };
  const kid = { address: "t2", pane: "p2", space: "s1", tab: "tb1", title: "kid", pane_name: null, pinned: false, focused: false };
  const last = { t1: lead, t2: kid };
  const out = withSlotAgents({ agents: [kid], panes: [slot("t1", "tb1", { focused: true }), term("p2", "t2")], last });
  assert.deepEqual(out, [kid, { ...lead, pane: null, tab: "tb1", focused: true }]);
  // Listed by Herdr, or never seen: nothing added.
  assert.deepEqual(withSlotAgents({ agents: [lead, kid], panes: [slot("t1")], last }), [lead, kid]);
  assert.deepEqual(withSlotAgents({ agents: [kid], panes: [slot("t9")], last }), [kid]);
});

test("round 8: Clean on and off never changes a lead's sidebar name, space, pin or place", () => {
  const terminals = [
    { address: "t1", name: "", state: "live", status: "working", report: { state: "working" }, labels: {} },
    { address: "t2", name: "kid", parent: "t1", state: "live", status: "idle", report: { state: "idle" }, labels: { "omnia.n": "1" } },
    { address: "t9", name: "", state: "live", status: "idle", report: { state: "idle" }, labels: {} },
  ];
  const spaces = [{ id: "s1", name: "repo", branch: "main", machine: null, tabs: [{ id: "tb1", name: "1" }] }, { id: "s2", name: "other", branch: null, machine: null, tabs: [{ id: "tb2", name: "2" }] }];
  // The custom name is its pane's name (Rename… is pane.rename), as Herdr lists it.
  const lead = { address: "t1", pane: "p1", space: "s1", tab: "tb1", title: "Claude Code session", pane_name: "Omnia redesign", pinned: true };
  const kid = { address: "t2", pane: "p2", space: "s1", tab: "tb1", title: "kid", pane_name: null, pinned: false };
  const other = { address: "t9", pane: "p9", space: "s2", tab: "tb2", title: "elsewhere", pane_name: null, pinned: false };
  const world = (agents, panes) => getDeskWorld({ terminals, agents, spaces, panes, now: 0 });
  const seen = (w) => w.members.map((m) => [m.id, m.label, m.space, m.isPinned].join("|"));
  const termWorld = world([lead, kid, other], [term("p1", "t1"), term("p2", "t2"), term("p9", "t9", "tb2")]);
  // Clean: Herdr lists the lead no more (agents() has only paned ones); its slot holds its place.
  const cleanPanes = [slot("t1"), term("p2", "t2"), term("p9", "t9", "tb2")];
  const cleanWorld = world(withSlotAgents({ agents: [kid, other], panes: cleanPanes, last: { t1: lead, t2: kid, t9: other } }), cleanPanes);
  assert.equal(getMember({ world: termWorld, id: "t1" })?.label, "Omnia redesign");
  assert.deepEqual(seen(cleanWorld), seen(termWorld));
  // Without the last entry it reads as something else in no space: the bug.
  const bare = world([kid, other], cleanPanes);
  assert.notDeepEqual(seen(bare), seen(termWorld));
});

// ── The document write (round 8: Desk writes it, in place of omnia-pane clean / term) ──

const termBlock = (t, extra = {}) => ({ id: `p-${t}`, type: "block", content: { terminal: t }, ...extra });
const slotBlock = (member, extra = {}) => ({ id: `omnia-slot:${member}`, type: "block", content: { mod: "gh44-desk", props: { part: "clean", member, slot: true } }, ...extra });
const docOf = (tabs) => ({ spaces: [{ id: "s1", tabs }] });
const keep = (t, on) => ({ method: "terminal.keep", params: { terminal: t, keep: on } });
const label = (t, space, tab) => ({ method: "terminal.label", params: { terminal: t, labels: { "herdr.space": space, "herdr.tab": tab } } });

test("round 8: Clean writes the pane as its slot in place, after keep and the tab labels go", () => {
  const value = docOf([{ id: "tb1", root: { id: "r", type: "row", children: [termBlock("t1"), termBlock("t2", { size: { weight: 2 }, border: { width: 1, color: "#00000000" } })] } }]);
  const write = getPaneModeWrite({ value, kind: "clean", member: "t2" });
  assert.equal(write.status, "write");
  assert.deepEqual(write.value.spaces[0].tabs[0].root.children, [termBlock("t1"), slotBlock("t2", { size: { weight: 2 }, border: { width: 1, color: "#00000000" } })]);
  assert.deepEqual(write.before, [keep("t2", false), label("t2", "", "")]);
  assert.deepEqual(write.after, []);
  // The value read is left as it was, and Clean again has nothing to do.
  assert.deepEqual(value.spaces[0].tabs[0].root.children[1].content, { terminal: "t2" });
  assert.deepEqual(getPaneModeWrite({ value: write.value, kind: "clean", member: "t2" }), { status: "same" });
});

test("round 8: Terminal writes the slot back as the terminal's block, labels and keep after it", () => {
  const value = docOf([{ id: "tb1", root: { id: "r", type: "row", children: [termBlock("t1"), slotBlock("t2", { size: { weight: 2 } })] } }]);
  const write = getPaneModeWrite({ value, kind: "term", member: "t2" });
  assert.equal(write.status, "write");
  assert.deepEqual(write.value.spaces[0].tabs[0].root.children[1], { id: "adopt:p:t2", type: "block", content: { terminal: "t2" }, size: { weight: 2 } });
  assert.deepEqual(write.before, []);
  assert.deepEqual(write.after, [label("t2", "s1", "tb1"), keep("t2", true)]);
  assert.deepEqual(getPaneModeWrite({ value: write.value, kind: "term", member: "t2" }), { status: "same" });
});

test("round 8: Clean and Terminal keep an adopted pane's block id, so its pane keeps the keyboard", () => {
  const adopted = { id: "adopt:p:t2", type: "block", content: { terminal: "t2" }, size: { weight: 2 } };
  const clean = getPaneModeWrite({ value: docOf([{ id: "tb1", root: { id: "r", type: "row", children: [termBlock("t1"), adopted] } }]), kind: "clean", member: "t2" });
  assert.deepEqual(clean.value.spaces[0].tabs[0].root.children[1], { ...slotBlock("t2", { size: { weight: 2 } }), id: "adopt:p:t2" });
  // That slot is the member's: Clean again does nothing, Terminal brings the terminal back in it.
  assert.deepEqual(getPaneModeWrite({ value: clean.value, kind: "clean", member: "t2" }), { status: "same" });
  const term = getPaneModeWrite({ value: clean.value, kind: "term", member: "t2" });
  assert.deepEqual(term.value.spaces[0].tabs[0].root.children[1], adopted);
});

test("round 8: Terminal moves a terminal with a pane in another tab into the slot, relabelled first", () => {
  const value = docOf([
    { id: "tb1", root: { id: "r", type: "row", children: [termBlock("t1"), slotBlock("t2")] } },
    { id: "tb2", root: { id: "r2", type: "column", children: [termBlock("t9"), termBlock("t2")] } },
    // A split left with one pane folds into it, which takes the split's size.
    { id: "tb3", root: { id: "r3", type: "row", children: [termBlock("t8"), { id: "c", type: "column", size: { weight: 3 }, children: [termBlock("t2"), termBlock("t7", { size: { weight: 1 } })] }] } },
  ]);
  const write = getPaneModeWrite({ value, kind: "term", member: "t2" });
  const [tb1, tb2, tb3] = write.value.spaces[0].tabs;
  assert.deepEqual(tb1.root.children[1], { id: "adopt:p:t2", type: "block", content: { terminal: "t2" } });
  assert.deepEqual(tb2.root.children, [termBlock("t9")]);
  assert.deepEqual(tb3.root.children, [termBlock("t8"), termBlock("t7", { size: { weight: 3 } })]);
  assert.deepEqual(write.before, [label("t2", "s1", "tb1")]);
  assert.deepEqual(write.after, [keep("t2", true)]);
});

test("round 8: a terminal with no pane or slot writes nothing", () => {
  const value = docOf([{ id: "tb1", root: { id: "r", type: "row", children: [termBlock("t1")] } }]);
  assert.deepEqual(getPaneModeWrite({ value, kind: "clean", member: "t7" }), { status: "missing", reason: "t7 has no pane" });
  assert.deepEqual(getPaneModeWrite({ value, kind: "term", member: "t7" }), { status: "missing", reason: "t7 has no slot" });
  assert.deepEqual(getPaneModeWrite({ value: null, kind: "clean", member: "t7" }), { status: "missing", reason: "t7 has no pane" });
});
