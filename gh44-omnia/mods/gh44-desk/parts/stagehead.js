// The stage island's head (40px, desk.js island): the member's glyph, `n · name`, the Lead mark,
// its place in the team ("child of <lead>" as a link, "n children" or "agent") · branch · context
// size ("83k ctx", read every 10s), then the Terminal / Clean switch, ⤢ for the Focus layout and ×
// to close the agent (round 5). It is the stage card's only header: the panes under it have none.
// Below 560px the place line and the switch's labels go (desk.css @container). The switch keeps the
// mode per agent (io/mode.js) and the conductor shows the clean view (slice 4.1). A shell tab draws its
// terminal's head instead (slice 3.6, parts/shell.js).
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { focused, checking, settings } from "herdr";
import { islandHead, tag, trackHover, isHovered, seg, iconButton } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { isLead } from "../model/team.js";
import { getMember } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { getMaximizeLayout } from "../model/deskLayout.js";
import { getStagePlace, getChildrenText, getContextText, getDemoContextText, NARROW_HEAD_W } from "../model/stage.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";
import { readTabs, setActiveLayout } from "../io/tabs.js";
import { readContextTokens } from "../io/context.js";
import { setMemberMode } from "../io/mode.js";
import { queueRowAction } from "../io/rowActions.js";
import { MENU_COPY } from "../model/menus.js";
import { diffHead } from "./diff.js";
import { shellHead, startShellPorts } from "./shell.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// How often the head reads the stage member's context size (gh44-pane's pace).
const CONTEXT_MS = 10_000;
const MODES = [
  { value: "term", label: "Terminal", iconName: "terminal", tooltip: "Terminal  ⌘\\" },
  { value: "clean", label: "Clean", iconName: "clean", tooltip: "Clean  ⌘\\" },
];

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

// "child of <lead>" with the lead as a link that puts it on the stage.
/** @param {{ ui: Ui, lead: DeskMember, idPrefix: string }} params */
const leadLink = ({ ui, lead, idPrefix }) => {
  const id = `${idPrefix}-lead`;
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).flex_none().cursor_pointer().underline().text_color(isHover ? ui.c.text : ui.c.textMuted).child(lead.name)
    .tooltip(`Show ${lead.label} on the stage`)
    .on_click((_e, cx) => {
      // A grid head under it takes clicks too (parts/gridhead.js).
      cx.stop_propagation();
      putOnStage({ id: lead.id });
      cx.notify();
    }), { ui, id });
};

// The place line: "child of <lead>" or "n children" or "agent", then · branch · context.
/** @param {{ ui: Ui, world: import("../model/world.js").DeskWorld, m: DeskMember, contextText: string | null, idPrefix: string }} params */
const placeLine = ({ ui, world, m, contextText, idPrefix }) => {
  const { tokens, c } = ui;
  const place = getStagePlace({ members: world.members, id: m.id });
  const lead = place.kind === "child" ? getMember({ world, id: place.lead }) : null;
  const dot = () => div().flex_none().child("·");
  return h_flex().flex_shrink(1).min_w(0).items_center().gap(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle)
    .whitespace_nowrap().overflow_hidden()
    .when(lead !== null, (el) => el.child(div().flex_none().child("child of")).child(leadLink({ ui, lead: /** @type {DeskMember} */ (lead), idPrefix })))
    .when(place.kind === "lead", (el) => el.child(div().flex_none().child(getChildrenText(place.kind === "lead" ? place.n : 0))))
    .when(place.kind === "agent", (el) => el.child(div().flex_none().child("agent")))
    .when(Boolean(m.branch), (el) => el.child(dot()).child(div().min_w(0).truncate().font_family(ui.mono).child(m.branch ?? "")))
    .when(contextText !== null, (el) => el.child(dot()).child(div().flex_none().font_family(ui.mono).child(contextText ?? "")));
};

// ⤢: Focus, or back to the layout before it (desk.js data-maximize).
const handleMaximize = () => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  if (!tab || tab.kind !== "team") return;
  setActiveLayout({ layout: getMaximizeLayout(tab) });
};

// The head's root: island color, and it notes when its island is narrower than the comp's 560px.
/** @param {{ view: any, ui: Ui, id: string }} params */
export const headRoot = ({ view, ui, id }) => v_flex().id(id).size_full().bg(ui.c.island)
  .on_size_change(({ width }, cx) => {
    // Window points → layout units (spike 0.3).
    const zoom = Number(settings()?.zoom ?? 1) || 1;
    const isNarrow = width / zoom < NARROW_HEAD_W;
    if (isNarrow === view.isNarrow) return;
    view.isNarrow = isNarrow;
    cx.notify();
  });

// A member's island head (desk.js island): glyph, `n · name`, Lead mark, place line, the Terminal /
// Clean switch and ⤢. The stage head and every grid island head draw it; idPrefix keeps their ids
// apart, onMaximize is ⤢.
/**
 * @param {{ view: any, ui: Ui, world: import("../model/world.js").DeskWorld, m: DeskMember, idPrefix: string,
 *   readMember: () => DeskMember | null, onMaximize: () => void }} params
 */
export const memberHead = ({ view, ui, world, m, idPrefix, readMember, onMaximize }) => {
  const { tokens, c } = ui;
  if (!checking() && view.context?.id !== m.id && view.asyncCx && view.contextFor !== m.id) {
    view.contextFor = m.id;
    view.asyncCx.timer.after(0, (cx) => void refreshContext({ view, cx, readMember }));
  }
  const isNarrow = view.isNarrow === true;
  const mode = /** @type {Record<string, string>} */ (readStore("modes"))[m.id] === "clean" ? "clean" : "term";
  return islandHead({ id: idPrefix, ui, children: [
    glyph({ id: `${idPrefix}-glyph`, state: m.state, tokens, motion: ui.motion, isLabelled: true }),
    div().flex_shrink(1).min_w(0).max_w(tokens.size.tabMaxW * 2).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(m.label),
    ...(isLead({ members: world.members, id: m.id }) ? [tag({ ui, label: "Lead", tone: "lead" })] : []),
    ...(isNarrow ? [] : [placeLine({ ui, world, m, contextText: readContextText({ view, m }), idPrefix })]),
    div().flex_1().min_w(tokens.space.s3),
    seg({ id: `${idPrefix}-mode`, ui, options: MODES, value: mode, isLabelShown: !isNarrow, onChange: (value, cx) => {
      cx.stop_propagation();
      // Terminal or Clean for this member (desk.js data-mode): kept per agent, the conductor shows it.
      setMemberMode({ id: m.id, mode: value });
    } }),
    iconButton({ id: `${idPrefix}-max`, ui, iconName: "expand", size: "sm", tooltip: "Focus on this terminal  ⌘⌥L", onClick: (cx) => {
      cx.stop_propagation();
      onMaximize();
    } }),
    // ×: the row menu's Close (round 5): a lead takes its team, Undo reopens from Recently closed.
    iconButton({ id: `${idPrefix}-close`, ui, iconName: "x", size: "sm", tooltip: isLead({ members: world.members, id: m.id }) ? MENU_COPY.closeTeam : MENU_COPY.close, onClick: (cx) => {
      cx.stop_propagation();
      queueRowAction({ kind: "close", ids: [m.id] });
    } }),
  ] });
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
