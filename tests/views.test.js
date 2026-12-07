import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readAgentViews, getSectionLabels, getAgentSection, addView, renameView, deleteView, addSection, updateSection, moveSection, deleteSection,
  getNextSectionColor, getClearSectionLabels, getSectionDrop, getDropRank, getAgentDrop, getSectionMoveToast, getSectionChoices, getNudgeRank, withPendingRanks, getSectionColorStep,
  isEmptyView, getDeleteViewPrompt, getNewAgentSectionLabels,
} from "../gh44-omnia/mods/gh44-agents/views.js";

test("the saved views read back as saved; anything malformed is dropped, a missing name or color gets a default", () => {
  const saved = {
    views: [
      { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4" }, { id: "s2" }, { name: "no id" }, null] },
      { name: "no id", sections: [] },
      { id: "v2", sections: "nope" },
      "junk",
    ],
  };
  assert.deepEqual(readAgentViews(saved), [
    { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4" }, { id: "s2", name: "", color: "ansi4" }] },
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

const SPRINT = { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4" }, { id: "s2", name: "Ship", color: "ansi2" }] };
const OTHER = { id: "v2", name: "Other", sections: [] };
const VIEWS = [SPRINT, OTHER];

test("a new view comes last with one empty section; renaming or deleting a view leaves the others alone", () => {
  assert.deepEqual(addView({ views: VIEWS, viewId: "v3", sectionId: "s9" })[2], { id: "v3", name: "", sections: [{ id: "s9", name: "", color: "ansi4" }] });
  assert.deepEqual(renameView({ views: VIEWS, viewId: "v1", name: "Week 49" }).map((v) => v.name), ["Week 49", "Other"]);
  assert.deepEqual(deleteView({ views: VIEWS, viewId: "v1" }), [OTHER]);
});

test("sections: add one with the next unused color, rename, recolor and delete it", () => {
  const added = addSection({ views: VIEWS, viewId: "v1", sectionId: "s3" });
  assert.deepEqual(added[0].sections.map((s) => [s.id, s.name, s.color]), [["s1", "Review", "ansi4"], ["s2", "Ship", "ansi2"], ["s3", "", "ansi3"]]);
  assert.deepEqual(added[1], OTHER);
  assert.deepEqual(updateSection({ views: VIEWS, viewId: "v1", sectionId: "s2", change: { name: "Merged" } })[0].sections[1], { id: "s2", name: "Merged", color: "ansi2" });
  assert.deepEqual(updateSection({ views: VIEWS, viewId: "v1", sectionId: "s2", change: { color: "ansi5" } })[0].sections[1], { id: "s2", name: "Ship", color: "ansi5" });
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
  assert.deepEqual(getClearSectionLabels({ terminals, viewId: "v1", sectionId: "s1" }), [cleared("t1"), cleared("vps/t7")]);
  assert.deepEqual(getClearSectionLabels({ terminals, viewId: "v1", sectionId: null }), [cleared("t1"), cleared("vps/t7"), cleared("t2"), cleared("t3")]);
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
  assert.deepEqual(choices({ "omnia.section.v1": "s2" }), [["s1", "Review", false], ["s2", "Ship", true], [null, "Unsorted", false]]);
  assert.deepEqual(choices({}), [["s1", "Review", false], ["s2", "Ship", false], [null, "Unsorted", true]]);
  assert.deepEqual(choices({ "omnia.section.v1": "gone" }), [["s1", "Review", false], ["s2", "Ship", false], [null, "Unsorted", true]]);
  const unnamed = getSectionChoices({ view: { ...SPRINT, sections: [{ id: "s1", name: " ", color: "ansi4" }] }, labels: {} });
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
  assert.equal(isEmptyView({ ...fresh, sections: [...fresh.sections, { id: "s2", name: "  ", color: "ansi2" }] }), true);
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
