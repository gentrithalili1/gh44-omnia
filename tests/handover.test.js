import { test } from "node:test";
import assert from "node:assert/strict";
import { getImageTask, withoutImagePaths, getNewAgent, IMAGE_NOTE } from "../gh44-omnia/mods/gh44-agents/handover.js";

test("no images: the task as typed", () => {
  assert.equal(getImageTask(" fix it "), "fix it");
});

test("each pasted image keeps its file and is numbered in its order in the task, with a note to open it", () => {
  const task = "  look at [Image #3: /t/image-3.png] then [Image #1: /t/image-1.png]  ";
  assert.equal(getImageTask(task), `look at [Image #1: /t/image-3.png] then [Image #2: /t/image-1.png]\n\n${IMAGE_NOTE}`);
});

test("the image's path is in the task's text: a token turned back into text still reaches Claude", () => {
  // The regression: the box lost its picture and Claude got a bare [Image #2].
  assert.equal(getImageTask("[Image #2: /t/image-2.png] im still receiving these"), `[Image #1: /t/image-2.png] im still receiving these\n\n${IMAGE_NOTE}`);
});

test("an [Image #n] typed by hand has no file: it stays as typed and adds no note", () => {
  assert.equal(getImageTask("what is [Image #7]?"), "what is [Image #7]?");
});

test("the agent's name reads the task without the images' paths", () => {
  assert.equal(withoutImagePaths("[Image #2: /t/image-2.png] fix the toast"), "[Image #2] fix the toast");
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
