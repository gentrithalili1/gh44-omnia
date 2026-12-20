// The stage island's head (40px, desk.js island): the member's glyph, `n · name`, the Lead mark,
// its place in the team ("child of <lead>" as a link, "n children" or "agent") and its branch.
// Slice 3.1 adds context size and the ⤢ button, 4.1 the Terminal / Clean switch.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { focused, checking } from "herdr";
import { islandHead, tag, trackHover, isHovered } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { getChildren, isLead } from "../model/team.js";
import { getMember } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// The member the stage shows: the active tab's, else (live) the agent the stage block shows now.
/** @param {{ world: import("../model/world.js").DeskWorld }} params */
const readStageMember = ({ world }) => {
  const fromTab = getMember({ world, id: getStageMember({ tabs: readStore("tabs"), active: readStore("active") }) });
  // Under `herdr-app check` no tab is open: name a child, so check runs the full head.
  if (!fromTab && checking()) return world.members.find((m) => m.lead !== null) ?? null;
  if (fromTab || isDemo()) return fromTab;
  return getMember({ world, id: focused()?.agent ?? null });
};

// "child of <lead>" with the lead as a link that puts it on the stage.
/** @param {{ ui: Ui, lead: DeskMember }} params */
const leadLink = ({ ui, lead }) => {
  const id = "stagehead-lead";
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).flex_none().cursor_pointer().underline().text_color(isHover ? ui.c.text : ui.c.textMuted).child(lead.name)
    .on_click((_e, cx) => {
      putOnStage({ id: lead.id });
      cx.notify();
    }), { ui, id });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const m = readStageMember({ world });
  if (!m) {
    return v_flex().id("stagehead-root").size_full().bg(c.island)
      .child(islandHead({ id: "stagehead", ui, children: [
        div().text_size(tokens.type.base).text_color(c.textSubtle).child("Pick an agent in the sidebar to put it on the stage."),
      ] }));
  }
  const lead = getMember({ world, id: m.lead });
  const n = getChildren({ members: world.members, id: m.id }).length;
  const place = lead ? null : n ? `${n} ${n === 1 ? "child" : "children"}` : "agent";
  return v_flex().id("stagehead-root").size_full().bg(c.island)
    .child(islandHead({ id: "stagehead", ui, children: [
      glyph({ id: "stagehead-glyph", state: m.state, tokens, motion: ui.motion, isLabelled: true }),
      div().flex_none().max_w(tokens.size.tabMaxW * 2).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(m.label),
      ...(isLead({ members: world.members, id: m.id }) ? [tag({ ui, label: "Lead", tone: "lead" })] : []),
      h_flex().flex_1().min_w(0).items_center().gap(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap().overflow_hidden()
        .when(lead !== null, (el) => el.child(div().flex_none().child("child of")).child(leadLink({ ui, lead: /** @type {DeskMember} */ (lead) })))
        .when(place !== null, (el) => el.child(div().flex_none().child(place ?? "")))
        .when(Boolean(m.branch), (el) => el.child(div().flex_none().child("·")).child(div().min_w(0).truncate().font_family(ui.mono).child(m.branch ?? ""))),
    ] }));
};
