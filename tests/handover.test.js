import { test } from "node:test";
import assert from "node:assert/strict";
import { getImageRefs, getImageTask, getNewAgent, IMAGE_NOTE } from "../gh44-omnia/mods/gh44-agents/handover.js";

/** @param {{ text: string, ids: string[] }} params */
const spansOf = ({ text, ids }) => ids.map((id) => {
  const label = `[Image #${id.split(":")[1]}]`;
  const start = text.indexOf(label);
  return { range: { start, end: start + label.length }, token: { id, text: label, label } };
});

test("no images: nothing to write, the task as typed", () => {
  assert.deepEqual(getImageRefs({ task: "fix it", spans: [], numbers: [] }), []);
  assert.equal(getImageTask({ task: " fix it ", refs: [], files: [] }), "fix it");
});

test("images go in their order in the task, numbered in that order", () => {
  const task = "see [Image #3] and [Image #1] then [Image #4]";
  const spans = [
    ...spansOf({ text: task, ids: ["image:3", "image:1", "image:4"] }),
    { range: { start: 0, end: 3 }, token: { id: "file:a", text: "see" } },
  ];
  assert.deepEqual(getImageRefs({ task, spans, numbers: [1, 3, 4] }).map(({ number, as }) => ({ number, as })), [
    { number: 3, as: 1 }, { number: 1, as: 2 }, { number: 4, as: 3 },
  ]);
});

test("an image whose token turned back into text still goes, when the box holds its picture", () => {
  const task = "/gh44-plan [Image #1]  the icons\n\n\nand [Image #2] and [Image #7]";
  const refs = getImageRefs({ task, spans: spansOf({ text: task, ids: ["image:2"] }), numbers: [1, 2] });
  // #7 is text the box has no picture for: it stays as typed.
  assert.deepEqual(refs.map(({ number, as }) => ({ number, as })), [{ number: 1, as: 1 }, { number: 2, as: 2 }]);
});

test("Claude's task names each image by its file, with a note to open it", () => {
  const task = "  look at [Image #3] then [Image #1]  ";
  const refs = getImageRefs({ task, spans: spansOf({ text: task, ids: ["image:3", "image:1"] }), numbers: [1, 3] });
  assert.equal(
    getImageTask({ task, refs, files: ["/tmp/x/image-1.png", "/tmp/x/image-2.png"] }),
    `look at [Image #1: /tmp/x/image-1.png] then [Image #2: /tmp/x/image-2.png]\n\n${IMAGE_NOTE}`,
  );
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
