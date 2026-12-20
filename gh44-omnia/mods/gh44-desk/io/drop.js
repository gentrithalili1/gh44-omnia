// Running a drop (slice 2.9; desk.js reparent, detach, fileInto, openAgent): the labels, the
// notes to the agents, the tabs, the toast with Undo. A drag in progress is published in
// omnia.desk.drag at its start and end only (C12: every setShared re-renders every mod), so the tab
// row can show its drop state. Demo mode never reaches hc (06 change 30): its labels land in
// omnia.desk.dropDemo and the demo world shows them (model/drop.js withDemoDrop), and no note goes
// out (demo ids can match real terminals). Thin: the rules are model/drop.js.
import { run, checking } from "herdr";
import { getLeadMovePlan, addDropDemo, DROP_COPY } from "../model/drop.js";
import { getMoveNotes } from "../lib/agents/leads.js";
import { openTeam, setFocus } from "../model/tabs.js";
import { getMember } from "../model/world.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, readInput, isDemo } from "./live.js";
import { putOnStage } from "./stage.js";
import { syncCanvas } from "./canvas.js";
import { showToast } from "./toasts.js";
import { setLabels, send } from "./hc.js";
import { fileIntoWithUndo, newViewFromDrop } from "./views.js";

/** @typedef {import("../model/drop.js").DropAction} DropAction */
/** @typedef {import("../model/drop.js").LabelSet} LabelSet */
/**
 * A drop's Undo (io/undo.js kind "drop"): the labels back, the tabs back when the move changed
 * them, and the notes of the move back. isDemo: written in demo mode, so it never reaches hc.
 * @typedef {{ labels: LabelSet, isDemo: boolean, tabs?: unknown, active?: unknown, notes?: { agent: string, to: string | null, from: string | null } }} DropUndo
 */
/** @typedef {{ kind: "agent", id: string, at: number, isScene?: boolean, over?: string | null, x?: number, y?: number, isOverTabs?: boolean }} DragState */

// A drag started (an agent row) or ended (null): the tab row reads it.
/** @param {DragState | null} value */
export const publishDrag = (value) => {
  if (checking()) return;
  writeStore({ name: "drag", value });
};

/** @returns {DragState | null} */
export const readDrag = () => {
  const drag = /** @type {any} */ (readStore("drag"));
  return drag && typeof drag === "object" && drag.kind === "agent" && typeof drag.id === "string" ? drag : null;
};

/** @param {unknown} error */
const firstLine = (error) => String(error instanceof Error ? error.message : error).trim().split("\n")[0];

// Labels in hc, or in the demo store. Agent first, so a failure leaves the lead's count untouched.
/** @param {{ labels: LabelSet, isDemoMode: boolean }} params */
const writeLabels = async ({ labels, isDemoMode }) => {
  if (checking()) return;
  if (isDemoMode) {
    writeStore({ name: "dropDemo", value: addDropDemo({ demo: readStore("dropDemo"), labels }) });
    return;
  }
  for (const [terminal, set] of Object.entries(labels)) await setLabels({ terminal, labels: set });
};

/** @param {{ world: import("../model/world.js").DeskWorld, id: string | null }} params */
const named = ({ world, id }) => {
  const m = getMember({ world, id });
  return id ? { address: id, name: m?.name ?? id } : null;
};

// The notes of a move (lib getMoveNotes): the agent, its new lead and its old one. Answers who
// could not be told. Demo mode tells no one.
/** @param {{ world: import("../model/world.js").DeskWorld, agent: string, to: string | null, from: string | null, isDemoMode: boolean }} params @returns {Promise<string[]>} */
const sendNotes = async ({ world, agent, to, from, isDemoMode }) => {
  if (isDemoMode || checking()) return [];
  const self = named({ world, id: agent });
  if (!self) return [];
  const notes = getMoveNotes({ agent: self, to: named({ world, id: to }), from: named({ world, id: from }) });
  const sent = await Promise.all(notes.map(async (n) => {
    try {
      await send({ terminal: n.terminal, text: n.text });
      return null;
    } catch (error) {
      console.log(`gh44-desk: move note to ${n.terminal} not sent: ${firstLine(error)}`);
      return getMember({ world, id: n.terminal })?.name ?? n.terminal;
    }
  }));
  return sent.filter((x) => x !== null);
};

// The moved agent's own tab goes; when it was shown, the new lead's team shows it (desk.js reparent).
// The new lead's root, since the world may not show the label yet.
/** @param {{ id: string, root: string }} params */
const showUnderLead = ({ id, root }) => {
  const tabs = /** @type {any[]} */ (readStore("tabs"));
  const active = readStore("active");
  const rest = tabs.filter((t) => !(t.kind === "team" && t.root === id));
  if (rest.some((t) => t.id === active)) {
    writeStore({ name: "tabs", value: rest });
    return;
  }
  const layout = /** @type {{ layout?: string }} */ (readStore("settings"))?.layout;
  const next = openTeam({ tabs: rest, active: null, root, focus: id, layout });
  writeStore({ name: "tabs", value: next.tabs });
  writeStore({ name: "active", value: next.active });
  syncCanvas({ hasTab: true });
  if (!isDemo() && !checking()) run("agent.focus", { terminal: id });
};

// Move under a lead (desk.js reparent): labels, tabs, notes, then the toast with Undo.
/** @param {{ id: string, to: string }} params */
const moveUnderLead = async ({ id, to }) => {
  const world = readWorld();
  const agent = getMember({ world, id });
  const lead = getMember({ world, id: to });
  if (!agent || !lead) return;
  const plan = getLeadMovePlan({ terminals: readInput().terminals, members: world.members, agent: id, to });
  if (plan.status !== "move") return;
  const isDemoMode = isDemo();
  const before = { tabs: readStore("tabs"), active: readStore("active") };
  try {
    await writeLabels({ labels: plan.labels, isDemoMode });
  } catch (error) {
    showToast({ text: DROP_COPY.failed({ name: agent.name, reason: firstLine(error) }) });
    return;
  }
  showUnderLead({ id, root: lead.root });
  const unsent = await sendNotes({ world, agent: id, to, from: plan.from, isDemoMode });
  const notes = unsent.length > 0 ? DROP_COPY.unsent(unsent.join(", ")) : DROP_COPY.notes(plan.from !== null);
  /** @type {DropUndo} */
  const op = { labels: plan.undo, isDemo: isDemoMode, tabs: before.tabs, active: before.active, notes: { agent: id, to: plan.from, from: to } };
  showToast({ text: `${DROP_COPY.moved({ name: agent.name, lead: lead.name, n: plan.n })} ${notes}`, undo: { kind: "drop", op } });
};

// Take out of its lead's team (desk.js detach): labels; a tab showing it shows its old team's root.
/** @param {{ id: string }} params */
const takeOutOfTeam = async ({ id }) => {
  const world = readWorld();
  const agent = getMember({ world, id });
  if (!agent?.lead) return;
  const lead = getMember({ world, id: agent.lead });
  const plan = getLeadMovePlan({ terminals: readInput().terminals, members: world.members, agent: id, to: null });
  if (plan.status !== "move") return;
  const isDemoMode = isDemo();
  try {
    await writeLabels({ labels: plan.labels, isDemoMode });
  } catch (error) {
    showToast({ text: DROP_COPY.failed({ name: agent.name, reason: firstLine(error) }) });
    return;
  }
  const tabs = /** @type {any[]} */ (readStore("tabs"));
  const shown = tabs.filter((t) => t.kind === "team" && t.focus === id);
  if (shown.length > 0) writeStore({ name: "tabs", value: shown.reduce((all, t) => setFocus({ tabs: all, id: t.id, focus: t.root }), tabs) });
  const unsent = await sendNotes({ world, agent: id, to: null, from: plan.from, isDemoMode });
  /** @type {DropUndo} */
  const op = { labels: plan.undo, isDemo: isDemoMode, notes: { agent: id, to: plan.from, from: null } };
  const text = DROP_COPY.tookOut({ name: agent.name, lead: lead?.name ?? agent.lead });
  showToast({ text: unsent.length > 0 ? `${text} ${DROP_COPY.unsent(unsent.join(", "))}` : text, undo: { kind: "drop", op } });
};

/**
 * What a release runs (model/drop.js getDeskDrop's action).
 * @param {{ action: DropAction }} params
 */
export const runDrop = async ({ action }) => {
  switch (action.kind) {
    case "reparent":
      await moveUnderLead({ id: action.id, to: action.to });
      return;
    case "detach":
      await takeOutOfTeam({ id: action.id });
      return;
    case "fileInto":
      await fileIntoWithUndo({ id: action.id, viewId: action.viewId, sectionId: action.sectionId });
      return;
    case "openTab":
      putOnStage({ id: action.id });
      return;
    case "newView":
      await newViewFromDrop({ id: action.id });
      return;
    default:
      throw new Error(`unknown drop action ${JSON.stringify(action)}`);
  }
};

// A drop's Undo: labels back (where they were written), tabs back, and the agents told again.
/** @param {unknown} raw */
export const runDropUndo = (raw) => {
  const op = /** @type {DropUndo} */ (raw);
  if (!op?.labels || op.isDemo !== isDemo()) return;
  const world = readWorld();
  void (async () => {
    try {
      await writeLabels({ labels: op.labels, isDemoMode: op.isDemo });
    } catch (error) {
      showToast({ text: DROP_COPY.failed({ name: getMember({ world, id: Object.keys(op.labels)[0] })?.name ?? "", reason: firstLine(error) }) });
      return;
    }
    if (Array.isArray(op.tabs)) {
      writeStore({ name: "tabs", value: op.tabs });
      writeStore({ name: "active", value: op.active ?? null });
      syncCanvas({ hasTab: op.active !== null });
      // Not putOnStage: the world may not show the labels yet, and it would pick the old team.
      const shown = /** @type {any[]} */ (op.tabs).find((t) => t.id === op.active);
      if (shown?.kind === "team" && !op.isDemo && !checking()) run("agent.focus", { terminal: shown.focus ?? shown.root });
    }
    if (op.notes) await sendNotes({ world, agent: op.notes.agent, to: op.notes.to, from: op.notes.from, isDemoMode: op.isDemo });
  })();
};
