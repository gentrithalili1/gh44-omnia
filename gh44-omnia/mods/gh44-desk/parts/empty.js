// The empty desk: no tab open. Its own block under the canvas, shown only then
// (model/deskLayout.js). In the middle: the teams to go back to, those that wait on you first
// (model/emptyDesk.js), then New work, Search and Commands with their keys.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { run } from "herdr";
import { getResumeRows } from "../model/emptyDesk.js";
import { readWorld } from "../io/live.js";
import { readPaletteKey } from "../io/keys.js";
import { openNewWork } from "../io/newWork.js";
import { focusSearch } from "../io/search.js";
import { readUnseen } from "../io/seen.js";
import { isUnseenDotsOn } from "../io/settings.js";
import { putOnStage } from "../io/stage.js";
import { glyph } from "../ui/glyphs.js";
import { icon } from "../ui/icons.js";
import { kbd, row } from "../ui/kit.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */

const WIDTH = 420;
const ROW_H = 32;
const TIME_W = 28;
const COPY = {
  resume: "Jump back in",
  none: "No agents running",
  noneText: "Start new work and its agent opens here.",
  newWork: "New work",
  search: "Search agents and terminals",
  commands: "Commands",
  /** @param {number} n */
  rest: (n) => `${n} more in the sidebar`,
};

/** @param {{ ui: Ui, children: any[] }} params */
const lead = ({ ui, children }) => div().flex_none().w(ui.tokens.size.glyph * 2).flex().items_center().children(children);

/** @param {{ ui: Ui, text: string }} params */
const label = ({ ui, text }) => div().flex_1().min_w(0).truncate().text_size(ui.tokens.type.base).text_color(ui.c.text).child(text);

/** @param {{ ui: Ui, item: import("../model/emptyDesk.js").ResumeRow }} params */
const resumeRow = ({ ui, item }) => {
  const { tokens, c } = ui;
  const detailColor = !item.isWaiting ? c.textSubtle : item.state === "blocked" ? c.blockedText : c.needsText;
  return row({
    id: `empty-${item.id}`, ui, height: ROW_H, indent: tokens.space.s4, gap: tokens.space.s4,
    onClick: () => putOnStage({ id: item.openId }),
    children: [
      lead({ ui, children: [glyph({
        id: `empty-${item.id}-glyph`, state: item.state, logo: item.logo, role: item.isLead ? "lead" : "agent", tokens, motion: ui.motion,
      })] }),
      label({ ui, text: item.name }),
      div().flex_none().text_size(tokens.type.sm).text_color(detailColor).child(item.detail),
      div().flex_none().w(TIME_W).flex().justify_end().child(kbd({ ui, text: item.time })),
    ],
  });
};

/** @param {{ ui: Ui, id: string, iconName: string, text: string, keyText: string | null, onClick: () => void }} params */
const actionRow = ({ ui, id, iconName, text, keyText, onClick }) => row({
  id, ui, height: ROW_H, indent: ui.tokens.space.s4, gap: ui.tokens.space.s4, onClick,
  children: [
    lead({ ui, children: [icon({ name: iconName, size: ui.tokens.size.icon, color: ui.c.textSubtle })] }),
    label({ ui, text }),
    ...(keyText ? [kbd({ ui, text: keyText })] : []),
  ],
});

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const { rows, restCount } = getResumeRows({ world: readWorld(), unseen: isUnseenDotsOn() ? readUnseen() : null });
  const hasRows = rows.length > 0;
  return v_flex().id("empty-desk").size_full().bg(c.chrome).items_center().justify_center().px(tokens.space.s7).overflow_hidden()
    .child(v_flex().w_full().max_w(WIDTH)
      .child(div().px(tokens.space.s4).pb(tokens.space.s3).text_size(hasRows ? tokens.type.sm : tokens.type.md).font_weight(500)
        .text_color(hasRows ? c.textMuted : c.text).child(hasRows ? COPY.resume : COPY.none))
      .when(!hasRows, (el) => el.child(div().px(tokens.space.s4).text_size(tokens.type.sm).text_color(c.textSubtle).child(COPY.noneText)))
      .children(rows.map((item) => resumeRow({ ui, item })))
      .when(restCount > 0, (el) => el.child(div().px(tokens.space.s4).pt(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).child(COPY.rest(restCount))))
      .child(div().h(1).mx(tokens.space.s4).my(tokens.space.s5).bg(c.hairline))
      .child(actionRow({ ui, id: "empty-new", iconName: "plus", text: COPY.newWork, keyText: "⌘⇧N", onClick: () => openNewWork() }))
      .child(actionRow({ ui, id: "empty-search", iconName: "search", text: COPY.search, keyText: "⌘K", onClick: () => focusSearch({ isSelect: true }) }))
      .child(actionRow({ ui, id: "empty-commands", iconName: "lines", text: COPY.commands, keyText: readPaletteKey(), onClick: () => run("app.palette") })));
};
