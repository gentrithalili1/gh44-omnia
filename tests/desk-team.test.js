import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getTeamMembers, getLabel, getChildren, getRootOf, getTeam, getRoots, getTeams, isLead, getNextN, getNumber,
} from "../gh44-omnia/mods/gh44-desk/model/team.js";

/** @param {string} address @param {Record<string, unknown>} [extra] */
const term = (address, extra = {}) => ({ address, name: address, state: "live", parent: null, labels: {}, ...extra });

test("the omnia.lead label wins over the hc parent; omnia.lead=none leaves it", () => {
  const members = getTeamMembers({ terminals: [
    term("t1"), term("t2"),
    term("t3", { parent: "t1", labels: { "omnia.lead": "t2" } }),
    term("t4", { parent: "t1", labels: { "omnia.lead": "none" } }),
    term("t5", { parent: "t1" }),
  ] });
  assert.deepEqual(members.map((m) => [m.id, m.lead]), [["t1", null], ["t2", null], ["t3", "t2"], ["t4", null], ["t5", "t1"]]);
});

test("numbers from omnia.n, names from omnia.name over the terminal's name, labels as n · name", () => {
  const [lead, child] = getTeamMembers({ terminals: [
    term("t1", { name: "lead", labels: { "omnia.role": "lead" } }),
    term("t2", { name: "fix", parent: "t1", labels: { "omnia.n": "3", "omnia.name": "fix-login" } }),
  ] });
  assert.equal(getLabel(lead), "lead");
  assert.equal(getLabel(child), "3 · fix-login");
  assert.equal(lead.isLeadRole, true);
  assert.equal(getNumber({ "omnia.n": "0" }), null);
  assert.equal(getNumber({ "omnia.n": "x" }), null);
  assert.equal(getNumber(null), null);
});

test("children sort by number; teams list root then children in tree order", () => {
  const members = getTeamMembers({ terminals: [
    term("t1"),
    term("t4", { parent: "t1", labels: { "omnia.n": "2" } }),
    term("t3", { parent: "t1", labels: { "omnia.n": "1" } }),
    term("t5", { parent: "t3", labels: { "omnia.n": "1" } }),
    term("t9"),
  ] });
  assert.deepEqual(getChildren({ members, id: "t1" }).map((m) => m.id), ["t3", "t4"]);
  assert.deepEqual(getTeam({ members, root: "t1" }).map((m) => [m.id, m.depth]), [["t1", 0], ["t3", 1], ["t5", 2], ["t4", 1]]);
  assert.equal(getRootOf({ members, id: "t5" }), "t1");
  assert.equal(getRootOf({ members, id: "nope" }), null);
  assert.deepEqual(getRoots({ members }).map((m) => m.id), ["t1", "t9"]);
  assert.deepEqual(getTeams({ members }).map((t) => [t.root, t.members.length]), [["t1", 4], ["t9", 1]]);
  assert.deepEqual(getTeam({ members, root: "nope" }), []);
});

test("a closed lead leaves its children as roots; finished terminals are not members", () => {
  const members = getTeamMembers({ terminals: [
    term("t1", { state: "finished" }),
    term("t2", { parent: "t1", labels: { "omnia.n": "1" } }),
    term("t3", { parent: "t1", labels: { "omnia.n": "2" } }),
  ] });
  assert.deepEqual(members.map((m) => [m.id, m.lead]), [["t2", null], ["t3", null]]);
  assert.deepEqual(getRoots({ members }).map((m) => m.id), ["t2", "t3"]);
});

test("a lead-label loop still has one root, the same from both sides", () => {
  const members = getTeamMembers({ terminals: [term("tb", { labels: { "omnia.lead": "ta" } }), term("ta", { labels: { "omnia.lead": "tb" } })] });
  assert.equal(getRootOf({ members, id: "ta" }), "ta");
  assert.equal(getRootOf({ members, id: "tb" }), "ta");
  assert.deepEqual(getRoots({ members }).map((m) => m.id), ["ta"]);
  assert.deepEqual(getTeam({ members, root: "ta" }).map((m) => m.id), ["ta", "tb"]);
  // An agent can't lead itself.
  assert.equal(getTeamMembers({ terminals: [term("t1", { labels: { "omnia.lead": "t1" } })] })[0].lead, null);
});

test("leads: live children or the lead role; the next number never reuses one", () => {
  const members = getTeamMembers({ terminals: [
    term("t1"), term("t2", { labels: { "omnia.role": "lead" } }), term("t3"),
    term("t4", { parent: "t1", labels: { "omnia.n": "1" } }),
    term("t5", { parent: "t1", labels: { "omnia.n": "4" } }),
  ] });
  assert.equal(isLead({ members, id: "t1" }), true);
  assert.equal(isLead({ members, id: "t2" }), true);
  assert.equal(isLead({ members, id: "t3" }), false);
  assert.equal(getNextN({ members, lead: "t1" }), 5);
  assert.equal(getNextN({ members, lead: "t1", leadLabels: { "omnia.children": "7" } }), 8);
  assert.equal(getNextN({ members, lead: "t2" }), 1);
});
