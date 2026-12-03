// A keys.json binding ("shift-cmd-p") as the menus show it: "⇧⌘P" on macOS, "⇧ Super P" elsewhere.
// Same rules as Herdr's sheet-side mod, which the search field copies.
const MAC_LABELS = { control: "⌃", alt: "⌥", shift: "⇧", platform: "⌘", function: "Fn" };
const OTHER_LABELS = { control: "Ctrl", alt: "Alt", shift: "⇧", platform: "Super", function: "Fn" };
const MODIFIER_ORDER = ["shift", "control", "alt", "platform", "function"];

/** @param {{ keys: string | undefined, isMac: boolean }} params */
export function getShortcutLabel({ keys, isMac }) {
  const labels = isMac ? MAC_LABELS : OTHER_LABELS;
  const modifier = new Map([
    ["ctrl", "control"], ["alt", "alt"], ["shift", "shift"], ["fn", "function"],
    ["cmd", "platform"], ["super", "platform"], ["win", "platform"],
    ["secondary", isMac ? "platform" : "control"],
  ]);
  const keyLabels = new Map([...Object.entries(labels), ["escape", "Esc"], ["pageup", "Page Up"], ["pagedown", "Page Down"]]);
  const lowerAscii = (/** @type {string} */ text) => text.replace(/[A-Z]/g, (/** @type {string} */ letter) => letter.toLowerCase());

  return (keys ?? "").split(/\p{White_Space}+/u).filter(Boolean).map((stroke) => {
    const parts = stroke.split("-");
    const held = new Set();
    let key;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const lower = lowerAscii(part);
      const mod = modifier.get(lower);
      if (mod) {
        held.add(mod);
      } else if (i === parts.length - 1) {
        if (/^[A-Z]$/.test(part)) held.add("shift");
        key = lower;
      } else if (parts[i + 1] === "" && stroke.endsWith("-")) {
        key = "-";
        break;
      } else if (parts[i + 1].length > 1 && parts[i + 1].startsWith(">")) {
        key = part;
        i++;
      } else {
        return stroke;
      }
    }
    // A modifier-only stroke presses the first held key in GPUI's priority order.
    if (key === undefined) {
      key = MODIFIER_ORDER.find((mod) => held.has(mod));
      if (key === undefined) return stroke;
      held.delete(key);
    }
    const first = [...key][0] ?? "";
    const label = keyLabels.get(key) ?? first.toUpperCase() + key.slice(first.length);
    return [...Object.keys(labels).filter((mod) => held.has(mod)).map((mod) => labels[/** @type {keyof typeof labels} */ (mod)]), label].join(isMac ? "" : " ");
  }).join(", ");
}
