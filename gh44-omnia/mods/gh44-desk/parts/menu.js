// A sidebar menu (slice 2.5, 04 ★2; desk.js showMenu, desk.css .menu): the row, terminal and group
// menus, and a terminal pane's (round 8: its head's ⋯ and Herdr's right-click), as a popup overlay
// of gh44-desk ({ part: "menu", menuKey, ports, facts, closed }), opened by io/rowActions.js
// openRowMenu at the pointer on a right-click, or under the keyboard's row (⇧F10). Items have an
// icon, a label, a kbd hint, a radio check and a danger style; disabled ones are skipped by ↑↓.
// ↑↓ wrap, Home and End jump, ↵ or space picks, esc closes. The panel pops in (A5). A pick closes
// the menu and goes back through the request queue (io/rowActions.js queueRowAction); Copy session
// id and Open localhost run here, where the clipboard and the browser want a live call.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, checking } from "herdr";
import { getFirstIndex, stepMenu, getPaneMenuKey, ROW_TOASTS, MENU_SIZE } from "../model/menus.js";
import { readWorld, isDemo } from "../io/live.js";
import { readMenuItems, queueRowAction, forgetRowMenu, readSession, openRowMenu } from "../io/rowActions.js";
import { showToast } from "../io/toasts.js";
import { icon, iconPath } from "../ui/icons.js";
import { glyph } from "../ui/glyphs.js";
import { getSpaceColors } from "../model/tokens.js";
import { kbd, hoverLayer } from "../ui/kit.js";
import { pop, enter, isEntered } from "../ui/motion.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/menus.js").MenuEntry} MenuEntry */
/** @typedef {import("../model/menus.js").MenuItem} MenuItem */
/** @typedef {{ handle: any, index: number, overlay: string | null, menuKey: string, ports: number[], facts: import("../model/menus.js").SpaceFacts | null,
 *   closed: import("../model/sidebar.js").ClosedRow | null, spot: { x: number, y: number } | null,
 *   stages: Record<string, "from" | "to"> }} MenuState */

const STAGE_KEY = "panel";
const CONTEXT = "DeskMenu";
const KEYS = [
  { keystroke: "up", action: "desk-menu-up" },
  { keystroke: "down", action: "desk-menu-down" },
  { keystroke: "home", action: "desk-menu-home" },
  { keystroke: "end", action: "desk-menu-end" },
  { keystroke: "enter", action: "desk-menu-pick" },
  { keystroke: "space", action: "desk-menu-pick" },
  { keystroke: "escape", action: "desk-menu-close" },
].map((k) => ({ ...k, context: CONTEXT }));
// desk.css .menu .lbl: xs text with s3 above and s2 below; <hr>: 1px with s2 above and below.
const HEAD_PAD = { top: 6, bottom: 4 };
// A head is MENU_SIZE.headH tall, the height the overlay box counts it at: GPUI's default line
// height (1.618 × 11px) drew it 3px taller, so a menu with heads lost its bottom padding.
const HEAD_LINE = `${MENU_SIZE.headH - HEAD_PAD.top - HEAD_PAD.bottom}px`;
// desk.css .sp-dot: a space's 8px color dot.
const SPACE_DOT = 8;

/** @param {any} view @returns {MenuState | null} */
const stateOf = (view) => view.menuUi ?? null;

// Under `herdr-app check` there is no overlay: the first demo agent's row menu stands in.
const CHECK_KEY = () => `agent:${readWorld().members[0]?.id ?? ""}`;

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (view.part !== "menu" && !checking()) return;
  const p = props() ?? {};
  // Herdr's right-click menu on a terminal (gh44-desk.json terminal_menu, round 8) opens at Herdr's
  // fixed size: it hands over to the pane menu, sized to its items, at the same pointer.
  if (!checking() && typeof p.menuKey !== "string" && typeof p.target?.pane === "string" && typeof p.target?.terminal === "string") {
    view.isMenuRelay = true;
    if (typeof p.overlay === "string") closeOverlay(p.overlay);
    openRowMenu({ menuKey: getPaneMenuKey({ pane: p.target.pane, terminal: p.target.terminal }), spot: null });
    return;
  }
  const menuKey = typeof p.menuKey === "string" ? p.menuKey : CHECK_KEY();
  const ports = Array.isArray(p.ports) ? p.ports.filter((x) => typeof x === "number") : [];
  const facts = p.facts && typeof p.facts === "object" ? { isRepo: p.facts.isRepo === true, isLinked: p.facts.isLinked === true } : null;
  const closed = p.closed && typeof p.closed === "object" && typeof p.closed.id === "string" ? p.closed : null;
  const spot = p.spot && typeof p.spot.x === "number" && typeof p.spot.y === "number" ? { x: p.spot.x, y: p.spot.y } : null;
  /** @type {MenuState} */
  const menu = {
    handle: cx.focus_handle(), index: getFirstIndex({ items: readMenuItems({ menuKey, ports, facts, closed }) }),
    overlay: typeof p.overlay === "string" ? p.overlay : null, menuKey, ports, facts, closed, spot, stages: {},
  };
  view.menuUi = menu;
  if (checking()) return;
  cx.bind_keys(KEYS);
  menu.handle.focus();
  enter({ stages: menu.stages, key: STAGE_KEY, cx, motion: view.motion });
};

// The overlay went (esc, a click beside it, a pick): forget it.
/** @param {{ view: any }} params */
export const close = ({ view }) => {
  forgetRowMenu(stateOf(view)?.overlay ?? null);
};

/** @param {MenuState} menu */
const closeMenu = (menu) => {
  forgetRowMenu(menu.overlay);
  if (menu.overlay) closeOverlay(menu.overlay);
};

// ── Handlers ──

/** @param {{ view: any, step: "up" | "down" | "home" | "end", cx: any }} params */
const handleStep = ({ view, step, cx }) => {
  const menu = stateOf(view);
  if (!menu) return;
  menu.index = stepMenu({ items: readMenuItems({ menuKey: menu.menuKey, ports: menu.ports, facts: menu.facts, closed: menu.closed }), index: menu.index, step });
  cx.notify();
};

/** @param {{ view: any, entry: MenuEntry | undefined, cx: any }} params */
const handlePick = ({ view, entry, cx }) => {
  const menu = stateOf(view);
  if (!menu || entry?.kind !== "item" || entry.isDisabled) return;
  closeMenu(menu);
  const action = entry.action;
  switch (action.kind) {
    case "copySession": {
      const found = readSession(String(action.id));
      if (!found) return;
      if (!found.session) {
        showToast({ text: ROW_TOASTS.noSession });
        return;
      }
      // Demo sessions are the comp's stand-ins: say so, copy nothing.
      if (!isDemo()) cx.write_to_clipboard(found.session);
      showToast({ text: ROW_TOASTS.copied(found.label) });
      return;
    }
    // Round 6: a Recently closed row's session rides in the action (the row is no member).
    case "copyClosedSession":
      if (!isDemo()) cx.write_to_clipboard(String(action.session));
      showToast({ text: ROW_TOASTS.copied(String(action.name)) });
      return;
    case "openUrl":
      cx.open_url(String(action.url));
      return;
    // Slice 2.7: the filter picker's second step opens where this one was.
    case "ruleField":
    // Slice 2.8: a section's rule picker and the filter picker of New view from a filter open here too.
    case "sectionRulePick":
    case "filterView":
      queueRowAction({ ...action, spot: menu.spot });
      return;
    default:
      queueRowAction(action);
  }
};

// ── Pieces ──

/** @param {{ ui: Ui, entry: import("../model/menus.js").MenuHead }} params */
const head = ({ ui, entry }) => div().id(`mh-${entry.key}`).flex_none().w_full().h(MENU_SIZE.headH).px(ui.tokens.space.s4).pt(HEAD_PAD.top).pb(HEAD_PAD.bottom)
  .text_size(ui.tokens.type.xs).line_height(HEAD_LINE).text_color(ui.c.textMuted).truncate().child(entry.label);

/** @param {{ ui: Ui, entry: import("../model/menus.js").MenuRule }} params */
const ruleLine = ({ ui, entry }) => div().id(`mr-${entry.key}`).flex_none().w_full().py(ui.tokens.space.s2)
  .child(div().w_full().h(1).bg(ui.c.hairline));

// A picker value's lead (desk.js valueItems pre): the state glyph, the space's dot or the not-seen
// dot in the icon's 14px cell (desk.css .menu .mi-pre).
/** @param {{ ui: Ui, entry: MenuItem, iconColor: string }} params */
const leadOf = ({ ui, entry, iconColor }) => {
  const { tokens, c } = ui;
  const pre = entry.pre ?? null;
  if (!pre) return icon({ name: entry.icon, size: tokens.size.icon, color: iconColor });
  const cell = div().flex_none().size(tokens.size.icon).flex().items_center().justify_center();
  switch (pre.kind) {
    case "glyph":
      return cell.child(glyph({ id: `mi-${entry.key}-glyph`, state: pre.state, tokens, motion: ui.motion, role: pre.role ?? "agent" }));
    case "spaceDot": {
      const color = pre.hue ? getSpaceColors({ hue: pre.hue, appearance: tokens.appearance }).color : c.textSubtle;
      return cell.child(div().size(SPACE_DOT).rounded(SPACE_DOT / 2).bg(color));
    }
    case "unseenDot":
      return cell.child(div().size(tokens.size.dotBadge).rounded(tokens.size.dotBadge / 2).bg(c.action));
    default:
      throw new Error(`unknown menu pre ${JSON.stringify(pre)}`);
  }
};

// An item's button on the right (a custom view's pen in the view menu, as gh44-agents' view menu):
// 20px, a 12px icon in fg-muted; hovered it fills with the border color and the icon turns fg. It
// runs its own action, not the item's.
const TRAIL_BOX = 20;
/** @param {{ view: any, ui: Ui, entry: MenuItem }} params */
const trailButton = ({ view, ui, entry }) => {
  const { tokens, c } = ui;
  const trail = /** @type {import("../model/menus.js").MenuTrail} */ (entry.trail);
  return div().id(`mi-${entry.key}-trail`).flex_none().size(TRAIL_BOX).flex().items_center().justify_center().rounded(tokens.radius.sm)
    .text_color(c.textMuted).cursor_pointer().hover((/** @type {any} */ s) => s.bg(c.border).text_color(c.text))
    .role("button").accessibility_label(trail.label).tooltip(trail.label)
    .on_mouse_down("left", (/** @type {any} */ _e, /** @type {any} */ cx) => cx.stop_propagation())
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      cx.stop_propagation();
      handlePick({ view, entry: { ...entry, action: trail.action }, cx });
    })
    .child(svg(iconPath(trail.icon)).size(tokens.size.iconSm));
};

/** @param {{ view: any, ui: Ui, entry: MenuItem, index: number, isLit: boolean, items: MenuEntry[] }} params */
const itemRow = ({ view, ui, entry, index, isLit, items }) => {
  const { tokens, c } = ui;
  const id = `mi-${entry.key}`;
  const radius = tokens.radius.sm;
  const isOff = Boolean(entry.isDisabled);
  const isDangerLit = Boolean(entry.isDanger) && isLit && !isOff;
  const textColor = isOff ? c.textDisabled : isDangerLit ? c.blocked : c.text;
  const iconColor = isOff ? c.textDisabled : isDangerLit ? c.blocked : entry.isChecked ? c.action : c.textMuted;
  return div().id(id).relative().flex_none().h(tokens.size.rowH).w_full().rounded(radius)
    .when(!isOff, (el) => el.cursor_pointer())
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isLit && !isOff && !entry.isDanger, color: c.hover, radius }))
    .child(hoverLayer({ id: `${id}-danger`, ui, isOn: isDangerLit, color: c.blockedSubtle, radius }))
    .child(h_flex().relative().size_full().min_w(0).items_center().gap(tokens.space.s4).px(tokens.space.s4)
      .child(leadOf({ ui, entry, iconColor }))
      .child(div().flex_1().min_w(0).truncate().text_size(tokens.type.sm).text_color(textColor)
        .when(entry.isChecked === true, (el) => el.font_weight(600)).child(entry.label))
      .when(Boolean(entry.trail), (el) => el.child(trailButton({ view, ui, entry })))
      .when(Boolean(entry.kbd), (el) => el.child(div().flex_none().pl(entry.trail ? 0 : tokens.space.s5).child(kbd({ ui, text: entry.kbd ?? "", color: c.textMuted })))))
    .on_hover((/** @type {boolean} */ isOn, /** @type {any} */ cx) => {
      const menu = stateOf(view);
      if (!isOn || isOff || !menu || menu.index === index) return;
      menu.index = index;
      cx.notify();
    })
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => handlePick({ view, entry: items[index], cx }));
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  if (view.isMenuRelay) return div();
  const { tokens, c } = ui;
  const menu = stateOf(view);
  const menuKey = menu?.menuKey ?? CHECK_KEY();
  const items = readMenuItems({ menuKey, ports: menu?.ports ?? [], facts: menu?.facts ?? null, closed: menu?.closed ?? null });
  const index = menu?.index ?? getFirstIndex({ items });
  let panel = v_flex().id("menu").relative().size_full().p(tokens.space.s2).bg(c.surface).border(1).border_color(c.border)
    .rounded(tokens.radius.lg).overflow_hidden().text_color(c.text)
    .children(items.map((entry, i) => {
      switch (entry.kind) {
        case "head":
          return head({ ui, entry });
        case "rule":
          return ruleLine({ ui, entry });
        case "item":
          return itemRow({ view, ui, entry, index: i, isLit: i === index, items });
        default:
          throw new Error(`unknown menu entry ${JSON.stringify(entry)}`);
      }
    }));
  if (menu?.handle) {
    panel = panel.key_context(CONTEXT).track_focus(menu.handle)
      .on_action("desk-menu-up", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ view, step: "up", cx }))
      .on_action("desk-menu-down", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ view, step: "down", cx }))
      .on_action("desk-menu-home", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ view, step: "home", cx }))
      .on_action("desk-menu-end", (/** @type {any} */ _e, /** @type {any} */ cx) => handleStep({ view, step: "end", cx }))
      .on_action("desk-menu-pick", (/** @type {any} */ _e, /** @type {any} */ cx) => handlePick({ view, entry: items[stateOf(view)?.index ?? -1], cx }))
      .on_action("desk-menu-close", () => closeMenu(menu));
  }
  const isIn = !menu || checking() ? true : isEntered({ stages: menu.stages, key: STAGE_KEY });
  return pop(panel, { isIn, motion: ui.motion });
};
