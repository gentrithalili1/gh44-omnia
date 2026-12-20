// The pane header (round 6): the stage's tab block draws one copy on every pane of the shown tab
// (gh44-desk.json `content.pane.header`, props().pane), as gh44-omnia's gh44-pane does, so a lead,
// each child and every split the person makes has its own head: glyph, name (the lead's gold Lead
// pill, a child's `n · name`), a quiet line, a permission's Allow once and Deny, Terminal / Clean,
// ⋯ (Herdr's pane menu), zoom (pane.zoom) and close. A child under its lead's pane draws the link
// to it (parts/head.js). Terminal / Clean switches only this pane, as herdr-over9k's chat view
// (io/cleanPane.js): Clean splits a clean pane beside it and zooms that one, so the member's clean
// view fills the tab (a sub agent's pane among others switches in place instead, round 7); the clean
// pane gets this same head with Clean selected, and its Terminal closes it, so the terminal's pane is
// there as it was. A slot stands for a child with no pane in the lead's
// tab (omnia-row --slots): its Terminal brings the terminal here (gh44-omnia's omnia-pane). Demo mode
// maps the render probes' panes to the demo team (io/paneMember.js) and sends no pane commands.
// Round 8: the links band between a lead and its row (omnia-row --links) is a gh44-desk pane too;
// its head draws one line from the lead down to each sub agent's head link, in the gap's color.
import { div } from "gpui-kit";
import { props, checking, panes, run, openOverlay, home, layoutOptions, settings } from "herdr";
import { teamHead, withHeadFit, getLinkColor, LINK_X } from "./head.js";
import { getPaneRole, getHeadState, getPaneMeta, getPlainTitle, getFolderText, getSlotMember, getCleanPaneMember, getLinksLead, getLinkXs } from "../model/paneHead.js";
import { getRowMembers, getTeamGap } from "../model/arrange.js";
import { getContextText, getDemoContextText } from "../model/stage.js";
import { getPendingAsk, getDemoAsk } from "../model/permission.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { MENU_COPY } from "../model/menus.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readPaneMember } from "../io/paneMember.js";
import { runOmnia } from "../io/omnia.js";
import { enterCleanPane, leaveCleanPane } from "../io/cleanPane.js";
import { queueRowAction } from "../io/rowActions.js";
import { readContextTokens } from "../io/context.js";
import { readDemoSession } from "../io/ask.js";
import { answerMember } from "../io/answer.js";
import { readTask } from "../io/task.js";
import { readMany } from "../io/hc.js";
import { showToast } from "../io/toasts.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/paneHead.js").HeadPane} HeadPane */

// How often a head reads its agent's context size (gh44-pane's pace), and the screen lines a
// waiting agent's permission dialog is read from.
const CONTEXT_MS = 10_000;
const ASK_LINES = 40;
// Herdr's pane menu (gh44-pane's width).
const MENU_WIDTH = 200;
// omnia-pane term (a slot's terminal) changes one block of the layout document in a few hc calls.
const PANE_MODE_TIMEOUT_MS = 15_000;

// The pane this copy heads. Under `herdr-app check` (no pane) a stand-in, so check runs the head.
/** @returns {HeadPane | null} */
const readPane = () => {
  const id = props()?.pane;
  const all = /** @type {HeadPane[]} */ (panes() ?? []);
  const own = all.find((p) => p.pane === id) ?? null;
  if (own || !checking()) return own;
  return { pane: "check", terminal: null, tab: "check", focused: true, zoomed: false };
};

// The member ids of the panes in this pane's tab: a child is linked when its lead is among them.
/** @param {{ world: import("../model/world.js").DeskWorld, pane: HeadPane }} params */
const readTabMemberIds = ({ world, pane }) => /** @type {HeadPane[]} */ (panes() ?? [])
  .filter((p) => p.tab === pane.tab)
  .map((p) => readPaneMember({ world, pane: p })?.id ?? null);

/** @param {{ view: any, m: DeskMember }} params */
const readContextText = ({ view, m }) => {
  if (isDemo()) return getDemoContextText(DEMO_SHARED.agents.find((a) => a.id === m.id)?.ctx);
  return view.context?.id === m.id ? getContextText(view.context.tokens) : null;
};

// The context size of this head's agent, now and every 10s (live only).
/** @param {{ view: any, cx: any }} params */
const refreshContext = async ({ view, cx }) => {
  if (checking() || isDemo() || view.isReadingContext) return;
  const pane = readPane();
  const m = pane ? readPaneMember({ world: readWorld(), pane }) : null;
  if (!m) return;
  view.isReadingContext = true;
  try {
    const tokens = await readContextTokens({ terminal: m.id, session: m.labels["revive.session"] ?? null });
    if (view.context?.id === m.id && view.context.tokens === tokens) return;
    view.context = { id: m.id, tokens };
    cx.notify();
  } finally {
    view.isReadingContext = false;
  }
};

// A waiting agent's dialog, read once each time it starts waiting (live only).
/** @param {{ view: any, cx: any, m: DeskMember }} params */
const refreshScreen = async ({ view, cx, m }) => {
  try {
    const texts = await readMany({ terminals: [m.id], lines: ASK_LINES });
    view.screen = { key: `${m.id}:${m.since}`, text: texts[m.id] ?? "" };
    cx.notify();
  } catch (error) {
    console.log(`gh44-desk: the permission of ${m.label} was not read: ${error}`);
  }
};

// The permission this pane's agent waits on, or null.
/** @param {{ view: any, m: DeskMember }} params */
const readAsk = ({ view, m }) => {
  if (m.state !== "needs") return null;
  if (isDemo()) return getDemoAsk(readDemoSession(m.id));
  const key = `${m.id}:${m.since}`;
  if (view.screenFor !== key && view.asyncCx) {
    view.screenFor = key;
    view.asyncCx.timer.after(0, (/** @type {any} */ cx) => void refreshScreen({ view, cx, m }));
  }
  return getPendingAsk({ status: m, screen: view.screen?.key === key ? view.screen.text : null });
};

// Allow once or Deny, then the comp's toast; an open decision the member raised in its team's task
// doc is recorded with the answer (as the tiles did, slice 3.5).
/** @param {{ world: import("../model/world.js").DeskWorld, m: DeskMember, choice: "once" | "deny", cx: any }} params */
const handleAnswer = ({ world, m, choice, cx }) => {
  const shown = readTask({ root: getMember({ world, id: m.root }) });
  const docName = shown.status === "ready" ? shown.name : null;
  const decisions = shown.status === "ready" ? readTaskDoc(shown.doc)?.decisions ?? [] : [];
  const decision = decisions.find((d) => d.state === "open" && d.from === m.id)?.q ?? null;
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await answerMember({ terminal: m.id, choice, docName, decision, cx: acx });
    switch (outcome.status) {
      case "sent":
        showToast({ text: `Sent ${outcome.key} to ${m.label} (hc keys, same terminal).` });
        return;
      case "failed":
        showToast({ text: `Could not answer ${m.label}: ${outcome.reason}` });
        return;
      default:
        throw new Error(`unknown answer outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
};

// A slot's Terminal gives it its terminal, moving it here from another tab (gh44-omnia's omnia-pane).
/** @param {{ m: DeskMember, cx: any }} params */
const handleSlotTerminal = ({ m, cx }) => {
  cx.spawn(async () => {
    const outcome = await runOmnia({ tool: "omnia-pane", args: ["term", m.id], timeoutMs: PANE_MODE_TIMEOUT_MS });
    switch (outcome.status) {
      case "done":
        return;
      case "failed":
        showToast({ text: `Could not show ${m.label} as Terminal: ${outcome.reason}` });
        return;
      default:
        throw new Error(`unknown omnia-pane outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
};

// What a member's pane is: its terminal, its clean pane (Clean) or a slot (no pane in this tab).
/** @param {HeadPane} pane @returns {"term" | "clean" | "slot"} */
const readPaneKind = (pane) => {
  if (getSlotMember(pane) !== null) return "slot";
  return getCleanPaneMember({ pane, cleanPanes: readStore("cleanPanes") }) !== null ? "clean" : "term";
};

// Terminal / Clean on this pane. kind: what the pane is now. Picking the mode it shows does nothing.
/** @param {{ view: any, m: DeskMember, pane: HeadPane, kind: "term" | "clean" | "slot", mode: string, cx: any }} params */
const handleMode = ({ view, m, pane, kind, mode, cx }) => {
  const isClean = mode === "clean";
  switch (kind) {
    case "term":
      if (isClean) enterCleanPane({ member: m.id, pane: pane.pane, cx: view.asyncCx ?? cx });
      return;
    case "clean":
      if (!isClean) leaveCleanPane({ cleanPane: pane.pane });
      return;
    case "slot":
      if (!isClean) handleSlotTerminal({ m, cx });
      return;
    default:
      throw new Error(`unknown pane kind: ${/** @type {any} */ (kind)}`);
  }
};

// The links band's head: a line from its top edge (the lead's bottom edge) to its bottom edge (the
// sub agent's head, whose own link goes on into its glyph), one per sub agent in the row, at the x
// of its pane in the row's equal widths. Each line takes its sub agent's tone. A click hands the
// keyboard to the lead.
/** @param {{ view: any, ui: Ui, pane: HeadPane, lead: string }} params */
const linksHead = ({ view, ui, pane, lead }) => {
  const world = readWorld();
  const all = /** @type {HeadPane[]} */ (panes() ?? []);
  const team = all.filter((p) => p.tab === pane.tab)
    .map((p) => ({ p, m: readPaneMember({ world, pane: p }) }))
    .filter((x) => x.m !== null)
    .map(({ p, m }) => ({ id: /** @type {DeskMember} */ (m).id, lead: /** @type {DeskMember} */ (m).lead, pane: p.pane, focused: p.focused, state: /** @type {DeskMember} */ (m).state }));
  const leadId = isDemo() || checking() ? team.find((m) => m.lead === null)?.id ?? lead : lead;
  const row = getRowMembers({ lead: leadId, tab: pane.tab, team, panes: all });
  const xs = getLinkXs({ width: view.linksWidth ?? 0, count: row.length, gap: getTeamGap(layoutOptions()?.pane_gaps), inset: LINK_X });
  const leadPane = team.find((m) => m.id === leadId)?.pane ?? null;
  return div().id(`links-${pane.pane}`).relative().size_full().bg(ui.c.chrome)
    .on_size_change(({ width }, cx) => {
      // Window points → layout units (spike 0.3).
      const w = width / (Number(settings()?.zoom ?? 1) || 1);
      if (w === view.linksWidth) return;
      view.linksWidth = w;
      cx.notify();
    })
    .on_click(() => {
      if (leadPane && !isDemo() && !checking()) run("pane.focus", { pane: leadPane });
    })
    .children(row.map((m, i) => {
      const own = team.find((t) => t.id === m.id);
      const tone = own?.state === "needs" ? "needs" : own?.focused ? "lit" : "line";
      return div().id(`links-${pane.pane}-${m.id}`).absolute().top(0).bottom(0).left(xs[i] ?? 0).w(1).bg(getLinkColor({ ui, tone }));
    }));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const pane = readPane();
  if (!pane) return div();
  const lead = getLinksLead(pane);
  if (lead !== null) return linksHead({ view, ui, pane, lead });
  const world = readWorld();
  const m = readPaneMember({ world, pane });
  const isLive = !isDemo() && !checking();
  const fit = view.headFit ?? "full";
  const id = `panehead-${pane.pane}`;
  const isFocused = pane.focused !== false;
  const onZoom = isLive ? () => run("pane.zoom", { pane: pane.pane }) : () => {};
  const onMenu = isLive && pane.terminal ? () => openOverlay({ mod: "menu", kind: "popup", width: MENU_WIDTH, props: { tab: "pane", target: { pane: pane.pane, terminal: pane.terminal } } }) : null;
  const root = withHeadFit({ view, el: div().id(`${id}-root`).size_full() })
    .on_click(() => {
      if (isLive) run("pane.focus", { pane: pane.pane });
    });
  if (!m) {
    // A split the person made, a plain terminal or a mod pane: its name and folder, ⋯, zoom, close.
    return root.child(teamHead({
      id, ui, fit, state: null, title: getPlainTitle(pane), isFocused, isZoomed: pane.zoomed === true,
      meta: getPaneMeta({ members: world.members, member: null, role: "plain", contextText: null, folder: getFolderText({ cwd: pane.cwd, home: home() }), now: world.now }),
      onMenu, onZoom, onClose: isLive ? () => run("pane.close", { pane: pane.pane }) : () => {},
    }));
  }
  if (view.contextFor !== m.id && view.asyncCx && !checking()) {
    view.contextFor = m.id;
    view.asyncCx.timer.after(0, (/** @type {any} */ cx) => void refreshContext({ view, cx }));
  }
  const { role, isLinked } = getPaneRole({ members: world.members, member: m, tabMemberIds: readTabMemberIds({ world, pane }) });
  const ask = readAsk({ view, m });
  const isNeeds = ask !== null || m.state === "needs";
  const kind = readPaneKind(pane);
  return root.child(teamHead({
    id, ui, fit, state: getHeadState({ members: world.members, member: m, role }), title: m.label, isLeadPill: role === "lead", isFocused, isZoomed: pane.zoomed === true, isPaneOutlined: true,
    meta: getPaneMeta({ members: world.members, member: m, role, contextText: readContextText({ view, m }), now: world.now }),
    // A zoomed pane (Clean fills the tab, or the person's zoom) hides the lead it would link to.
    link: isLinked && pane.zoomed !== true ? (isNeeds ? "needs" : isFocused ? "lit" : "line") : null,
    ask, onAnswer: (choice, cx) => handleAnswer({ world, m, choice, cx }),
    mode: kind === "term" ? "term" : "clean",
    onMode: isLive ? (mode, cx) => handleMode({ view, m, pane, kind, mode, cx }) : () => {},
    onMenu, onZoom,
    onClose: () => queueRowAction({ kind: "close", ids: [m.id] }),
    closeTooltip: role === "lead" ? MENU_COPY.closeTeam : MENU_COPY.close,
  }));
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  cx.timer.every(CONTEXT_MS, (/** @type {any} */ cx) => void refreshContext({ view, cx }));
};
