// Desk's icons: the comp's set (comps/shared/session.js ICONS, comps/b/desk.js EXTRA, A's trash,
// pencil, laptop, server, branch, sections and tree), one SVG each in ui/icons/, drawn on a 16
// grid with a 1.5 stroke. Places have
// one icon each, everywhere: laptop (a server for another machine), space in its own color (hueColor),
// repo a GitHub repo (the GitHub tab's picker), checkout a repo's main checkout, worktree a linked one, branch only a git branch; folder is any other
// folder on disk. svg() tints the shape with the text color.
import { svg } from "gpui-kit";
import { getSpaceColors } from "../model/tokens.js";

export const ICON_DIR = "mods/gh44-desk/ui/icons";

/** @param {string} name */
export const iconPath = (name) => `${ICON_DIR}/${name}.svg`;

// An icon at a size from tokens.size (iconLg 16 in the tab row, icon 14 in rows and small buttons,
// iconSm 12 for chevrons). Give an id when it animates or spins.
/** @param {{ name: string, size: number, color: string, id?: string | null }} params */
export const icon = ({ name, size, color, id = null }) => {
  const el = svg(iconPath(name)).size(size).flex_none().text_color(color);
  return id ? el.id(id) : el;
};

// A space's color for its icon; the fallback for an icon with no hue.
/** @param {{ ui: import("./kit.js").Ui, hue: string | null | undefined, fallback: string }} params */
export const hueColor = ({ ui, hue, fallback }) => (hue ? getSpaceColors({ hue, appearance: ui.tokens.appearance }).color : fallback);
