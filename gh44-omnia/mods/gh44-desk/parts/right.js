// The right island (344px; desk.js renderRight): a head with the title, the shown team's lead and
// ×, over Overview, Changes or Factory for that team. Slice 1.3 builds the shell and the empty
// states; 5.2 and 5.3 fill the bodies. Show and hide do not animate (spike C2), so when the island
// opens its content fades in over 180ms instead (A9).
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking } from "herdr";
import { islandHead, iconButton } from "../ui/kit.js";
import { enter, fadeIn, isEntered } from "../ui/motion.js";
import { RIGHT_TITLES, isRightOpen } from "../model/right.js";
import { getMember } from "../model/world.js";
import { readStore } from "../io/shared.js";
import { readWorld } from "../io/live.js";
import { readTabs, toggleRight } from "../io/tabs.js";
import { emptyState, stubLabel } from "./stub.js";

const EMPTY_TEXT = {
  overview: "Open an agent's tab to see its task here.",
  changes: "Open an agent's tab to see what its team changed.",
  factory: "Open an agent's tab to see its task here.",
};
const BODY_SLICE = { overview: "overview · slice 5.2", changes: "changes · slice 5.3", factory: "factory · slice 5.2" };
const BODY_KEY = "right-body";

// Fade the body in each time the island opens. A hidden copy may not render, so it counts the
// openings (omnia.desk.rightOpened) rather than watching open and closed go by.
/** @param {{ view: any, cx: any, motion: import("../model/motion.js").Motion }} params */
const followOpen = ({ view, cx, motion }) => {
  const opened = readStore("rightOpened");
  if (view.rightOpened === undefined) view.rightOpened = opened;
  if (opened === view.rightOpened || !cx || checking()) return;
  view.rightOpened = opened;
  enter({ stages: view.stages, key: BODY_KEY, cx, motion });
};

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const right = readStore("right");
  followOpen({ view, cx: view.asyncCx, motion: ui.motion });
  const kind = /** @type {keyof typeof RIGHT_TITLES} */ (isRightOpen(right) ? right : "overview");
  const world = readWorld();
  const { tabs, active } = readTabs({ world });
  const shown = tabs.find((t) => t.id === active) ?? null;
  const root = shown?.kind === "team" ? getMember({ world, id: shown.root }) : null;
  const isIn = checking() || !(BODY_KEY in view.stages) || isEntered({ stages: view.stages, key: BODY_KEY });
  const body = root
    ? stubLabel({ ui, text: BODY_SLICE[kind] })
    : emptyState({ ui, title: "Nothing selected", text: EMPTY_TEXT[kind] });
  return v_flex().id("right").size_full().bg(c.island)
    .child(islandHead({ id: "right-head", ui, children: [
      div().flex_none().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(RIGHT_TITLES[kind]),
      div().min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textSubtle).child(root?.name ?? ""),
      div().flex_1().min_w(tokens.space.s3),
      iconButton({ id: "right-close", ui, iconName: "x", size: "sm", tooltip: "Close", onClick: () => toggleRight({ pick: kind }) }),
    ] }))
    .child(fadeIn(v_flex().id("right-body").flex_1().min_h(0).px(tokens.space.s6).pt(tokens.space.s6).pb(tokens.space.s7).child(body),
      { isIn, motion: ui.motion, ms: ui.motion.base }));
};
