// The empty desk (slice 1.3): with no tab open the canvas shows it in place of the stage island
// and its tiles (layouts/gh44-desk.json `empty`). Thin. Facts that shape it (06 changes 36, 37):
// - While the stage island is hidden, agent.focus does not stick and the window falls back to
//   another agent; when it shows again its agent block may show that fallback. So the island is
//   shown before any agent.focus (io/stage.js), and in demo mode, where Desk sends no agent.focus,
//   the agent the stage showed before it hid is put back (a real address the window showed).
// - Show and hide are saved clicks (layouts/.state), so the current state is read from layout()
//   and nothing is sent when it already matches: a needless hide and show would reset the stage.
// The conductor (slice 3.1) takes this over when it writes the canvas itself.
import { run, checking, layout, focused } from "herdr";
import { readStore, writeStore } from "./shared.js";
import { isDemo } from "./live.js";

const EMPTY_NODE = "empty";
const TEAM_NODES = ["stage-isl", "tiles"];

/** @param {any} node @param {string} id @returns {any} */
const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of [...(node.children ?? []), ...(node.floating ?? [])]) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};

/** @param {{ hasTab: boolean }} params */
export const syncCanvas = ({ hasTab }) => {
  if (checking()) return;
  const empty = findNode(layout(), EMPTY_NODE);
  // Not the Desk layout, or a canvas the conductor wrote without the empty block.
  if (!empty) return;
  const isEmptyShown = empty.hidden !== true;
  if (hasTab !== isEmptyShown) return;
  if (!hasTab) {
    writeStore({ name: "stageAgent", value: focused()?.agent ?? null });
    for (const id of TEAM_NODES) run("layout.hide", { id });
    run("layout.show", { id: EMPTY_NODE });
    return;
  }
  run("layout.hide", { id: EMPTY_NODE });
  for (const id of TEAM_NODES) run("layout.show", { id });
  const before = readStore("stageAgent");
  if (isDemo() && typeof before === "string" && before) run("agent.focus", { terminal: before });
};
