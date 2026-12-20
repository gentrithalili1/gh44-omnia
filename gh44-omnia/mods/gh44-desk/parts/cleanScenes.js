// Render-check scenes of clean mode (slice 4.1), spread into parts/scenes.js. All on the demo world:
// Omnia redesign's tab with a member on the stage in Clean (the conductor selects the stage body's
// clean view; the terminal stays behind it).
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";
import { appHome } from "herdr";
import { getImageTask } from "../lib/agents/handover.js";
import { openImageViewer } from "../io/imageView.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// How long ago the scenes' question was asked, and their message sent (the reply has landed).
const QUESTION_AGO_MS = 2 * 60_000;
const SENT_AGO_MS = 5_000;

// Claude Code 2.1's menus (round 8, read from a scratch agent): a multi-select with one box ticked,
// and the second of several questions.
const RULE_LINE = "─".repeat(40);
const MULTI_SCREEN = [RULE_LINE, "  Ask · Checks", "", "  Which checks should I run before the PR?",
  "  ❯ 1. [✔] Typecheck", "           tsc over the mod", "    2. [ ] Unit tests", "           node --test tests/*.test.js",
  "    3. [ ] Render shots", "           tools/desk-shot.sh for the changed scenes", "    4. [ ] Type something else", "       Submit", "",
  "  ↑/↓ to navigate · space to toggle · esc to cancel"].join("\n");
const SEVERAL_SCREEN = [RULE_LINE, "  Ask  Scope ✔   Branch   Submit", "", "  Which branch should the PR target?",
  "  ❯ 1. main", "       The default branch", "    2. omnia-v2", "       The redesign branch", "    3. Type something else", "",
  "  ↑/↓ to navigate · ←/→ to switch · enter to select · esc to cancel"].join("\n");

// Round 8, images in Clean: a message with two pasted images and a local server's address. The
// first image is a file in the scratch home (desk-shot copies one there; without it the thumbnail
// says it is gone), the second one's folder was swept.
const SCENE_IMAGE = "clean-images-scene.png";
const getImagesText = () => getImageTask(`The frame loses its border when it wraps: compare [Image #1: ${appHome()}/${SCENE_IMAGE}] `
  + "with [Image #2: /tmp/omnia-images.gone/image-2.png]. The preview runs on localhost:4444, see https://github.com/o/r/pull/12.");

/**
 * @param {SceneTools & { focus: string, modes: Record<string, string>,
 *   questions?: Record<string, any>, sends?: Record<string, any[]> }} params
 */
const showClean = ({ run, writeStore, focus, modes, questions = {}, sends = {} }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: "overview" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run("layout.show", { id: "right" });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus }).tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "hl", value: null });
  writeStore({ name: "answerDemo", value: {} });
  writeStore({ name: "questionDemo", value: questions });
  writeStore({ name: "sendDemo", value: sends });
  writeStore({ name: "modes", value: modes });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const CLEAN_SCENES = {
  // 2 · clean-view in Clean (05 4.1: demo `2 · clean-view`): prompt band, replies, tools hidden.
  clean: (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  "clean-light": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  // The lead in Clean: a child report line, a list with code, the working line.
  "clean-lead": (tools) => showClean({ ...tools, focus: "t41", modes: { t41: "clean" } }),
  "clean-lead-light": (tools) => showClean({ ...tools, focus: "t41", modes: { t41: "clean" } }),
  // Slice 4.2: 2 · clean-view's permission as the comp's ask block (1, 2, 3, ⌘\ Open in terminal),
  // the input's placeholder naming the keys.
  "clean-permission": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  "clean-permission-light": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  // 3 · task-doc waits on a question menu (the demo's stand-in): one key per option.
  "clean-question": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS } } }),
  "clean-question-light": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS } } }),
  // A message sent from the input (demo: the comp's reply after 1.4 s), and an answered question.
  // Round 8, the answer dock: a multi-select and the second of several questions.
  "clean-multi": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS, screen: MULTI_SCREEN } } }),
  "clean-several": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS, screen: SEVERAL_SCREEN } } }),
  "clean-sent": (tools) => showClean({ ...tools, focus: "t42", modes: { t42: "clean" }, sends: { t42: [{ text: "Add the 1280px sizes to the audit", at: Date.now() - SENT_AGO_MS, isReplied: true }] } }),
  "clean-images": (tools) => showClean({ ...tools, focus: "t42", modes: { t42: "clean" }, sends: { t42: [{ text: getImagesText(), at: Date.now() - SENT_AGO_MS, isReplied: true }] } }),
  // The viewer over the window on the first image.
  "clean-images-viewer": (tools) => {
    showClean({ ...tools, focus: "t42", modes: { t42: "clean" }, sends: { t42: [{ text: getImagesText(), at: Date.now() - SENT_AGO_MS, isReplied: true }] } });
    openImageViewer({ files: [`${appHome()}/${SCENE_IMAGE}`, "/tmp/omnia-images.gone/image-2.png"], at: 0, from: "Your prompt to 1 · audit" });
  },
  "clean-answered": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS, answer: { key: "1", label: "hc doc", at: Date.now() - SENT_AGO_MS } } } }),
};
