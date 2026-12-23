// The stage card's head (40px): shown only while the stage is one card, a diff, or a paneless
// agent's or shell's terminal (round 6). The team's panes each draw their own head
// (parts/panehead.js) and the stage then has none. A member's head is the pane head's row
// (parts/head.js): glyph, `n · name`, the gold Lead pill and count, its repo, worktree and
// branch, and ×. No ⤢: the card already fills the stage
// (round 8 removed the Focus layout). A shell tab draws its terminal's head instead (slice 3.6,
// parts/shell.js), a diff the diff's.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { focused, checking, settings, terminals } from "herdr";
import { islandHead } from "../ui/kit.js";
import { getMember, LOCAL_MACHINE } from "../model/world.js";
import { getStageMember } from "../model/tabs.js";
import { NARROW_HEAD_W } from "../model/stage.js";
import { getHeadFit, getPaneRole, getHeadState, getHeadCount } from "../model/paneHead.js";
import { readWorld, isDemo } from "../io/live.js";
import { readStore } from "../io/shared.js";
import { readHeadPlace, startPlaceReads } from "../io/place.js";
import { queueRowAction } from "../io/rowActions.js";
import { MENU_COPY } from "../model/menus.js";
import { teamHead } from "./head.js";
import { shellHead, startShellPorts } from "./shell.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

// The member the stage shows: the active tab's, else (live) the agent the stage block shows now.
/** @param {{ world: import("../model/world.js").DeskWorld }} params */
const readStageMember = ({ world }) => {
  const fromTab = getMember({ world, id: getStageMember({ tabs: readStore("tabs"), active: readStore("active") }) });
  // Under `herdr-app check` no tab is open: name a child, so check runs the full head.
  if (!fromTab && checking()) return world.members.find((m) => m.lead !== null) ?? null;
  if (fromTab || isDemo()) return fromTab;
  return getMember({ world, id: focused()?.agent ?? null });
};

// The folder the member's terminal is in, on its space's machine (a paneless agent has no pane to ask).
/** @param {{ world: import("../model/world.js").DeskWorld, m: DeskMember | null }} params */
const getMemberFolder = ({ world, m }) => {
  if (!m) return null;
  const machine = world.spaces.find((s) => s.id === m.space)?.machine ?? LOCAL_MACHINE;
  return {
    cwd: /** @type {any[]} */ (terminals() ?? []).find((t) => t.address === m.id)?.cwd ?? null,
    on: machine === LOCAL_MACHINE ? null : machine,
  };
};

// The head's root: island color. It notes when it is narrower than the comp's 560px (the shell
// head drops pieces then) and its fit for the member head (parts/head.js).
/** @param {{ view: any, ui: Ui, id: string }} params */
const headRoot = ({ view, ui, id }) => v_flex().id(id).size_full().bg(ui.c.island)
  .on_size_change(({ width }, cx) => {
    // Window points → layout units (spike 0.3).
    const zoom = Number(settings()?.zoom ?? 1) || 1;
    const isNarrow = width / zoom < NARROW_HEAD_W;
    const fit = getHeadFit(width / zoom);
    if (isNarrow === view.isNarrow && fit === view.headFit) return;
    view.isNarrow = isNarrow;
    view.headFit = fit;
    cx.notify();
  });

// A member's card head (round 6: the pane head's row, parts/head.js): glyph, `n · name`, the gold
// Lead pill, its place and ×, on the paneless card. idPrefix
// keeps its ids apart.
/**
 * @param {{ view: any, ui: Ui, world: import("../model/world.js").DeskWorld, m: DeskMember, idPrefix: string }} params
 */
const memberHead = ({ view, ui, world, m, idPrefix }) => {
  const { role } = getPaneRole({ members: world.members, member: m });
  return teamHead({
    id: idPrefix, ui, fit: view.headFit ?? "full", state: getHeadState({ members: world.members, member: m, role }), title: m.label, logo: m.logo, isLeadPill: role === "lead",
    count: getHeadCount({ members: world.members, member: m, role }),
    place: readHeadPlace({ view, folder: getMemberFolder({ world, m }), branch: m.branch, demoRepo: world.spaces.find((s) => s.id === m.space)?.name ?? null }),
    // ×: the row menu's Close (round 5): a lead takes its team, Undo reopens from Recently closed.
    onClose: () => queueRowAction({ kind: "close", ids: [m.id] }),
    closeTooltip: role === "lead" ? MENU_COPY.closeTeam : MENU_COPY.close,
  });
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const world = readWorld();
  const m = readStageMember({ world });
  const root = headRoot({ view, ui, id: "stagehead-root" });
  // A shell tab (slice 3.6): the terminal's head, no ⤢ (parts/shell.js).
  const shell = shellHead({ view, ui });
  if (shell) return root.child(shell);
  if (!m) {
    return root.child(islandHead({ id: "stagehead", ui, children: [
      div().text_size(tokens.type.base).text_color(c.textSubtle).child("Pick an agent in the sidebar to put it on the stage."),
    ] }));
  }
  return root.child(memberHead({ view, ui, world, m, idPrefix: "stagehead" }));
};

// The head asks git again for its member's place every 30s (live only).
/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking()) return;
  startPlaceReads({ view, cx, readFolder: () => {
    const world = readWorld();
    return getMemberFolder({ world, m: readStageMember({ world }) });
  } });
  startShellPorts({ view, cx });
};
