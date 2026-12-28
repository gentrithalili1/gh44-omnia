// The × every panel tab puts last in its own 40px head (ui/kit.js islandHead).
import { iconButton } from "../ui/kit.js";
import { closePanel } from "../io/panel.js";

/** @param {{ ui: import("../ui/kit.js").Ui, name: string, isFocused?: boolean }} params */
export const panelClose = ({ ui, name, isFocused = false }) => iconButton({ id: "panel-close", ui, iconName: "x", size: "sm", tooltip: "Close", ariaLabel: `Close ${name}`, isFocused, onClick: () => closePanel() });
