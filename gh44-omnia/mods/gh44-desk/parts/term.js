// A terminal look-alike for demo members in Grid islands (props().member): the comp's session as
// Claude Code prints it (session.js renderTerminal, base.css .term). Demo addresses are the comp's
// ids, which can match real terminals, so Grid never shows a {terminal} block for them (06 change
// 30); live Grid islands show the real terminal instead and never draw this part.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, checking } from "herdr";
import { DEMO_SHARED } from "../model/demo.js";
import { getTermEntries } from "../model/term.js";
import { readDemoSession } from "../io/ask.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/term.js").TermEntry} TermEntry */

// base.css .term: mono 13px at line-height 1.5 (a bare number is a multiple of the size).
const TERM_TEXT = 13;
const LINE_HEIGHT = 1.5;
// The prompt band's corners (base.css .t-user border-radius: 2px).
const PROMPT_RADIUS = 2;

/** @param {{ ui: Ui, entry: TermEntry }} params */
const termEntry = ({ ui, entry }) => {
  const { tokens, c } = ui;
  switch (entry.kind) {
    case "user":
      return h_flex().w_full().my(tokens.space.s4).px(tokens.space.s3).rounded(PROMPT_RADIUS).bg(c.prompt)
        .child(div().flex_none().text_color(c.textSubtle).child("> "))
        .child(div().flex_1().min_w(0).text_color(entry.isReport ? c.textMuted : c.text).child(entry.text));
    case "think":
      return div().w_full().my(tokens.space.s2).italic().text_color(c.textSubtle).child(`✻ ${entry.text}`);
    case "say":
      return h_flex().w_full().items_start().my(tokens.space.s2)
        .child(div().flex_none().text_color(c.text).child("⏺ "))
        .child(v_flex().flex_1().min_w(0).text_color(c.textCode).children(entry.lines.map((line) => div().child(line || " "))));
    case "tool":
      return v_flex().w_full().my(tokens.space.s2)
        .child(h_flex().w_full().items_start()
          .child(div().flex_none().text_color(c.done).child("⏺ "))
          .child(h_flex().flex_1().min_w(0).flex_wrap().items_start()
            .child(div().flex_none().font_weight(600).text_color(c.text).child(entry.name))
            .child(div().min_w(0).text_color(c.textCode).child(`(${entry.arg})`))))
        .children(entry.out.map((line) => div().w_full().text_color(c.textSubtle).child(line)));
    case "ask":
      return v_flex().w_full().my(tokens.space.s5).py(tokens.space.s4).px(tokens.space.s5).rounded(tokens.radius.sm).border(1).border_color(c.needs)
        .text_color(c.text)
        .child(div().font_weight(600).text_color(c.needs).child(`${entry.tool} command`))
        .child(div().mt(tokens.space.s5).child(`  ${entry.command}`))
        .child(div().mt(tokens.space.s5).child("Do you want to proceed?"))
        .children(entry.options.map((option, i) => div().text_color(i === 0 ? c.text : c.textMuted).child(option)));
    case "status":
      return h_flex().w_full().mt(tokens.space.s4).text_color(c.textSubtle)
        .child(div().flex_none().text_color(c.working).child("✻ "))
        .child(div().flex_1().min_w(0).child(entry.text));
    default:
      throw new Error(`unknown terminal entry: ${/** @type {any} */ (entry).kind}`);
  }
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const sessions = /** @type {Record<string, any[]>} */ (DEMO_SHARED.sessions ?? {});
  const member = props()?.member ?? (checking() ? Object.keys(sessions)[0] : null);
  // After a permission answer, the session as it plays out (slice 3.5).
  const entries = getTermEntries(readDemoSession(String(member ?? "")));
  // Scrolled to the end (renderTerminal sets scrollTop to scrollHeight): the entries hang from the
  // bottom of a clipping box, so the oldest are cut at the top (GPUI: absolute bottom(0) column).
  // At least the box's height, so a short session starts at the top as a terminal's does.
  return div().id("term").relative().size_full().overflow_hidden().bg(c.island)
    .child(v_flex().absolute().left(0).right(0).bottom(0).min_h_full().pt(tokens.space.s5).px(tokens.space.s6).pb(tokens.space.s4)
      .font_family(ui.mono).text_size(TERM_TEXT).line_height(LINE_HEIGHT).text_color(c.textCode)
      .children(entries.map((entry) => termEntry({ ui, entry }))));
};
