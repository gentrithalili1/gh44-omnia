// The stage island's head (40px, desk.js island): the member's glyph, `n · name`, the Lead mark,
// its place in the team ("child of <lead>" as a link, "n children" or "agent") · branch · context
// size ("83k ctx", read every 10s), then the Terminal / Clean switch and ⤢ for the Focus layout.
// Below 560px the place line and the switch's labels go (desk.css @container). Slice 4.1 fills the
// clean view the switch shows; the switch already keeps the mode per agent.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { focused, checking, settings } from "herdr";
import { islandHead, tag, trackHover, isHovered, seg, iconButton } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { isLead } from "../model/team.js";
import { getMember } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { getStagePlace, getChildrenText, getContextText, getDemoContextText, NARROW_HEAD_W } from "../model/stage.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore, writeStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";
import { readTabs, setActiveLayout } from "../io/tabs.js";
import { syncCanvas } from "../io/canvas.js";
import { readContextTokens } from "../io/context.js";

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

// Read the stage member's context size now (on a member change, and every 10s).
/** @param {{ view: any, cx: any }} params */
const refreshContext = async ({ view, cx }) => {
  if (checking() || isDemo() || view.isReadingContext) return;
  const m = readStageMember({ world: readWorld() });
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
/** @param {{ ui: Ui, lead: DeskMember }} params */
const leadLink = ({ ui, lead }) => {
  const id = "stagehead-lead";
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).flex_none().cursor_pointer().underline().text_color(isHover ? ui.c.text : ui.c.textMuted).child(lead.name)
    .tooltip(`Show ${lead.label} on the stage`)
    .on_click((_e, cx) => {
      putOnStage({ id: lead.id });
      cx.notify();
    }), { ui, id });
};

// The place line: "child of <lead>" or "n children" or "agent", then · branch · context.
/** @param {{ ui: Ui, world: import("../model/world.js").DeskWorld, m: DeskMember, contextText: string | null }} params */
const placeLine = ({ ui, world, m, contextText }) => {
  const { tokens, c } = ui;
  const place = getStagePlace({ members: world.members, id: m.id });
  const lead = place.kind === "child" ? getMember({ world, id: place.lead }) : null;
  const dot = () => div().flex_none().child("·");
  return h_flex().flex_shrink(1).min_w(0).items_center().gap(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle)
    .whitespace_nowrap().overflow_hidden()
    .when(lead !== null, (el) => el.child(div().flex_none().child("child of")).child(leadLink({ ui, lead: /** @type {DeskMember} */ (lead) })))
    .when(place.kind === "lead", (el) => el.child(div().flex_none().child(getChildrenText(place.kind === "lead" ? place.n : 0))))
    .when(place.kind === "agent", (el) => el.child(div().flex_none().child("agent")))
    .when(Boolean(m.branch), (el) => el.child(dot()).child(div().min_w(0).truncate().font_family(ui.mono).child(m.branch ?? "")))
    .when(contextText !== null, (el) => el.child(dot()).child(div().flex_none().font_family(ui.mono).child(contextText ?? "")));
};

// Terminal or Clean for this member (desk.js data-mode): kept per agent, the conductor shows it.
/** @param {{ id: string, mode: string }} params */
const handleMode = ({ id, mode }) => {
  writeStore({ name: "modes", value: { ...readStore("modes"), [id]: mode } });
  writeStore({ name: "lastMode", value: mode });
  syncCanvas();
};

// ⤢: Focus, or back to the layout before it (desk.js data-maximize).
const handleMaximize = () => {
  const { tabs, active } = readTabs();
  const tab = tabs.find((t) => t.id === active);
  if (!tab || tab.kind !== "team") return;
  const back = tab.prevLayout && tab.prevLayout !== "focus" ? tab.prevLayout : "stage";
  setActiveLayout({ layout: tab.layout === "focus" ? back : "focus" });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const m = readStageMember({ world });
  const root = v_flex().id("stagehead-root").size_full().bg(c.island)
    .on_size_change(({ width }, cx) => {
      // Window points → layout units (spike 0.3).
      const zoom = Number(settings()?.zoom ?? 1) || 1;
      const isNarrow = width / zoom < NARROW_HEAD_W;
      if (isNarrow === view.isNarrow) return;
      view.isNarrow = isNarrow;
      cx.notify();
    });
  if (!m) {
    return root.child(islandHead({ id: "stagehead", ui, children: [
      div().text_size(tokens.type.base).text_color(c.textSubtle).child("Pick an agent in the sidebar to put it on the stage."),
    ] }));
  }
  if (!checking() && view.context?.id !== m.id && view.asyncCx && view.contextFor !== m.id) {
    view.contextFor = m.id;
    view.asyncCx.timer.after(0, (cx) => void refreshContext({ view, cx }));
  }
  const isNarrow = view.isNarrow === true;
  const mode = /** @type {Record<string, string>} */ (readStore("modes"))[m.id] === "clean" ? "clean" : "term";
  return root.child(islandHead({ id: "stagehead", ui, children: [
    glyph({ id: "stagehead-glyph", state: m.state, tokens, motion: ui.motion, isLabelled: true }),
    div().flex_shrink(1).min_w(0).max_w(tokens.size.tabMaxW * 2).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(m.label),
    ...(isLead({ members: world.members, id: m.id }) ? [tag({ ui, label: "Lead", tone: "lead" })] : []),
    ...(isNarrow ? [] : [placeLine({ ui, world, m, contextText: readContextText({ view, m }) })]),
    div().flex_1().min_w(tokens.space.s3),
    seg({ id: "stagehead-mode", ui, options: MODES, value: mode, isLabelShown: !isNarrow, onChange: (value) => handleMode({ id: m.id, mode: value }) }),
    iconButton({ id: "stagehead-max", ui, iconName: "expand", size: "sm", tooltip: "Focus on this terminal  ⌘⇧L", onClick: handleMaximize }),
  ] }));
};

// The head reads its member's context size every 10s (live only).
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  cx.timer.every(CONTEXT_MS, (cx) => void refreshContext({ view, cx }));
};
