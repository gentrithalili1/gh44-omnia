// A Grid island's head (40px, desk.js island in the grid branch), one per member: props().member.
// The same head as the stage's (glyph, `n · name`, Lead mark, place line, Terminal / Clean, ⤢),
// narrow below 560px as the comp's container rule. A click on it gives that member the tab's
// focus (the focus line moves to its island); ⤢ puts it on the stage in Focus, and back.
import { div } from "gpui-kit";
import { props, checking } from "herdr";
import { islandHead } from "../ui/kit.js";
import { getMember } from "../model/world.js";
import { readWorld } from "../io/live.js";
import { focusGridMember } from "../io/tabs.js";
import { headRoot, memberHead, startContextReads } from "./stagehead.js";

/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */

// This copy's member. Under `herdr-app check` (no props) a child stands in, so check runs the head.
/** @param {{ world: DeskWorld }} params */
const readGridMember = ({ world }) => {
  const id = props()?.member;
  const m = getMember({ world, id: typeof id === "string" ? id : null });
  if (!m && checking()) return world.members.find((x) => x.lead !== null) ?? null;
  return m;
};

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const world = readWorld();
  const m = readGridMember({ world });
  const root = headRoot({ view, ui, id: "gridhead-root" });
  if (!m) {
    // The member closed: the conductor drops its island at the next sync.
    return root.child(islandHead({ id: "gridhead", ui, children: [div().text_size(ui.tokens.type.base).text_color(ui.c.textSubtle).child("Closed")] }));
  }
  return root.cursor_pointer()
    .on_click((_e, cx) => {
      focusGridMember({ id: m.id });
      cx.notify();
    })
    .child(memberHead({
      view, ui, world, m, idPrefix: "gridhead",
      readMember: () => readGridMember({ world: readWorld() }),
      onMaximize: () => focusGridMember({ id: m.id, isMaximize: true }),
    }));
};

// The head reads its member's context size every 10s (live only), as the stage head does.
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  startContextReads({ view, cx, readMember: () => readGridMember({ world: readWorld() }) });
};
