import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAgents, getAgentsLayout, getFoldIds, getViewChoices, getViewLabel, UNSORTED_SECTION } from "../gh44-omnia/mods/gh44-agents/groupAgents.js";

const agent = (address, space, { status = "idle", pinned = false, tab = `tab-${address}`, tabName = "1" } = {}) => ({
  address, space, status, pinned, tab, tab_name: tabName,
});
const lead = (address, space, followers = []) => ({ address, space, name: `lead ${address}`, followers });
const SPACES = [
  { id: "a", name: "A", machine: null },
  { id: "b", name: "B", machine: null },
  { id: "c", name: "C", machine: null },
  { id: "vps/d", name: "D", machine: "vps" },
];

// A row as "address", a lead as "👑address", "+" when it names its space, children in brackets.
const rowShape = (r) => {
  const own = `${r.kind === "lead" ? `👑${r.lead.address}` : r.agent.address}${r.isCross ? "+" : ""}`;
  return r.kind === "lead" && r.children.length ? [own, r.children.map(rowShape)] : own;
};
// A group as [id, title, count, rows], with its inner groups after when it has some.
const shape = (groups) => groups.map((g) => (g.groups.length ? [g.id, g.title, g.count, shape(g.groups)] : [g.id, g.title, g.count, g.rows.map(rowShape)]));

const agents = [
  agent("t1", "a", { status: "working" }),
  agent("t2", "a", { pinned: true }),
  agent("t3", "a", { status: "blocked" }),
  agent("t4", "b", { status: "done" }),
  agent("t5", "b"),
];
const group = (over) => groupAgents({ agents, leads: [], spaces: SPACES, machines: [], ...over });

test("the view is By status until someone picks another", () => {
  assert.equal(getAgentsLayout({ saved: undefined }), "status");
  assert.equal(getAgentsLayout({ saved: "space" }), "space");
  assert.equal(getAgentsLayout({ saved: "lead" }), "lead");
  assert.equal(getAgentsLayout({ saved: "machine" }), "machine");
  assert.equal(getAgentsLayout({ saved: "priority" }), "status");
});

test("By status: Pinned, then Needs you, Done, Working, Idle; a lead sits in its status group; every row names its space", () => {
  assert.deepEqual(shape(group({ layout: "status", leads: [lead("t5", "b", ["t4"])] }).groups), [
    ["pinned", "Pinned", 1, ["t2+"]],
    ["status:blocked", "Needs you", 1, ["t3+"]],
    ["status:done", "Done", 1, ["t4+"]],
    ["status:working", "Working", 1, ["t1+"]],
    ["status:idle", "Idle", 1, ["👑t5+"]],
  ]);
});

test("By space: each lead first with the agents it follows under it, then the rest; pinned stay in their space", () => {
  assert.deepEqual(shape(group({ layout: "space", leads: [lead("t3", "a", ["t1"])] }).groups), [
    ["space:a", "A", 3, [["👑t3", ["t1"]], "t2"]],
    ["space:b", "B", 2, ["t4", "t5"]],
  ]);
});

test("By lead: the lead is the group, its agents under it; then No lead with everyone else, naming their space", () => {
  const { groups } = group({ layout: "lead", leads: [lead("t3", "a", ["t1"]), lead("t5", "b")] });
  assert.deepEqual(shape(groups), [
    ["lead:t3", "lead t3", 1, ["t1+"]],
    ["lead:t5", "lead t5", 0, []],
    ["noLead", "No lead", 2, ["t2+", "t4+"]],
  ]);
  assert.equal(groups[0].lead?.address, "t3");
  assert.equal(groups[0].space, "a");
});

test("By machine: machine, its spaces, their agents with leads first", () => {
  const remote = [...agents, agent("vps/t7", "vps/d")];
  const machines = [{ id: null, name: "MacBook" }, { id: "vps", name: "vps" }, { id: "idle-box", name: "idle-box" }];
  assert.deepEqual(shape(group({ agents: remote, layout: "machine", leads: [lead("t3", "a", ["t1"])], machines }).groups), [
    ["machine:local", "MacBook", 5, [
      ["space:a", "A", 3, [["👑t3", ["t1"]], "t2"]],
      ["space:b", "B", 2, ["t4", "t5"]],
    ]],
    ["machine:vps", "vps", 1, [["space:vps/d", "D", 1, ["vps/t7"]]]],
  ]);
});

test("navigation follows what is shown, top to bottom, leads included where they show", () => {
  const leads = [lead("t3", "a", ["t1"])];
  assert.deepEqual(group({ layout: "status", leads }).order, ["t2", "t3", "t4", "t1", "t5"]);
  assert.deepEqual(group({ layout: "space", leads }).order, ["t3", "t1", "t2", "t4", "t5"]);
  assert.deepEqual(group({ layout: "lead", leads }).order, ["t3", "t1", "t2", "t4", "t5"]);
});

test("a follower in another space stays in its own space, tagged with its lead; By lead lists it under the lead", () => {
  const ready = lead("t3", "a", ["t1", "t4"]);
  const bySpace = group({ layout: "space", leads: [ready] });
  assert.deepEqual(shape(bySpace.groups), [
    ["space:a", "A", 3, [["👑t3", ["t1"]], "t2"]],
    ["space:b", "B", 2, ["t4", "t5"]],
  ]);
  const t4 = bySpace.groups[1].rows[0];
  assert.equal(t4.kind === "agent" && t4.lead?.address, "t3");
  const leadRow = bySpace.groups[0].rows[0];
  assert.deepEqual(leadRow.kind === "lead" && leadRow.followers.map((a) => a.address), ["t1", "t4"]);
  assert.deepEqual(shape(group({ layout: "lead", leads: [ready] }).groups)[0], ["lead:t3", "lead t3", 2, ["t1+", "t4+"]]);
});

test("a worktree space nests under its main space in By space, which counts its agents", () => {
  const spaces = [...SPACES, { id: "w", name: "W", machine: null, parent: "a" }];
  const grouped = group({ agents: [...agents, agent("t6", "w")], spaces, layout: "space" }).groups;
  assert.deepEqual(grouped.map((g) => g.id), ["space:a", "space:b"]);
  const a = grouped[0];
  assert.equal(a.count, 4);
  assert.deepEqual(a.groups.map((g) => [g.id, g.isWorktree, g.rows.map(rowShape)]), [["space:w", true, ["t6"]]]);
});

test("a worktree's main space shows with no agents of its own; By machine nests the same way", () => {
  const spaces = [...SPACES, { id: "w", name: "W", machine: null, parent: "c" }];
  const grouped = group({ agents: [agent("t6", "w")], spaces, layout: "machine", machines: [{ id: null, name: "Mac" }] }).groups;
  assert.deepEqual(grouped[0].groups.map((g) => [g.id, g.count, g.rows.length, g.groups.map((w) => w.id)]), [["space:c", 1, 0, ["space:w"]]]);
});

test("a parent on another machine, or missing, leaves the worktree on its own", () => {
  const spaces = [...SPACES, { id: "w", name: "W", machine: null, parent: "vps/d" }, { id: "x", name: "X", machine: null, parent: "gone" }];
  const grouped = group({ agents: [agent("t6", "w"), agent("t7", "x")], spaces, layout: "space" }).groups;
  assert.deepEqual(grouped.map((g) => g.id), ["space:w", "space:x"]);
});

test("Collapse all folds every group, nested worktree and lead with agents the view shows", () => {
  const spaces = [...SPACES, { id: "w", name: "W", machine: null, parent: "a" }];
  const { groups } = group({ agents: [...agents, agent("t6", "w")], spaces, layout: "space", leads: [lead("t3", "a", ["t1"])] });
  assert.deepEqual(getFoldIds({ groups }), ["space:a", "fold:t3", "space:w", "space:b"]);
  assert.deepEqual(getFoldIds({ groups, folded: new Set(["space:a"]) }), ["space:a", "space:b"]);
});

test("Collapse all and Expand all reach a lead whose only agents are its sub-agents", () => {
  const { groups } = group({ agents, layout: "space", leads: [lead("t3", "a", [])] });
  assert.deepEqual(getFoldIds({ groups }), ["space:a", "space:b"]);
  assert.deepEqual(getFoldIds({ groups, hasSubAgents: (address) => address === "t3" }), ["space:a", "fold:t3", "space:b"]);
});

const SPRINT = { id: "v1", name: "Sprint", sections: [{ id: "s1", name: "Review", color: "ansi4", parentId: null }, { id: "s2", name: "Ship", color: "ansi2", parentId: null }] };
const inSection = (address, space, sectionId, rank) => ({
  ...agent(address, space), labels: { "omnia.section.v1": sectionId, ...(rank === undefined ? {} : { "omnia.rank.v1": String(rank) }) },
});

test("a custom view is picked by its id; an unknown id falls back to By status", () => {
  assert.equal(getAgentsLayout({ saved: "custom:v1", views: [SPRINT] }), "custom:v1");
  assert.equal(getAgentsLayout({ saved: "custom:gone", views: [SPRINT] }), "status");
  assert.equal(getAgentsLayout({ saved: "custom:v1" }), "status");
});

test("a custom view: its sections in order, rows by rank, then Unsorted with the rest; every row names its space", () => {
  const labeled = [
    agent("t1", "a"),
    inSection("t2", "a", "s2", 1),
    inSection("t3", "b", "s1", 2.5),
    inSection("t4", "b", "s1", 0.5),
    inSection("t5", "a", "gone", 1),
    inSection("vps/t7", "vps/d", "s1"),
  ];
  const { groups, order } = group({ agents: labeled, layout: "custom:v1", views: [SPRINT], leads: [lead("t2", "a", ["t1"])] });
  assert.deepEqual(shape(groups), [
    ["section:s1", "Review", 3, ["t4+", "t3+", "vps/t7+"]],
    ["section:s2", "Ship", 1, ["👑t2+"]],
    ["unsorted:v1", "Unsorted", 2, ["t1+", "t5+"]],
  ]);
  assert.deepEqual(groups.map((g) => g.color), ["ansi4", "ansi2", null]);
  assert.deepEqual(groups.map((g) => g.sectionId), ["s1", "s2", UNSORTED_SECTION]);
  assert.deepEqual(order, ["t4", "t3", "vps/t7", "t2", "t1", "t5"]);
});

test("a custom view shows its sections and Unsorted even when empty", () => {
  assert.deepEqual(shape(group({ agents: [], layout: "custom:v1", views: [SPRINT] }).groups), [
    ["section:s1", "Review", 0, []],
    ["section:s2", "Ship", 0, []],
    ["unsorted:v1", "Unsorted", 0, []],
  ]);
});

test("the view menu: the four built-in views on ⌃1 to ⌃4, then each custom view on ⌃5 up to ⌃9", () => {
  const views = Array.from({ length: 6 }, (_, i) => ({ id: `v${i + 1}`, name: `View ${i + 1}`, sections: [] }));
  assert.deepEqual(getViewChoices(views).map((c) => [c.id, c.label, c.shortcut, c.isCustom]), [
    ["status", "By status", 1, false],
    ["space", "By space", 2, false],
    ["lead", "By lead", 3, false],
    ["machine", "By machine", 4, false],
    ["custom:v1", "View 1", 5, true],
    ["custom:v2", "View 2", 6, true],
    ["custom:v3", "View 3", 7, true],
    ["custom:v4", "View 4", 8, true],
    ["custom:v5", "View 5", 9, true],
    ["custom:v6", "View 6", null, true],
  ]);
});

test("the header names the picked view; a custom view by its name, an unnamed one as Untitled view", () => {
  assert.equal(getViewLabel({ layout: "custom:v1", views: [SPRINT] }), "Sprint");
  assert.equal(getViewLabel({ layout: "custom:v1", views: [{ ...SPRINT, name: " " }] }), "Untitled view");
  assert.equal(getViewLabel({ layout: "lead", views: [SPRINT] }), "By lead");
});

test("each custom view folds its own Unsorted; built-in views' groups have no section", () => {
  const other = { id: "v2", name: "Other", sections: [] };
  const views = [SPRINT, other];
  assert.deepEqual(group({ layout: "custom:v2", views }).groups.map((g) => g.id), ["unsorted:v2"]);
  assert.deepEqual(getFoldIds({ groups: group({ layout: "custom:v1", views }).groups }), ["section:s1", "section:s2", "unsorted:v1"]);
  assert.ok(group({ layout: "status" }).groups.every((g) => g.sectionId === null));
});

test("a custom view nests subsections after a section's own agents; a section counts its subsections' agents", () => {
  const view = { ...SPRINT, sections: [...SPRINT.sections, { id: "s3", name: "Blocked", color: "ansi3", parentId: "s1" }, { id: "s4", name: "Waiting", color: "ansi5", parentId: "s3" }] };
  const labeled = [inSection("t1", "a", "s1", 1), inSection("t3", "a", "s3", 1), inSection("t4", "b", "s4", 2), inSection("t5", "b", "s4", 1)];
  const { groups, order } = group({ agents: labeled, layout: "custom:v1", views: [view] });
  const [review] = groups;
  assert.deepEqual(groups.map((g) => [g.id, g.count]), [["section:s1", 4], ["section:s2", 0], ["unsorted:v1", 0]]);
  assert.deepEqual(review.rows.map((r) => r.agent.address), ["t1"]);
  assert.deepEqual(review.groups.map((g) => [g.id, g.count, g.rows.map((r) => r.agent.address)]), [["section:s3", 3, ["t3"]]]);
  assert.deepEqual(review.groups[0].groups.map((g) => [g.id, g.rows.map((r) => r.agent.address)]), [["section:s4", ["t5", "t4"]]]);
  assert.deepEqual(order, ["t1", "t3", "t5", "t4"]);
});

const ranked = (address, space, rank, over = {}) => ({ ...agent(address, space, over), labels: rank === null ? {} : { "omnia.rank": String(rank) } });

test("By space, By machine and By lead order each group's rows by omnia.rank, unranked after in today's order", () => {
  const list = [ranked("t1", "a", null), ranked("t2", "a", 2), ranked("t3", "a", 1), ranked("t4", "a", null), ranked("t5", "vps/d", null)];
  const machines = [{ id: null, name: "Here" }, { id: "vps", name: "VPS" }];
  assert.deepEqual(shape(groupAgents({ agents: list, leads: [], spaces: SPACES, machines, layout: "space" }).groups)[0], ["space:a", "A", 4, ["t3", "t2", "t1", "t4"]]);
  assert.deepEqual(shape(groupAgents({ agents: list, leads: [], spaces: SPACES, machines, layout: "machine" }).groups)[0], ["machine:local", "Here", 4, [["space:a", "A", 4, ["t3", "t2", "t1", "t4"]]]]);
  const byLead = groupAgents({ agents: list, leads: [lead("t5", "vps/d", ["t1", "t2", "t3"])], spaces: SPACES, machines, layout: "lead" });
  assert.deepEqual(shape(byLead.groups), [
    ["lead:t5", "lead t5", 3, ["t3+", "t2+", "t1+"]],
    ["noLead", "No lead", 1, ["t4+"]],
  ]);
  assert.deepEqual(groupAgents({ agents: list, leads: [], spaces: SPACES, machines, layout: "space" }).order, ["t3", "t2", "t1", "t4", "t5"]);
});

test("a lead's row takes its place among its space's rows by rank; the agents under it are ordered by rank too", () => {
  const list = [ranked("t1", "a", null), ranked("t2", "a", 1), ranked("t3", "a", 3), ranked("t4", "a", 2), ranked("t5", "a", 1)];
  assert.deepEqual(shape(groupAgents({ agents: list, leads: [lead("t1", "a", ["t3", "t4"])], spaces: SPACES, machines: [], layout: "space" }).groups), [
    ["space:a", "A", 5, ["t2", "t5", ["👑t1", ["t4", "t3"]]]],
  ]);
});

test("By status keeps its recency order and custom views their own rank, whatever omnia.rank says", () => {
  const list = [ranked("t1", "a", 3), ranked("t2", "a", 1), ranked("t3", "a", 2)];
  assert.deepEqual(shape(groupAgents({ agents: list, leads: [], spaces: SPACES, machines: [], layout: "status" }).groups), [["status:idle", "Idle", 3, ["t1+", "t2+", "t3+"]]]);
  const views = [{ id: "v", name: "V", sections: [{ id: "s", name: "S", color: "ansi4", parentId: null }] }];
  const inView = list.map((a, i) => ({ ...a, labels: { ...a.labels, "omnia.section.v": "s", "omnia.rank.v": String(i) } }));
  assert.deepEqual(shape(groupAgents({ agents: inView, leads: [], spaces: SPACES, machines: [], views, layout: "custom:v" }).groups)[0], ["section:s", "S", 3, ["t1+", "t2+", "t3+"]]);
});
