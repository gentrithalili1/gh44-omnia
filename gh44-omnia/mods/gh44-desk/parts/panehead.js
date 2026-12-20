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
// its head draws one tree from the lead down into the middle of each sub agent's pane.
import { div } from "gpui-kit";
import { props, checking, panes, run, openOverlay, home, layoutOptions, settings } from "herdr";
import { teamHead, withHeadFit, getLinkColor, LINK_RADIUS } from "./head.js";
import { getPaneRole, getHeadState, getPaneMeta, getPlainTitle, getFolderText, getSlotMember, getCleanPaneMember, getLinksLead, getLinkXs } from "../model/paneHead.js";
import { getRowMembers, getTeamGap, LINKS_BAND_PX } from "../model/arrange.js";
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
/** @typedef {import("./head.js").LinkTone} LinkTone */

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

// The links band's head (round 8, option C): one tree, an org chart's bracket. A trunk leaves the
// middle of the lead's bottom edge (the band's top) and meets a rail halfway down that runs from the
// first sub agent to the last, with rounded ends; a drop leaves the rail into the middle of each sub
// agent's top edge (the band's bottom). With one sub agent it is one straight line. The tree is the
// faint line grey; the route from the lead to a sub agent with the keyboard draws over it in lavender,
// to one that waits on you in ochre (and the trunk with it, ochre first). A click hands the keyboard
// to the lead.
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
  const width = view.linksWidth ?? 0;
  const xs = getLinkXs({ width, count: row.length, gap: getTeamGap(layoutOptions()?.pane_gaps) });
  const tones = row.map((m) => {
    const own = team.find((t) => t.id === m.id);
    return /** @type {LinkTone} */ (own?.state === "needs" ? "needs" : own?.focused ? "lit" : "line");
  });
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
    .children(getLinkTree({ id: `links-${pane.pane}`, ui, width, xs, tones }));
};

// The tree's pieces, base first and lit routes over it (lavender, then ochre on top).
/** @param {{ id: string, ui: Ui, width: number, xs: number[], tones: LinkTone[] }} params */
const getLinkTree = ({ id, ui, width, xs, tones }) => {
  if (xs.length === 0 || width <= 0) return [];
  const line = getLinkColor({ ui, tone: "line" });
  const midX = Math.round(width / 2);
  const railY = LINKS_BAND_PX / 2;
  const trunkTone = tones.includes("needs") ? "needs" : tones.includes("lit") ? "lit" : "line";
  /** @param {{ key: string, x: number, top: number, color: string }} params */
  const drop = ({ key, x, top, color }) => div().id(`${id}-${key}`).absolute().left(x).top(top).bottom(0).w(1).bg(color);
  if (xs.length === 1) return [drop({ key: "only", x: xs[0], top: 0, color: getLinkColor({ ui, tone: tones[0] }) })];
  const first = xs[0];
  const last = xs[xs.length - 1];
  const base = [
    drop({ key: "trunk", x: midX, top: 0, color: line }).bottom(LINKS_BAND_PX - railY),
    div().id(`${id}-rail`).absolute().left(first).top(railY).bottom(0).w(last - first + 1)
      .border_t(1).border_l(1).border_r(1).rounded_tl(LINK_RADIUS).rounded_tr(LINK_RADIUS).border_color(line),
    ...xs.slice(1, -1).map((x, i) => drop({ key: `drop-${i + 1}`, x, top: railY, color: line })),
  ];
  const routes = ["lit", "needs"].flatMap((tone) => xs.flatMap((x, i) => {
    if (tones[i] !== tone) return [];
    const color = getLinkColor({ ui, tone });
    if (Math.abs(x - midX) < LINK_RADIUS) return [drop({ key: `route-${i}`, x, top: railY, color })];
    const isLeft = x < midX;
    const route = div().id(`${id}-route-${i}`).absolute().left(isLeft ? x : midX).top(railY).bottom(0).w(Math.abs(x - midX) + 1)
      .border_t(1).border_color(color);
    return [isLeft ? route.border_l(1).rounded_tl(LINK_RADIUS) : route.border_r(1).rounded_tr(LINK_RADIUS)];
  }));
  const trunk = trunkTone === "line" ? [] : [drop({ key: "trunk-lit", x: midX, top: 0, color: getLinkColor({ ui, tone: trunkTone }) }).bottom(LINKS_BAND_PX - railY)];
  return [...base, ...routes, ...trunk];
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
  const { role } = getPaneRole({ members: world.members, member: m });
  const ask = readAsk({ view, m });
  const kind = readPaneKind(pane);
  return root.child(teamHead({
    id, ui, fit, state: getHeadState({ members: world.members, member: m, role }), title: m.label, isLeadPill: role === "lead", isFocused, isZoomed: pane.zoomed === true, isPaneOutlined: true,
    meta: getPaneMeta({ members: world.members, member: m, role, contextText: readContextText({ view, m }), now: world.now }),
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
