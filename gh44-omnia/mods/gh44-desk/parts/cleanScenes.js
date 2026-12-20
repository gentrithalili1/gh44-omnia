// Render-check scenes of clean mode (slice 4.1), spread into parts/scenes.js. All on the demo world:
// Omnia redesign's tab with a member on the stage in Clean (the conductor selects the stage body's
// clean view; the terminal stays behind it).
import { openTeam } from "../model/tabs.js";
import { getStoreDefault } from "../store.js";

/** @typedef {import("./scenes.js").SceneTools} SceneTools */

// How long ago the scenes' question was asked, and their message sent (the reply has landed).
const QUESTION_AGO_MS = 2 * 60_000;
const SENT_AGO_MS = 5_000;

/**
 * @param {SceneTools & { focus: string, layout?: string, isRightOpen?: boolean, modes: Record<string, string>,
 *   questions?: Record<string, any>, sends?: Record<string, any[]> }} params
 */
const showClean = ({ run, writeStore, focus, layout = "stage", isRightOpen = true, modes, questions = {}, sends = {} }) => {
  writeStore({ name: "collapsed", value: false });
  writeStore({ name: "right", value: isRightOpen ? "overview" : "closed" });
  run("layout.select", { stack: "side", child: "sidebar" });
  run("layout.resize", { id: "side", px: 272 });
  run(isRightOpen ? "layout.show" : "layout.hide", { id: "right" });
  writeStore({ name: "fold", value: getStoreDefault("fold") });
  writeStore({ name: "tabs", value: openTeam({ tabs: [], active: null, root: "t41", focus, layout }).tabs });
  writeStore({ name: "active", value: "team:t41" });
  writeStore({ name: "toasts", value: [] });
  writeStore({ name: "hl", value: null });
  writeStore({ name: "answerDemo", value: {} });
  writeStore({ name: "questionDemo", value: questions });
  writeStore({ name: "sendDemo", value: sends });
  writeStore({ name: "modes", value: modes });
  writeStore({ name: "lastMode", value: "clean" });
};

/** @type {Record<string, (tools: SceneTools) => void>} */
export const CLEAN_SCENES = {
  // 2 · clean-view in Clean (05 4.1: demo `2 · clean-view`): prompt band, replies, tools hidden.
  clean: (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  "clean-light": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  // The lead in Clean: a child report line, a list with code, the working line.
  "clean-lead": (tools) => showClean({ ...tools, focus: "t41", modes: { t41: "clean" } }),
  "clean-lead-light": (tools) => showClean({ ...tools, focus: "t41", modes: { t41: "clean" } }),
  // Grid with two members in Clean beside terminals (per-member mode, 03 §4.7).
  "clean-grid": (tools) => showClean({ ...tools, focus: "t41", layout: "grid", isRightOpen: false, modes: { t41: "clean", t43: "clean" } }),
  // Slice 4.2: 2 · clean-view's permission as the comp's ask block (1, 2, 3, ⌘\ Open in terminal),
  // the input's placeholder naming the keys.
  "clean-permission": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  "clean-permission-light": (tools) => showClean({ ...tools, focus: "t43", modes: { t43: "clean" } }),
  // 3 · task-doc waits on a question menu (the demo's stand-in): one key per option.
  "clean-question": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS } } }),
  "clean-question-light": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS } } }),
  // A message sent from the input (demo: the comp's reply after 1.4 s), and an answered question.
  "clean-sent": (tools) => showClean({ ...tools, focus: "t42", modes: { t42: "clean" }, sends: { t42: [{ text: "Add the 1280px sizes to the audit", at: Date.now() - SENT_AGO_MS, isReplied: true }] } }),
  "clean-answered": (tools) => showClean({ ...tools, focus: "t44", modes: { t44: "clean" }, questions: { t44: { at: Date.now() - QUESTION_AGO_MS, answer: { key: "1", label: "hc doc", at: Date.now() - SENT_AGO_MS } } } }),
  // Grid: the permission in one island beside the lead's clean view.
  "clean-grid-permission": (tools) => showClean({ ...tools, focus: "t43", layout: "grid", isRightOpen: false, modes: { t41: "clean", t43: "clean" } }),
};
