// The stage card's head (40px): shown only while the stage is one card, the member's clean view, a
// diff, or a paneless agent's or shell's terminal (round 6). The team's panes each draw their own
// head (parts/panehead.js) and the stage then has none. A member's head is the pane head's row
// (parts/head.js): glyph, `n · name`, the gold Lead pill, its quiet line (children · branch · ctx,
// or age · ctx, the context size read every 10s), Terminal / Clean, ⤢ for the Focus layout and ×.
// The switch keeps the mode per agent (io/mode.js) and the conductor shows the clean view (slice
// 4.1). A shell tab draws its terminal's head instead (slice 3.6, parts/shell.js), a diff the diff's.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { focused, checking, settings } from "herdr";
import { islandHead } from "../ui/kit.js";
import { getMember } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { getMaximizeLayout } from "../model/deskLayout.js";
import { getContextText, getDemoContextText, NARROW_HEAD_W } from "../model/stage.js";
import { getHeadFit, getPaneRole, getHeadState, getPaneMeta } from "../model/paneHead.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readTabs, setActiveLayout } from "../io/tabs.js";
import { readContextTokens } from "../io/context.js";
import { setMemberMode } from "../io/mode.js";
import { queueRowAction } from "../io/rowActions.js";
import { MENU_COPY } from "../model/menus.js";
import { teamHead } from "./head.js";
import { diffHead } from "./diff.js";
import { shellHead, startShellPorts } from "./shell.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// How often the head reads the stage member's context size (gh44-pane's pace).
const CONTEXT_MS = 10_000;

// The member the stage shows: the active tab's, else (live) the agent the stage block shows now.
/** @param {{ world: import("../model/world.js").DeskWorld }} params */
const readStageMember = ({ world }) => {
  const fromTab = getMember({ world, id: getStageMember({ tabs: readStore("tabs"), active: readStore("active") }) });
  // Under `herdr-app check` no tab is open: name a child, so check runs the full head.
  if (!fromTab && checking()) return world.members.find((m) => m.lead !== null) ?? null;
  if (fromTab || isDemo()) return fromTab;
  return getMember({ world, id: focused()?.agent ?? null });
};

// The context size: the comp's figure in demo mode, else the last read for this member.
/** @param {{ view: any, m: DeskMember }} params */
const readContextText = ({ view, m }) => {
  if (isDemo()) return getDemoContextText(DEMO_SHARED.agents.find((a) => a.id === m.id)?.ctx);
  return view.context?.id === m.id ? getContextText(view.context.tokens) : null;
};

// Read the head member's context size now (on a member change, and every 10s). readMember: the
// member this head shows (the stage member here, a grid island's member in parts/gridhead.js).
/** @param {{ view: any, cx: any, readMember: () => DeskMember | null }} params */
const refreshContext = async ({ view, cx, readMember }) => {
  if (checking() || isDemo() || view.isReadingContext) return;
  const m = readMember();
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

// ⤢: Focus, or back to the layout before it (desk.js data-maximize).
const handleMaximize = () => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  if (!tab || tab.kind !== "team") return;
  setActiveLayout({ layout: getMaximizeLayout(tab) });
};

// The head's root: island color. It notes when it is narrower than the comp's 560px (the diff and
// shell heads drop pieces then) and its fit for the member head (parts/head.js).
/** @param {{ view: any, ui: Ui, id: string }} params */
export const headRoot = ({ view, ui, id }) => v_flex().id(id).size_full().bg(ui.c.island)
  .on_size_change(({ width }, cx) => {
    // Window points → layout units (spike 0.3).
    const zoom = Number(settings()?.zoom ?? 1) || 1;
    const isNarrow = width / zoom < NARROW_HEAD_W;
    const fit = getHeadFit(width / zoom);
    if (isNarrow === view.isNarrow && fit === view.headFit) return;
    view.isNarrow = isNarrow;
    view.headFit = fit;
    cx.notify();
  });

// A member's card head (round 6: the pane head's row, parts/head.js): glyph, `n · name`, the gold
// Lead pill, its quiet line, Terminal / Clean, ⤢ and ×. The clean or paneless card and every grid
// island head draw it; idPrefix keeps their ids apart, onMaximize is ⤢.
/**
 * @param {{ view: any, ui: Ui, world: import("../model/world.js").DeskWorld, m: DeskMember, idPrefix: string,
 *   readMember: () => DeskMember | null, onMaximize: () => void, maximizeTooltip?: string }} params
 */
export const memberHead = ({ view, ui, world, m, idPrefix, readMember, onMaximize, maximizeTooltip = "Focus on this agent  ⌘⌥L" }) => {
  if (!checking() && view.context?.id !== m.id && view.asyncCx && view.contextFor !== m.id) {
    view.contextFor = m.id;
    view.asyncCx.timer.after(0, (cx) => void refreshContext({ view, cx, readMember }));
  }
  const { role } = getPaneRole({ members: world.members, member: m, tabMemberIds: [] });
  const mode = /** @type {Record<string, string>} */ (readStore("modes"))[m.id] === "clean" ? "clean" : "term";
  return teamHead({
    id: idPrefix, ui, fit: view.headFit ?? "full", state: getHeadState({ members: world.members, member: m, role }), title: m.label, isLeadPill: role === "lead",
    meta: getPaneMeta({ members: world.members, member: m, role, contextText: readContextText({ view, m }), now: world.now }),
    // Terminal or Clean for this member (desk.js data-mode): kept per agent, the conductor shows it.
    mode, onMode: (value) => setMemberMode({ id: m.id, mode: value }),
    onZoom: () => onMaximize(), zoomTooltip: maximizeTooltip,
    // ×: the row menu's Close (round 5): a lead takes its team, Undo reopens from Recently closed.
    onClose: () => queueRowAction({ kind: "close", ids: [m.id] }),
    closeTooltip: role === "lead" ? MENU_COPY.closeTeam : MENU_COPY.close,
  });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const m = readStageMember({ world });
  const root = headRoot({ view, ui, id: "stagehead-root" });
  // A shell tab (slice 3.6): the terminal's head, no switch and no ⤢ (parts/shell.js).
  const shell = shellHead({ view, ui });
  if (shell) return root.child(shell);
  // A diff on the stage (slice 5.4): the head is the diff island's (parts/diff.js).
  const diff = diffHead({ view, ui });
  if (diff) return root.child(diff);
  if (!m) {
    return root.child(islandHead({ id: "stagehead", ui, children: [
      div().text_size(tokens.type.base).text_color(c.textSubtle).child("Pick an agent in the sidebar to put it on the stage."),
    ] }));
  }
  return root.child(memberHead({ view, ui, world, m, idPrefix: "stagehead", readMember: () => readStageMember({ world: readWorld() }), onMaximize: handleMaximize }));
};

// The head reads its member's context size every 10s (live only).
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  startContextReads({ view, cx, readMember: () => readStageMember({ world: readWorld() }) });
  startShellPorts({ view, cx });
};

/** @param {{ view: any, cx: any, readMember: () => DeskMember | null }} params */
export const startContextReads = ({ view, cx, readMember }) => {
  if (checking()) return;
  cx.timer.every(CONTEXT_MS, (cx) => void refreshContext({ view, cx, readMember }));
};
