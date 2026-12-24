// The status bar (28px, chrome; desk.js renderStatus): the stage member's machine with a dot,
// its space · branch, "n agents · n working", "n need you" when agents wait, and at the end the
// command palette hint as Herdr's workspace-status draws it (round 4; a click opens the palette).
// Always shown, so it owns undo (commands.js): ⌘Z and a toast's Undo button.
import { div } from "gpui-kit";
import { run } from "herdr";
import { h_flex } from "gpui-base";
import { dot } from "../ui/kit.js";
import { icon, hueColor } from "../ui/icons.js";
import { getStatusLine } from "../model/status.js";
import { getStageMember, getShellTerm } from "../model/tabs.js";
import { getShellSpace } from "../model/shell.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { readWorld, readInput } from "../io/live.js";
import { readTabs } from "../io/tabs.js";
import { readPaletteKey } from "../io/keys.js";
import { undoToast } from "../io/undo.js";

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
      .child(icon({ name: "space", size: tokens.size.iconSm, color: hueColor({ ui, hue: line.hue, fallback: c.textSubtle }) }))
      .child(div().font_family(ui.mono).child(line.place ?? ""))))
    .when(line.branch !== null, (el) => el.child(h_flex().flex_none().items_center().gap(tokens.space.s2)
      .child(icon({ name: "branch", size: tokens.size.iconSm, color: c.textSubtle }))
      .child(div().font_family(ui.mono).child(line.branch ?? ""))))
    .child(div().flex_none().child(line.counts))
    .when(line.needs !== null, (el) => el.child(div().flex_none().text_color(c.needs).child(line.needs ?? "")))
    .child(div().flex_1())
    .child(paletteHint({ ui }));
};

// "⌘⇧P  commands": the palette key as actually bound (workspace-status's rule), else the word alone.
/** @param {{ ui: import("../ui/kit.js").Ui }} params */
const paletteHint = ({ ui }) => {
  const label = readPaletteKey();
  return div().id("status-palette").flex_none().cursor_pointer().text_color(ui.c.textSubtle).hover((s) => s.text_color(ui.c.text))
    .on_click(() => run("app.palette"))
    .child(label ? `${label}  commands` : "commands");
};

/** @param {{ view: any, name: string, value: string | null, cx: any }} params */
export const handleCommand = ({ name, value }) => {
  switch (name) {
    case "undo":
      undoToast(value);
      return;
    default:
      return;
  }
};
