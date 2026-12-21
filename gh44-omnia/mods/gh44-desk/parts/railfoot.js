// The rail's foot: the machine picker and Herdr's Settings, two icons that fit 70px. Herdr's own
// footer (sheet-side) finds its width on a block named `sidebar`, so in the rail it drew its wide
// form, with the gear over the machine's chevron.
import { run, openOverlay, spaces, updates, checking } from "herdr";
import { h_flex } from "gpui-base";
import { iconButton } from "../ui/kit.js";

const MACHINES = { width: 220, height: 320 };
const COPY = { local: "This computer", settings: "Settings", update: "Settings, an update is ready" };

const openMachines = () => {
  if (!checking()) openOverlay({ mod: "sheet-side", kind: "popup", ...MACHINES, props: { menu: "machines" } });
};

// As Herdr's footer: an update is ready, or waits for a download Herdr does not start itself.
const hasUpdate = () => {
  const { app, mode } = updates();
  return Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading)));
};

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ ui }) => {
  const { tokens, c } = ui;
  const machine = /** @type {any[]} */ (spaces() ?? []).find((s) => s.active)?.machine ?? null;
  const isUpdate = hasUpdate();
  const machineLabel = machine ?? COPY.local;
  const settingsLabel = isUpdate ? COPY.update : COPY.settings;
  return h_flex().id("railfoot").size_full().items_center().justify_center().gap(tokens.space.s1).bg(c.chrome)
    .child(iconButton({ id: "railfoot-machines", ui, iconName: machine ? "server" : "laptop", tooltip: machineLabel, ariaLabel: machineLabel, onClick: openMachines }))
    .child(iconButton({
      id: "railfoot-settings", ui, iconName: "gear", tooltip: settingsLabel, ariaLabel: settingsLabel, badge: isUpdate ? { kind: "dot" } : null,
      onClick: () => run("app.settings"),
    }));
};
