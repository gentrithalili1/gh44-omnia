import { test } from "node:test";
import assert from "node:assert/strict";
import { getLeadModel, getLeadPrompt } from "../gh44-omnia/mods/gh44-agents/leads.js";

const agent = (address, space, title = address) => ({ address, space, title });

test("an agent with live children is a lead; exited children don't count", () => {
  const { leads, leadOf } = getLeadModel({
    agents: [agent("t1", "a", "Checkout"), agent("t2", "a")],
    terminals: [{ address: "t1" }, { address: "t2" }, { address: "t5", parent: "t1", state: "live" }, { address: "t6", parent: "t1", state: "exited" }],
  });
  assert.deepEqual(leads, [{ address: "t1", space: "a", name: "Checkout", followers: ["t5"] }]);
  assert.equal(leadOf.get("t5"), "t1");
  assert.equal(leadOf.has("t6"), false);
});

test("an agent whose children are all gone is a plain agent again", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a")],
    terminals: [{ address: "t1" }, { address: "t5", parent: "t1", state: "exited" }],
  });
  assert.deepEqual(leads, []);
});

test("each lead follows its own children, in any space", () => {
  const { leads } = getLeadModel({
    agents: [agent("t1", "a"), agent("t2", "b")],
    terminals: [{ address: "t3", parent: "t1", state: "live" }, { address: "t4", parent: "t2", state: "live" }, { address: "t7", parent: "t1", state: "live" }],
  });
  assert.deepEqual(leads.map((l) => [l.address, l.followers]), [["t1", ["t3", "t7"]], ["t2", ["t4"]]]);
});

test("a lead's first message is the skill with the task", () => {
  assert.equal(getLeadPrompt({ task: "Split the checkout into 3 PRs" }), "/gh44-make-lead Split the checkout into 3 PRs");
  assert.equal(getLeadPrompt({ task: "" }), "/gh44-make-lead");
});
