// Custom views (slice 2.8, 04 V1; desk.js setLens, addRule, fileInto, gh44-agents' Edit view sheet,
// moveBetweenSections, selAction move): the views live in the hc doc omnia.views (seeded once from
// gh44-agents' shared("agents.views")), a team's section in a view is the omnia.section.<view>
// label on its root. One watcher, run by the tab row (always shown), keeps the doc in
// omnia.desk.views; writes use compare-and-set (io/docs.js writeDoc). Demo mode keeps its views and
// sections in omnia.desk.viewsDemo and never reaches hc. Thin: the rules are model/views.js.
import { shared, openOverlay, closeOverlay, checking } from "herdr";
import {
  readViews, readViewsDemo, seedViews, toViewsDoc, getView, getViewClaims, getMembership, getSectionLabel, getSectionStep,
  putView, removeView, setSectionRules, addSectionRule, setViewRest, fileDemoTeams, getSelectedRoots, getTeams, VIEW_TOASTS, VIEW_COPY,
  getFilterView, getQuickView, readQuick, withQuickView, getPrevLens, keepQuick, getDropView, renameView, getNewView, isEmptyView, getFiledRoots, getViewName,
  addSection, nestSection, getEditorDraft, toSavedView,
} from "../model/views.js";
import { getClaims, ruleText, readRules } from "../model/rules.js";
import { DEMO_B } from "../model/demo.js";
import { DOCS } from "../store.js";
import { LENS, BUILT_IN_LENSES, FOLD, isMerged } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";
import { readWorld, isDemo } from "./live.js";
import { showToast } from "./toasts.js";
import { setLabels } from "./hc.js";
import { getDoc, waitDoc, writeDoc, DOC_POLL_MS } from "./docs.js";
import { clearSelection } from "./tree.js";
import { focusSearch, readSearchState, clearSearch } from "./search.js";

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

// The saved views: the comp's in demo mode, else the watched doc, else (never written yet) gh44-agents' views.
/** @returns {DeskView[]} */
const readSavedViews = () => {
  if (isDemo()) return readViewsDemo(readStore("viewsDemo")).views ?? readViews(DEMO_B.views);
  const kept = /** @type {{ value?: unknown } | null} */ (readStore("views"));
  if (kept && kept.value !== null && kept.value !== undefined) return readViews(kept.value);
  return seedViews(shared(AGENT_VIEWS_KEY));
};

// The views as the sidebar and the menus show them: the saved ones, and the quick view while it is
// the lens (slice 2.10; leaving it discards it, desk.js setLens).
/** @returns {DeskView[]} */
export const readViewList = () => withQuickView({ views: readSavedViews(), quick: readQuick(readStore("quick")), lens: String(readStore("lens")) });

/** @param {string | null | undefined} id */
export const readView = (id) => getView({ views: readViewList(), id });

// A view with the section each team shows in, as the menus need it.
/** @param {DeskView | null} view @returns {import("../model/menus.js").MenuView | null} */
export const withClaims = (view) => (view ? { view, claims: getViewClaims({ view, world: readWorld() }) } : null);

// ── Writing ──

/** @param {DeskView[]} views */
const keepDemo = (views) => writeStore({ name: "viewsDemo", value: { ...readViewsDemo(readStore("viewsDemo")), views } });

/**
 * Change the views: demo mode at once in the store; live, shown at once and written to the doc
 * with compare-and-set. A failed write toasts and the watcher shows the doc again.
 * @param {(views: DeskView[]) => DeskView[]} change
 */
const writeViews = async (change) => {
  if (checking()) return;
  if (isDemo()) {
    keepDemo(change(readSavedViews()));
    return;
  }
  const shown = change(readSavedViews());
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
const fileTeams = async ({ viewId, sections }) => {
  if (checking()) return;
  if (isDemo()) {
    writeStore({ name: "viewsDemo", value: fileDemoTeams({ demo: readStore("viewsDemo"), viewId, sections }) });
    return;
  }
  for (const [root, sectionId] of Object.entries(sections)) await setLabels({ terminal: root, labels: getSectionLabel({ viewId, sectionId }) });
};

// A section's New agent…: the agent it started lands in that section (sectionId null: Unsorted, no
// label). Only a team's top agent is filed: a child goes where its lead is.
/** @param {{ viewId: string, sectionId: string | null, id: string }} params */
export const fileNewTeam = async ({ viewId, sectionId, id }) => {
  const member = readWorld().members.find((m) => m.id === id);
  if (!sectionId || member?.lead || !sectionOf({ viewId, sectionId })) return;
  await fileTeams({ viewId, sections: { [id]: sectionId } });
  unfold(`sc:${sectionId}`);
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

// By space, By status, By leader or a custom view (desk.js setLens).
/** @param {string} lens */
export const setLens = (lens) => {
  if (!BUILT_IN_LENSES.includes(lens) && !readView(lens)) return;
  if (lens !== String(readStore("lens"))) dropQuick(lens);
  writeStore({ name: "lens", value: lens });
  writeStore({ name: "namingView", value: null });
};

// The ids ⌥4… reach.
export const readViewIds = () => readViewList().map((v) => v.id);

// ── The editor (gh44-agents' Edit view sheet: every edit is saved at once, Done closes) ──

/**
 * The pen opens the editor on a view. New view… (viewId null) makes the view first, with one
 * empty section, shows it, and opens the editor on that section; closed still empty, it goes again.
 * focusSectionId: the section whose name takes the keyboard (a section menu's New section);
 * deleteSectionId: the footer asks about deleting it at once (a section menu's Delete section…).
 * @param {{ viewId?: string | null, nameRuleFor?: string | null, focusSectionId?: string | null, deleteSectionId?: string | null }} [params]
 */
export const openViewEditor = ({ viewId = null, nameRuleFor = null, focusSectionId = null, deleteSectionId = null } = {}) => {
  if (checking()) return;
  closeViewEditor();
  const box = { mod: "gh44-desk", kind: "dialog", frame: "none", modal: true, ...VIEW_EDITOR_BOX };
  if (viewId !== null) {
    const id = openOverlay({ ...box, props: { part: "viewEditor", viewId, nameRuleFor, isNew: false, focusSectionId, deleteSectionId, prevLens: null } });
    writeStore({ name: "viewEditOverlay", value: id });
    return;
  }
  const view = getNewView({ viewId: newId("v"), sectionId: newId("s") });
  const prevLens = getPrevLens({ lens: String(readStore("lens")), quick: readQuick(readStore("quick")) });
  dropQuick();
  putViewLive(view);
  writeStore({ name: "lens", value: view.id });
  unfold(FOLD.agents);
  const id = openOverlay({ ...box, props: { part: "viewEditor", viewId: view.id, nameRuleFor: null, isNew: true, focusSectionId: view.sections[0].id, prevLens } });
  writeStore({ name: "viewEditOverlay", value: id });
};

// A section menu's New section (gh44-agents addSectionFromMenu): a new empty subsection, saved at
// once, then the editor with its name field focused.
/** @param {{ viewId: string, parentId: string | null }} params */
export const addSectionFromMenu = ({ viewId, parentId }) => {
  const view = readView(viewId);
  if (!view || checking()) return;
  const id = newId("s");
  const draft = addSection({ draft: getEditorDraft({ view }), id, parentId });
  if (!draft.sections.some((s) => s.id === id)) return;
  putViewLive(toSavedView({ draft }));
  if (parentId) unfold(`sc:${parentId}`);
  openViewEditor({ viewId, focusSectionId: id });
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

// One doc write at a time; edits typed meanwhile go in the next one, so a burst of keys writes
// a few times, not once a key. The sidebar shows each edit at once from the store.
/** @type {{ isRunning: boolean, next: DeskView | null }} */
const live = { isRunning: false, next: null };

const flushLive = async () => {
  live.isRunning = true;
  try {
    while (live.next) {
      const view = live.next;
      live.next = null;
      try {
        const written = await writeDoc({
          name: DOCS.views,
          change: (value) => toViewsDoc(putView({ views: value === null || value === undefined ? seedViews(shared(AGENT_VIEWS_KEY)) : readViews(value), view })),
        });
        // A newer edit is on screen already: its own write keeps the store.
        if (!live.next) writeStore({ name: "views", value: written });
      } catch (error) {
        console.log(`gh44-desk: views not saved: ${error}`);
        showToast({ text: VIEW_TOASTS.writeFailed(String(error instanceof Error ? error.message : error).split("\n")[0]) });
      }
    }
  } finally {
    live.isRunning = false;
  }
};

// An edit in the editor: the view replaces its old self, shown at once and written to the doc. A
// quick view edited becomes a view.
/** @param {DeskView} view */
export const putViewLive = (view) => {
  if (checking()) return;
  if (readQuick(readStore("quick"))?.view.id === view.id) writeStore({ name: "quick", value: null });
  const shown = putView({ views: readSavedViews(), view });
  if (isDemo()) {
    keepDemo(shown);
    return;
  }
  const kept = /** @type {{ version?: number } | null} */ (readStore("views"));
  writeStore({ name: "views", value: { version: Number(kept?.version ?? 0), value: toViewsDoc(shown) } });
  live.next = view;
  if (!live.isRunning) void flushLive();
};

// A section at index `to` among its siblings; returns where it was, null when it or its view is gone.
/** @param {{ viewId: string, id: string, to: number }} params @returns {{ name: string, from: number } | null} */
const placeSection = ({ viewId, id, to }) => {
  const view = readView(viewId);
  const section = view?.sections.find((s) => s.id === id);
  if (!view || !section) return null;
  const from = view.sections.filter((s) => s.parentId === section.parentId).indexOf(section);
  putViewLive(toSavedView({ draft: nestSection({ draft: getEditorDraft({ view }), id, parentId: section.parentId, to }) }));
  return { name: section.name || VIEW_COPY.untitled, from };
};

// A section dragged in the sidebar (io/drop.js), saved as the editor's grip saves it, with Undo.
/** @param {{ viewId: string, id: string, to: number }} params */
export const moveSectionWithUndo = ({ viewId, id, to }) => {
  const moved = placeSection({ viewId, id, to });
  if (moved) showToast({ text: VIEW_TOASTS.sectionMoved(moved.name), undo: { kind: "view", op: { kind: "moveSection", viewId, sectionId: id, to: moved.from } } });
};

/** @param {string} id */
const dropView = (id) => {
  if (live.next?.id === id) live.next = null;
  void writeViews((views) => removeView({ views, id }).views);
};

// The roots a view files (sectionIds null), or files in some of its sections.
/** @param {{ viewId: string, sectionIds: string[] | null }} params */
export const readFiledRoots = ({ viewId, sectionIds }) => getFiledRoots({ membership: readMembership(viewId), sectionIds });

// Deleted sections: the teams filed there go to Unsorted (their labels come off).
/** @param {{ viewId: string, sectionIds: string[] }} params */
export const clearSectionTeams = ({ viewId, sectionIds }) => {
  const roots = readFiledRoots({ viewId, sectionIds });
  if (roots.length > 0) void fileTeams({ viewId, sections: Object.fromEntries(roots.map((r) => [r, null])) });
};

// Delete view, after the editor asked: its teams lose their labels, By space shows again.
/** @param {string} id */
export const deleteView = (id) => {
  const gone = readSavedViews().find((v) => v.id === id) ?? readView(id);
  const roots = readFiledRoots({ viewId: id, sectionIds: null });
  dropView(id);
  if (roots.length > 0) void fileTeams({ viewId: id, sections: Object.fromEntries(roots.map((r) => [r, null])) });
  if (readQuick(readStore("quick"))?.view.id === id) writeStore({ name: "quick", value: null });
  writeStore({ name: "lens", value: LENS.spaces });
  if (gone) showToast({ text: VIEW_TOASTS.deleted(getViewName(gone)) });
};

// The editor of a new view closed: still empty, the view goes and the lens before it comes back.
/** @param {{ id: string, prevLens: string | null }} params */
export const dropEmptyNewView = ({ id, prevLens }) => {
  const view = readSavedViews().find((v) => v.id === id);
  if (!view || !isEmptyView(view)) return;
  dropView(id);
  if (String(readStore("lens")) === id) writeStore({ name: "lens", value: lensOrDefault(prevLens ?? LENS.spaces) });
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

// A team dropped on Unsorted: its section label goes; Undo files it back. A rule that still claims
// it keeps it in its section, and the toast says so (as ⌥↓ past the last section, getSectionStep).
/** @param {{ id: string, viewId: string }} params */
export const unfileWithUndo = async ({ id, viewId }) => {
  const view = readView(viewId);
  const world = readWorld();
  const member = world.members.find((m) => m.id === id);
  if (!view || !member) return;
  const root = world.members.find((m) => m.id === member.root) ?? member;
  const { [root.id]: prev = null, ...without } = readMembership(viewId);
  const still = getClaims({ view, teams: getTeams(world), membership: without, world })[root.id];
  if (still) {
    showToast({ text: VIEW_TOASTS.stays({ name: root.name, section: view.sections.find((s) => s.id === still)?.name ?? "" }) });
    return;
  }
  if (!prev) {
    showToast({ text: VIEW_TOASTS.alreadyUnsorted(root.name) });
    return;
  }
  await fileTeams({ viewId, sections: { [root.id]: null } });
  unfold(`sc:unsorted:${viewId}`);
  showToast({
    text: VIEW_TOASTS.moved({ name: root.name, section: VIEW_COPY.unsorted }),
    undo: { kind: "view", op: { kind: "setMember", viewId, sections: { [root.id]: prev } } },
  });
};

// Several teams dropped on Unsorted, as unfileWithUndo: those a rule still claims stay, and one toast says both.
/** @param {{ ids: string[], viewId: string }} params */
export const unfileTeamsWithUndo = async ({ ids, viewId }) => {
  const view = readView(viewId);
  if (!view) return;
  const world = readWorld();
  const roots = getSelectedRoots({ ids, members: world.members });
  const membership = readMembership(viewId);
  const without = Object.fromEntries(Object.entries(membership).filter(([root]) => !roots.includes(root)));
  const claims = getClaims({ view, teams: getTeams(world), membership: without, world });
  const stayCount = roots.filter((r) => claims[r]).length;
  const gone = roots.filter((r) => membership[r] && !claims[r]);
  const stays = stayCount > 0 ? VIEW_TOASTS.staysMany(stayCount) : "";
  if (gone.length === 0) {
    if (stays) showToast({ text: stays });
    return;
  }
  await fileTeams({ viewId, sections: Object.fromEntries(gone.map((r) => [r, null])) });
  unfold(`sc:unsorted:${viewId}`);
  showToast({
    text: [VIEW_TOASTS.movedMany({ n: gone.length, section: VIEW_COPY.unsorted }), stays].filter(Boolean).join(" "),
    undo: { kind: "view", op: { kind: "setMember", viewId, sections: Object.fromEntries(gone.map((r) => [r, membership[r]])) } },
  });
};

// The selection bar's Move picked a section, or several teams were dropped on one: the teams go there, the view shows, the selection clears.
/** @param {{ ids: string[], viewId: string, sectionId: string }} params */
export const moveTeamsWithUndo = async ({ ids, viewId, sectionId }) => {
  const section = sectionOf({ viewId, sectionId });
  if (!section) return;
  const roots = getSelectedRoots({ ids, members: readWorld().members });
  const membership = readMembership(viewId);
  const prev = Object.fromEntries(roots.map((r) => [r, membership[r] ?? null]));
  await fileTeams({ viewId, sections: Object.fromEntries(roots.map((r) => [r, sectionId])) });
  unfold(`sc:${sectionId}`);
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
  /** @param {Record<string, string>} m */
  const reclaim = (m) => getClaims({ view, teams: getTeams(world), membership: m, world });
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

// New view from a filter (desk.js openFilter): the Filters dropdown opens; its Save as view… makes the view.
export const startFilterView = () => focusSearch();

// ── Undo (io/undo.js kind "view") ──

/** @param {any} op */
export const runViewUndo = (op) => {
  switch (op?.kind) {
    case "setRules":
      void writeViews((views) => setSectionRules({ views, viewId: String(op.viewId), sectionId: String(op.sectionId), rules: op.rules ? readRules(op.rules) : null }));
      return;
    case "setMember":
      void fileTeams({ viewId: String(op.viewId), sections: /** @type {Record<string, string | null>} */ (op.sections ?? {}) });
      return;
    case "moveSection":
      placeSection({ viewId: String(op.viewId), id: String(op.sectionId), to: Number(op.to) });
      return;
    // Slice 2.10: Undo of Save as view and of a view from a drop: the view goes, the lens goes back,
    // and a team the drop filed loses the label.
    case "removeView":
      void writeViews((views) => removeView({ views, id: String(op.viewId) }).views);
      if (readStore("namingView")) writeStore({ name: "namingView", value: null });
      writeStore({ name: "lens", value: lensOrDefault(String(op.lens ?? "")) });
      if (op.sections) void fileTeams({ viewId: String(op.viewId), sections: /** @type {Record<string, string | null>} */ (op.sections) });
      return;
    default:
      throw new Error(`gh44-desk: no view undo "${op?.kind}"`);
  }
};

// ── Faster views (slice 2.10, 04 V2 V3 V4; desk.js showNewView, saveFilterAsView, quickView,
// keepQuick, discardQuick, viewFromDrop, finishViewName) ──

// A lens that still exists, else By space (desk.js lensOrDefault).
/** @param {string} lens */
const lensOrDefault = (lens) => (BUILT_IN_LENSES.includes(lens) || readSavedViews().some((v) => v.id === lens) ? lens : LENS.spaces);

// Leaving a quick view discards it: it was never saved (desk.js dropTemp).
/** @param {string} [keepId] */
const dropQuick = (keepId) => {
  const quick = readQuick(readStore("quick"));
  if (quick && quick.view.id !== keepId) writeStore({ name: "quick", value: null });
};

/** @param {{ isNaming: boolean, id: string }} params */
const startNaming = ({ isNaming, id }) => {
  const isSections = !isMerged(readStore("side"));
  writeStore({ name: "namingView", value: isNaming && isSections ? { id, at: Date.now() } : null });
};

/**
 * A new view shows at once (desk.js showNewView): a quick one stays out of the doc and replaces any
 * other quick view, any other is written; the Agents section opens on it, and a saved one may be
 * named in its header. Returns the lens to go back to (never a quick view).
 * @param {{ view: DeskView, isQuick?: boolean, isNaming?: boolean }} params
 */
const showNewView = ({ view, isQuick = false, isNaming = false }) => {
  const prev = getPrevLens({ lens: String(readStore("lens")), quick: readQuick(readStore("quick")) });
  if (isQuick) writeStore({ name: "quick", value: { view, prevLens: prev } });
  else {
    dropQuick();
    void writeViews((views) => putView({ views, view }));
  }
  writeStore({ name: "lens", value: view.id });
  unfold(FOLD.agents);
  startNaming({ isNaming, id: view.id });
  return prev;
};

// Save as view (V2): the search becomes a view of one section with its rules; the search clears and
// the view's name takes the keyboard. Undo takes the view away again.
export const saveSearchAsView = () => {
  if (checking() || isMerged(readStore("side"))) return;
  const search = readSearchState();
  const view = getFilterView({
    tokens: search.tokens, query: search.query, world: readWorld(), viewId: newId("v"), sectionId: newId("s"), viewCount: readSavedViews().length,
  });
  if (!view) return;
  clearSearch();
  const prev = showNewView({ view, isNaming: true });
  showToast({ text: VIEW_TOASTS.savedFilter, undo: { kind: "view", op: { kind: "removeView", viewId: view.id, lens: prev } } });
};

// Quick view of a team or a space (V3), from the row and group menus: temporary, with Keep and Discard.
/** @param {{ scope: "team" | "space", id: string }} params */
export const openQuickView = ({ scope, id }) => {
  if (isMerged(readStore("side"))) return;
  const view = getQuickView({ scope, id, world: readWorld(), viewId: newId("q"), sectionId: newId("s") });
  if (!view) return;
  clearSearch();
  showNewView({ view, isQuick: true });
};

// Keep: the quick view is saved as it is, with the comp's toast (⌥n opens it).
export const keepQuickView = () => {
  const quick = readQuick(readStore("quick"));
  if (!quick || quick.view.id !== String(readStore("lens"))) return;
  const kept = keepQuick({ views: readSavedViews(), quick });
  void writeViews((views) => putView({ views, view: kept.view }));
  writeStore({ name: "quick", value: null });
  showToast({ text: kept.toast });
};

// Discard: the quick view goes and the lens before it comes back.
export const discardQuickView = () => {
  const quick = readQuick(readStore("quick"));
  writeStore({ name: "quick", value: null });
  writeStore({ name: "lens", value: lensOrDefault(quick?.prevLens ?? LENS.spaces) });
};

// Agents dropped on the Agents header (V4): a view with their teams filed in it, named in place after the first.
/** @param {{ ids: string[] }} params */
export const newViewFromDrop = async ({ ids }) => {
  if (checking() || isMerged(readStore("side"))) return;
  const world = readWorld();
  const made = getDropView({ id: ids[0], world, viewId: newId("v"), sectionId: newId("s") });
  if (!made) return;
  const prev = showNewView({ view: made.view, isNaming: true });
  const roots = getSelectedRoots({ ids, members: world.members });
  await fileTeams({ viewId: made.view.id, sections: Object.fromEntries(roots.map((r) => [r, made.view.sections[0].id])) });
  showToast({
    text: roots.length > 1 ? VIEW_TOASTS.fromDropMany(roots.length) : made.toast,
    undo: { kind: "view", op: { kind: "removeView", viewId: made.view.id, lens: prev, sections: Object.fromEntries(roots.map((r) => [r, null])) } },
  });
};

// The name typed in the Agents header: ↵ or leaving keeps it, esc keeps the old one.
/** @param {{ id: string, name: string, isKeep: boolean }} params */
export const finishViewName = ({ id, name, isKeep }) => {
  writeStore({ name: "namingView", value: null });
  if (renameView({ views: readSavedViews(), id, name, isKeep }).status !== "renamed") return;
  void writeViews((views) => {
    const out = renameView({ views, id, name, isKeep });
    return out.status === "renamed" ? out.views : views;
  });
};
