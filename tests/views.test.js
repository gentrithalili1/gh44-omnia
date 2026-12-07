import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readAgentViews, getSectionLabels, getAgentSection, addView, renameView, deleteView, addSection, updateSection, moveSection, deleteSection,
  getNextSectionColor, getClearSectionLabels, getSectionDrop, getDropRank, getAgentDrop, getSectionMoveToast, getSectionChoices, getNudgeRank, withPendingRanks, getSectionColorStep,
  isEmptyView, getDeleteViewPrompt, getNewAgentSectionLabels, getSectionOutline, getSectionSubtreeIds, canNestSection, canAddSubsection, nestSection, indentSection,
  getDeleteSectionPrompt, getSectionTreeDrop, getGroupAgentAddresses, getCloseAllPrompt, getNewSectionParent, getPlaceMenuItems,
} from "../gh44-omnia/mods/gh44-agents/views.js";

test("the saved views read back as saved; anything malformed is dropped, a missing name or color gets a default", () => {
  const saved = {
    views: [
      { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4" }, { id: "s2", parentId: "s1" }, { name: "no id" }, null] },
      { name: "no id", sections: [] },
      { id: "v2", sections: "nope" },
      "junk",
    ],
  };
  assert.deepEqual(readAgentViews(saved), [
    { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4", parentId: null }, { id: "s2", name: "", color: "ansi4", parentId: "s1" }] },
    { id: "v2", name: "", sections: [] },
  ]);
  assert.deepEqual(readAgentViews(undefined), []);
  assert.deepEqual(readAgentViews({ views: "nope" }), []);
});

test("moving an agent into a section sets its section and rank for that view in one change; Unsorted takes both off", () => {
  assert.deepEqual(getSectionLabels({ terminal: "vps/t7", viewId: "v1", sectionId: "s1", rank: 1.5 }), [
    { terminal: "vps/t7", labels: ["omnia.section.v1=s1", "omnia.rank.v1=1.5"] },
  ]);
  assert.deepEqual(getSectionLabels({ terminal: "t7", viewId: "v1", sectionId: null, rank: null }), [
    { terminal: "t7", labels: ["omnia.section.v1=", "omnia.rank.v1="] },
  ]);
});

test("an agent's section and rank in a view come from its labels; other views' labels don't count", () => {
  const labels = { "omnia.section.v1": "s1", "omnia.rank.v1": "2.25", "omnia.section.v2": "s9" };
  assert.deepEqual(getAgentSection({ labels, viewId: "v1" }), { sectionId: "s1", rank: 2.25 });
  assert.deepEqual(getAgentSection({ labels: { "omnia.section.v1": "s1", "omnia.rank.v1": "x" }, viewId: "v1" }), { sectionId: "s1", rank: null });
  assert.deepEqual(getAgentSection({ labels, viewId: "v3" }), { sectionId: null, rank: null });
  assert.deepEqual(getAgentSection({ labels: undefined, viewId: "v1" }), { sectionId: null, rank: null });
});

const SPRINT = { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4", parentId: null }, { id: "s2", name: "Ship", color: "ansi2", parentId: null }] };
const OTHER = { id: "v2", name: "Other", sections: [] };
const VIEWS = [SPRINT, OTHER];

test("a new view comes last with one empty section; renaming or deleting a view leaves the others alone", () => {
  assert.deepEqual(addView({ views: VIEWS, viewId: "v3", sectionId: "s9" })[2], { id: "v3", name: "", sections: [{ id: "s9", name: "", color: "ansi4", parentId: null }] });
  assert.deepEqual(renameView({ views: VIEWS, viewId: "v1", name: "Week 49" }).map((v) => v.name), ["Week 49", "Other"]);
  assert.deepEqual(deleteView({ views: VIEWS, viewId: "v1" }), [OTHER]);
});

test("sections: add one with the next unused color, rename, recolor and delete it", () => {
  const added = addSection({ views: VIEWS, viewId: "v1", sectionId: "s3" });
  assert.deepEqual(added[0].sections.map((s) => [s.id, s.name, s.color]), [["s1", "Review", "ansi4"], ["s2", "Ship", "ansi2"], ["s3", "", "ansi3"]]);
  assert.deepEqual(added[1], OTHER);
  assert.deepEqual(updateSection({ views: VIEWS, viewId: "v1", sectionId: "s2", change: { name: "Merged" } })[0].sections[1], { id: "s2", name: "Merged", color: "ansi2", parentId: null });
  assert.deepEqual(updateSection({ views: VIEWS, viewId: "v1", sectionId: "s2", change: { color: "ansi5" } })[0].sections[1], { id: "s2", name: "Ship", color: "ansi5", parentId: null });
  assert.deepEqual(deleteSection({ views: VIEWS, viewId: "v1", sectionId: "s1" })[0].sections.map((s) => s.id), ["s2"]);
});

test("the next section color is the first one no section has yet, then they repeat", () => {
  assert.equal(getNextSectionColor([]), "ansi4");
  assert.equal(getNextSectionColor([{ id: "a", name: "", color: "ansi2" }]), "ansi4");
  const all = ["ansi4", "ansi2", "ansi3", "ansi5", "ansi6", "ansi1"].map((color, i) => ({ id: `s${i}`, name: "", color }));
  assert.equal(getNextSectionColor(all), "ansi4");
});

test("moving a section puts it at the new place, kept inside the list", () => {
  const ids = (views) => views[0].sections.map((s) => s.id);
  const three = addSection({ views: VIEWS, viewId: "v1", sectionId: "s3" });
  assert.deepEqual(ids(moveSection({ views: three, viewId: "v1", sectionId: "s3", to: 0 })), ["s3", "s1", "s2"]);
  assert.deepEqual(ids(moveSection({ views: three, viewId: "v1", sectionId: "s1", to: 1 })), ["s2", "s1", "s3"]);
  assert.deepEqual(ids(moveSection({ views: three, viewId: "v1", sectionId: "s1", to: -1 })), ["s1", "s2", "s3"]);
  assert.deepEqual(ids(moveSection({ views: three, viewId: "v1", sectionId: "s3", to: 9 })), ["s1", "s2", "s3"]);
});

test("deleting a section takes its section and rank labels off its agents; deleting a view, off every agent in it", () => {
  const terminals = [
    { address: "t1", labels: { "omnia.section.v1": "s1", "omnia.rank.v1": "1" } },
    { address: "vps/t7", labels: { "omnia.section.v1": "s1" } },
    { address: "t2", labels: { "omnia.section.v1": "s2", "omnia.rank.v1": "1" } },
    { address: "t3", labels: { "omnia.rank.v1": "3", "omnia.section.v2": "s1" } },
    { address: "t4", labels: {} },
    { address: "t5" },
  ];
  const cleared = (terminal) => ({ terminal, labels: ["omnia.section.v1=", "omnia.rank.v1="] });
  assert.deepEqual(getClearSectionLabels({ terminals, viewId: "v1", sectionIds: ["s1"] }), [cleared("t1"), cleared("vps/t7")]);
  assert.deepEqual(getClearSectionLabels({ terminals, viewId: "v1", sectionIds: ["s1", "s2"] }), [cleared("t1"), cleared("vps/t7"), cleared("t2")]);
  assert.deepEqual(getClearSectionLabels({ terminals, viewId: "v1", sectionIds: null }), [cleared("t1"), cleared("vps/t7"), cleared("t2"), cleared("t3")]);
});

test("dragging a section's grip: it lands where the pointer passes the middle of another row; the slot shows above that row", () => {
  // Rows of 28 with a gap of 4: middles at 14, 46, 78, 110 (the third row is 28 too).
  const drop = (from, dy) => getSectionDrop({ heights: [28, 28, 28, 28], gap: 4, from, dy });
  assert.deepEqual(drop(1, 0), { slot: 1, to: 1 });
  assert.deepEqual(drop(1, 20), { slot: 2, to: 1 });
  assert.deepEqual(drop(1, 33), { slot: 3, to: 2 });
  assert.deepEqual(drop(1, 200), { slot: 4, to: 3 });
  assert.deepEqual(drop(1, -33), { slot: 0, to: 0 });
  assert.deepEqual(drop(2, -20), { slot: 2, to: 2 });
});

test("a taller row (its colors open) moves the middles below it", () => {
  assert.deepEqual(getSectionDrop({ heights: [28, 54, 28], gap: 4, from: 0, dy: 40 }), { slot: 1, to: 0 });
  assert.deepEqual(getSectionDrop({ heights: [28, 54, 28], gap: 4, from: 0, dy: 46 }), { slot: 2, to: 1 });
});

test("a dropped agent's rank sits between its new neighbours'; at an end, one past it; alone, 1", () => {
  assert.equal(getDropRank({ ranks: [1, 2, 3], slot: 1 }), 1.5);
  assert.equal(getDropRank({ ranks: [1, 2, 3], slot: 0 }), 0);
  assert.equal(getDropRank({ ranks: [1, 2, 3], slot: 3 }), 4);
  assert.equal(getDropRank({ ranks: [], slot: 0 }), 1);
  assert.equal(getDropRank({ ranks: [0.5, 0.75], slot: 1 }), 0.625);
});

test("equal-rank neighbours: the agent lands after the run of equal ranks; unranked rows don't count", () => {
  assert.equal(getDropRank({ ranks: [1, 2, 2, 3], slot: 2 }), 2.5);
  assert.equal(getDropRank({ ranks: [2, 2], slot: 1 }), 3);
  assert.equal(getDropRank({ ranks: [1, null, 3], slot: 2 }), 2);
  assert.equal(getDropRank({ ranks: [null, null], slot: 1 }), 1);
});

test("dropping an agent on a section: a header appends it, a slot puts it between rows; its own place says Already in", () => {
  const rows = [{ address: "t1", rank: 1 }, { address: "t2", rank: 2 }, { address: "t3", rank: 3 }];
  const drop = (agent, slot) => getAgentDrop({ rows, agent, slot, sectionName: "Review", isUnsorted: false });
  assert.deepEqual(drop("t9", null), { hint: { isAllowed: true, text: "Move to Review" }, rank: 4 });
  assert.deepEqual(drop("t9", 1), { hint: { isAllowed: true, text: "Move to Review" }, rank: 1.5 });
  assert.deepEqual(drop("t1", 3), { hint: { isAllowed: true, text: "Move to Review" }, rank: 4 });
  assert.deepEqual(drop("t3", 0), { hint: { isAllowed: true, text: "Move to Review" }, rank: 0 });
  assert.equal(drop("t2", 1).hint.isAllowed, false);
  assert.equal(drop("t2", 2).hint.isAllowed, false);
  assert.deepEqual(drop("t2", null).hint, { isAllowed: false, text: "Already in Review" });
});

test("dropping on Unsorted takes the agent out of its section; one already there stays", () => {
  const rows = [{ address: "t1", rank: null }];
  assert.deepEqual(getAgentDrop({ rows, agent: "t9", slot: null, sectionName: "Unsorted", isUnsorted: true }), { hint: { isAllowed: true, text: "Move to Unsorted" }, rank: null });
  assert.deepEqual(getAgentDrop({ rows, agent: "t1", slot: null, sectionName: "Unsorted", isUnsorted: true }).hint, { isAllowed: false, text: "Already in Unsorted" });
});

test("the move toast names the section, and says back on Undo", () => {
  assert.equal(getSectionMoveToast({ agentName: "Checkout bug", sectionName: "Review" }), "Moved Checkout bug to Review");
  assert.equal(getSectionMoveToast({ agentName: "Checkout bug", sectionName: "Unsorted", isUndo: true }), "Moved Checkout bug back to Unsorted");
});

test("the Move to section picker: the view's sections in order, then Unsorted; the agent's own one is ticked", () => {
  const choices = (labels) => getSectionChoices({ view: SPRINT, labels }).map((c) => [c.sectionId, c.name, c.isCurrent]);
  const nested = { ...SPRINT, sections: [...SPRINT.sections, { id: "s3", name: "Blocked", color: "ansi3", parentId: "s1" }] };
  assert.deepEqual(getSectionChoices({ view: nested, labels: {} }).map((c) => [c.sectionId, c.depth]), [["s1", 0], ["s3", 1], ["s2", 0], [null, 0]]);
  assert.deepEqual(choices({ "omnia.section.v1": "s2" }), [["s1", "Review", false], ["s2", "Ship", true], [null, "Unsorted", false]]);
  assert.deepEqual(choices({}), [["s1", "Review", false], ["s2", "Ship", false], [null, "Unsorted", true]]);
  assert.deepEqual(choices({ "omnia.section.v1": "gone" }), [["s1", "Review", false], ["s2", "Ship", false], [null, "Unsorted", true]]);
  const unnamed = getSectionChoices({ view: { ...SPRINT, sections: [{ id: "s1", name: " ", color: "ansi4", parentId: null }] }, labels: {} });
  assert.equal(unnamed[0].name, "Untitled section");
});

test("⌥↑ / ⌥↓ in the picker: the agent's rank passes its neighbour's; at an end, nothing moves", () => {
  const rows = [{ address: "t1", rank: 1 }, { address: "t2", rank: 2 }, { address: "t3", rank: 3 }];
  assert.equal(getNudgeRank({ rows, agent: "t2", step: -1 }), 0);
  assert.equal(getNudgeRank({ rows, agent: "t2", step: 1 }), 4);
  assert.equal(getNudgeRank({ rows, agent: "t3", step: -1 }), 1.5);
  assert.equal(getNudgeRank({ rows, agent: "t1", step: -1 }), null);
  assert.equal(getNudgeRank({ rows, agent: "t3", step: 1 }), null);
  assert.equal(getNudgeRank({ rows, agent: "t9", step: 1 }), null);
  const equal = [{ address: "t1", rank: 1 }, { address: "t2", rank: 1 }, { address: "t3", rank: 1 }];
  assert.equal(getNudgeRank({ rows: equal, agent: "t2", step: -1 }), 0);
  assert.equal(getNudgeRank({ rows: equal, agent: "t2", step: 1 }), 2);
});

test("ranks sent but not shown yet count: two quick ⌥↑ move the agent two places", () => {
  const rows = [{ address: "t1", rank: 1 }, { address: "t2", rank: 2 }, { address: "t3", rank: 3 }];
  const first = getNudgeRank({ rows, agent: "t3", step: -1 });
  const pending = new Map([["t3", first]]);
  const now = withPendingRanks({ rows, pending });
  assert.deepEqual(now.map((r) => r.address), ["t1", "t3", "t2"]);
  assert.equal(getNudgeRank({ rows: now, agent: "t3", step: -1 }), 0);
  assert.deepEqual(withPendingRanks({ rows, pending: new Map() }), rows);
});

test("← / → on a section's color button step through the colors, round and round", () => {
  assert.equal(getSectionColorStep({ color: "ansi4", step: 1 }), "ansi2");
  assert.equal(getSectionColorStep({ color: "ansi4", step: -1 }), "ansi1");
  assert.equal(getSectionColorStep({ color: "ansi1", step: 1 }), "ansi4");
  assert.equal(getSectionColorStep({ color: "accent", step: 1 }), "ansi4");
});

test("a view with no name and no named section is empty, so a new one closed like that is dropped", () => {
  const [fresh] = addView({ views: [], viewId: "v1", sectionId: "s1" });
  assert.equal(isEmptyView(fresh), true);
  assert.equal(isEmptyView({ ...fresh, sections: [...fresh.sections, { id: "s2", name: "  ", color: "ansi2", parentId: null }] }), true);
  assert.equal(isEmptyView({ ...fresh, name: "Sprint" }), false);
  assert.equal(isEmptyView({ ...fresh, sections: [{ ...fresh.sections[0], name: "Review" }] }), false);
  assert.equal(isEmptyView({ ...fresh, sections: [] }), true);
});

test("Delete view asks first, naming how many agents leave the view's sections", () => {
  assert.equal(getDeleteViewPrompt({ agentCount: 0 }), "Delete this view?");
  assert.equal(getDeleteViewPrompt({ agentCount: 1 }), "Delete this view? 1 agent leaves its sections.");
  assert.equal(getDeleteViewPrompt({ agentCount: 3 }), "Delete this view? 3 agents leave its sections.");
});

test("New agent… from a section puts the new agent last in it; from the view (or Unsorted) it gets no labels", () => {
  const terminals = [
    { address: "t1", labels: { "omnia.section.v1": "s1", "omnia.rank.v1": "3" } },
    { address: "t2", labels: { "omnia.section.v1": "s1", "omnia.rank.v1": "1" } },
    { address: "t3", labels: { "omnia.section.v1": "s2", "omnia.rank.v1": "9" } },
    { address: "t4" },
  ];
  assert.deepEqual(getNewAgentSectionLabels({ terminal: "t5", viewId: "v1", sectionId: "s1", terminals }), [
    { terminal: "t5", labels: ["omnia.section.v1=s1", "omnia.rank.v1=4"] },
  ]);
  assert.deepEqual(getNewAgentSectionLabels({ terminal: "t5", viewId: "v1", sectionId: "s3", terminals }), [
    { terminal: "t5", labels: ["omnia.section.v1=s3", "omnia.rank.v1=1"] },
  ]);
  assert.deepEqual(getNewAgentSectionLabels({ terminal: "t5", viewId: "v1", sectionId: null, terminals }), []);
});

// ── Nested sections ──

const section = (id, parentId = null) => ({ id, name: id, color: "ansi4", parentId });
// a ─ b ─ c, then d; e alone at the top.
const TREE = { id: "v1", name: "Tree", sections: [section("a"), section("b", "a"), section("c", "b"), section("d", "a"), section("e")] };
const outlineOf = (views) => getSectionOutline(views[0].sections).map(({ section: s, depth }) => `${"-".repeat(depth)}${s.id}`);

test("sections saved before nesting read back at the top level; a lost parent, a loop or a fourth level go to the top too", () => {
  const read = (sections) => readAgentViews({ views: [{ id: "v1", sections }] })[0].sections.map((s) => [s.id, s.parentId]);
  assert.deepEqual(read([{ id: "a" }, { id: "b" }]), [["a", null], ["b", null]]);
  assert.deepEqual(read([{ id: "a", parentId: "gone" }]), [["a", null]]);
  assert.deepEqual(read([{ id: "a", parentId: "b" }, { id: "b", parentId: "a" }, { id: "c", parentId: "c" }]), [["a", null], ["b", null], ["c", null]]);
  assert.deepEqual(read([{ id: "a" }, { id: "b", parentId: "a" }, { id: "c", parentId: "b" }, { id: "d", parentId: "c" }]), [["a", null], ["b", "a"], ["c", "b"], ["d", null]]);
});

test("the outline: each section, then what's in it, in saved order; a subtree is a section and all inside it", () => {
  assert.deepEqual(outlineOf([TREE]), ["a", "-b", "--c", "-d", "e"]);
  assert.deepEqual(getSectionSubtreeIds({ sections: TREE.sections, sectionId: "a" }), ["a", "b", "c", "d"]);
  assert.deepEqual(getSectionSubtreeIds({ sections: TREE.sections, sectionId: "e" }), ["e"]);
});

test("nesting never makes a loop and never goes past three levels", () => {
  const can = (sectionId, parentId) => canNestSection({ sections: TREE.sections, sectionId, parentId });
  assert.equal(can("a", "c"), false);
  assert.equal(can("a", "a"), false);
  assert.equal(can("e", "c"), false);
  assert.equal(can("e", "b"), true);
  assert.equal(can("a", "e"), false);
  assert.equal(can("d", "e"), true);
  assert.equal(can("b", "gone"), false);
  assert.equal(can("c", null), true);
  assert.equal(canAddSubsection({ sections: TREE.sections, sectionId: "b" }), true);
  assert.equal(canAddSubsection({ sections: TREE.sections, sectionId: "c" }), false);
});

test("a subsection is added last in its parent; none past the third level", () => {
  const added = addSection({ views: [TREE], viewId: "v1", sectionId: "f", parentId: "a" });
  assert.deepEqual(outlineOf(added), ["a", "-b", "--c", "-d", "-f", "e"]);
  assert.deepEqual(addSection({ views: [TREE], viewId: "v1", sectionId: "f", parentId: "c" }), [TREE]);
});

test("nesting a section moves what's inside it along; a refused move changes nothing", () => {
  assert.deepEqual(outlineOf(nestSection({ views: [TREE], viewId: "v1", sectionId: "d", parentId: "e", to: 0 })), ["a", "-b", "--c", "e", "-d"]);
  assert.deepEqual(outlineOf(nestSection({ views: [TREE], viewId: "v1", sectionId: "b", parentId: null, to: 0 })), ["b", "-c", "a", "-d", "e"]);
  assert.deepEqual(outlineOf(nestSection({ views: [TREE], viewId: "v1", sectionId: "d", parentId: "a", to: 0 })), ["a", "-d", "-b", "--c", "e"]);
  assert.deepEqual(nestSection({ views: [TREE], viewId: "v1", sectionId: "a", parentId: "c", to: 0 }), [TREE]);
});

test("⌥↑ / ⌥↓ move a section among its siblings only", () => {
  assert.deepEqual(outlineOf(moveSection({ views: [TREE], viewId: "v1", sectionId: "d", to: 0 })), ["a", "-d", "-b", "--c", "e"]);
  assert.deepEqual(outlineOf(moveSection({ views: [TREE], viewId: "v1", sectionId: "e", to: 0 })), ["e", "a", "-b", "--c", "-d"]);
  assert.deepEqual(outlineOf(moveSection({ views: [TREE], viewId: "v1", sectionId: "d", to: 5 })), ["a", "-b", "--c", "-d", "e"]);
});

test("⌘] nests a section last in the sibling above; ⌘[ takes it out a level, right after its parent", () => {
  const indent = (sectionId, step) => outlineOf(indentSection({ views: [TREE], viewId: "v1", sectionId, step }));
  assert.deepEqual(indent("e", 1), ["a", "-b", "--c", "-d", "-e"]);
  assert.deepEqual(indent("d", 1), ["a", "-b", "--c", "--d", "e"]);
  assert.deepEqual(indent("a", 1), ["a", "-b", "--c", "-d", "e"]);
  assert.deepEqual(indent("c", -1), ["a", "-b", "-c", "-d", "e"]);
  assert.deepEqual(indent("b", -1), ["a", "-d", "b", "-c", "e"]);
  assert.deepEqual(indent("a", -1), ["a", "-b", "--c", "-d", "e"]);
});

test("deleting a section takes its subsections with it; the question names them and the agents leaving", () => {
  assert.deepEqual(outlineOf(deleteSection({ views: [TREE], viewId: "v1", sectionId: "b" })), ["a", "-d", "e"]);
  assert.deepEqual(outlineOf(deleteSection({ views: [TREE], viewId: "v1", sectionId: "a" })), ["e"]);
  assert.equal(getDeleteSectionPrompt({ subsectionCount: 1, agentCount: 0 }), "Delete with 1 subsection?");
  assert.equal(getDeleteSectionPrompt({ subsectionCount: 0, agentCount: 2 }), "Delete this section? 2 agents go to Unsorted.");
  assert.equal(getDeleteSectionPrompt({ subsectionCount: 3, agentCount: 1 }), "Delete with 3 subsections? 1 agent goes to Unsorted.");
  assert.equal(getDeleteSectionPrompt({ subsectionCount: 2, agentCount: 4 }), "Delete with 2 subsections? 4 agents go to Unsorted.");
});

test("dragging a section's grip: down and sideways pick its new parent; it moves with its subsections, never too deep", () => {
  const outline = getSectionOutline(TREE.sections);
  // Rows of 28 with a gap of 4: middles at 14, 46, 78, 110, 142; an indent of 18.
  const drop = (id, dy, dx) => getSectionTreeDrop({ outline, heights: outline.map(() => 28), gap: 4, from: outline.findIndex((l) => l.section.id === id), dy, dx, indent: 18 });
  // e up between c and d: no shallower than d (into a); dragged right, into b.
  assert.deepEqual(drop("e", -50, 0), { slot: 3, depth: 1, parentId: "a", to: 1, isMoved: true });
  assert.deepEqual(drop("e", -50, 36), { slot: 3, depth: 2, parentId: "b", to: 1, isMoved: true });
  // e dragged right where it is: into d.
  assert.deepEqual(drop("e", 0, 18), { slot: 4, depth: 1, parentId: "a", to: 2, isMoved: true });
  assert.deepEqual(drop("e", 0, 0), { slot: 4, depth: 0, parentId: null, to: 1, isMoved: false });
  // b (with c) to the end, at the top level.
  assert.deepEqual(drop("b", 100, -18), { slot: 5, depth: 0, parentId: null, to: 2, isMoved: true });
  // b (two levels) dragged right at the end goes into e, but no deeper: the third level is the last.
  assert.deepEqual(drop("b", 100, 18), { slot: 5, depth: 1, parentId: "e", to: 0, isMoved: true });
  assert.deepEqual(drop("b", 100, 54), { slot: 5, depth: 1, parentId: "e", to: 0, isMoved: true });
  // a (three levels) can only stay at the top.
  assert.deepEqual(drop("a", 150, 36), { slot: 5, depth: 0, parentId: null, to: 1, isMoved: true });
  // b dropped inside its own subtree stays where it is.
  assert.equal(drop("b", 20, 0).isMoved, false);
});

test("Close all on a section closes its agents and its subsections', a lead's agents too; closed ones drop out", () => {
  const agent = (address) => ({ kind: "agent", agent: { address } });
  const lead = { kind: "lead", lead: { address: "L" }, children: [agent("L1")] };
  const c = { rows: [agent("c1")], groups: [] };
  const b = { rows: [agent("b1"), agent("gone")], groups: [c] };
  const a = { rows: [lead, agent("a1")], groups: [b] };
  const unsorted = { rows: [agent("u1"), agent("a1")], groups: [] };
  const live = new Set(["L", "L1", "a1", "b1", "c1", "u1"]);
  assert.deepEqual(getGroupAgentAddresses({ groups: [b], live }), ["b1", "c1"]);
  assert.deepEqual(getGroupAgentAddresses({ groups: [a], live }), ["L", "L1", "a1", "b1", "c1"]);
  // The view's header: every group it shows, each agent once.
  assert.deepEqual(getGroupAgentAddresses({ groups: [a, unsorted], live }), ["L", "L1", "a1", "b1", "c1", "u1"]);
  assert.deepEqual(getGroupAgentAddresses({ groups: [c], live: new Set() }), []);
});

test("Close all asks how many agents close", () => {
  assert.equal(getCloseAllPrompt({ agentCount: 1 }), "Close 1 agent?");
  assert.equal(getCloseAllPrompt({ agentCount: 4 }), "Close 4 agents?");
});

test("New section: the view's header adds one at the top, a section's inside it, none at the third level or on Unsorted", () => {
  const { sections } = TREE;
  assert.deepEqual(getNewSectionParent({ sections, sectionId: null, isUnsorted: false }), { parentId: null });
  assert.deepEqual(getNewSectionParent({ sections, sectionId: "a", isUnsorted: false }), { parentId: "a" });
  assert.deepEqual(getNewSectionParent({ sections, sectionId: "b", isUnsorted: false }), { parentId: "b" });
  assert.equal(getNewSectionParent({ sections, sectionId: "c", isUnsorted: false }), null);
  assert.equal(getNewSectionParent({ sections, sectionId: null, isUnsorted: true }), null);
  // What it adds: the + button's section, last in its parent.
  const [view] = addSection({ views: [TREE], viewId: "v1", sectionId: "n", parentId: "b" });
  assert.deepEqual(view.sections.at(-1), { id: "n", name: "", color: view.sections.at(-1).color, parentId: "b" });
});

test("a section's right-click at any level has Delete section; Close all only with agents; New section until the third level", () => {
  const items = (sectionId, agentCount) => getPlaceMenuItems({ sectionId, agentCount, newSection: getNewSectionParent({ sections: TREE.sections, sectionId, isUnsorted: false }) });
  assert.deepEqual(items("a", 2), ["newAgent", "newSection", "deleteSection", "closeAll"]);
  // A second- and a third-level section: an empty one still has Delete section.
  assert.deepEqual(items("b", 1), ["newAgent", "newSection", "deleteSection", "closeAll"]);
  assert.deepEqual(items("c", 3), ["newAgent", "deleteSection", "closeAll"]);
  assert.deepEqual(items("c", 0), ["newAgent", "deleteSection"]);
  // The view's header: no Delete section.
  assert.deepEqual(items(null, 2), ["newAgent", "newSection", "closeAll"]);
  // Unsorted: neither New section nor Delete section.
  assert.deepEqual(getPlaceMenuItems({ sectionId: null, agentCount: 1, newSection: null }), ["newAgent", "closeAll"]);
});
