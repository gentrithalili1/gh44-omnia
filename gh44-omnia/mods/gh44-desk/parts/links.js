// The links band between a lead and its sub agents' row (round 8 item 1): gh44-omnia's
// `omnia-row --links` puts a gh44-desk pane there (block omnia-links:<lead>) instead of a gap,
// since a pane cannot draw over a gap. Its pane head draws the lines (parts/panehead.js
// linksHead); this is its body under the head: the gap's color, nothing on it.
import { div } from "gpui-kit";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => div().id("links-body").size_full().bg(ui.c.chrome);
