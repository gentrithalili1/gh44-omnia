// The empty desk (slice 1.3): no tab open. Its own block under the canvas, shown only then
// (model/deskLayout.js). Round 6 moved it out of the tiles part, which is gone.
import { v_flex } from "gpui-base";
import { emptyState } from "./stub.js";

// The empty desk sits 14vh down (desk.css .empty-wrap), 14% of the comp's 900px window.
const EMPTY_TOP = 126;

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => v_flex().id("empty-desk").size_full().bg(ui.c.chrome).items_center().pt(EMPTY_TOP)
  .child(emptyState({ ui, title: "No tabs open", text: "Pick an agent or a terminal in the sidebar, or start new work with ⌘⇧N. A tab holds one team: its lead agent, its sub agents, their terminals." }));
