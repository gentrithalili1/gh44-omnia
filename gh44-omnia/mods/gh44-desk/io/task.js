// The shown team's task doc (slice 5.2): the lead's omnia.task label names it (slice 5.1). One
// watcher, run by the tab row (always shown), reads the doc of the active tab's team and keeps it
// in omnia.desk.task, so every pane head draws the same value; it waits for the
// next change with io/docs.js and switches as soon as another tab shows. Demo mode reads the
// comp's tasks instead and never reaches hc. Thin.
import { checking, terminals } from "herdr";
import { TASK_LABEL } from "../model/taskDoc.js";
import { getQuickTaskRoot } from "../model/taskRoot.js";
import { getMember } from "../model/world.js";
import { getActiveTab } from "../model/tabs.js";
import { DEMO_SHARED } from "../model/demo.js";
import { getTaskDocName } from "../store.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { readTabs } from "./tabs.js";
import { getDoc, waitDoc, DOC_POLL_MS } from "./docs.js";

// How often a pending wait checks that its doc is still the shown one.
const TARGET_CHECK_MS = 500;

/**
 * @typedef {{ status: "none" } | { status: "loading", name: string } | { status: "ready", name: string | null, doc: unknown }} ShownTask
 * @typedef {import("../model/world.js").DeskMember} DeskMember
 */

// The doc name of a team's task, or null when its lead carries none (or an id hc would refuse).
/** @param {Pick<DeskMember, "id" | "labels"> | null | undefined} root */
const getTaskName = (root) => {
  const id = root?.labels?.[TASK_LABEL];
  if (!id) return null;
  try {
    return getTaskDocName(id);
  } catch (error) {
    console.log(`gh44-desk: ${root?.id} has an unusable task label: ${error}`);
    return null;
  }
};

// The task of a team as the parts draw it: the comp's task in demo mode, else the watched doc.
/** @param {{ root: DeskMember | null }} params @returns {ShownTask} */
export const readTask = ({ root }) => {
  if (!root) return { status: "none" };
  if (isDemo()) {
    const id = root.labels?.[TASK_LABEL];
    const tasks = /** @type {Record<string, unknown>} */ (DEMO_SHARED.tasks ?? {});
    return { status: "ready", name: null, doc: id ? tasks[id] ?? null : null };
  }
  const name = getTaskName(root);
  if (!name) return { status: "ready", name: null, doc: null };
  const kept = /** @type {{ name?: string, value?: unknown } | null} */ (readStore("task"));
  return kept?.name === name ? { status: "ready", name, doc: kept.value ?? null } : { status: "loading", name };
};

// The doc name of the active tab's team, or null (no tab, a shell tab, no task, demo mode).
// Asked twice a second, so it reads the lead straight from the terminals (model/taskRoot.js) and
// builds the world only when they cannot tell.
const readShownName = () => {
  if (isDemo()) return null;
  const stored = getActiveTab({ tabs: readStore("tabs"), active: readStore("active") });
  if (!stored) return null;
  const quick = getQuickTaskRoot({ tab: stored, terminals: /** @type {any[]} */ (terminals() ?? []) });
  if (quick.status === "none") return null;
  if (quick.status === "root") return getTaskName(quick.root);
  const world = readWorld();
  const { tabs, active } = readTabs({ world });
  const shown = tabs.find((t) => t.id === active);
  return shown?.kind === "team" ? getTaskName(getMember({ world, id: shown.root })) : null;
};

// Wait for the doc's next change, or stop early when another doc is shown.
/** @param {{ cx: any, name: string, version: number }} params @returns {Promise<"changed" | "timeout" | "failed" | "switched">} */
const waitOrSwitch = async ({ cx, name, version }) => {
  /** @type {null | "changed" | "timeout" | "failed"} */
  let outcome = null;
  // Not awaited here: the loop below returns early when the shown doc changes, and the helper
  // exits on its own after DOC_WAIT_MS.
  void waitDoc({ name, version }).then((result) => {
    outcome = result;
  });
  for (;;) {
    if (outcome !== null) return outcome;
    await cx.sleep(TARGET_CHECK_MS);
    if (readShownName() !== name) return "switched";
  }
};

// The watcher: doc.get the shown doc, keep it in omnia.desk.task, wait for its next change.
/** @param {{ cx: any }} params */
export const startTaskWatch = ({ cx }) => {
  if (checking()) return;
  cx.spawn(async (cx) => {
    for (;;) {
      const name = readShownName();
      if (!name) {
        await cx.sleep(TARGET_CHECK_MS);
        continue;
      }
      try {
        const { value, version } = await getDoc({ name });
        writeStore({ name: "task", value: { name, version, value } });
        const outcome = await waitOrSwitch({ cx, name, version });
        if (outcome === "failed") await cx.sleep(DOC_POLL_MS);
      } catch (error) {
        console.log(`gh44-desk: task doc ${name} not read this round: ${error}`);
        await cx.sleep(DOC_POLL_MS);
      }
    }
  });
};
