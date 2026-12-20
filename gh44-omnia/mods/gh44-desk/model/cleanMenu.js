// Pure, so tests/ can load it.
// A Clean pane's right-click menu (round 8): the message under the pointer to copy, Paste into the
// input, Terminal for this pane, then the pane menu a terminal gets (model/menus.js getPaneMenu:
// rename, New sub agent or the splits, zoom, close with its confirm), less "Right-clicks go to
// the program": Clean has no program under the pointer.

/** @typedef {import("./menus.js").MenuEntry} MenuEntry */
/** @typedef {import("./clean.js").CleanBlock} CleanBlock */

export const CLEAN_MENU_COPY = {
  copyMessage: "Copy message",
  paste: "Paste into the input",
  showTerminal: "Show as Terminal",
  /** @param {string} what */
  copied: (what) => `Copied the ${what}.`,
  nothingToPaste: "Nothing to paste: the clipboard holds no text.",
};

// The pane menu's item that does nothing in Clean.
const TERMINAL_ONLY_KEYS = ["rightClicks"];

// What Copy message copies from a block: your prompt, the agent's reply, a report's result, a
// note's text, a skill's name; nothing for the working line.
/** @param {CleanBlock | null | undefined} block @returns {string} */
export const getCleanBlockText = (block) => {
  switch (block?.kind) {
    case "prompt":
      return block.lines.join("\n");
    case "reply":
    case "note":
      return block.text;
    case "report":
      return [block.label, block.result].filter(Boolean).join(": ");
    case "skill":
      return block.name;
    case "working":
    case undefined:
      return "";
    default:
      throw new Error(`unknown clean block: ${/** @type {any} */ (block).kind}`);
  }
};

// The menu's key: the pane, the member, then the message text after a line break (it may hold spaces).
/** @param {{ pane: string, member: string, text: string }} params */
export const getCleanMenuKey = ({ pane, member, text }) => `clean:${pane} ${member}\n${text}`;

/** @param {string} value @returns {{ pane: string, member: string, text: string }} */
export const parseCleanMenuValue = (value) => {
  const cut = value.indexOf("\n");
  const head = cut < 0 ? value : value.slice(0, cut);
  const space = head.indexOf(" ");
  return {
    pane: space < 0 ? head : head.slice(0, space),
    member: space < 0 ? "" : head.slice(space + 1),
    text: cut < 0 ? "" : value.slice(cut + 1),
  };
};

/** @param {{ key: string, label: string, icon: string, isDisabled?: boolean, action: import("./menus.js").MenuAction }} params @returns {MenuEntry} */
const item = ({ key, label, icon, isDisabled = false, action }) => ({ kind: "item", key, label, icon, isDisabled, isDanger: false, kbd: null, isChecked: null, action });

/**
 * @param {{ member: string, text: string, paneMenu: MenuEntry[] }} params paneMenu: the pane's own
 *   menu (empty when the member has no pane here, as the stage's clean view).
 * @returns {MenuEntry[]}
 */
export const getCleanPaneMenu = ({ member, text, paneMenu }) => {
  const rest = paneMenu.filter((e) => !TERMINAL_ONLY_KEYS.includes(e.key));
  return [
    item({ key: "copyMessage", label: CLEAN_MENU_COPY.copyMessage, icon: "copy", isDisabled: text === "", action: { kind: "copyText", text, what: "message" } }),
    item({ key: "paste", label: CLEAN_MENU_COPY.paste, icon: "note", action: { kind: "pasteInput", id: member } }),
    { kind: "rule", key: "c1" },
    item({ key: "showTerminal", label: CLEAN_MENU_COPY.showTerminal, icon: "terminal", action: { kind: "cleanToTerminal", id: member } }),
    ...rest,
  ];
};
