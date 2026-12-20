// The status bar (28px, chrome; desk.js renderStatus): the stage member's machine with a dot,
// its space · branch, and "n agents · n working". Always shown, so it owns ⌘Z (commands.js):
// the Undo of the toast still showing.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { dot } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { getStatusLine } from "../model/status.js";
import { getStageMember, getShellTerm } from "../model/tabs.js";
import { getShellSpace } from "../model/shell.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { readWorld, readInput } from "../io/live.js";
import { readTabs } from "../io/tabs.js";
import { undoShownToast } from "../io/undo.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const tabs = readTabs({ world });
  // A shell tab names its terminal's space (slice 3.6).
  const shellSpace = getShellSpace({ term: getShellTerm(tabs), terminals: getDeskTerminals(readInput()) });
  const line = getStatusLine({ world, stage: getStageMember(tabs), shellSpace });
  return h_flex().id("status").size_full().min_w(0).items_center().gap(tokens.space.s5).px(tokens.space.s5).bg(c.chrome)
    .text_size(tokens.type.xs).text_color(c.textSubtle).whitespace_nowrap().overflow_hidden()
    .child(h_flex().flex_none().items_center().gap(tokens.space.s2).child(dot({ color: c.done })).child(div().child(line.machine)))
    .when(line.place !== null, (el) => el.child(h_flex().flex_none().items_center().gap(tokens.space.s2)
      .child(icon({ name: "branch", size: tokens.size.iconSm, color: c.textSubtle }))
      .child(div().font_family(ui.mono).child(line.place ?? ""))))
    .child(div().flex_none().child(line.counts));
};

/** @param {{ view: any, name: string, value: string | null, cx: any }} params */
export const handleCommand = ({ name }) => {
  switch (name) {
    case "undo":
      undoShownToast();
      return;
    default:
      return;
  }
};
