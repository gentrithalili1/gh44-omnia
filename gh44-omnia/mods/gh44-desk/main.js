// gh44-desk: Omnia Desk, one mod in many layout blocks (05 Q1). props().part picks what this copy
// draws (parts/index.js); overlays of the same mod draw menus, peek and dialogs. Every copy gets
// every gh44-desk.<command>; it runs only the ones its part owns (commands.js, spike 0.1 change 10).
// Under `herdr-app check` one copy draws every part stacked, so check validates every builder.
import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { props, checking, nextCommand } from "herdr";
import { PARTS, CHECK_HEIGHTS } from "./parts/index.js";
import { parseCommand, isOwnCommand } from "./commands.js";
import { getMotion } from "./model/motion.js";
import { createPointer, makeUi } from "./ui/kit.js";
import { readReducedMotion } from "./io/system.js";
import { readStore, writeStore } from "./io/shared.js";
import { timeRender } from "./io/perf.js";

const UNKNOWN_PART = "unknown";
const PANE_HEAD_PART = "panehead";
const MENU_PART = "menu";
// What Herdr sends a focusable mod copy that gets the keyboard (herdr.d.ts nextCommand).
const HERDR_FOCUS = "focus";

export default class Desk extends View {
  init(_props, cx) {
    // props() rather than init's argument: that one came back empty in a live window (spike 0.1).
    const p = props() ?? {};
    this.isCheck = checking();
    // A pane header copy (the tab block's `pane.header`, round 6) gets only { pane, terminal }: the
    // layout gives it no part, so its props stay one level shallower (16 deep, the `run` limit).
    // Herdr's right-click on a terminal (the layout's terminal_menu, round 8) gets { tab: "pane", target }.
    const requested = typeof p.part === "string" ? p.part : typeof p.pane === "string" ? PANE_HEAD_PART : p.tab === "pane" && p.target ? MENU_PART : null;
    this.part = requested !== null && requested in PARTS ? requested : UNKNOWN_PART;
    this.requestedPart = requested;
    this.pointer = createPointer();
    // Reduce motion as the last copy read it (an overlay's pop starts at init, before its own read).
    this.motion = getMotion({ isReduced: readStore("reducedMotion") === true });
    // Enter and leave stages of animated pieces (ui/motion.js), by key.
    this.stages = {};
    // init's AsyncContext, for timers a part starts while it renders: a timer started from
    // render's own cx never fires (06 change 39). An AsyncContext is made to be kept.
    this.asyncCx = cx;
    if (this.isCheck) {
      for (const part of Object.values(PARTS)) part.init?.({ view: this, cx });
      return;
    }
    PARTS[this.part]?.init?.({ view: this, cx });
    // Every copy reads it again, so a change of the macOS setting reaches Desk at the next open;
    // the store write re-renders every copy, and render follows it.
    cx.spawn(async () => {
      writeStore({ name: "reducedMotion", value: await readReducedMotion() });
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const { name, value } = parseCommand(await nextCommand());
        // Herdr's own "focus" (pane.go onto this copy, or a popup over it closed) goes to this copy's
        // part, not to a command owner (slice 2.6: the sidebar tree takes the keyboard).
        if (name === HERDR_FOCUS) {
          PARTS[this.part]?.handleFocus?.({ view: this, cx });
          continue;
        }
        if (!isOwnCommand({ part: this.part, name })) continue;
        try {
          await PARTS[this.part]?.handleCommand?.({ view: this, name, value, cx });
        } catch (error) {
          console.log(`gh44-desk: ${this.part} failed on ${name}: ${error}`);
        }
        cx.notify();
      }
    });
  }

  // The copy goes (an overlay closed, a block removed): its part may keep what it holds (New work's draft).
  async close(cx) {
    try {
      await PARTS[this.part]?.close?.({ view: this, cx });
    } catch (error) {
      console.log(`gh44-desk: ${this.part} failed to close: ${error}`);
    }
  }

  render() {
    const isReduced = !this.isCheck && readStore("reducedMotion") === true;
    if (this.motion.isReduced !== isReduced) this.motion = getMotion({ isReduced });
    const ui = makeUi({ pointer: this.pointer, motion: this.motion });
    if (this.isCheck) {
      return v_flex().id("check").w(1440).children(Object.entries(PARTS).map(([name, part]) => div().id(`check-${name}`)
        .h(CHECK_HEIGHTS[name] ?? 40).w_full().overflow_hidden().child(part.render({ view: this, ui }))));
    }
    const part = PARTS[this.part];
    if (!part) {
      return div().id("unknown").size_full().p(ui.tokens.space.s4).bg(ui.c.chrome).text_size(ui.tokens.type.xs).text_color(ui.c.blockedText)
        .child(`gh44-desk: no part "${this.requestedPart}"`);
    }
    return timeRender(this.part, () => part.render({ view: this, ui }));
  }
}
