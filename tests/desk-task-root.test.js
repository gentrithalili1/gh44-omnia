import { test } from "node:test";
import assert from "node:assert/strict";
import { getQuickTaskRoot } from "../gh44-omnia/mods/gh44-desk/model/taskRoot.js";

const agent = (address, extra = {}) => ({ address, state: "live", report: { app: "claude-code" }, labels: {}, ...extra });
const team = (root) => ({ kind: "team", root });
const shell = (term) => ({ kind: "shell", term });

test("a lead's tab, or a shell tab its agent was started in, names the task from the terminal", () => {
  const labels = { "omnia.task": "x" };
  const terminals = [agent("t1", { labels })];
  const root = { status: "root", root: { id: "t1", labels } };
  assert.deepEqual(getQuickTaskRoot({ tab: team("t1"), terminals }), root);
  assert.deepEqual(getQuickTaskRoot({ tab: shell("t1"), terminals }), root);
});

test("a plain terminal has no task", () => {
  assert.deepEqual(getQuickTaskRoot({ tab: shell("t2"), terminals: [{ address: "t2", state: "live", labels: {} }] }), { status: "none" });
});

test("the world tells when the agent has a lead, by its parent or its omnia.lead label, or ended", () => {
  const led = { status: "unknown" };
  for (const tab of [team("t2"), shell("t2")]) {
    assert.deepEqual(getQuickTaskRoot({ tab, terminals: [agent("t2", { parent: "t1" })] }), led);
    assert.deepEqual(getQuickTaskRoot({ tab, terminals: [agent("t2", { labels: { "omnia.lead": "t1" } })] }), led);
    assert.deepEqual(getQuickTaskRoot({ tab, terminals: [agent("t2", { state: "finished" })] }), led);
    assert.equal(getQuickTaskRoot({ tab, terminals: [agent("t2", { parent: "t1", labels: { "omnia.lead": "none" } })] }).status, "root");
  }
});
