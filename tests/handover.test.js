import { test } from "node:test";
import assert from "node:assert/strict";
import { getImageHandover, getNewAgent, getMissedImages } from "../gh44-omnia/mods/gh44-agents/handover.js";

/** @param {{ text: string, ids: string[] }} params */
const spansOf = ({ text, ids }) => ids.map((id) => {
  const label = `[Image #${id.split(":")[1]}]`;
  const start = text.indexOf(label);
  return { range: { start, end: start + label.length }, token: { id, text: label, label } };
});

test("no image tokens: nothing to hand over, the task as typed", () => {
  assert.deepEqual(getImageHandover({ task: "fix it", spans: [] }), { images: [], text: "fix it" });
});

test("images go in their order in the task, renumbered as Claude numbers its pastes", () => {
  const task = "see [Image #3] and [Image #1] then [Image #4]";
  const spans = [
    ...spansOf({ text: task, ids: ["image:3", "image:1", "image:4"] }),
    { range: { start: 0, end: 3 }, token: { id: "file:a", text: "see" } },
  ];
  assert.deepEqual(getImageHandover({ task, spans }), {
    images: [{ number: 3, as: 1 }, { number: 1, as: 2 }, { number: 4, as: 3 }],
    text: "see [Image #1] and [Image #2] then [Image #3]",
  });
});

test("our new agent, matched exactly: by the address its start printed, its new tab, or its folder", () => {
  const agents = [
    { address: "t1", space: "web", tab: "tab1", cwd: "/c/web", isLocal: true },
    { address: "vps:t9", space: "api", tab: "tab9", cwd: "/c/api", isLocal: false },
    { address: "t5", space: "api", tab: "tab5", cwd: "/c/api", isLocal: true },
    { address: "t6", space: "web", tab: "tab6", cwd: "/c/web/", isLocal: true },
  ];
  assert.equal(getNewAgent({ known: [], agents, match: { kind: "address", address: "t6" } }), "t6");
  assert.equal(getNewAgent({ known: [], agents, match: { kind: "address", address: "t7" } }), null);
  assert.equal(getNewAgent({ known: ["t1"], agents, match: { kind: "tab", space: "web", knownTabs: ["tab1"] } }), "t6");
  assert.equal(getNewAgent({ known: ["t1"], agents, match: { kind: "tab", space: "api", knownTabs: ["tab5"] } }), null);
  assert.equal(getNewAgent({ known: ["t1"], agents, match: { kind: "folder", folder: "/c/web" } }), "t6");
  assert.equal(getNewAgent({ known: ["t1"], agents, match: { kind: "folder", folder: "/c/api" } }), "t5");
  // An agent that was there before, or another machine's, is never ours.
  assert.equal(getNewAgent({ known: ["t1", "t5", "t6"], agents, match: { kind: "folder", folder: "/c/api" } }), null);
});

// The shapes main.js findNewAgent hands getNewAgent for a start on another machine (PR #94): an
// agent in the start's tab space counts as local there, and a new remote space becomes a tab match
// with no known tabs. The marking itself lives in main.js and is not importable here.
test("a new agent in a tab on another machine is found once it is marked as in the tab's space", () => {
  const agents = [
    { address: "vps:t1", space: "vps-web", tab: "tab1", cwd: "/c/web", isLocal: true },
    { address: "vps:t2", space: "vps-web", tab: "tab2", cwd: "/c/web", isLocal: true },
    { address: "vps:t3", space: "vps-api", tab: "tab3", cwd: "/c/api", isLocal: false },
  ];
  assert.equal(getNewAgent({ known: ["vps:t1"], agents, match: { kind: "tab", space: "vps-web", knownTabs: ["tab1"] } }), "vps:t2");
  // Another space's agent on that machine is not marked, so it is never the one.
  assert.equal(getNewAgent({ known: [], agents, match: { kind: "tab", space: "vps-api", knownTabs: [] } }), null);
  // Unmarked (a remote agent before findNewAgent's tab rule), the same tab start finds nothing.
  const unmarked = agents.map((a) => ({ ...a, isLocal: false }));
  assert.equal(getNewAgent({ known: ["vps:t1"], agents: unmarked, match: { kind: "tab", space: "vps-web", knownTabs: ["tab1"] } }), null);
});

test("a new space on another machine, as a tab match with no known tabs, takes its first new agent", () => {
  const agents = [
    { address: "vps:t1", space: "old", tab: "tab1", cwd: "/c/web", isLocal: false },
    { address: "vps:t7", space: "new-space", tab: "tab7", cwd: "/c/web", isLocal: true },
  ];
  assert.equal(getNewAgent({ known: ["vps:t1"], agents, match: { kind: "tab", space: "new-space", knownTabs: [] } }), "vps:t7");
  // An agent in it without a tab yet is not picked.
  assert.equal(getNewAgent({ known: [], agents: [{ ...agents[1], tab: null }], match: { kind: "tab", space: "new-space", knownTabs: [] } }), null);
});

test("a failure names the images Claude did not get: the failed one and every one after it", () => {
  const images = [{ number: 3, as: 1 }, { number: 1, as: 2 }, { number: 4, as: 3 }];
  assert.deepEqual(getMissedImages({ images, delivered: 1 }), "[Image #2], [Image #3]");
  assert.equal(getMissedImages({ images, delivered: 3 }), "");
});
