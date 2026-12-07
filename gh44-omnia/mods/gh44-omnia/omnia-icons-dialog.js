// The Omnia icons dialog (the Omnia mod opened as a dialog, props().dialog === OMNIA_ICONS_DIALOG),
// from Settings › General › Icons' Preview: the whole set (every agent state as an agent, a lead and a
// sub-agent, moving as in the list, then the other icons), a list sample, and the options: style, size, motion.
// Options save to shared() as they change, so the open list, tabs and spaces follow at once.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, shared, props, openOverlay, closeOverlay } from "herdr";
import { ACCENT_TONE } from "./ui.js";
import { button, dialogHeader, dialogSection, dialogFooter, toggleRow, controlRow } from "./controls.js";
import { setCrewOptions, toggleOmniaIcons } from "./actions.js";
import { crewIcon, familyIcon } from "./crewIcon.js";
import {
  OMNIA_ICONS_STORE, OMNIA_ICONS_OPTIONS_STORE, isOmniaIconsOn, getCrewOptions, CREW_STYLES, CREW_SIZES, CREW_MOTIONS, FAMILY_KINDS,
} from "./crew.js";

export const OMNIA_ICONS_DIALOG = "omnia-icons";
const DIALOG_SIZE = { width: 600, height: 900 };
export const openOmniaIconsDialog = () => openOverlay({ mod: "gh44-omnia", kind: "dialog", ...DIALOG_SIZE, props: { dialog: OMNIA_ICONS_DIALOG } });

// The sizes the agents list draws: a row's icon, a sub-agent's. The states table draws them larger.
const ROW_ICON = 18;
const SUB_ICON = 16;
const TABLE_ICON = { row: 28, sub: 24 };
const FAMILY_ICON = 20;
const STATE_LABEL_WIDTH = 150;
const ICON_CELL = 80;
const TABLE_ROW = 40;
const SEGMENT_HEIGHT = 26;
// Each state's note per style: what it does.
/** @type {{ state: import("./crew.js").CrewState, label: string, note: Record<import("./crew.js").CrewStyle, string> }[]} */
const STATES = [
  { state: "idle", label: "Idle", note: { minimal: "A faint ring", astronaut: "Still, its light breathes" } },
  { state: "working", label: "Working", note: { minimal: "The ring spins", astronaut: "Typing, blue loader spins" } },
  { state: "needs", label: "Needs you", note: { minimal: "The ring pulses", astronaut: "Hops, !" } },
  { state: "done", label: "Done", note: { minimal: "A check, until you look", astronaut: "Check, until you look" } },
  { state: "error", label: "Error", note: { minimal: "An x", astronaut: "Head tilts, jitters, x" } },
  { state: "closed", label: "Closed", note: { minimal: "A dashed ring", astronaut: "Idle in gray, minus" } },
];
/** @type {Record<import("./crew.js").CrewStyle, string>} */
const SUBTITLES = {
  minimal: "Every agent is a ring around a small core: the ring shows its state.",
  astronaut: "Every agent is the same Pilot: its face and the badge bottom right show its state.",
};
// A space's mark by its loudest live agent's status.
/** @type {{ state: import("./crew.js").SpaceState, label: string }[]} */
const SPACE_MARKS = [
  { state: "needs", label: "needs you" }, { state: "error", label: "error" }, { state: "working", label: "working" },
  { state: "done", label: "done" }, { state: "idle", label: "idle" }, { state: "none", label: "no agents" },
];
/** @type {{ role: import("./crew.js").CrewRole, label: string }[]} */
const ROLES = [{ role: "agent", label: "Agent" }, { role: "lead", label: "Lead" }, { role: "child", label: "Sub-agent" }];
// The list sample: a lead and its sub-agents, as the agents list draws them.
/** @type {{ name: string, state: import("./crew.js").CrewState, role: import("./crew.js").CrewRole }[]} */
const SAMPLE = [
  { name: "Omnia icon pack", state: "working", role: "lead" },
  { name: "settings switch", state: "needs", role: "child" },
  { name: "icon art", state: "done", role: "child" },
  { name: "resize border fix", state: "error", role: "child" },
  { name: "docs pass", state: "idle", role: "agent" },
];

/**
 * A segmented choice: one segment per option, the picked one raised.
 * @template {string} Id
 * @param {{ id: string, options: { id: Id, label: string }[], picked: Id, onPick: (id: Id) => void }} params
 */
const segmented = ({ id, options, picked, onPick }) => {
  const t = theme();
  return h_flex().id(id).h(SEGMENT_HEIGHT).p(2).flex_none().rounded(7).border(1).border_color(t.border).bg(t.background)
    .children(options.map((o) => {
      const isOn = o.id === picked;
      return div().id(`${id}-${o.id}`).h_full().px(10).flex().items_center().rounded(5).border(1).text_size(12)
        .when(isOn, (el) => el.bg(t.raised).border_color(t.border).text_color(t.foreground).font_medium())
        .when(!isOn, (el) => el.text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { onPick(o.id); cx.notify(); }))
        .child(o.label);
    }));
};

export class OmniaIconsDialog {
  render() {
    const t = theme();
    const options = getCrewOptions(shared(OMNIA_ICONS_OPTIONS_STORE));
    const isOn = isOmniaIconsOn(shared(OMNIA_ICONS_STORE));
    const iconCell = (/** @type {ReturnType<typeof div>} */ icon) => h_flex().w(ICON_CELL).h(TABLE_ROW).flex_none().items_center().justify_center().child(icon);
    const header = h_flex().h(20).flex_none().text_size(11).text_color(t.dim)
      .child(div().w(STATE_LABEL_WIDTH).flex_none())
      .children(ROLES.map((r) => h_flex().w(ICON_CELL).flex_none().justify_center().child(r.label)));
    const rows = STATES.map((s) => h_flex().id(`crew-state-${s.state}`).flex_none().items_center()
      .child(v_flex().w(STATE_LABEL_WIDTH).flex_none()
        .child(div().text_size(12.5).text_color(t.foreground).child(s.label))
        .child(div().text_size(11).text_color(t.dim).child(s.note[options.style])))
      .children(ROLES.map((r) => iconCell(crewIcon(t, { state: s.state, role: r.role, size: r.role === "child" ? TABLE_ICON.sub : TABLE_ICON.row })))));
    const sample = v_flex().flex_none().py(4).rounded(6).bg(t.chrome ?? t.surface).border(1).border_color(t.border)
      .children(SAMPLE.map((r, i) => h_flex().id(`crew-sample-${i}`).h(28).flex_none().gap(10).items_center().text_size(12.5)
        .pl(r.role === "child" ? 34 : 12)
        .child(h_flex().w(ROW_ICON).flex_none().justify_center().child(crewIcon(t, { state: r.state, role: r.role, size: r.role === "child" ? SUB_ICON : ROW_ICON })))
        .child(div().min_w(0).truncate().text_color(r.state === "needs" || r.state === "done" ? t.foreground : t.muted).child(r.name))));
    // A space's square by its loudest agent's status, in the picked style.
    const spaceMarks = h_flex().flex_none().flex_wrap().gap(14).py(4)
      .children(SPACE_MARKS.map((m) => v_flex().id(`omnia-space-${m.state}`).w(64).flex_none().gap(4).items_center()
        .child(familyIcon(t, { kind: "space", size: FAMILY_ICON, color: t.ansi4, spaceState: m.state }))
        .child(div().text_size(10.5).text_color(t.dim).child(m.label))));
    // Machines, spaces, worktrees, PRs, groups and links, as the list and the Overview draw them.
    const family = h_flex().flex_none().flex_wrap().gap(14).py(4)
      .children(FAMILY_KINDS.map((kind) => v_flex().id(`omnia-family-${kind}`).w(64).flex_none().gap(4).items_center()
        .child(familyIcon(t, { kind, size: FAMILY_ICON }))
        .child(div().text_size(10.5).text_color(t.dim).child(kind))));
    return v_flex().id("omnia-icons-dialog").size_full().min_h(0).rounded(8).overflow_hidden().bg(t.popover).text_color(t.foreground)
      .child(dialogHeader({
        tone: ACCENT_TONE, iconName: "settings", title: "Omnia icons",
        subtitle: SUBTITLES[options.style],
      }))
      .child(v_flex().id("omnia-icons-body").flex_1().min_h(0).overflow_y_scrollbar()
        .child(dialogSection({
          id: "omnia-icons-options", title: "Options",
          children: [
            toggleRow({ id: "omnia-icons-on", label: "Use Omnia icons", help: "Off: each program's own icon.", isOn, onToggle: () => toggleOmniaIcons() }),
            controlRow({
              id: "omnia-icons-style", label: "Style", help: "Minimalist: a status ring. Astronaut: a small Pilot.",
              control: segmented({ id: "crew-style", options: CREW_STYLES, picked: options.style, onPick: (style) => setCrewOptions({ style }) }),
            }),
            controlRow({
              id: "omnia-icons-size", label: "Size", help: "In the agents list, the tabs and the spaces.",
              control: segmented({ id: "crew-size", options: CREW_SIZES, picked: options.size, onPick: (size) => setCrewOptions({ size }) }),
            }),
            controlRow({
              id: "omnia-icons-motion", label: "Motion", help: "Calm: only working moves. Off: still icons.",
              control: segmented({ id: "crew-motion", options: CREW_MOTIONS, picked: options.motion, onPick: (motion) => setCrewOptions({ motion }) }),
            }),
          ],
        }))
        .child(dialogSection({ id: "omnia-icons-states", title: "States", children: [header, ...rows] }))
        .child(dialogSection({ id: "omnia-icons-sample", title: "In the agents list", children: [sample] }))
        .child(dialogSection({ id: "omnia-icons-spaces", title: "Spaces", children: [spaceMarks] }))
        .child(dialogSection({ id: "omnia-icons-family", title: "Other icons", children: [family] })))
      .child(dialogFooter({ buttons: [button({ id: "omnia-icons-close", label: "Close", onClick: () => closeOverlay(props().overlay) })] }));
  }
}
