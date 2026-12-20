import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getCleanBlocks, getInlineRuns, getPromptImages, getPromptRuns, getRunWords, getThumbSize, getViewerFit, getAddressLink, THUMB,
} from "../gh44-omnia/mods/gh44-desk/model/clean.js";
import { getImageTask } from "../gh44-omnia/mods/gh44-desk/lib/agents/handover.js";

const FILE_1 = "/var/folders/hr/x/T/omnia-images.abc/image-1.png";
const FILE_2 = "/var/folders/hr/x/T/omnia-images.abc/image-2.png";

test("a prompt shows its images as chips, without their paths or the line that tells Claude to open them", () => {
  const sent = getImageTask(`Fix the frame in [Image #1: ${FILE_1}] like [Image #2: ${FILE_2}]`);
  assert.deepEqual(getPromptImages(sent), {
    text: "Fix the frame in [Image #1] like [Image #2]",
    images: [{ n: 1, file: FILE_1 }, { n: 2, file: FILE_2 }],
  });
});

test("an image pasted in the terminal has no file: its chip stays, without a thumbnail", () => {
  assert.deepEqual(getPromptImages("see [Image #1]"), { text: "see [Image #1]", images: [] });
});

test("the prompt block carries its images", () => {
  const blocks = getCleanBlocks({ entries: [{ k: "user", text: getImageTask(`look [Image #1: ${FILE_1}]`) }], state: "idle" });
  assert.deepEqual(blocks, [{ kind: "prompt", id: "b0", lines: ["look [Image #1]"], command: null, images: [{ n: 1, file: FILE_1 }] }]);
});

test("a prompt line is words, web addresses as links and image chips; a chip never wraps apart", () => {
  const runs = getPromptRuns("Fix [Image #1] at localhost:3000 please");
  assert.deepEqual(runs, [
    { text: "Fix ", style: "plain" },
    { text: "[Image #1]", style: "image", n: 1 },
    { text: " at ", style: "plain" },
    { text: "localhost:3000", style: "link", href: "http://localhost:3000" },
    { text: " please", style: "plain" },
  ]);
  assert.deepEqual(getRunWords(runs).filter((w) => w.style === "image"), [{ text: "[Image #1]", style: "image", isSpaced: true, n: 1 }]);
});

test("a bare web address in a reply is a link: https, and a local server by its port", () => {
  assert.deepEqual(getInlineRuns("open http://localhost:4444 now."), [
    { text: "open ", style: "plain" },
    { text: "http://localhost:4444", style: "link", href: "http://localhost:4444" },
    { text: " now.", style: "plain" },
  ]);
  assert.deepEqual(getInlineRuns("running on localhost:4444/app, try it").find((r) => r.style === "link"), { text: "localhost:4444/app", style: "link", href: "http://localhost:4444/app" });
  assert.deepEqual(getInlineRuns("on 127.0.0.1:8080").find((r) => r.style === "link")?.href, "http://127.0.0.1:8080");
});

test("a code span that holds only an address is a link; other code stays code", () => {
  assert.deepEqual(getInlineRuns("see `http://localhost:4444`"), [
    { text: "see ", style: "plain" },
    { text: "http://localhost:4444", style: "link", href: "http://localhost:4444" },
  ]);
  assert.deepEqual(getInlineRuns("`npm run dev`"), [{ text: "npm run dev", style: "code" }]);
});

test("an address inside bold keeps its link, and markdown links are as before", () => {
  assert.deepEqual(getInlineRuns("**PR: https://github.com/o/r/pull/12**"), [
    { text: "PR: ", style: "strong" },
    { text: "https://github.com/o/r/pull/12", style: "link", href: "https://github.com/o/r/pull/12" },
  ]);
  assert.deepEqual(getInlineRuns("[#12](https://github.com/o/r/pull/12)"), [{ text: "#12", style: "link", href: "https://github.com/o/r/pull/12" }]);
});

test("words that only look like addresses are not links", () => {
  for (const text of ["omnia.localhost/agent/t2", "user@localhost:22", "a/localhost:3000", "localhost is fine"]) {
    assert.ok(!getInlineRuns(text).some((r) => r.style === "link"), text);
  }
});

test("a sentence's closing punctuation stays out of the address; a balanced ) stays in", () => {
  assert.deepEqual(getAddressLink("https://x.com/a)."), { text: "https://x.com/a", href: "https://x.com/a", rest: ")." });
  assert.deepEqual(getAddressLink("https://x.com/a_(b))"), { text: "https://x.com/a_(b)", href: "https://x.com/a_(b)", rest: ")" });
});

test("a thumbnail keeps the image whole within its height and width", () => {
  assert.deepEqual(getThumbSize({ width: 2472, height: 1810 }), { width: 120, height: THUMB.h });
  assert.deepEqual(getThumbSize({ width: 1461, height: 265 }), { width: THUMB.maxW, height: 48 });
  assert.deepEqual(getThumbSize({ width: 0, height: 0 }), { width: THUMB.h, height: THUMB.h });
});

test("the viewer fits an image in its area, never past its actual size", () => {
  assert.deepEqual(getViewerFit({ points: { width: 1236, height: 905 }, area: { width: 1000, height: 1000 } }), { width: 1000, height: 732, zoom: 81 });
  assert.deepEqual(getViewerFit({ points: { width: 400, height: 300 }, area: { width: 1000, height: 1000 } }), { width: 400, height: 300, zoom: 100 });
});
