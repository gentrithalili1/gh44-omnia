// The tab row (40px, chrome, window_drag): Desk tabs on the left, then + New work; on the right the
// layout buttons, Overview and Changes, Settings. Slice 1.3 builds tabs and wires the buttons; 1.1
// draws the right-hand tools in place. The tab row is always shown, so it owns most commands
// (commands.js) and, from slice 3.1, the conductor.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { iconButton, separator } from "../ui/kit.js";
import { readStore, writeStore } from "../io/shared.js";
import { putOnStage } from "../io/stage.js";
import { startQuietTracker } from "../io/quiet.js";
import { SCENES } from "./scenes.js";
import { stubLabel } from "./stub.js";

const LAYOUT_BUTTONS = [
  { name: "stage", label: "Stage layout" },
  { name: "grid", label: "Grid layout" },
  { name: "focus", label: "Focus layout" },
];

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const right = readStore("right");
  return h_flex().id("tabrow").size_full().items_center().gap(tokens.space.s2).pl(tokens.size.gap).pr(tokens.space.s4).bg(c.chrome)
    .child(h_flex().flex_1().min_w(tokens.space.s4).items_center().gap(tokens.space.s2)
      .child(iconButton({ id: "tab-new", ui, iconName: "plus", tooltip: "New work  ⌘⇧N" }))
      .child(div().pl(tokens.space.s3).child(stubLabel({ ui, text: "tabs · slice 1.3" }))))
    .child(h_flex().flex_none().items_center().gap(tokens.space.s1)
      .children(LAYOUT_BUTTONS.map((b) => iconButton({ id: `layout-${b.name}`, ui, iconName: b.name, isDisabled: true, tooltip: `${b.label}  ⌘⇧L cycles` })))
      .child(separator({ ui }))
      .child(iconButton({ id: "right-overview", ui, iconName: "overview", isPressed: right === "overview", tooltip: "Overview  ⌘⇧O" }))
      .child(iconButton({ id: "right-changes", ui, iconName: "changes", isPressed: right === "changes", tooltip: "Changes  ⌘⇧D" }))
      .child(separator({ ui }))
      .child(iconButton({ id: "settings", ui, iconName: "sliders", tooltip: "Settings  ⌘," })));
};

// The tab row is always shown: it runs the one quiet tracker (Q26).
/** @param {{ view: any, cx: any }} params */
export const init = ({ cx }) => startQuietTracker({ cx });

// demo: "on", "off", or no value to toggle.
/** @param {string | null} value */
const handleDemo = (value) => {
  const isOn = value === "on" ? true : value === "off" ? false : !readStore("demo");
  writeStore({ name: "demo", value: isOn });
};

/** @param {string | null} value */
const handleScene = (value) => {
  const scene = SCENES[value ?? ""];
  if (!scene) {
    console.log(`gh44-desk: no scene "${value}"; known: ${Object.keys(SCENES).join(", ")}`);
    return;
  }
  scene({ run, writeStore });
};

// Commands this part owns (commands.js). Unbuilt ones are dropped until their slice lands.
/** @param {{ view: any, name: string, value: string | null, cx: any }} params */
export const handleCommand = ({ name, value }) => {
  switch (name) {
    case "demo":
      handleDemo(value);
      return;
    case "scene":
      handleScene(value);
      return;
    case "stage":
      if (value && putOnStage({ id: value }).status === "unknown") console.log(`gh44-desk: no agent ${value} to put on the stage`);
      return;
    default:
      return;
  }
};
