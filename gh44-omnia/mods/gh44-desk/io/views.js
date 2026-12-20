// Custom views (slice 2.8, 04 V1; desk.js setLens, saveView, deleteView, addRule, fileInto,
// moveBetweenSections, selAction move): the views live in the hc doc omnia.views (seeded once from
// gh44-agents' shared("agents.views")), a team's section in a view is the omnia.section.<view>
// label on its root. One watcher, run by the tab row (always shown), keeps the doc in
// omnia.desk.views; writes use compare-and-set (io/docs.js writeDoc). Demo mode keeps its views and
// sections in omnia.desk.viewsDemo and never reaches hc. Thin: the rules are model/views.js.
import { shared, openOverlay, closeOverlay, checking } from "herdr";
import {
  readViews, readViewsDemo, seedViews, toViewsDoc, getView, getMoveView, getViewClaims, getMembership, getSectionLabel, getSectionStep,
  putView, removeView, restoreView, setSectionRules, addSectionRule, setViewRest, fileDemoTeams, getSelectedRoots, getTeams, VIEW_TOASTS,
} from "../model/views.js";
import { getClaims, ruleText, readRules } from "../model/rules.js";
import { DEMO_B } from "../model/demo.js";
import { DOCS } from "../store.js";
import { LENS, isMerged } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { readUnseen } from "./seen.js";
import { showToast } from "./toasts.js";
import { setLabels } from "./hc.js";
import { getDoc, waitDoc, writeDoc, DOC_POLL_MS } from "./docs.js";
import { clearSelection } from "./tree.js";
import { focusSearch } from "./search.js";

/** @typedef {import("../model/views.js").DeskView} DeskView */
/** @typedef {import("../model/rules.js").Rule} Rule */

// gh44-agents keeps its custom views here (lib/agents/views.js AGENT_VIEWS_STORE).
const AGENT_VIEWS_KEY = "agents.views";
// The editor dialog: 520 wide in the comp; the overlay is larger so the panel can grow and pop.
export const VIEW_EDITOR_BOX = { width: 600, height: 760 };

let seq = 0;
/** @param {string} prefix */
export const newId = (prefix) => {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq}`;
};

// ── Reading ──

// The views as the sidebar and the menus show them: the comp's in demo mode, else the watched doc,
// else (never written yet) gh44-agents' views.
/** @returns {DeskView[]} */
export const readViewList = () => {
  if (isDemo()) return readViewsDemo(readStore("viewsDemo")).views ?? readViews(DEMO_B.views);
  const kept = /** @type {{ value?: unknown } | null} */ (readStore("views"));
  if (kept && kept.value !== null && kept.value !== undefined) return readViews(kept.value);
  return seedViews(shared(AGENT_VIEWS_KEY));
};

/** @param {string | null | undefined} id */
export const readView = (id) => getView({ views: readViewList(), id });

// A view with the section each team shows in, as the menus need it.
/** @param {DeskView | null} view @returns {import("../model/menus.js").MenuView | null} */
export const withClaims = (view) => (view ? { view, claims: getViewClaims({ view, world: readWorld(), unseen: readUnseen() }) } : null);

// Move to section's view: the shown one, else the first; none in Merged.
export const readMoveView = () => (isMerged(readStore("side")) ? null : withClaims(getMoveView({ views: readViewList(), lens: String(readStore("lens")) })));

// ── Writing ──

/** @param {DeskView[]} views */
const keepDemo = (views) => writeStore({ name: "viewsDemo", value: { ...readViewsDemo(readStore("viewsDemo")), views } });

/**
 * Change the views: demo mode at once in the store; live, shown at once and written to the doc
 * with compare-and-set. A failed write toasts and the watcher shows the doc again.
 * @param {(views: DeskView[]) => DeskView[]} change
 */
export const writeViews = async (change) => {
  if (checking()) return;
  if (isDemo()) {
    keepDemo(change(readViewList()));
    return;
  }
  const shown = change(readViewList());
  const kept = /** @type {{ version?: number } | null} */ (readStore("views"));
  writeStore({ name: "views", value: { version: Number(kept?.version ?? 0), value: toViewsDoc(shown) } });
  try {
    const written = await writeDoc({
      name: DOCS.views,
      change: (value) => toViewsDoc(change(value === null || value === undefined ? seedViews(shared(AGENT_VIEWS_KEY)) : readViews(value))),
    });
    writeStore({ name: "views", value: written });
  } catch (error) {
    console.log(`gh44-desk: views not saved: ${error}`);
    showToast({ text: VIEW_TOASTS.writeFailed(String(error instanceof Error ? error.message : error).split("\n")[0]) });
  }
};

// File teams into sections of a view (root → section id, null for Unsorted): labels live, the store in demo.
/** @param {{ viewId: string, sections: Record<string, string | null> }} params */
export const fileTeams = async ({ viewId, sections }) => {
  if (checking()) return;
  if (isDemo()) {
    writeStore({ name: "viewsDemo", value: fileDemoTeams({ demo: readStore("viewsDemo"), viewId, sections }) });
    return;
  }
  for (const [root, sectionId] of Object.entries(sections)) await setLabels({ terminal: root, labels: getSectionLabel({ viewId, sectionId }) });
};

// ── The watcher (tab row) ──

// doc.get omnia.views, keep it in omnia.desk.views, wait for its next change. A doc never written
// is seeded once from shared("agents.views") (compare-and-set at version 0, so two windows seed once).
/** @param {{ cx: any }} params */
export const startViewsWatch = ({ cx }) => {
  if (checking()) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    for (;;) {
      if (isDemo()) {
        await cx.sleep(DOC_POLL_MS);
        continue;
      }
      try {
        const { value, version } = await getDoc({ name: DOCS.views });
        if (value === null && version === 0) {
          const seed = seedViews(shared(AGENT_VIEWS_KEY));
          if (seed.length > 0) {
            await writeDoc({ name: DOCS.views, change: (now) => (now === null ? toViewsDoc(seed) : now) });
            continue;
          }
        }
        writeStore({ name: "views", value: { version, value } });
        const outcome = await waitDoc({ name: DOCS.views, version });
        if (outcome === "failed") await cx.sleep(DOC_POLL_MS);
      } catch (error) {
        console.log(`gh44-desk: views doc not read this round: ${error}`);
        await cx.sleep(DOC_POLL_MS);
      }
    }
  });
};

// ── The lens ──

// By space, By status or a custom view (desk.js setLens).
/** @param {string} lens */
export const setLens = (lens) => {
  if (lens !== LENS.spaces && lens !== LENS.status && !readView(lens)) return;
  writeStore({ name: "lens", value: lens });
};

// The ids ⌥3… reach.
export const readViewIds = () => readViewList().map((v) => v.id);

// ── The editor ──

/** @param {{ viewId?: string | null, nameRuleFor?: string | null }} [params] */
export const openViewEditor = ({ viewId = null, nameRuleFor = null } = {}) => {
  if (checking()) return;
  closeViewEditor();
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...VIEW_EDITOR_BOX, props: { part: "viewEditor", viewId, nameRuleFor } });
  writeStore({ name: "viewEditOverlay", value: id });
};

export const closeViewEditor = () => {
  const open = readStore("viewEditOverlay");
  if (open) closeOverlay(String(open));
  writeStore({ name: "viewEditOverlay", value: null });
};

/** @param {string | null} id */
export const forgetViewEditor = (id) => {
  if (id && readStore("viewEditOverlay") === id) writeStore({ name: "viewEditOverlay", value: null });
};

// Save or Create from the editor: the view is written and shown, with the comp's toast.
/** @param {{ view: DeskView, toast: string }} params */
export const saveView = ({ view, toast }) => {
  void writeViews((views) => putView({ views, view }));
  writeStore({ name: "lens", value: view.id });
  showToast({ text: toast });
};

// Delete view: By space shows again; Undo puts the view back where it was and shows it.
/** @param {string} id */
export const deleteViewWithUndo = (id) => {
  const { gone, index } = removeView({ views: readViewList(), id });
  if (!gone) return;
  void writeViews((views) => removeView({ views, id }).views);
  writeStore({ name: "lens", value: LENS.spaces });
  showToast({ text: VIEW_TOASTS.deleted(gone.name), undo: { kind: "view", op: { kind: "restoreView", view: gone, index, lens: gone.id } } });
};

// ── Sidebar actions (row actions, run by the tab row) ──

/** @param {{ viewId: string, sectionId: string }} params */
const sectionOf = ({ viewId, sectionId }) => readView(viewId)?.sections.find((s) => s.id === sectionId) ?? null;

// Add a rule… picked a value (desk.js addRule): the section fills itself, folded open; Undo puts the old rules back.
/** @param {{ viewId: string, sectionId: string, rule: Rule }} params */
export const addRuleWithUndo = ({ viewId, sectionId, rule }) => {
  const section = sectionOf({ viewId, sectionId });
  if (!section) return;
  void writeViews((views) => addSectionRule({ views, viewId, sectionId, rule }));
  unfold(`sc:${sectionId}`);
  showToast({
    text: VIEW_TOASTS.ruleAdded({ section: section.name, rule: ruleText({ rule, world: readWorld() }) }),
    undo: { kind: "view", op: { kind: "setRules", viewId, sectionId, rules: section.rules ?? null } },
  });
};

// Remove the rule(s): teams that were dragged in stay.
/** @param {{ viewId: string, sectionId: string }} params */
export const removeRulesWithUndo = ({ viewId, sectionId }) => {
  const section = sectionOf({ viewId, sectionId });
  if (!section) return;
  void writeViews((views) => setSectionRules({ views, viewId, sectionId, rules: null }));
  showToast({ text: VIEW_TOASTS.rulesRemoved(section.name), undo: { kind: "view", op: { kind: "setRules", viewId, sectionId, rules: section.rules ?? null } } });
};

/** @param {{ viewId: string, rest: "show" | "hide" }} params */
export const setRest = ({ viewId, rest }) => void writeViews((views) => setViewRest({ views, viewId, rest }));

/** @param {string} key */
const unfold = (key) => {
  const fold = /** @type {Record<string, boolean>} */ (readStore("fold"));
  if (fold[key]) writeStore({ name: "fold", value: { ...fold, [key]: false } });
};

// The membership read from labels (demo labels come from io/live.js).
/** @param {string} viewId */
const readMembership = (viewId) => getMembership({ members: readWorld().members, viewId });

// Move to section in <view> (desk.js fileInto): the team goes there; Undo puts it back.
/** @param {{ id: string, viewId: string, sectionId: string }} params */
export const fileIntoWithUndo = async ({ id, viewId, sectionId }) => {
  const world = readWorld();
  const member = world.members.find((m) => m.id === id);
  const section = sectionOf({ viewId, sectionId });
  if (!member || !section) return;
  const root = member.root;
  const prev = readMembership(viewId)[root] ?? null;
  await fileTeams({ viewId, sections: { [root]: sectionId } });
  unfold(`sc:${sectionId}`);
  const rootName = world.members.find((m) => m.id === root)?.name ?? member.name;
  showToast({
    text: VIEW_TOASTS.filed({ name: rootName, hasTeam: world.members.some((m) => m.lead === root), section: section.name }),
    undo: { kind: "view", op: { kind: "setMember", viewId, sections: { [root]: prev } } },
  });
};

// The selection bar's Move picked a section: the teams go there, the view shows, the selection clears.
/** @param {{ ids: string[], viewId: string, sectionId: string }} params */
export const moveTeamsWithUndo = async ({ ids, viewId, sectionId }) => {
  const section = sectionOf({ viewId, sectionId });
  if (!section) return;
  const roots = getSelectedRoots({ ids, members: readWorld().members });
  const membership = readMembership(viewId);
  const prev = Object.fromEntries(roots.map((r) => [r, membership[r] ?? null]));
  await fileTeams({ viewId, sections: Object.fromEntries(roots.map((r) => [r, sectionId])) });
  writeStore({ name: "lens", value: viewId });
  clearSelection();
  showToast({ text: VIEW_TOASTS.movedMany({ n: roots.length, section: section.name }), undo: { kind: "view", op: { kind: "setMember", viewId, sections: prev } } });
};

// ⌥↑ ⌥↓ in a custom view (desk.js moveBetweenSections): the team a section up or down.
/** @param {{ id: string, dir: 1 | -1 }} params */
export const stepTeamSection = async ({ id, dir }) => {
  const view = readView(String(readStore("lens")));
  const world = readWorld();
  const member = world.members.find((m) => m.id === id);
  if (!view || !member) return;
  const root = world.members.find((m) => m.id === member.root) ?? member;
  const membership = readMembership(view.id);
  const unseen = readUnseen();
  /** @param {Record<string, string>} m */
  const reclaim = (m) => getClaims({ view, teams: getTeams(world), membership: m, world, unseen });
  const step = getSectionStep({ view, root, dir, claims: reclaim(membership), reclaim, membership });
  switch (step.status) {
    case "toast":
      showToast({ text: step.toast });
      return;
    case "move":
      await fileTeams({ viewId: view.id, sections: { [root.id]: step.sectionId } });
      if (step.sectionId) unfold(`sc:${step.sectionId}`);
      showToast({ text: VIEW_TOASTS.moved({ name: root.name, section: step.name }), undo: { kind: "view", op: { kind: "setMember", viewId: view.id, sections: { [root.id]: step.prev } } } });
      return;
    default:
      throw new Error(`unknown section step ${JSON.stringify(step)}`);
  }
};

// New view from a filter (desk.js openFilter): the search takes the keyboard; the picker opens by the caller.
export const startFilterView = () => focusSearch();

// ── Undo (io/undo.js kind "view") ──

/** @param {any} op */
export const runViewUndo = (op) => {
  switch (op?.kind) {
    case "restoreView":
      void writeViews((views) => restoreView({ views, view: readViews([op.view])[0] ?? op.view, index: Number(op.index ?? 0) }));
      if (typeof op.lens === "string") writeStore({ name: "lens", value: op.lens });
      return;
    case "setRules":
      void writeViews((views) => setSectionRules({ views, viewId: String(op.viewId), sectionId: String(op.sectionId), rules: op.rules ? readRules(op.rules) : null }));
      return;
    case "setMember":
      void fileTeams({ viewId: String(op.viewId), sections: /** @type {Record<string, string | null>} */ (op.sections ?? {}) });
      return;
    default:
      throw new Error(`gh44-desk: no view undo "${op?.kind}"`);
  }
};
