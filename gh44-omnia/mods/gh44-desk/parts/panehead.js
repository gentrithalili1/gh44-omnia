// The pane header (round 6): the stage's tab block draws one copy on every pane of the shown tab
// (gh44-desk.json `content.pane.header`, props().pane), as gh44-omnia's gh44-pane does, so a lead,
// each child and every split the person makes has its own head: glyph, name (the lead's gold Lead
// pill and count, a child's `n · name`), its repo, worktree and branch, a permission's Allow once and Deny, ⋯ (the pane
// menu: Herdr's, with New sub agent… for the splits in a team tab), zoom (pane.zoom) and close.
// Demo mode maps the render probes' panes to the demo team (io/paneMember.js) and sends no pane
// commands.
// Round 8: the links band between a lead and its row (omnia-row --links) is a gh44-desk pane too;
// its head draws one tree from the lead down into the middle of each sub agent's pane.
import { div } from "gpui-kit";
import { props, checking, panes, spaces, run, settings } from "herdr";
import { teamHead, withHeadFit } from "./head.js";
import { readTeamLines, getRowTones, bandLines, bracketLines, spineLines } from "./teamLines.js";
import { getPaneRole, getHeadState, getHeadCount, getPlainTitle, getLinksPane, SPINE_PREFIX } from "../model/paneHead.js";
import { LINKS_BAND_PX } from "../model/arrange.js";
import { getPendingAsk, getDemoAsk } from "../model/permission.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { MENU_COPY, getPaneMenuKey } from "../model/menus.js";
import { readWorld, isDemo } from "../io/live.js";
import { readPaneMember } from "../io/paneMember.js";
import { queueRowAction, openRowMenu } from "../io/rowActions.js";
import { readHeadPlace, startPlaceReads } from "../io/place.js";
import { readDemoSession } from "../io/ask.js";
import { answerMember } from "../io/answer.js";
import { readTask } from "../io/task.js";
import { readMany } from "../io/hc.js";
import { showToast } from "../io/toasts.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/paneHead.js").HeadPane} HeadPane */

// The screen lines a waiting agent's permission dialog is read from.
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

// The folder this head's pane is in, on its space's machine.
/** @param {HeadPane | null} pane */
const getPaneFolder = (pane) => (pane ? {
  cwd: pane.cwd ?? null,
  on: /** @type {any[]} */ (spaces() ?? []).find((s) => (s.tabs ?? []).some((/** @type {any} */ t) => t.id === pane.tab))?.machine ?? null,
} : null);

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
  const place = readHeadPlace({
    view, folder: getPaneFolder(pane), branch: pane.branch ?? m?.branch ?? null,
    demoRepo: world.spaces.find((s) => s.id === m?.space)?.name ?? null,
  });
  if (!m) {
    // A split the person made, a plain terminal or a mod pane: its name and place, ⋯, zoom, close.
    return root.child(teamHead({
      id, ui, fit, state: null, title: getPlainTitle(pane), isFocused, isZoomed: pane.zoomed === true,
      place,
      onMenu, onZoom, onClose: isLive ? () => queueRowAction({ kind: "closePane", pane: pane.pane }) : () => {},
    }));
  }
  const { role } = getPaneRole({ members: world.members, member: m });
  const ask = readAsk({ view, m });
  return root.child(teamHead({
    id, ui, fit, state: getHeadState({ members: world.members, member: m, role }), title: m.label, logo: m.logo, isLeadPill: role === "lead", isFocused, isZoomed: pane.zoomed === true, isPaneOutlined: true,
    count: getHeadCount({ members: world.members, member: m, role }), place,
    ask, onAnswer: (choice, cx) => handleAnswer({ world, m, choice, cx }),
    onMenu, onZoom,
    // Round 9: this pane closes as a window: it asks to end the agent.
    onClose: () => queueRowAction({ kind: "closePane", pane: pane.pane }),
    closeTooltip: role === "lead" ? MENU_COPY.closeTeam : MENU_COPY.close,
  }));
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  startPlaceReads({ view, cx, readFolder: () => getPaneFolder(readPane()) });
};
