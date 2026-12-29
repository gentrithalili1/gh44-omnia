// Running a drop (slice 2.9; desk.js reparent, fileInto, openAgent): the labels, the
// notes to the agents, the tabs, the toast with Undo. A drag in progress is published in
// omnia.desk.drag at its start and end only (C12: every setShared re-renders every mod), so the tab
// row can show its drop state. Demo mode never reaches hc (06 change 30): its labels land in
// omnia.desk.dropDemo and the demo world shows them (model/drop.js withDemoDrop), and no note goes
// out (demo ids can match real terminals). Thin: the rules are model/drop.js.
import { run, checking } from "herdr";
import { getLeadMoveSteps, getStepsUndo, addDropDemo, moveDemoSpace, DROP_COPY } from "../model/drop.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { getMoveNotes } from "../lib/agents/leads.js";
import { openTeam } from "../model/tabs.js";
import { getMember } from "../model/world.js";
import { readSpaceOrder } from "../model/spaceOrder.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, readInput, isDemo } from "./live.js";
import { SHARED_KEYS } from "../lib/agents/stores.js";
import { putOnStage } from "./stage.js";
import { syncCanvas } from "./canvas.js";
import { showToast } from "./toasts.js";
import { setLabels, send } from "./hc.js";
import { fileIntoWithUndo, moveTeamsWithUndo, unfileWithUndo, unfileTeamsWithUndo, newViewFromDrop, moveSectionWithUndo } from "./views.js";

/** @typedef {import("../model/drop.js").DropAction} DropAction */
/** @typedef {import("../model/drop.js").LabelSet} LabelSet */
/**
 * A drop's Undo (io/undo.js kind "drop"): the labels back, the tabs back when the move changed
 * them, a space's order back (null: its natural one), and the notes of each move back (one alone in a toast from before several could move). isDemo: written in demo mode, so it never reaches hc.
 * @typedef {{ labels: LabelSet, isDemo: boolean, tabs?: unknown, active?: unknown, order?: { space: string, keys: string[] | null }, notes?: MoveNote | MoveNote[] }} DropUndo
 * @typedef {{ agent: string, to: string | null, from: string | null }} MoveNote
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

// The moved agents' own tabs go; when one was shown, the new lead's team shows it (desk.js reparent).
// The new lead's root, since the world may not show the label yet.
/** @param {{ ids: string[], root: string }} params */
const showUnderLead = ({ ids, root }) => {
  const tabs = /** @type {any[]} */ (readStore("tabs"));
  const active = readStore("active");
  const isMoved = (/** @type {any} */ t) => t.kind === "team" && ids.includes(t.root);
  const rest = tabs.filter((t) => !isMoved(t));
  if (rest.some((t) => t.id === active)) {
    writeStore({ name: "tabs", value: rest });
    return;
  }
  const focus = tabs.find((t) => t.id === active && isMoved(t))?.root ?? ids[0];
  const next = openTeam({ tabs: rest, active: null, root, focus });
  writeStore({ name: "tabs", value: next.tabs });
  writeStore({ name: "active", value: next.active });
  syncCanvas({ hasTab: true });
  if (!isDemo() && !checking()) run("agent.focus", { terminal: focus });
};

// Move under a lead (desk.js reparent), one agent or several: labels, tabs, notes, then one toast
// with one Undo. When hc refuses one, those before it stay moved and the toast says both.
/** @param {{ ids: string[], to: string }} params */
const moveUnderLead = async ({ ids, to }) => {
  const world = readWorld();
  const lead = getMember({ world, id: to });
  if (!lead) return;
  const nameOf = (/** @type {string} */ id) => getMember({ world, id })?.name ?? id;
  const agents = ids.filter((id) => getMember({ world, id }));
  const steps = getLeadMoveSteps({ terminals: readInput().terminals, members: world.members, agents, to });
  const isDemoMode = isDemo();
  const before = { tabs: readStore("tabs"), active: readStore("active") };
  /** @type {typeof steps} */
  const done = [];
  let failure = "";
  for (const step of steps) {
    try {
      await writeLabels({ labels: step.labels, isDemoMode });
      done.push(step);
    } catch (error) {
      failure = DROP_COPY.failed({ name: nameOf(step.agent), reason: firstLine(error) });
      break;
    }
  }
  if (done.length === 0) {
    if (failure) showToast({ text: failure });
    return;
  }
  showUnderLead({ ids: done.map((s) => s.agent), root: lead.root });
  // One after the other: the lead gets a note for each.
  /** @type {Set<string>} */
  const unsent = new Set();
  for (const s of done) for (const who of await sendNotes({ world, agent: s.agent, to, from: s.from, isDemoMode })) unsent.add(who);
  const [first] = done;
  const isOne = done.length === 1;
  const moved = isOne ? DROP_COPY.moved({ name: nameOf(first.agent), lead: lead.name, n: first.n }) : DROP_COPY.movedMany({ n: done.length, lead: lead.name });
  const told = isOne ? DROP_COPY.notes(first.from !== null) : DROP_COPY.notesMany;
  const notes = unsent.size > 0 ? DROP_COPY.unsent([...unsent].join(", ")) : told;
  /** @type {DropUndo} */
  const op = {
    labels: getStepsUndo(done), isDemo: isDemoMode, tabs: before.tabs, active: before.active,
    notes: done.map((s) => ({ agent: s.agent, to: s.from, from: to })),
  };
  showToast({ text: [moved, notes, failure].filter(Boolean).join(" "), undo: { kind: "drop", op } });
};

// Round 8 item 8: the omnia.rank labels of a reorder, and the ones its Undo writes back.
/** @param {{ ranks: import("../model/drop.js").RankSet[], labelsOf: (id: string) => Record<string, string> | null | undefined }} params */
const getRankLabelSets = ({ ranks, labelsOf }) => ({
  labels: /** @type {LabelSet} */ (Object.fromEntries(ranks.map((r) => [r.id, { [SHARED_KEYS.rankLabel]: String(r.rank) }]))),
  undo: /** @type {LabelSet} */ (Object.fromEntries(ranks.map((r) => [r.id, { [SHARED_KEYS.rankLabel]: labelsOf(r.id)?.[SHARED_KEYS.rankLabel] ?? "" }]))),
});

// One agent or several among their siblings (gh44-agents moveToRank): the ranks its drop gave, then a toast
// whose Undo puts the ranks back.
/** @param {{ id: string, ids?: string[], ranks: import("../model/drop.js").RankSet[] }} params */
const moveToRank = async ({ id, ids = [id], ranks }) => {
  const world = readWorld();
  const name = ids.length > 1 ? DROP_COPY.agents(ids.length) : getMember({ world, id })?.name ?? id;
  const { labels, undo } = getRankLabelSets({ ranks, labelsOf: (x) => getMember({ world, id: x })?.labels });
  const isDemoMode = isDemo();
  try {
    await writeLabels({ labels, isDemoMode });
  } catch (error) {
    showToast({ text: DROP_COPY.failed({ name, reason: firstLine(error) }) });
    return;
  }
  /** @type {DropUndo} */
  const op = { labels: undo, isDemo: isDemoMode };
  showToast({ text: DROP_COPY.reordered(name), undo: { kind: "drop", op } });
};

// A terminal among its space's terminals (gh44-running moveRunning): the ranks, no toast; one only
// when hc refuses.
/** @param {{ id: string, ranks: import("../model/drop.js").RankSet[] }} params */
const moveTerminal = async ({ id, ranks }) => {
  const input = readInput();
  const { labels } = getRankLabelSets({ ranks, labelsOf: () => null });
  try {
    await writeLabels({ labels, isDemoMode: isDemo() });
  } catch (error) {
    const name = getDeskTerminals(input).find((t) => t.id === id)?.name ?? id;
    showToast({ text: DROP_COPY.failed({ name, reason: firstLine(error) }) });
  }
};

// A space in Herdr's order (gh44-spaces): one space.move; demo mode keeps the order in its store.
/** @param {{ id: string, index: number }} params */
const moveSpace = ({ id, index }) => {
  if (checking()) return;
  if (isDemo()) {
    writeStore({ name: "dropDemo", value: moveDemoSpace({ demo: readStore("dropDemo"), ids: readInput().spaces.map((s) => s.id), id, index }) });
    return;
  }
  run("space.move", { id, index });
};

const orderStoreOf = (/** @type {boolean} */ isDemoMode) => (isDemoMode ? "spaceOrderDemo" : "spaceOrder");

// The order a drag left in each space (Merged) and view section, demo mode's or the real one.
export const readOrder = () => readSpaceOrder(readStore(orderStoreOf(isDemo())));

/** @param {{ space: string, keys: string[] | null, isDemoMode: boolean }} params */
const writeOrder = ({ space, keys, isDemoMode }) => {
  if (checking()) return;
  const name = orderStoreOf(isDemoMode);
  const { [space]: _before, ...rest } = readSpaceOrder(readStore(name));
  writeStore({ name, value: keys ? { ...rest, [space]: keys } : rest });
};

// A row among its space's (Merged) or its view section's rows, then a toast with Undo.
/** @param {{ name: string, space: string, order: string[] }} params */
const moveInSpace = ({ name, space, order }) => {
  const isDemoMode = isDemo();
  const before = readOrder()[space] ?? null;
  writeOrder({ space, keys: order, isDemoMode });
  /** @type {DropUndo} */
  const op = { labels: {}, isDemo: isDemoMode, order: { space, keys: before } };
  showToast({ text: DROP_COPY.reordered(name), undo: { kind: "drop", op } });
};

/**
 * What a release runs (model/drop.js getDeskDrop's action).
 * @param {{ action: DropAction }} params
 */
export const runDrop = async ({ action }) => {
  switch (action.kind) {
    case "reparent":
      await moveUnderLead({ ids: action.ids ?? [action.id], to: action.to });
      return;
    case "fileInto":
      if (action.ids) await moveTeamsWithUndo({ ids: action.ids, viewId: action.viewId, sectionId: action.sectionId });
      else await fileIntoWithUndo({ id: action.id, viewId: action.viewId, sectionId: action.sectionId });
      return;
    case "unfile":
      if (action.ids) await unfileTeamsWithUndo({ ids: action.ids, viewId: action.viewId });
      else await unfileWithUndo({ id: action.id, viewId: action.viewId });
      return;
    case "openTab":
      putOnStage({ id: action.id });
      return;
    case "newView":
      await newViewFromDrop({ ids: action.ids ?? [action.id] });
      return;
    case "rank":
      await moveToRank({ id: action.id, ids: action.ids, ranks: action.ranks });
      return;
    case "termRank":
      await moveTerminal({ id: action.id, ranks: action.ranks });
      return;
    case "spaceMove":
      moveSpace({ id: action.id, index: action.index });
      return;
    case "spaceOrder":
      moveInSpace({ name: action.name, space: action.space, order: action.order });
      return;
    case "sectionMove":
      moveSectionWithUndo({ viewId: action.viewId, id: action.id, to: action.to });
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
  if (op.order) {
    writeOrder({ ...op.order, isDemoMode: op.isDemo });
    return;
  }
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
    for (const note of op.notes ? [op.notes].flat() : []) await sendNotes({ world, ...note, isDemoMode: op.isDemo });
  })();
};
