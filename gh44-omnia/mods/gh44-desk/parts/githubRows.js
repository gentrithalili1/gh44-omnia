// The GitHub panel tab's list: groups by whose move it is, two-line rows with one action each, and
// what shows in place of a list (loading, a message with its command or button). A click on a row
// opens the PR's details; its button runs the row's action and nothing else.
import { div } from "gpui-kit";
import { v_flex, h_flex, HoverCard } from "gpui-base";
import { getGithubMessage, getGithubNotes, getMoreText, getRowLine, getTitlePieces } from "../model/githubPanel.js";
import { clearGithubFilters, refreshGithub, runGithubAction, toggleGithubGroup } from "../io/github.js";
import { openGithubDetails } from "../io/githubDetailsDialog.js";
import { button, chevron, hoverLayer, ringLayer, trackHover, isHovered } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { icon } from "../ui/icons.js";
import { getStopAt, getStopName } from "../model/githubFocus.js";
import { asStop, hasRing, trackStop } from "./githubFocus.js";
import { isGithubMenuOpen, toggleGithubMenu, withGithubMenu } from "./githubMenus.js";
import { avatarDisc } from "./newWorkSelect.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../model/githubList.js").GithubRow} GithubRow */
/** @typedef {import("../model/githubList.js").GithubPart} GithubPart */
/** @typedef {import("../model/githubPanel.js").GithubStop} GithubStop */
/** @typedef {import("./github.js").GithubState} GithubState */

const TITLE_H = 18;
const LINE_H = 18;
const LINE_GAP = 3;
// The button under the two lines, with more room over it than between them.
const ACTION = { height: 24, gap: 8 };
// The column before the text: the state on top, who opened the PR below, beside the button.
const GUTTER_W = 18;
const ICON_GAP = 8;
const ROW_PAD = { x: 12, y: 10 };
const ROW_GAP = 4;
// A skill's name can be long: the reason keeps room beside it.
const GROUP_GAP = 12;
// Built for the row under the pointer only: the pointer is on the row before it is on the button.
// The shell's own tooltip cannot be placed and covers the button: this one hangs under it.
const TIP_DELAY_MS = 500;
const MORE_LABEL = "More actions";
const MORE_TIP = `${MORE_LABEL}  m`;
const SKELETON = [0.8, 0.62, 0.74, 0.55, 0.68];
const SKELETON_LINE = { height: 9, gap: 11, second: 0.45, button: 140 };
const SEPARATOR = "·";
// The states' colors as text on a card.
/** @type {Record<string, string>} */
const TEXT_TONES = { done: "doneText", working: "workingText" };
// So much more does a part give than the next one in line, that it is gone before that one is cut.
const GIVE_WEIGHT = 1000;
const NBSP = "\u00a0";

/** @param {{ ui: Ui, tone: string | null, fallback: string }} params */
const toneColor = ({ ui, tone, fallback }) => (tone ? /** @type {Record<string, any>} */ (ui.c)[TEXT_TONES[tone] ?? tone] ?? fallback : fallback);

// A title with its typed words marked. Each piece holds the next in what room it leaves, so the one
// that reaches the edge ends in … and the rest are gone.
/** @param {{ ui: Ui, pieces: import("../model/githubPanel.js").TitlePiece[] }} params @returns {any} */
const titleText = ({ ui, pieces }) => {
  const [piece, ...rest] = pieces;
  if (!piece) return div();
  // GPUI drops a space at a text's edge.
  const text = rest.length > 0 || piece.isMarked ? piece.text.replace(/^ | $/g, NBSP) : piece.text.replace(/^ /, NBSP);
  const el = div().max_w_full().truncate().child(text);
  if (piece.isMarked) el.bg(ui.c.actionSubtle).rounded(ui.tokens.space.s1);
  if (rest.length === 0) return el.min_w(0);
  return h_flex().w_full().min_w(0).overflow_hidden().child(el.flex_none()).child(div().flex_1().min_w(0).overflow_hidden().child(titleText({ ui, pieces: rest })));
};

/** @param {{ ui: Ui, row: GithubRow, line: ReturnType<typeof getRowLine> }} params */
const reasonLine = ({ ui, row, line }) => {
  const { tokens, c } = ui;
  const { parts, isAgent, isNew } = line;
  const pieces = parts.flatMap((part, i) => {
    const hasDot = i > 0 && !isAgent && !part.isJoined;
    // The spaces are in the text, so a part that is gone leaves no gap. A giving part's dot is its own and stays.
    const lead = hasDot ? `${NBSP}${SEPARATOR}${NBSP}` : part.isJoined ? NBSP : "";
    const isLeadApart = hasDot && Boolean(part.tone || part.give);
    const text = div().child(isLeadApart ? part.text : `${lead}${part.text}`);
    if (part.tone) text.text_color(toneColor({ ui, tone: part.tone, fallback: c.cardMuted }));
    const el = part.give ? text.min_w(0).truncate().flex_shrink(GIVE_WEIGHT ** part.give) : text.flex_none().whitespace_nowrap();
    return isLeadApart ? [div().flex_none().child(lead), el] : [el];
  });
  if (isAgent) pieces.unshift(glyph({ id: `gh-agent-${row.id}`, state: row.agent?.state ?? "idle", tokens, motion: ui.motion, size: tokens.size.iconSm }));
  if (isNew) pieces.unshift(div().id(`gh-new-${row.id}`).flex_none().size(tokens.size.dotBadge).rounded(tokens.size.dotBadge / 2).bg(c.action).mr(tokens.space.s2).accessibility_label("New"));
  return h_flex().flex_1().min_w(0).items_center().gap(isAgent ? tokens.space.s3 : 0).overflow_hidden()
    .children(pieces);
};

/** @param {{ id: string, ui: Ui, text: string, trigger: any }} params */
const withTip = ({ id, ui, text, trigger }) => {
  const { tokens, c } = ui;
  return HoverCard.new(id).anchor("top_left").open_delay(TIP_DELAY_MS).close_delay(0).trigger(trigger)
    .content(div().mt(tokens.space.s2).px(tokens.space.s4).py(tokens.space.s2).rounded(tokens.radius.md).bg(c.surface).border(1).border_color(c.border).shadow_md()
      .text_size(tokens.type.sm).text_color(c.text).whitespace_nowrap().child(text));
};

// One button in two parts, a thin line between them: what the row does, and ▾ with all it can do.
/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, row: GithubRow, isRowLit: boolean }} params */
const actionButton = ({ gh, ui, view, row, isRowLit }) => {
  const { tokens, c } = ui;
  const id = `gh-act-${row.id}`;
  const { kind, label, tip } = row.action;
  const isStarting = kind === "starting";
  const menuRow = { id: row.id, group: row.group };
  const isOpen = isGithubMenuOpen({ gh, kind: "row", row: menuRow });
  /** @param {{ partId: string, name: string, isOff?: boolean, onPress: (cx: any) => void }} params */
  const part = ({ partId, name, isOff = false, onPress }) => {
    const isHover = gh?.hoverAct === partId && !isOff;
    const color = isOff ? c.textSubtle : isHover ? c.onSolid : isRowLit ? c.text : c.textMuted;
    const el = h_flex().id(partId).h(ACTION.height - 2).items_center().role("button").accessibility_label(name).text_color(color)
      .on_hover((/** @type {boolean} */ isOn, /** @type {any} */ cx) => {
        if (!gh) return;
        gh.hoverAct = isOn ? partId : gh.hoverAct === partId ? null : gh.hoverAct;
        cx.notify();
      })
      // The row under it opens the details: neither the press nor the click reaches it.
      .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
        cx.stop_propagation();
        if (gh) gh.at = `pr:${row.id}`;
        onPress(cx);
        cx.notify();
      });
    if (isHover) el.bg(c.actionSolid);
    if (!isOff) el.cursor_pointer();
    return { el, color };
  };
  const run = part({ partId: id, name: tip, isOff: isStarting, onPress: (cx) => runGithubAction({ id: row.id, cx }) });
  run.el.min_w(0).px(tokens.space.s4).gap(tokens.space.s3).children([
    ...(kind === "run" ? [icon({ name: "play", size: tokens.size.iconXs, color: run.color })] : []),
    div().min_w(0).truncate().child(label),
    ...(kind === "open" ? [icon({ name: "external", size: tokens.size.iconXs, color: run.color })] : []),
  ]);
  const more = part({ partId: `${id}-more`, name: MORE_LABEL, onPress: (cx) => toggleGithubMenu({ gh, kind: "row", row: menuRow, cx }) });
  more.el.flex_none().w(ACTION.height).justify_center().child(icon({ name: "down", size: tokens.size.iconSm, color: more.color }));
  const runPart = isRowLit ? withTip({ id: `${id}-tip`, ui, text: tip, trigger: run.el }) : run.el;
  // The menu's popup is there before it opens, on the lit row only: one made as it opens gets no keyboard.
  const morePart = isRowLit
    ? withGithubMenu({ gh, ui, view, kind: "row", row: menuRow, trigger: withTip({ id: `${id}-more-tip`, ui, text: MORE_TIP, trigger: more.el }), isRight: true })
    : more.el;
  return h_flex().max_w_full().rounded(tokens.radius.sm).overflow_hidden().border(1).border_color(c.border).bg(c.island).font_weight(500).children([
    isRowLit ? div().min_w(0).child(runPart) : runPart, div().w(1).h_full().bg(c.border), isRowLit ? div().flex_none().child(morePart) : morePart,
  ]);
};

// Its tip, built under the pointer only, is the whole second line: a narrow one may be cut.
/** @param {{ ui: Ui, row: GithubRow, tip: string | null }} params */
const statusIcon = ({ ui, row, tip }) => {
  const el = icon({ name: row.icon, size: ui.tokens.size.iconLg, color: toneColor({ ui, tone: row.tone, fallback: ui.c.textSubtle }) }).mt(1);
  return tip === null ? el : div().id(`gh-state-${row.id}`).flex_none().tooltip(tip).child(el);
};

// Who opened the PR, their name on hover.
/** @param {{ ui: Ui, row: GithubRow, isRowLit: boolean }} params */
const authorDisc = ({ ui, row, isRowLit }) => {
  const el = avatarDisc({ ui, letter: (row.author[0] ?? "").toUpperCase(), path: row.avatar, size: GUTTER_W }).mb((ACTION.height - GUTTER_W) / 2);
  return isRowLit ? el.id(`gh-author-${row.id}`).tooltip(`Opened by ${row.author}`) : el;
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, row: GithubRow, words: string[], isAt: boolean, stop: string | null }} params stop: this row holds its group's Tab stop. */
const prRow = ({ gh, ui, view, row, words, isAt, stop }) => {
  const { tokens, c } = ui;
  const id = `gh-pr-${row.id}`;
  const isRowLit = gh?.hoverRow === row.id || isAt || isGithubMenuOpen({ gh, kind: "row", row });
  const line = getRowLine({ row, now: Date.now() });
  return div().id(id).relative().flex_none().w_full().mb(ROW_GAP).rounded(tokens.radius.sm).bg(isRowLit ? c.cardHover : c.card).cursor_pointer()
    .role("button").accessibility_label(`#${row.number} ${row.title}. ${line.text}`)
    .children(isAt && gh?.isKeyboard ? [ringLayer({ id: `${id}-ring`, ui, isOn: true, radius: tokens.radius.sm })] : [])
    // On the content, not the row: ↵ on a focused element with a click presses it, and ↵ runs the action.
    .child((stop === null ? h_flex() : trackStop(h_flex(), { gh, name: stop })).items_stretch().gap(ICON_GAP).px(ROW_PAD.x).py(ROW_PAD.y)
      .child(v_flex().flex_none().w(GUTTER_W).items_center().justify_between()
        .child(statusIcon({ ui, row, tip: isRowLit ? line.text : null })).child(authorDisc({ ui, row, isRowLit })))
      .child(v_flex().flex_1().min_w(0).gap(LINE_GAP)
        .child(h_flex().h(TITLE_H).items_center().gap(ICON_GAP).text_size(tokens.type.base).font_weight(500).text_color(c.text)
          .child(div().flex_1().min_w(0).child(titleText({ ui, pieces: getTitlePieces({ title: row.title, words }) })))
          .child(div().flex_none().font_family(ui.mono).font_weight(400).text_size(tokens.type.xs).text_color(c.cardMuted).child(`#${row.number}`)))
        .child(h_flex().h(LINE_H).items_center().child(reasonLine({ ui, row, line })))
        .child(h_flex().mt(ACTION.gap - LINE_GAP).child(actionButton({ gh, ui, view, row, isRowLit })))))
    .on_hover((/** @type {boolean} */ isOn, /** @type {any} */ cx) => {
      if (!gh) return;
      gh.hoverRow = isOn ? row.id : gh.hoverRow === row.id ? null : gh.hoverRow;
      cx.notify();
    })
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (gh) {
        gh.at = `pr:${row.id}`;
        gh.openedId = row.id;
      }
      openGithubDetails({ pr: row.pr });
      cx.notify();
    });
};

/** @param {{ gh: GithubState | null, ui: Ui, group: import("../model/githubList.js").GithubGroup, isFirst: boolean, isAt: boolean, stop: string }} params */
const groupHead = ({ gh, ui, group, isFirst, isAt, stop }) => {
  const { tokens, c } = ui;
  const id = `gh-group-${group.id}`;
  const radius = tokens.radius.sm;
  const isOpen = !group.isFolded;
  const head = trackHover(div().id(id).relative().w_full().h(tokens.size.rowH).rounded(radius).cursor_pointer()
    .role("button").accessibility_label(`${group.label}, ${group.count}, ${isOpen ? "open" : "folded"}`)
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isAt || isHovered({ ui, id }), color: c.hover, radius }))
    .child(ringLayer({ id: `${id}-ring`, ui, isOn: isAt && gh?.isKeyboard === true, radius }))
    .child(trackStop(h_flex(), { gh, name: stop }).relative().size_full().items_center().gap(tokens.space.s3).pl(ROW_PAD.x + 2).pr(tokens.space.s3)
      // The label starts where the rows' titles do.
      .child(div().flex_none().pr(tokens.space.s3).child(chevron({ id: `${id}-chevron`, ui, isOpen })))
      .child(div().min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(group.label))
      .child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(String(group.count))))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (gh) gh.at = `group:${group.id}`;
      toggleGithubGroup(group.id);
      cx.notify();
    }), { ui, id });
  return div().flex_none().w_full().when(!isFirst, (/** @type {any} */ el) => el.pt(GROUP_GAP)).child(head);
};

/** @param {{ ui: Ui }} params */
const skeleton = ({ ui }) => {
  const { tokens, c } = ui;
  const line = (/** @type {number} */ width) => div().h(SKELETON_LINE.height).w(`${width * 100}%`).rounded(tokens.radius.sm).bg(c.cardHover);
  return v_flex().id("gh-loading").w_full().accessibility_label("Loading pull requests").children(SKELETON.map((width) => v_flex().w_full().mb(ROW_GAP).gap(SKELETON_LINE.gap)
    .rounded(tokens.radius.sm).bg(c.card).pl(ROW_PAD.x + GUTTER_W + ICON_GAP).pr(ROW_PAD.x).pt(ROW_PAD.y + LINE_GAP).pb(ROW_PAD.y)
    .child(line(width)).child(line(SKELETON_LINE.second)).child(div().h(ACTION.height).w(SKELETON_LINE.button).rounded(tokens.radius.sm).bg(c.cardHover))));
};

/** @param {{ gh: GithubState | null, ui: Ui, message: import("../model/githubPanel.js").GithubMessage }} params */
const messageBox = ({ gh, ui, message }) => {
  const { tokens, c } = ui;
  const { title, text, command, action } = message;
  const onPress = (/** @type {any} */ cx) => {
    if (action === "retry") refreshGithub();
    else {
      gh?.search.set_value("");
      clearGithubFilters();
    }
    cx.notify();
  };
  return v_flex().id("gh-message").w_full().px(tokens.space.s7).py(tokens.size.headH).items_center().gap(tokens.space.s2)
    .child(div().w_full().text_center().text_size(tokens.type.md).font_weight(600).text_color(c.text).child(title))
    .child(div().w_full().text_center().text_size(tokens.type.base).text_color(c.textMuted).child(text))
    .when(command !== null, (/** @type {any} */ el) => el.child(div().w_full().mt(tokens.space.s4).p(tokens.space.s4).rounded(tokens.radius.md).bg(c.surface)
      .text_center().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.text).child(command ?? "")))
    .when(action !== null, (/** @type {any} */ el) => el.child(div().mt(tokens.space.s5).child(asStop(button({
      id: "gh-message-act", ui, label: action === "retry" ? "Try again" : "Clear filters", isFocused: hasRing({ gh, name: "message" }), onClick: onPress,
    }), { gh, name: "message", onPress }))));
};

/** @param {{ gh: GithubState | null, ui: Ui, note: import("../model/githubPanel.js").GithubNote }} params */
const noteLine = ({ gh, ui, note }) => {
  const { tokens, c } = ui;
  const onPress = (/** @type {any} */ cx) => {
    refreshGithub();
    cx.notify();
  };
  return h_flex().id(`gh-note-${note.id}`).flex_none().w_full().mb(tokens.space.s4).py(tokens.space.s3).pl(tokens.space.s4).pr(tokens.space.s3).gap(tokens.space.s4).items_center()
    .rounded(tokens.radius.md).bg(c.surface).text_size(tokens.type.sm).text_color(c.textMuted)
    .child(div().flex_1().min_w(0).child(note.text))
    .when(note.action === "retry", (/** @type {any} */ el) => el.child(asStop(button({
      id: `gh-note-${note.id}-act`, ui, label: "Try again", size: "sm", variant: "ghost", isFocused: hasRing({ gh, name: "note" }), onClick: onPress,
    }), { gh, name: "note", onPress })));
};

// The list's direct children before its first stop, for scroll_to_item.
/** @param {GithubView} view */
export const countGithubNotes = (view) => getGithubNotes(view).length;

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, stops: GithubStop[], at: string | null }} params at: the stop with the keyboard. */
export const githubList = ({ gh, ui, view, stops, at }) => {
  const { tokens, c } = ui;
  const message = getGithubMessage(view);
  const more = getMoreText(view);
  const list = v_flex().id("gh-list").flex_1().min_h(0).w_full().p(tokens.space.s4).overflow_y_scroll()
    // The rows' own; what differs says so.
    .text_size(tokens.type.sm).text_color(c.cardMuted).when(gh !== null, (/** @type {any} */ el) => el.track_scroll(gh?.scroll))
    .children(getGithubNotes(view).map((note) => noteLine({ gh, ui, note })));
  // Each group's row with its Tab stop.
  const holders = new Map([...new Set(stops.map(getStopName))].map((name) => [name, getStopAt({ stops, name, at: gh?.at ?? null })?.key]));
  if (view.status === "loading") return list.child(skeleton({ ui }));
  if (message) return list.child(messageBox({ gh, ui, message }));
  return list
    .children(stops.map((stop, i) => {
      const name = getStopName(stop);
      return stop.kind === "group"
        ? groupHead({ gh, ui, group: stop.group, isFirst: i === 0, isAt: at === stop.key, stop: name })
        : prRow({ gh, ui, view, row: stop.row, words: view.markedWords, isAt: at === stop.key, stop: holders.get(name) === stop.key ? name : null });
    }))
    .when(more !== null, (/** @type {any} */ el) => el.child(div().flex_none().w_full().px(tokens.space.s4).pt(tokens.space.s5).pb(tokens.space.s3).text_size(tokens.type.sm).text_color(c.textSubtle).child(more ?? "")));
};
