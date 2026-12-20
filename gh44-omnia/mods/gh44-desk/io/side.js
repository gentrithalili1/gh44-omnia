// Collapsing the sidebar to the 56px rail (slice 2.4, desk.js S.collapsed): ⌘B, the collapse button,
// the rail's expand button, search and New work on the rail. omnia.desk.collapsed is the wish; the
// side stack follows it with layout.select and layout.resize (spike C2). Neither animates, so the
// side that shows fades its content in (06 change 11): each change counts in omnia.desk.sideFlips,
// which the parts compare with what they last saw. Thin.
import { run, checking, layout } from "herdr";
import { findNode } from "../model/deskLayout.js";
import { getSidePlan, SIDE_STACK } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";

// Send what the side stack still needs to match the store (nothing when it already does: a select
// or resize is a saved click).
export const syncSide = () => {
  if (checking()) return;
  const node = /** @type {any} */ (findNode(layout(), SIDE_STACK.id));
  if (!node) return;
  const plan = getSidePlan({ node, isCollapsed: readStore("collapsed") === true, sidebarPx: Number(readStore("sidePx")) });
  if (plan.keepPx !== null) writeStore({ name: "sidePx", value: plan.keepPx });
  if (plan.select !== null) run("layout.select", { stack: SIDE_STACK.id, child: plan.select });
  if (plan.px !== null) run("layout.resize", { id: SIDE_STACK.id, px: plan.px });
};

/** @param {{ isCollapsed: boolean }} params */
export const setCollapsed = ({ isCollapsed }) => {
  if (checking() || (readStore("collapsed") === true) === isCollapsed) return;
  // The width to come back to is read before the stack narrows.
  const node = /** @type {any} */ (findNode(layout(), SIDE_STACK.id));
  const plan = getSidePlan({ node, isCollapsed, sidebarPx: Number(readStore("sidePx")) });
  if (plan.keepPx !== null) writeStore({ name: "sidePx", value: plan.keepPx });
  writeStore({ name: "sideFlips", value: Number(readStore("sideFlips")) + 1 });
  writeStore({ name: "collapsed", value: isCollapsed });
  syncSide();
};

// ⌘B and the collapse or expand button.
export const toggleSidebar = () => setCollapsed({ isCollapsed: readStore("collapsed") !== true });
