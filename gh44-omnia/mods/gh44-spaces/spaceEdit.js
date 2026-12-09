// The space's name and color box (props().edit) and the machine name box (props().machineEdit).
// Methods of the Spaces view (main.js), mixed into its prototype.

import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { spaces, run, openOverlay, closeOverlay, props, settings, shared, setShared } from "herdr";
import { SHARED_KEYS } from "./stores.js";
import { HUES, getHueFill } from "./spaceColors.js";
import { getMachineLabel, setMachineName } from "./machineNames.js";
import { COLORS_STORE, stop, spaceAvatar } from "./spaceParts.js";

const EDIT_BOX = { width: 272, height: 188 };
const MACHINE_EDIT_BOX = { width: 272, height: 112 };

export const spaceEdit = {
  openEdit(w) {
    openOverlay({ mod: "gh44-spaces", kind: "popup", ...EDIT_BOX, props: { edit: w.id } });
  },

  // The name and color box.
  initEdit(id) {
    const w = spaces().find((s) => s.id === id);
    this.color = (shared(COLORS_STORE) ?? {})[id] ?? HUES[0].id;
    this.nameInput = InputState.new({ placeholder: w && !w.named ? w.name : "Name" });
    this.nameInput.set_value(w?.named ? w.name : "");
    this.nameInput.on("change", (_e, cx) => cx.notify());
    this.nameInput.on("submit", () => this.handleSave());
    this.nameInput.focus();
  },

  openMachineEdit(machine) {
    openOverlay({ mod: "gh44-spaces", kind: "popup", ...MACHINE_EDIT_BOX, props: { machineEdit: { machine } } });
  },

  // The machine name box: the space box's look with only its name field.
  initMachineEdit(machine) {
    const label = getMachineLabel({ names: shared(SHARED_KEYS.machineNames), machine });
    this.nameInput = InputState.new({ placeholder: machine ?? "This computer" });
    this.nameInput.set_value(label.host ? label.name : "");
    this.nameInput.on("change", (_e, cx) => cx.notify());
    this.nameInput.on("submit", () => this.handleMachineSave());
    this.nameInput.focus();
  },

  // Empty name: the machine's own name again.
  handleMachineSave() {
    const { machine } = props().machineEdit;
    setShared(SHARED_KEYS.machineNames, setMachineName({ names: shared(SHARED_KEYS.machineNames), machine, name: this.nameInput.value() }));
    closeOverlay(props().overlay);
  },

  renderMachineEdit(t) {
    const { machine } = props().machineEdit;
    return v_flex().id("machine-edit").size_full().p(10).gap(9).bg(t.popover).text_size(12.5)
      .child(v_flex().gap(4)
        .child(h_flex().justify_between().text_size(10.5).text_color(t.dim).child("Machine name").child(machine ?? "this computer"))
        .child(h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(t.accent).bg(t.background).on_mouse_down("left", stop)
          .child(Input.new(this.nameInput).flex_1().text_size(12.5).font_semibold().text_color(t.foreground))))
      .child(h_flex().mt(2).gap(6).items_center()
        .child(div().flex_1().text_size(10.5).text_color(t.dim).child("↵ save · empty: its own name"))
        .child(div().id("machine-edit-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => closeOverlay(props().overlay)).child("Cancel"))
        .child(div().id("machine-edit-save").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
          .bg(t.solid).text_color(t.solid_foreground).cursor_pointer().hover((s) => s.opacity(0.88))
          .on_click(() => this.handleMachineSave()).child("Save")));
  },

  // Empty name: Herdr's automatic name again.
  handleSave() {
    const w = spaces().find((s) => s.id === props().edit);
    if (w) {
      const name = this.nameInput.value().trim();
      if (name !== (w.named ? w.name : "")) run("space.rename", { id: w.id, name });
      const colors = shared(COLORS_STORE) ?? {};
      if (colors[w.id] !== this.color) setShared(COLORS_STORE, { ...colors, [w.id]: this.color });
    }
    closeOverlay(props().overlay);
  },

  renderEdit(t) {
    const w = spaces().find((s) => s.id === props().edit);
    const typed = this.nameInput.value().trim();
    const initial = spaceAvatar(typed || w?.name || "?");
    const label = (text, hint) => h_flex().justify_between().text_size(10.5).text_color(t.dim).child(text).child(hint);
    return v_flex().id("space-edit").size_full().p(10).gap(9).bg(t.popover).text_size(12.5)
      .child(v_flex().gap(4)
        .child(label("Name", w?.named ? "empty: auto name" : "auto name now"))
        .child(h_flex().h(26).px(8).items_center().rounded(6).border(1).border_color(t.ansi5).bg(t.background).on_mouse_down("left", stop)
          .child(Input.new(this.nameInput).flex_1().text_size(12.5).font_medium().text_color(t.foreground))))
      .child(v_flex().gap(4)
        .child(label("Color", HUES.find((h) => h.id === this.color)?.label ?? ""))
        .child(h_flex().gap(6).children(HUES.map((h) => {
          const isPicked = h.id === this.color;
          return div().id(`hue-${h.label}`).size(22).flex_none().rounded(6).p(isPicked ? 2 : 0).border(isPicked ? 1.5 : 0).border_color(t.foreground)
            .cursor_pointer().tooltip(h.label)
            .on_click((_e, cx) => { this.color = h.id; cx.notify(); })
            .child(h_flex().size_full().rounded(4).items_center().justify_center()
              .bg(getHueFill({ color: h.id, t, isDark: settings().dark !== false }) ?? t.dim)
              .text_size(10).font_bold().text_color(t.background).child(initial));
        }))))
      .child(h_flex().mt(2).gap(6).items_center()
        .child(div().flex_1().text_size(10.5).text_color(t.dim).child("↵ save · esc cancel"))
        .child(div().id("space-edit-cancel").h(24).px(9).flex().items_center().rounded(6).text_size(12).text_color(t.dim)
          .cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => closeOverlay(props().overlay)).child("Cancel"))
        .child(div().id("space-edit-save").h(24).px(10).flex().items_center().rounded(6).text_size(12).font_medium()
          .bg(t.solid).text_color(t.solid_foreground).cursor_pointer().hover((s) => s.opacity(0.88))
          .on_click(() => this.handleSave()).child("Save")));
  },
};
