import { test } from "node:test";
import assert from "node:assert/strict";
import { SHARED_KEYS, NEW_AGENT_STALE_MS, focusOpenNewAgent } from "../gh44-omnia/mods/gh44-agents/stores.js";

// Other mods read these keys as they are written: a renamed one breaks the link between mods.
test("the shared keys keep their names", () => {
  assert.deepEqual(SHARED_KEYS, {
    newAgentOpen: "omnia.newAgent.open",
    newAgentFocus: "omnia.newAgent.focus",
    spaceFills: "omnia.space.fills",
    spaceParents: "omnia.space.parents",
    spaceRepos: "omnia.space.repos",
    machineNames: "omnia.machine.names",
    pickClosed: "omnia.pick.closed",
    rowStarted: "omnia.agents.rowStarted",
    toasts: "gh44.toasts",
    pickContext: "PickMenu",
    nameLabel: "omnia.name",
    leadLabel: "omnia.lead",
    roleLabel: "omnia.role",
    rankLabel: "omnia.rank",
    leadRole: "lead",
  });
});

/** @param {unknown} open */
const getStore = (open) => {
  /** @type {Record<string, unknown>} */
  const store = { [SHARED_KEYS.newAgentOpen]: open };
  return { store, shared: (/** @type {string} */ key) => store[key], setShared: (/** @type {string} */ key, /** @type {unknown} */ value) => { store[key] = value; } };
};

test("focusOpenNewAgent asks a live New agent box to take the keyboard", () => {
  const { store, shared, setShared } = getStore({ alive: Date.now() });
  assert.equal(focusOpenNewAgent({ shared, setShared }), true);
  assert.equal(typeof store[SHARED_KEYS.newAgentFocus], "number");
});

test("focusOpenNewAgent leaves a stale or missing box alone", () => {
  for (const open of [null, {}, { alive: Date.now() - NEW_AGENT_STALE_MS }]) {
    const { store, shared, setShared } = getStore(open);
    assert.equal(focusOpenNewAgent({ shared, setShared }), false);
    assert.equal(store[SHARED_KEYS.newAgentFocus], undefined);
  }
});
