// The pane header (round 6): the stage's tab block draws one copy on every pane of the shown tab
// (gh44-desk.json `content.pane.header`, props().pane), as gh44-omnia's gh44-pane does, so a lead,
// each child and every split the person makes has its own head: glyph, name (the lead's gold Lead
// pill, a child's `n · name`), a quiet line, a permission's Allow once and Deny, ⋯ (the pane
// menu: Herdr's, with New sub agent… for the splits in a team tab), Terminal / Clean, zoom (pane.zoom)
// and close. Terminal / Clean switches only this pane, in place (io/cleanPane.js): Clean puts the
// member's slot (a gh44-desk pane drawing its clean view) in its terminal's place, one write of the
// tab's document; the slot gets this same head with Clean selected, and its Terminal writes the
// terminal back. A slot also stands for a child with no pane in the lead's tab (omnia-row --slots):
// its Terminal brings the terminal here. Demo mode maps the render probes' panes to the demo team
// (io/paneMember.js) and sends no pane commands.
// Round 8: the links band between a lead and its row (omnia-row --links) is a gh44-desk pane too;
// its head draws one tree from the lead down into the middle of each sub agent's pane.
import { div } from "gpui-kit";
import { props, checking, panes, run, home, settings } from "herdr";
import { teamHead, withHeadFit } from "./head.js";
import { readTeamLines, getRowTones, bandLines, bracketLines, spineLines } from "./teamLines.js";
import { getPaneRole, getHeadState, getPaneMeta, getPlainTitle, getFolderText, getSlotMember, getLinksPane, SPINE_PREFIX } from "../model/paneHead.js";
import { LINKS_BAND_PX } from "../model/arrange.js";
import { getContextText, getDemoContextText } from "../model/stage.js";
import { getPendingAsk, getDemoAsk } from "../model/permission.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { MENU_COPY, getPaneMenuKey } from "../model/menus.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readWorld, isDemo } from "../io/live.js";
import { readPaneMember } from "../io/paneMember.js";
import { switchPaneMode } from "../io/cleanPane.js";
import { queueRowAction, openRowMenu } from "../io/rowActions.js";
import { readContextTokens } from "../io/context.js";
import { readDemoSession } from "../io/ask.js";
import { answerMember } from "../io/answer.js";
import { readTask } from "../io/task.js";
import { readMany } from "../io/hc.js";
import { showToast } from "../io/toasts.js";
import { readStore } from "../io/shared.js";
import { getStageMember } from "../model/tabs.js";
import { readHistory, getHistoryTarget, isBackShown } from "../model/history.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/paneHead.js").HeadPane} HeadPane */

// How often a head reads its agent's context size (gh44-pane's pace), and the screen lines a
// waiting agent's permission dialog is read from.
const CONTEXT_MS = 10_000;
const ASK_LINES = 40;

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

// Terminal / Clean on this pane, one write of the tab's document either way (io/cleanPane.js). A
// slot's Terminal also brings a terminal here from another tab.
// Picking the mode the pane shows does nothing.
/** @param {{ view: any, m: DeskMember, pane: HeadPane, mode: string, cx: any }} params */
const handleMode = ({ view, m, pane, mode, cx }) => {
  const kind = getSlotMember(pane) === null ? "term" : "clean";
  if (mode === kind) return;
  const acx = view.asyncCx ?? cx;
  acx.spawn(async () => {
    const outcome = await switchPaneMode({ kind: kind === "term" ? "clean" : "term", member: m.id, isZoomed: pane.zoomed === true, cx: acx });
    switch (outcome.status) {
      case "done":
        return;
      case "failed":
        showToast({ text: `Could not show ${m.label} as ${kind === "term" ? "Clean" : "Terminal"}: ${outcome.reason}` });
        return;
      default:
        throw new Error(`unknown pane mode outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
};

// The head of a pane of the team's lines (parts/teamLines.js): a band's head is the whole band; the
// spine's head draws the trunk's first 40px, its branch into the first row, and the trunk going on
// down when there are more rows. A click hands the keyboard to the lead.
/** @param {{ view: any, ui: Ui, pane: HeadPane, links: import("../model/paneHead.js").LinksPane }} params */
const linksHead = ({ view, ui, pane, links }) => {
  const { tones, leadPane } = readTeamLines({ tab: pane.tab, lead: links.lead });
  const width = view.linksWidth ?? 0;
  const id = `links-${pane.pane}`;
  // A band with no spine beside it is a lone row's: the bracket from the middle of the lead.
  const hasSpine = (panes() ?? []).some((p) => p.tab === pane.tab && p.pane.startsWith(`${SPINE_PREFIX}${links.lead}/`));
  const rowLines = hasSpine ? bandLines : bracketLines;
  const lines = links.kind === "band"
    ? rowLines({ id, ui, width, count: links.count ?? tones.length, tones: tones.slice(links.from, links.count === null ? undefined : links.from + links.count) })
    : spineLines({
      id, ui, width, top: 0, height: LINKS_BAND_PX, rowTones: getRowTones({ tones, counts: links.counts }),
      // Only the first branch is in the head; the others are further down (the body draws them).
      ys: links.counts.map((_, k) => (k === 0 ? LINKS_BAND_PX / 2 : Number.MAX_SAFE_INTEGER)),
    });
  return div().id(id).relative().size_full().bg(ui.c.chrome)
    .on_size_change(({ width: w }, cx) => {
      // Window points → layout units (spike 0.3).
      const units = w / (Number(settings()?.zoom ?? 1) || 1);
      if (units === view.linksWidth) return;
      view.linksWidth = units;
      cx.notify();
    })
    .on_click(() => {
      if (leadPane && !isDemo() && !checking()) run("pane.focus", { pane: leadPane });
    })
    .children(lines);
};

// Round 8 (spike clean-back): the stage member's head names where ⌘[ goes after a jump (a sub agent
// opened from its lead: ‹ <lead>); none on a lead going down to its own sub agent.
/** @param {{ world: any, m: DeskMember }} params @returns {import("./head.js").HeadLink | null} */
const getHeadBack = ({ world, m }) => {
  if (getStageMember({ tabs: readStore("tabs"), active: readStore("active") }) !== m.id) return null;
  const target = getHistoryTarget({ history: readHistory(readStore("history")), dir: "back", current: m.id, isKnown: (id) => getMember({ world, id }) !== null });
  const targetMember = target ? getMember({ world, id: target.id }) : null;
  if (!targetMember || !isBackShown({ target, targetLead: targetMember.lead, current: m.id })) return null;
  return {
    title: targetMember.label,
    tooltip: `Back to ${targetMember.label}  ⌘[`,
    onClick: () => {
      if (!isDemo() && !checking()) run("gh44-desk.back");
    },
  };
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const pane = readPane();
  if (!pane) return div();
  const links = getLinksPane(pane);
  if (links !== null) return linksHead({ view, ui, pane, links });
  const world = readWorld();
  const m = readPaneMember({ world, pane });
  const isLive = !isDemo() && !checking();
  const fit = view.headFit ?? "full";
  const id = `panehead-${pane.pane}`;
  const isFocused = pane.focused !== false;
  const onZoom = isLive ? () => run("pane.zoom", { pane: pane.pane }) : () => {};
  const terminal = pane.terminal;
  // A terminal pane's ⋯; in demo a stand-in, so render checks show it where it is live.
  const onMenu = terminal ? () => {
    if (isLive) openRowMenu({ menuKey: getPaneMenuKey({ pane: pane.pane, terminal }), spot: null });
  } : null;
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
  return root.child(teamHead({
    back: getHeadBack({ world, m }),
    id, ui, fit, state: getHeadState({ members: world.members, member: m, role }), title: m.label, isLeadPill: role === "lead", isFocused, isZoomed: pane.zoomed === true, isPaneOutlined: true,
    meta: getPaneMeta({ members: world.members, member: m, role, contextText: readContextText({ view, m }), now: world.now }),
    ask, onAnswer: (choice, cx) => handleAnswer({ world, m, choice, cx }),
    mode: getSlotMember(pane) === null ? "term" : "clean",
    onMode: isLive ? (mode, cx) => handleMode({ view, m, pane, mode, cx }) : () => {},
    onMenu, onZoom,
    // Round 9: this pane closes as a window: one of several views goes alone, the last asks to end the agent.
    onClose: () => queueRowAction({ kind: "closePane", pane: pane.pane }),
    closeTooltip: role === "lead" ? MENU_COPY.closeTeam : MENU_COPY.close,
  }));
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  cx.timer.every(CONTEXT_MS, (/** @type {any} */ cx) => void refreshContext({ view, cx }));
};
