// The toast with Undo (slice 1.3): a floating part over the status bar, bottom left. It draws
// nothing while no toast waits, so Herdr shows no floating frame.
import { div } from "gpui-kit";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} _params */
export const render = (_params) => div().id("toast-none");
