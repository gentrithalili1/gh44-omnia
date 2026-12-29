import { test } from "node:test";
import assert from "node:assert/strict";
import { getSectionOrder, getClaims } from "../gh44-omnia/mods/gh44-desk/model/rules.js";

const world = {
  spaces: [{ id: "omnia", name: "gh44-omnia", machine: "local" }, { id: "theme", name: "gh44-theme", machine: "local" }],
  members: [
    { id: "t41", name: "Omnia redesign", root: "t41", space: "omnia", state: "working" },
    { id: "t43", name: "clean-view", lead: "t41", root: "t41", space: "omnia", state: "needs" },
    { id: "t51", name: "State tokens", root: "t51", space: "theme", state: "working" },
    { id: "t61", name: "learn tidy", root: "t61", space: "brain", state: "needs" },
  ],
};
const teams = ["t41", "t51", "t61"].map((root) => ({ root, members: world.members.filter((m) => m.root === root) }));
const week = {
  sections: [
    { id: "s-omnia", name: "Omnia v2", color: "seafoam", parentId: null },
    { id: "s-review", name: "Reviews", color: "sky", parentId: "s-omnia" },
    { id: "s-theme", name: "Theme", color: "rose", parentId: null, rules: [{ field: "space", op: "is", value: "theme" }] },
    { id: "s-needs", name: "Needs", color: "ochre", parentId: null, rules: [{ field: "status", op: "is", value: "needs" }] },
  ],
};

test("section order walks each section, then what is in it", () => {
  assert.deepEqual(getSectionOrder(week).map((x) => [x.section.id, x.depth]), [["s-omnia", 0], ["s-review", 1], ["s-theme", 0], ["s-needs", 0]]);
});

test("claims: a dragged team stays, else the first matching section top to bottom, else none", () => {
  const claims = getClaims({ view: week, teams, membership: { t41: "s-review" }, world });
  assert.deepEqual(claims, { t41: "s-review", t51: "s-theme", t61: "s-needs" });
});

test("claims: a membership to a deleted section falls back to the rules, a child's state counts for its team", () => {
  const claims = getClaims({ view: week, teams, membership: { t41: "gone" }, world });
  assert.equal(claims.t41, "s-needs");
});

test("claims: no rules and no membership leaves a team unsorted", () => {
  const view = { sections: [{ id: "a", name: "A", color: "sky", parentId: null }] };
  assert.deepEqual(getClaims({ view, teams, membership: {}, world }), {});
});

// ── model/views.js ──
import {
  readViews, seedViews, getMembership, getEditorDraft, getNewView, isEmptyView, getViewName, addSection, deleteSection, indentSection, moveSection,
  nestSection, canAddSubsection, getSubtreeIds, getSectionTreeDrop, setSectionName, setSectionColor, getSectionColorStep, addDraftRule, addNameRule,
  removeDraftRule, flipDraftRule, setRuleText, toSavedView, getFiledRoots, getDeleteViewPrompt, getDeleteSectionPrompt,
  putView, removeView, setSectionRules, addSectionRule, getSectionStep,
  updateDoc, withDemoViews, fileDemoTeams, toViewsDoc, getSelectedRoots, VIEW_TOASTS,
} from "../gh44-omnia/mods/gh44-desk/model/views.js";
import { getViewTree, getLensName, getLensAt } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getLensMenu, getRowMenu, getGroupMenu, getSpaceMenu, getSectionRuleMenu } from "../gh44-omnia/mods/gh44-desk/model/menus.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput, DEMO_B } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const demoWorld = (member = {}) => getDeskWorld(withDemoViews({ input: getDemoInput({ now: 0 }), base: DEMO_B.membership, demo: { views: null, member } }));
const [demoWeek] = readViews(DEMO_B.views);

test("readViews: drops malformed views and sections, keeps the first of an id, fixes parents", () => {
  const views = readViews({ views: [
    { id: "a", name: "A", rest: "hide", sections: [{ id: "x", name: "X", color: "sky", parentId: "gone" }, { name: "no id" }, { id: "y", color: "ansi5", parentId: "x", rules: [{ field: "status", op: "is", value: "needs" }, { field: "nope" }] }] },
    { id: "a", name: "again", sections: [] },
    "junk",
  ] });
  assert.equal(views.length, 1);
  assert.equal(views[0].rest, "hide");
  assert.deepEqual(views[0].sections.map((s) => [s.id, s.parentId, s.color]), [["x", null, "sky"], ["y", "x", "rose"]]);
  assert.equal(views[0].sections[1].rules?.length, 1);
});

test("readViews: a fourth level goes to the top", () => {
  const sections = ["a", "b", "c", "d"].map((id, i, all) => ({ id, name: id, color: "sky", parentId: i ? all[i - 1] : null }));
  const [view] = readViews([{ id: "v", name: "v", sections }]);
  assert.deepEqual(view.sections.map((s) => s.parentId), [null, "a", "b", null]);
});

test("seed: gh44-agents' shared views become Desk views with hues and Unsorted shown", () => {
  const views = seedViews({ views: [{ id: "w", name: "Work", sections: [{ id: "s1", name: "Now", color: "ansi4", parentId: null }, { id: "s2", name: "Later", color: "ansi1", parentId: "s1" }] }] });
  assert.deepEqual(views, [{ id: "w", name: "Work", rest: "show", sections: [{ id: "s1", name: "Now", color: "sky", parentId: null }, { id: "s2", name: "Later", color: "clay", parentId: "s1" }] }]);
  assert.deepEqual(seedViews(null), []);
});

test("membership reads the section labels on team roots only", () => {
  const members = [
    { id: "t1", root: "t1", labels: { "omnia.section.v": "s1" } },
    { id: "t2", root: "t1", labels: { "omnia.section.v": "s2" } },
    { id: "t3", root: "t3", labels: { "omnia.section.v": "" } },
  ];
  assert.deepEqual(getMembership({ members, viewId: "v" }), { t1: "s1" });
});

test("view tree: the comp's This week, sections nested, rules, counts, Unsorted", () => {
  const world = demoWorld({ week: { t71: "" } });
  const rows = getViewTree({ view: demoWeek, world, fold: {}, tab: null });
  const heads = rows.filter((r) => r.kind === "viewSection").map((r) => [r.name, r.depth, r.count]);
  assert.deepEqual(heads.map((h) => h.slice(0, 2)), [["Omnia v2", 0], ["Reviews", 1], ["Theme", 0], ["Chores", 0]]);
  const theme = rows.find((r) => r.kind === "viewSection" && r.sectionId === "s-theme");
  assert.ok(theme && theme.kind === "viewSection" && theme.tooltip?.startsWith("Theme fills itself: "));
  const unsorted = rows.find((r) => r.kind === "stateGroup" && r.name === "Unsorted");
  assert.ok(unsorted && unsorted.kind === "stateGroup");
  const tops = world.members.filter((m) => m.root === m.id).length;
  const claimedTops = rows.filter((r) => r.kind === "agent" && !r.lead && r.depth > 0).length;
  assert.equal(claimedTops, tops);
});

test("view tree: rest hide shows n other teams · Show in place of Unsorted", () => {
  const rows = getViewTree({ view: { ...demoWeek, rest: "hide" }, world: demoWorld({ week: { t71: "" } }), fold: {}, tab: null });
  assert.ok(!getViewTree({ view: demoWeek, world: demoWorld(), fold: {}, tab: null }).some((r) => r.kind === "stateGroup"));
  assert.ok(!rows.some((r) => r.kind === "stateGroup" && r.name === "Unsorted"));
  const rest = rows.find((r) => r.kind === "rest");
  assert.ok(rest && rest.kind === "rest" && rest.text === "1 other team" && rest.action === "Show");
});

test("view tree: an empty section says why in one line, a rule's sentence in the tooltip", () => {
  const view = { id: "v", name: "V", rest: "show", sections: [
    { id: "a", name: "A", color: "sky", parentId: null },
    { id: "b", name: "B", color: "sky", parentId: null, rules: [{ field: "name", op: "is", value: "zzz" }] },
  ] };
  const rows = getViewTree({ view, world: demoWorld(), fold: {}, tab: null });
  const empties = rows.flatMap((r) => (r.kind === "empty" ? [r] : []));
  assert.deepEqual(empties.map((r) => r.text), ["Drag agents here.", "No team matches right now."]);
  assert.equal(empties[0].tooltip, undefined);
  assert.ok(empties[1].tooltip?.startsWith("No team matches ") && empties[1].tooltip.includes("zzz") && empties[1].tooltip.endsWith(" right now."));
});

test("view tree: a folded section hides its body and keeps its count", () => {
  const rows = getViewTree({ view: demoWeek, world: demoWorld(), fold: { "sc:s-omnia": true }, tab: null });
  const at = rows.findIndex((r) => r.key === "sc-s-omnia");
  assert.equal(rows[at + 1].key, "sc-s-theme");
});

test("lens: a custom view names itself and ⌥4 reaches it", () => {
  assert.equal(getLensName("week", [demoWeek]), "This week");
  assert.equal(getLensName("gone", [demoWeek]), "By space");
  assert.equal(getLensAt({ n: 4, side: "sections", viewIds: ["week"] }), "week");
});

test("lens menu: By space, By status, By leader, the views with ⌥4 and a pen on the right, New view…", () => {
  const items = getLensMenu({ lens: "week", views: [demoWeek] });
  const labels = items.filter((e) => e.kind === "item").map((e) => e.kind === "item" ? `${e.label}|${e.kbd ?? ""}|${e.isChecked ? 1 : 0}` : "");
  assert.deepEqual(labels, ["Sections||1", "Merged||0", "By space|⌥1|0", "By status|⌥2|0", "By leader|⌥3|0", "This week|⌥4|1", "New view…||0", "New view from a filter||0"]);
  for (const lens of ["week", "spaces"]) {
    const items = getLensMenu({ lens, views: [demoWeek] });
    assert.ok(!items.some((e) => e.kind === "item" && e.key === "editView"));
    const week = items.find((e) => e.kind === "item" && e.key === "view-week");
    assert.deepEqual(week?.kind === "item" && week.trail, { icon: "pencil", label: "Edit view", action: { kind: "editView", viewId: "week" } });
  }
});

test("show menu: Merged is a layout with no views", () => {
  const items = getLensMenu({ lens: "week", views: [demoWeek], side: "merged" }).filter((e) => e.kind === "item");
  assert.deepEqual(items.map((e) => [e.label, e.isChecked, e.action]), [
    ["Sections", false, { kind: "setSide", side: "sections" }], ["Merged", true, { kind: "setSide", side: "merged" }],
  ]);
});

test("row menu: no Move to section (round 7 item 4): a drag files a team into a section", () => {
  const world = demoWorld();
  const member = world.members.find((m) => m.id === "t41");
  for (const side of ["sections", "merged"]) {
    const items = getRowMenu({ member, members: world.members, side, canQuickView: true });
    assert.ok(!items.some((e) => (e.kind === "item" && e.key.startsWith("move-")) || (e.kind === "head" && e.key === "moveHead")));
  }
});

test("section menu: gh44-agents' place menu (New agent…, New section, Delete section…, Close all… n) with Desk's rule items", () => {
  const world = demoWorld();
  const claims = { t41: "s-omnia", t46: "s-omnia", t62: "s-review" };
  const menuView = { view: demoWeek, claims };
  /** @param {any[]} items */
  const keys = (items) => items.map((e) => (e.kind === "item" ? e.key : "-"));
  /** @param {any[]} items @param {string} key */
  const itemOf = (items, key) => items.find((e) => e.kind === "item" && e.key === key);
  const omnia = getGroupMenu({ menuKey: "section:week/s-omnia", members: world.members, menuView });
  assert.deepEqual(keys(omnia), ["newAgent", "newSection", "-", "addRule", "-", "deleteSection", "closeAll"]);
  assert.deepEqual(omnia.filter((e) => e.kind === "item").map((e) => e.label), ["New agent…", "New section", "Add a rule…", "Delete section…", "Close all…"]);
  assert.deepEqual(itemOf(omnia, "newAgent").action, { kind: "newWorkIn", viewId: "week", sectionId: "s-omnia" });
  assert.deepEqual(itemOf(omnia, "newSection").action, { kind: "newSectionIn", viewId: "week", parentId: "s-omnia" });
  assert.deepEqual(itemOf(omnia, "deleteSection").action, { kind: "deleteSectionAsk", viewId: "week", sectionId: "s-omnia" });
  // Close all takes the section's teams and its subsections', and shows how many.
  const closeAll = itemOf(omnia, "closeAll");
  assert.ok(closeAll.action.ids.includes("t41") && closeAll.action.ids.includes("t46") && closeAll.action.ids.includes("t62"));
  assert.equal(closeAll.kbd, String(closeAll.action.ids.length));
  assert.equal(closeAll.action.kind, "close");
  // A section with a rule: Remove the rule too. One with no agents: no Close all.
  const theme = getGroupMenu({ menuKey: "section:week/s-theme", members: world.members, menuView });
  assert.deepEqual(keys(theme), ["newAgent", "newSection", "-", "addRule", "removeRules", "-", "deleteSection"]);
  // At the deepest level: no New section.
  const deep = { ...demoWeek, sections: [...demoWeek.sections, { id: "s-3", name: "Deep", color: "sky", parentId: "s-review" }] };
  const third = getGroupMenu({ menuKey: "section:week/s-3", members: world.members, menuView: { view: deep, claims } });
  assert.ok(!keys(third).includes("newSection"));
  // Unsorted: New agent… (lands in no section), Hide teams in no section, Close all; no New or Delete section.
  const unsorted = getGroupMenu({ menuKey: "unsorted:week", members: world.members, menuView });
  assert.deepEqual(keys(unsorted).filter((k) => k !== "-"), ["newAgent", "hideRest", "closeAll"]);
  assert.deepEqual(itemOf(unsorted, "newAgent").action, { kind: "newWorkIn", viewId: "week", sectionId: null });
  assert.ok(!itemOf(unsorted, "closeAll").action.ids.includes("t41"));
  const pick = getSectionRuleMenu({ viewId: "week", sectionId: "s-omnia", sectionName: "Omnia v2", field: null, world });
  assert.ok(pick.some((e) => e.kind === "head" && e.label === "Fill Omnia v2 with agents where"));
  assert.ok(pick.some((e) => e.kind === "item" && e.label === "Name contains…"));
});

test("editor: New view… makes a view with one empty section; closed still empty it goes; a quick view edited is a view", () => {
  const made = getNewView({ viewId: "v1", sectionId: "s1" });
  assert.deepEqual(made, { id: "v1", name: "", rest: "show", sections: [{ id: "s1", name: "", color: "seafoam", parentId: null }] });
  assert.equal(isEmptyView(made), true);
  assert.equal(isEmptyView({ ...made, name: "Sprint" }), false);
  assert.equal(isEmptyView(setSectionName({ draft: made, id: "s1", name: "Bugs" })), false);
  assert.equal(getViewName(made), "Untitled view");
  assert.equal(getEditorDraft({ view: { ...made, temp: true } }).temp, undefined);
  const edit = getEditorDraft({ view: demoWeek, nameRuleFor: "s-chores" });
  assert.deepEqual(edit.sections.find((s) => s.id === "s-chores")?.rules, [{ field: "name", op: "is", value: "" }]);
  assert.equal(demoWeek.sections.find((s) => s.id === "s-chores")?.rules, undefined);
});

test("editor: new sections take the first unused color; swatches and ← → step through them", () => {
  let draft = getNewView({ viewId: "v", sectionId: "a" });
  draft = addSection({ draft, id: "b" });
  draft = setSectionColor({ draft, id: "a", color: "sage" });
  draft = addSection({ draft, id: "c" });
  assert.deepEqual(draft.sections.map((s) => s.color), ["sage", "sky", "seafoam"]);
  assert.equal(getSectionColorStep({ color: "seafoam", step: -1 }), "rose");
  assert.equal(getSectionColorStep({ color: "rose", step: 1 }), "seafoam");
  assert.equal(getSectionColorStep({ color: "red", step: 1 }), "seafoam");
});

test("editor: ⌥↑ ⌥↓ move among siblings, ⌘] nests last into the one above, ⌘[ comes out after its parent, three levels at most", () => {
  let draft = getNewView({ viewId: "v", sectionId: "a" });
  for (const id of ["b", "c", "d"]) draft = addSection({ draft, id });
  const ids = () => getSectionOrder(draft).map(({ section, depth }) => `${section.id}${depth}`).join(" ");
  draft = moveSection({ draft, id: "c", step: -1 });
  assert.equal(ids(), "a0 c0 b0 d0");
  assert.equal(moveSection({ draft, id: "a", step: -1 }), draft);
  const nest = (id, dir = 1) => {
    const out = indentSection({ draft, id, dir });
    if (out.status === "moved") draft = out.draft;
    return out.status;
  };
  assert.equal(nest("a"), "unchanged");
  assert.equal(nest("c"), "moved");
  assert.equal(nest("b"), "moved");
  assert.equal(ids(), "a0 c1 b1 d0");
  assert.equal(nest("b"), "moved");
  assert.equal(ids(), "a0 c1 b2 d0");
  assert.equal(nest("d"), "moved");
  assert.equal(ids(), "a0 c1 b2 d1");
  assert.deepEqual(indentSection({ draft, id: "c", dir: 1 }), { status: "unchanged" });
  assert.deepEqual(indentSection({ draft, id: "a", dir: 1 }), { status: "unchanged" });
  assert.equal(nest("d"), "moved");
  assert.equal(ids(), "a0 c1 b2 d2");
  assert.equal(canAddSubsection({ sections: draft.sections, id: "d" }), false);
  assert.equal(addSection({ draft, id: "e", parentId: "d" }), draft);
  draft = addSection({ draft, id: "e", parentId: "a" });
  draft = addSection({ draft, id: "f", parentId: "e" });
  assert.equal(ids(), "a0 c1 b2 d2 e1 f2");
  assert.deepEqual(indentSection({ draft, id: "e", dir: 1 }), { status: "tooDeep", toast: VIEW_TOASTS.tooDeep });
  assert.equal(nest("b", -1), "moved");
  assert.equal(ids(), "a0 c1 d2 b1 e1 f2");
  assert.equal(nestSection({ draft, id: "a", parentId: "c", to: 0 }), draft);
});

test("editor: a grip dragged down a row and right a level nests the section there", () => {
  let draft = getNewView({ viewId: "v", sectionId: "a" });
  for (const id of ["b", "c"]) draft = addSection({ draft, id });
  const outline = getSectionOrder(draft);
  const heights = [28, 28, 28];
  const still = getSectionTreeDrop({ outline, heights, gap: 4, from: 2, dy: 0, dx: 0, indent: 22 });
  assert.equal(still?.isMoved, false);
  const under = getSectionTreeDrop({ outline, heights, gap: 4, from: 2, dy: 0, dx: 22, indent: 22 });
  assert.deepEqual(under, { slot: 2, depth: 1, parentId: "b", to: 0, isMoved: true });
  const up = getSectionTreeDrop({ outline, heights, gap: 4, from: 2, dy: -64, dx: 0, indent: 22 });
  assert.deepEqual(up, { slot: 0, depth: 0, parentId: null, to: 0, isMoved: true });
  draft = nestSection({ draft, id: "c", parentId: null, to: 0 });
  assert.deepEqual(draft.sections.map((s) => s.id), ["c", "a", "b"]);
});

test("editor: delete a section takes its subsections; their teams drop to Unsorted; the questions count", () => {
  const draft = getEditorDraft({ view: demoWeek });
  assert.deepEqual(getSubtreeIds({ sections: draft.sections, id: "s-omnia" }).length > 1, true);
  const next = deleteSection({ draft, id: "s-omnia" });
  assert.deepEqual(next.sections.map((s) => s.id), ["s-theme", "s-chores"]);
  const world = demoWorld();
  const rows = getViewTree({ view: next, world, fold: {}, tab: null });
  const unsortedAt = rows.findIndex((r) => r.kind === "stateGroup" && r.name === "Unsorted");
  assert.ok(rows.slice(unsortedAt).some((r) => r.kind === "agent" && r.id === "t41"));
  const membership = { t41: "s-omnia", t51: "s-reviews", t61: "s-chores" };
  assert.deepEqual(getFiledRoots({ membership, sectionIds: ["s-omnia", "s-reviews"] }), ["t41", "t51"]);
  assert.deepEqual(getFiledRoots({ membership, sectionIds: null }), ["t41", "t51", "t61"]);
  assert.equal(getDeleteSectionPrompt({ subsectionCount: 1, teamCount: 2 }), "Delete with 1 subsection? 2 teams go to Unsorted.");
  assert.equal(getDeleteSectionPrompt({ subsectionCount: 2, teamCount: 0 }), "Delete with 2 subsections?");
  assert.equal(getDeleteViewPrompt({ teamCount: 0 }), "Delete this view?");
  assert.equal(getDeleteViewPrompt({ teamCount: 1 }), "Delete this view? 1 team leaves its sections.");
});

test("editor: rules add once, flip, take text, and go", () => {
  let draft = getNewView({ viewId: "v", sectionId: "a" });
  const rule = { field: "status", op: "is", value: "needs" };
  draft = addDraftRule({ draft, id: "a", rule });
  draft = addDraftRule({ draft, id: "a", rule });
  assert.equal(draft.sections[0].rules?.length, 1);
  draft = flipDraftRule({ draft, id: "a", index: 0 });
  assert.equal(draft.sections[0].rules?.[0].op, "not");
  draft = addNameRule({ draft, id: "a" });
  draft = setRuleText({ draft, id: "a", index: 1, value: " fix " });
  draft = removeDraftRule({ draft, id: "a", index: 0 });
  assert.deepEqual(draft.sections[0].rules, [{ field: "name", op: "is", value: " fix " }]);
  draft = removeDraftRule({ draft, id: "a", index: 0 });
  assert.equal("rules" in draft.sections[0], false);
});

test("live save: names trimmed, an unnamed view and section stay unnamed, an empty name rule stays out", () => {
  let draft = addNameRule({ draft: { ...getNewView({ viewId: "v", sectionId: "a" }), name: "  Sprint 42 " }, id: "a" });
  assert.deepEqual(toSavedView({ draft }), { id: "v", name: "Sprint 42", rest: "show", sections: [{ id: "a", name: "", color: "seafoam", parentId: null }] });
  draft = setRuleText({ draft: setSectionName({ draft, id: "a", name: " Bugs " }), id: "a", index: 0, value: " fix " });
  assert.deepEqual(toSavedView({ draft }).sections[0], { id: "a", name: "Bugs", color: "seafoam", parentId: null, rules: [{ field: "name", op: "is", value: "fix" }] });
  assert.deepEqual(readViews([toSavedView({ draft })]), [toSavedView({ draft })]);
});

test("views: put and remove; rules set and added from the sidebar", () => {
  const a = { id: "a", name: "A", rest: "show", sections: [{ id: "s", name: "S", color: "sky", parentId: null }] };
  const b = { id: "b", name: "B", rest: "show", sections: [] };
  let views = putView({ views: [a], view: b });
  assert.deepEqual(views.map((v) => v.id), ["a", "b"]);
  const gone = removeView({ views, id: "a" });
  assert.deepEqual([gone.gone?.id, gone.index, gone.views.map((v) => v.id)], ["a", 0, ["b"]]);
  const rule = { field: "space", op: "is", value: "omnia" };
  views = addSectionRule({ views, viewId: "a", sectionId: "s", rule });
  views = addSectionRule({ views, viewId: "a", sectionId: "s", rule });
  assert.deepEqual(views[0].sections[0].rules, [rule]);
  views = setSectionRules({ views, viewId: "a", sectionId: "s", rules: null });
  assert.equal("rules" in views[0].sections[0], false);
  assert.deepEqual(toViewsDoc([a, { ...b, temp: true }]), { views: [a] });
});

test("⌥↑ ⌥↓: next section, Unsorted past the end, a rule keeps a team, Unsorted goes up into the last", () => {
  const view = { id: "v", name: "V", rest: "show", sections: [
    { id: "a", name: "A", color: "sky", parentId: null },
    { id: "b", name: "B", color: "sky", parentId: "a" },
    { id: "r", name: "Ruled", color: "sky", parentId: null, rules: [{ field: "space", op: "is", value: "omnia" }] },
  ] };
  const root = { id: "t1", name: "Lead" };
  const step = ({ membership, claims, reclaim = () => ({}), dir }) => getSectionStep({ view, root, dir, claims, reclaim, membership });
  assert.deepEqual(step({ membership: { t1: "a" }, claims: { t1: "a" }, dir: 1 }), { status: "move", sectionId: "b", name: "B", prev: "a" });
  assert.deepEqual(step({ membership: { t1: "a" }, claims: { t1: "a" }, dir: -1 }), { status: "move", sectionId: null, name: "Unsorted", prev: "a" });
  assert.deepEqual(step({ membership: {}, claims: {}, dir: 1 }), { status: "toast", toast: "Lead is already in Unsorted." });
  assert.deepEqual(step({ membership: {}, claims: {}, dir: -1 }), { status: "move", sectionId: "r", name: "Ruled", prev: null });
  assert.deepEqual(step({ membership: { t1: "r" }, claims: { t1: "r" }, reclaim: () => ({ t1: "r" }), dir: 1 }),
    { status: "toast", toast: "Lead matches the rules of Ruled, so it stays there." });
});

test("demo filing: labels follow what demo mode filed; a blank takes the comp's off", () => {
  const demo = fileDemoTeams({ demo: { views: null, member: {} }, viewId: "week", sections: { t41: null, t51: "s-chores" } });
  const world = demoWorld(demo.member);
  assert.equal(world.members.find((m) => m.id === "t41")?.labels?.["omnia.section.week"], undefined);
  assert.equal(world.members.find((m) => m.id === "t51")?.labels?.["omnia.section.week"], "s-chores");
  assert.equal(world.members.find((m) => m.id === "t46")?.labels?.["omnia.section.week"], "s-omnia");
});

test("selection: each team root once", () => {
  const members = [{ id: "a", root: "a" }, { id: "b", root: "a" }, { id: "c", root: "c" }];
  assert.deepEqual(getSelectedRoots({ ids: ["b", "a", "c", "x"], members }), ["a", "c"]);
});

test("doc write: compare-and-set retries on a conflict with the new value, other errors throw", async () => {
  const doc = { value: { views: [] }, version: 3 };
  let raced = false;
  const call = async (method, params) => {
    if (method === "doc.get") return { value: doc.value, version: doc.version };
    if (!raced) {
      raced = true;
      doc.value = { views: [{ id: "other" }] };
      doc.version += 1;
    }
    if (params.version !== doc.version) throw new Error(`document "omnia.views" is at version ${doc.version}, not ${params.version}`);
    doc.value = params.value;
    doc.version += 1;
    return { version: doc.version };
  };
  const out = await updateDoc({ name: "omnia.views", call, change: (v) => ({ views: [...(v?.views ?? []), { id: "mine" }] }) });
  assert.deepEqual(out, { value: { views: [{ id: "other" }, { id: "mine" }] }, version: 5 });
  await assert.rejects(updateDoc({ name: "x", call: async (m) => { if (m === "doc.get") return { value: null, version: 0 }; throw new Error("socket closed"); }, change: (v) => v }), /socket closed/);
  await assert.rejects(updateDoc({ name: "x", tries: 2, call: async (m) => { if (m === "doc.get") return { value: null, version: 0 }; throw new Error("conflict"); }, change: (v) => v }), /conflict/);
});

// ── Faster views (slice 2.10) ──
import {
  getFilterView, getFilterViewName, getQuickView, readQuick, withQuickView, getPrevLens, keepQuick, getDropView, renameView, QUICK_COPY,
} from "../gh44-omnia/mods/gh44-desk/model/views.js";
import { getSidebarTree } from "../gh44-omnia/mods/gh44-desk/model/sidebar.js";
import { getRowTarget, getDeskDrop } from "../gh44-omnia/mods/gh44-desk/model/drop.js";

test("view from filter: one section with the tokens and a name rule, named from the rules, rest hidden", () => {
  const w = demoWorld();
  const tokens = [{ field: "status", op: "is", value: "needs" }, { field: "space", op: "not", value: "theme" }];
  const v = getFilterView({ tokens, query: " clean ", world: w, viewId: "v1", sectionId: "s1", viewCount: 1 });
  assert.equal(v.name, "Needs you · not gh44-theme · “clean”");
  assert.equal(v.rest, "hide");
  assert.equal(v.temp, undefined);
  assert.deepEqual(v.sections, [{ id: "s1", name: v.name, color: "sky", parentId: null, rules: [...tokens, { field: "name", op: "is", value: "clean" }] }]);
  // A space rule colors it; status words title-cased.
  const sp = getFilterView({ tokens: [{ field: "space", op: "is", value: "omnia" }, { field: "status", op: "is", value: "done" }], query: "", world: w, viewId: "v", sectionId: "s", viewCount: 0 });
  assert.equal(sp.sections[0].color, "seafoam");
  assert.equal(sp.name, "gh44-omnia · Done");
  assert.equal(getFilterView({ tokens: [], query: "  ", world: w, viewId: "v", sectionId: "s", viewCount: 0 }), null);
  assert.equal(getFilterViewName({ rules: [{ field: "lead", op: "is", value: "t41" }], world: w }), "Omnia redesign");
});

test("a saved filter view fills itself like an editor view", () => {
  const w = demoWorld();
  const v = getFilterView({ tokens: [{ field: "status", op: "is", value: "needs" }], query: "", world: w, viewId: "v1", sectionId: "s1", viewCount: 0 });
  const rows = getViewTree({ view: v, world: w, fold: {}, tab: null });
  assert.equal(rows[0].kind, "viewSection");
  const roots = rows.filter((r) => r.kind === "agent" && r.depth === 1 && !r.lead).map((r) => r.id);
  // Teams with an agent that needs you: Omnia redesign (clean-view) and learn tidy.
  assert.deepEqual(roots, ["t41", "t61"]);
  // The rest is hidden behind one quiet row.
  assert.equal(rows.at(-1).kind, "rest");
});

test("quick view: a temp one-section view of a team or a space, its rows without a section head", () => {
  const w = demoWorld();
  const team = getQuickView({ scope: "team", id: "t41", world: w, viewId: "q1", sectionId: "qs1" });
  assert.deepEqual(team, { id: "q1", name: "Omnia redesign", temp: true, rest: "hide", sections: [{ id: "qs1", name: "Omnia redesign", color: "seafoam", parentId: null, rules: [{ field: "lead", op: "is", value: "t41" }] }] });
  const rows = getViewTree({ view: team, world: w, fold: {}, tab: null });
  assert.deepEqual(rows.map((r) => r.id), ["t41", "t42", "t43", "t44", "t45"]);
  const space = getQuickView({ scope: "space", id: "theme", world: w, viewId: "q2", sectionId: "qs2" });
  assert.equal(space.name, "gh44-theme");
  assert.equal(space.sections[0].color, "rose");
  assert.deepEqual(space.sections[0].rules, [{ field: "space", op: "is", value: "theme" }]);
  assert.equal(getQuickView({ scope: "team", id: "nope", world: w, viewId: "q", sectionId: "s" }), null);
});

test("quick view lifecycle: shown only while it is the lens, the bar above, Keep saves it, Discard goes back", () => {
  const w = demoWorld();
  const view = getQuickView({ scope: "team", id: "t41", world: w, viewId: "q1", sectionId: "qs1" });
  const quick = readQuick({ view, prevLens: "status" });
  assert.equal(quick.view.temp, true);
  assert.equal(readQuick(null), null);
  assert.equal(readQuick({ view: "junk" }), null);
  const saved = [demoWeek];
  // The lens on it: the quick view joins the list (last, so ⌥4 here); away from it, it is gone.
  assert.deepEqual(withQuickView({ views: saved, quick, lens: "q1" }).map((v) => v.id), ["week", "q1"]);
  assert.deepEqual(withQuickView({ views: saved, quick, lens: "spaces" }).map((v) => v.id), ["week"]);
  assert.equal(withQuickView({ views: [...saved, { ...view, temp: undefined }], quick, lens: "q1" }).length, 2);
  // The tree: the dashed bar first, then its team without a section head.
  const tree = getSidebarTree({ world: w, fold: { "sec:spaces": true }, lens: "q1", views: withQuickView({ views: saved, quick, lens: "q1" }) });
  const at = tree.findIndex((r) => r.key === "sec-agents");
  const { guide: _guide, ...bar } = tree[at + 1];
  assert.deepEqual(bar, { kind: "quickBar", key: "quick-bar", depth: 0, viewId: "q1", text: QUICK_COPY.bar });
  assert.equal(tree[at + 2].id, "t41");
  // The menu marks it.
  assert.equal(getLensMenu({ lens: "q1", views: withQuickView({ views: saved, quick, lens: "q1" }) }).find((i) => i.key === "view-q1").label, "Omnia redesign · quick view");
  // Discard goes back to where it came from; a new view made from a quick view goes back past it.
  assert.equal(getPrevLens({ lens: "q1", quick }), "status");
  assert.equal(getPrevLens({ lens: "week", quick }), "week");
  // Keep: saved last, not temp, with ⌥n.
  const kept = keepQuick({ views: saved, quick });
  assert.deepEqual(kept.views.map((v) => v.id), ["week", "q1"]);
  assert.equal(kept.view.temp, undefined);
  assert.equal(kept.toast, "Kept “Omnia redesign” as a view. ⌥4 opens it.");
  assert.deepEqual(toViewsDoc(kept.views).views.map((v) => v.id), ["week", "q1"]);
});

test("quick view items: on a lead's row and a space's menu in Sections only", () => {
  const w = demoWorld();
  const lead = w.members.find((m) => m.id === "t41");
  assert.ok(getRowMenu({ member: lead, members: w.members, side: "sections", canQuickView: true }).some((i) => i.key === "quickTeam"));
  assert.ok(!getRowMenu({ member: lead, members: w.members, side: "merged", canQuickView: true }).some((i) => i.key === "quickTeam"));
  const space = getSpaceMenu({ space: "omnia", members: w.members, side: "sections", canQuickView: true });
  assert.deepEqual(space.find((i) => i.key === "quickSpace")?.action, { kind: "quickView", scope: "space", id: "omnia" });
});

test("view from drop: the Agents header takes a drag, the view holds the agent's team", () => {
  const w = demoWorld();
  const tree = getSidebarTree({ world: w, fold: {}, lens: "spaces", views: [] });
  const head = tree.find((r) => r.key === "sec-agents");
  assert.deepEqual(getRowTarget({ row: head, lens: "spaces" }), { kind: "newView" });
  assert.equal(getRowTarget({ row: tree.find((r) => r.key === "sec-terms"), lens: "spaces" }), null);
  const drop = getDeskDrop({ drag: { id: "t43" }, target: { kind: "newView" }, members: w.members });
  assert.equal(drop.hint, "New view with Omnia redesign's team");
  const made = getDropView({ id: "t43", world: w, viewId: "v9", sectionId: "s9" });
  assert.deepEqual(made.view, { id: "v9", name: "Omnia redesign", rest: "show", sections: [{ id: "s9", name: "Omnia redesign", color: "seafoam", parentId: null }] });
  assert.equal(made.root, "t41");
  assert.equal(made.toast, "New view with Omnia redesign's team. Name it, then drag more teams in.");
  assert.equal(getDropView({ id: "t46", world: w, viewId: "v", sectionId: "s" }).toast, "New view with fix new-agent focus. Name it, then drag more teams in.");
  assert.equal(getDropView({ id: "nope", world: w, viewId: "v", sectionId: "s" }), null);
  // Filed by its label, it shows in its section.
  const filed = getDeskWorld(withDemoViews({ input: getDemoInput({ now: 0 }), base: DEMO_B.membership, demo: { views: null, member: { v9: { t41: "s9" } } } }));
  const rows = getViewTree({ view: made.view, world: filed, fold: {}, tab: null });
  assert.deepEqual(rows.filter((r) => r.kind === "agent" && !r.lead).map((r) => r.id).slice(0, 1), ["t41"]);
  assert.equal(rows.find((r) => r.kind === "stateGroup")?.name, "Unsorted");
});

test("naming a new view: ↵ or leaving keeps a new name, esc or the same name changes nothing", () => {
  const one = { id: "v", name: "Omnia redesign", rest: "show", sections: [{ id: "s", name: "Omnia redesign", color: "sky", parentId: null }] };
  const out = renameView({ views: [demoWeek, one], id: "v", name: " Sprint 42 ", isKeep: true });
  assert.equal(out.status, "renamed");
  assert.equal(out.views[1].name, "Sprint 42");
  assert.equal(out.views[1].sections[0].name, "Sprint 42");
  assert.equal(out.views[0], demoWeek);
  assert.deepEqual(renameView({ views: [one], id: "v", name: "x", isKeep: false }), { status: "unchanged" });
  assert.deepEqual(renameView({ views: [one], id: "v", name: "  ", isKeep: true }), { status: "unchanged" });
  assert.deepEqual(renameView({ views: [one], id: "v", name: "Omnia redesign", isKeep: true }), { status: "unchanged" });
  // A section named otherwise keeps its name.
  const other = renameView({ views: [demoWeek], id: "week", name: "Next week", isKeep: true });
  assert.deepEqual(other.views[0].sections.map((s) => s.name), demoWeek.sections.map((s) => s.name));
});
