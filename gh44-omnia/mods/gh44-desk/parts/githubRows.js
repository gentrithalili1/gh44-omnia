// The GitHub panel tab's list: groups by whose move it is, two-line rows with one action each, and
// what shows in place of a list (loading, a message with its command or button). A click on a row
// opens the PR's details; its button runs the row's action and nothing else.
import { div } from "gpui-kit";
import { v_flex, h_flex, HoverCard } from "gpui-base";
import { getGithubMessage, getGithubNotes, getLabelRows, getMoreText, getRowLine, getTitlePieces } from "../model/githubPanel.js";
import { clearGithubFilters, refreshGithub, runGithubAction, toggleGithubGroup } from "../io/github.js";
import { openGithubDetails } from "../io/githubDetailsDialog.js";
import { button, chevron, dot, ringLayer, trackHover, isHovered } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { icon } from "../ui/icons.js";
import { getStopHolders, getStopName } from "../model/githubFocus.js";
import { asStop, hasRing, trackStop } from "./githubFocus.js";
import { isGithubMenuOpen, toggleGithubMenu, withGithubMenu } from "./githubMenus.js";
import { isNarrowPanel } from "./githubBar.js";
import { isSectionDragClick, sectionDropLine, sectionGrip, sectionTarget, withListDrag } from "./githubSectionDrag.js";
import { githubSkeleton } from "./githubSkeleton.js";
import { avatarDisc } from "./newWorkSelect.js";
import { ACTION_H, DISC_SIZE, GROUP_GAP, GUTTER_W, HEAD_GAP, ICON_GAP, LINE_GAP, LINE_H, ROW_GAP, ROW_PAD, TEXT_MIN } from "./githubLayout.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../io/github.js").GithubView} GithubView */
/** @typedef {import("../model/githubList.js").GithubRow} GithubRow */
/** @typedef {import("../model/githubList.js").GithubPart} GithubPart */
/** @typedef {import("../model/githubPanel.js").GithubStop} GithubStop */
/** @typedef {import("./github.js").GithubState} GithubState */

const NEW_RING = 1.5;
// The labels' card is as wide as they are, up to this, and stays inside the panel.
const LABELS = { delayMs: 150, width: 280, edge: 24 };
// Built for the row under the pointer only: the pointer is on the row before it is on the button.
// The shell's own tooltip cannot be placed and covers the button: this one hangs under it.
const TIP_DELAY_MS = 500;
// The row's second line says which step it is at.
const STARTING_LABEL = "Starting…";
const MORE_LABEL = "More actions";
const MORE_TIP = `${MORE_LABEL}  m`;
const SEPARATOR = "·";
// The states' colors as text on a card.
/** @type {Record<string, string>} */
const TEXT_TONES = { done: "doneText", working: "workingText" };
// A part this short stays whole; a longer one keeps about 6 letters when it is cut.
const PART_MIN = { letters: 9, px: 44 };
/** @type {Record<GithubRow["action"]["kind"], string>} */
const ACTION_ICON = { run: "play", starting: "play", open: "external", agent: "terminal" };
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

// A part of the second line. Its dot and spaces are in the text, so a part that is gone leaves no gap;
// a giving or colored part's dot is its own and stays plain.
/** @param {{ ui: Ui, row: GithubRow, part: import("../model/githubPanel.js").LinePart, isFirst: boolean }} params @returns {any[]} */
const linePart = ({ ui, row, part, isFirst }) => {
  const { tokens, c } = ui;
  const hasDot = !isFirst && !part.isJoined;
  const lead = hasDot ? `${NBSP}${SEPARATOR}${NBSP}` : part.isJoined ? NBSP : "";
  const isLeadApart = hasDot && Boolean(part.tone || part.canGive || part.state);
  const text = div().child(isLeadApart ? part.text : `${lead}${part.text}`);
  if (part.tone) text.text_color(toneColor({ ui, tone: part.tone, fallback: c.cardMuted }));
  const el = part.canGive && part.text.length > PART_MIN.letters ? text.min_w(PART_MIN.px).truncate() : text.flex_none().whitespace_nowrap();
  return [
    ...(isLeadApart ? [div().flex_none().child(lead)] : []),
    ...(part.state ? [div().flex_none().mr(tokens.space.s2).child(glyph({ id: `gh-agent-${row.id}`, state: part.state, tokens, motion: ui.motion, size: tokens.size.iconSm }))] : []),
    el,
  ];
};

// "+3", the labels in their colors on hover. Built as a card for the row under the pointer only.
/** @param {{ gh: GithubState | null, ui: Ui, row: GithubRow, isRowLit: boolean }} params */
const labelsChip = ({ gh, ui, row, isRowLit }) => {
  const { tokens, c } = ui;
  const { labels } = row;
  const el = div().id(`gh-labels-${row.id}`).h(LINE_H - 2).px(tokens.space.s2).flex().items_center().rounded(tokens.radius.sm).bg(c.border)
    .text_size(tokens.type.xs).text_color(c.text).accessibility_label(`Labels: ${labels.map((l) => l.name).join(", ")}`).child(`+${labels.length}`);
  if (!isRowLit) return el;
  const width = gh && gh.width > 0 ? Math.min(LABELS.width, gh.width - LABELS.edge) : LABELS.width;
  return HoverCard.new(`gh-labels-card-${row.id}`).anchor("top_left").open_delay(LABELS.delayMs).close_delay(0).trigger(el)
    .content(v_flex().mt(tokens.space.s2).max_w(width).p(tokens.space.s3).gap(tokens.space.s2).rounded(tokens.radius.md).bg(c.surface).border(1).border_color(c.border).shadow_md()
      .children(getLabelRows({ labels, width: width - 2 * tokens.space.s3 }).map((own) => h_flex().gap(tokens.space.s2)
        .children(own.map(({ name, color }) => h_flex().h(tokens.size.chipH).min_w(0).px(tokens.space.s3).gap(tokens.space.s2).items_center().rounded(tokens.radius.sm).bg(c.selected)
          .text_size(tokens.type.xs).text_color(c.text).child(dot({ color: color ?? c.textSubtle })).child(div().min_w(0).truncate().child(name)))))));
};

// The second line. Its parts wrap in a box one line high: what has no room goes below its edge, from the end.
/** @param {{ gh: GithubState | null, ui: Ui, row: GithubRow, line: import("../model/githubPanel.js").RowLine, isRowLit: boolean }} params */
const secondLine = ({ gh, ui, row, line, isRowLit }) => {
  const { tokens, c } = ui;
  const { additions, deletions, labels } = row;
  const item = (/** @type {any[]} */ children) => h_flex().flex_none().h(LINE_H).items_center().children(children);
  const tail = line.tail.map((part) => item(linePart({ ui, row, part, isFirst: false })));
  if (line.hasFacts) {
    tail.push(item([
      div().child(`${NBSP}${SEPARATOR}${NBSP}`), div().text_color(c.doneText).child(`+${additions}`), div().text_color(c.blockedText).child(`${NBSP}−${deletions}`),
    ]));
    if (labels.length > 0) tail.push(item([labelsChip({ gh, ui, row, isRowLit })]).pl(tokens.space.s3));
  }
  return h_flex().w_full().h(LINE_H).flex_wrap().overflow_hidden()
    .child(h_flex().max_w_full().min_w(0).h(LINE_H).items_center().overflow_hidden()
      .children(line.head.flatMap((part, i) => linePart({ ui, row, part, isFirst: i === 0 }))))
    .children(tail);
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
  // Not even 8 letters of a skill's name would fit.
  const isIconOnly = isNarrowPanel(gh);
  const menuRow = { id: row.id, group: row.group };
  /** @param {{ partId: string, name: string, isOff?: boolean, onPress: (cx: any) => void }} params */
  const part = ({ partId, name, isOff = false, onPress }) => {
    const isHover = gh?.hoverAct === partId && !isOff;
    const color = isOff ? c.textSubtle : isHover ? c.onSolid : isRowLit ? c.text : c.textMuted;
    const el = h_flex().id(partId).h(ACTION_H - 2).items_center().role("button").accessibility_label(name).text_color(color)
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
  const actionIcon = icon({ name: ACTION_ICON[kind], size: isIconOnly ? tokens.size.iconSm : tokens.size.iconXs, color: run.color });
  if (isIconOnly) run.el.flex_none().w(ACTION_H + tokens.space.s2).justify_center().child(actionIcon);
  else {
    run.el.min_w(0).px(kind === "run" ? tokens.space.s3 : tokens.space.s4).gap(tokens.space.s3).children([
      ...(kind === "run" ? [actionIcon] : []),
      // A skill's name gives way; the others are short.
      kind === "run" ? div().min_w(0).truncate().child(label) : div().flex_none().child(isStarting ? STARTING_LABEL : label),
    ]);
  }
  const more = part({ partId: `${id}-more`, name: MORE_LABEL, onPress: (cx) => toggleGithubMenu({ gh, kind: "row", row: menuRow, cx }) });
  more.el.flex_none().w(ACTION_H).justify_center().child(icon({ name: "down", size: tokens.size.iconSm, color: more.color }));
  const runPart = isRowLit ? withTip({ id: `${id}-tip`, ui, text: tip, trigger: run.el }) : run.el;
  // The menu's popup is there before it opens, on the lit row only: one made as it opens gets no keyboard.
  const morePart = isRowLit
    ? withGithubMenu({ gh, ui, view, kind: "row", row: menuRow, trigger: withTip({ id: `${id}-more-tip`, ui, text: MORE_TIP, trigger: more.el }), isRight: true })
    : more.el;
  return h_flex().min_w(0).max_w_full().rounded(tokens.radius.sm).overflow_hidden().border(1).border_color(c.border).bg(c.island).font_weight(500).children([
    isRowLit ? div().min_w(0).child(runPart) : runPart, div().w(1).h_full().bg(c.border), isRowLit ? div().flex_none().child(morePart) : morePart,
  ]);
};

// Its tip, built under the pointer only, says why the PR is where it is.
/** @param {{ ui: Ui, row: GithubRow, tip: string | null }} params */
const statusIcon = ({ ui, row, tip }) => {
  const el = icon({ name: row.icon, size: GUTTER_W, color: toneColor({ ui, tone: row.tone, fallback: ui.c.textSubtle }) });
  return tip === null ? el : div().id(`gh-state-${row.id}`).flex_none().tooltip(tip).child(el);
};

// The person the line names, their whole name on hover. News not seen yet has a dot on the picture's corner.
/** @param {{ ui: Ui, row: GithubRow, line: import("../model/githubPanel.js").RowLine, isRowLit: boolean }} params */
const personDisc = ({ ui, row, line, isRowLit }) => {
  const { tokens, c } = ui;
  const { name, avatar } = line.person;
  const size = tokens.size.dotBadge;
  const el = div().id(`gh-person-${row.id}`).relative().flex_none().child(avatarDisc({ ui, letter: (name[0] ?? "").toUpperCase(), path: avatar, size: DISC_SIZE }));
  if (isRowLit) el.tooltip(name);
  // The ring in the row's color cuts it out of the picture.
  return el.when(line.isNew, (/** @type {any} */ disc) => disc.child(div().id(`gh-new-${row.id}`).absolute().top(-NEW_RING - 1).right(-NEW_RING - 1).size(size + 2 * NEW_RING).rounded(size / 2 + NEW_RING)
    .bg(isRowLit ? c.cardHover : c.card).p(NEW_RING).accessibility_label("New").child(div().size(size).rounded(size / 2).bg(c.action))));
};

/** @param {{ gh: GithubState | null, ui: Ui, view: GithubView, row: GithubRow, words: string[], isAt: boolean, stop: string | null }} params stop: this row holds its group's Tab stop. */
const prRow = ({ gh, ui, view, row, words, isAt, stop }) => {
  const { tokens, c } = ui;
  const id = `gh-pr-${row.id}`;
  const isRowLit = gh?.hoverRow === row.id || isAt || isGithubMenuOpen({ gh, kind: "row", row });
  const line = getRowLine({ row, now: Date.now() });
  // Only a skill's name on the button can be cut.
  const canGive = row.action.kind === "run" && !isNarrowPanel(gh);
  return div().id(id).relative().flex_none().w_full().mb(ROW_GAP).rounded(tokens.radius.sm).bg(isRowLit ? c.cardHover : c.card).cursor_pointer()
    .role("button").accessibility_label(`#${row.number} ${row.title}. ${line.text}`)
    .children(isAt && gh?.isKeyboard ? [ringLayer({ id: `${id}-ring`, ui, isOn: true, radius: tokens.radius.sm })] : [])
    // On the content, not the row: ↵ on a focused element with a click presses it, and ↵ runs the action.
    .child((stop === null ? h_flex() : trackStop(h_flex(), { gh, name: stop })).w_full().items_center().gap(ICON_GAP).px(ROW_PAD.x).py(ROW_PAD.y)
      .child(v_flex().flex_1().min_w(canGive ? TEXT_MIN + GUTTER_W + ICON_GAP : 0).gap(LINE_GAP)
        .child(h_flex().h(LINE_H).items_center().gap(ICON_GAP).text_size(tokens.type.base).font_weight(500).text_color(c.text)
          .child(statusIcon({ ui, row, tip: isRowLit ? line.text : null }))
          .child(div().flex_1().min_w(0).child(titleText({ ui, pieces: getTitlePieces({ title: row.title, words }) }))))
        .child(h_flex().h(LINE_H).items_center().gap(ICON_GAP).child(h_flex().flex_none().w(GUTTER_W).justify_center().child(personDisc({ ui, row, line, isRowLit })))
          .child(div().flex_1().min_w(0).child(secondLine({ gh, ui, row, line, isRowLit })))))
      .child((canGive ? h_flex().min_w(0) : h_flex().flex_none()).child(actionButton({ gh, ui, view, row, isRowLit }))))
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

// A group's name over its rows: a heading, so no fill of its own; under the pointer its text lights up.
/** @param {{ gh: GithubState | null, ui: Ui, group: import("../model/githubList.js").GithubGroup, isFirst: boolean, isAt: boolean, stop: string }} params */
const groupHead = ({ gh, ui, group, isFirst, isAt, stop }) => {
  const { tokens, c } = ui;
  const id = `gh-group-${group.id}`;
  const isOpen = !group.isFolded;
  const isLit = isAt || isHovered({ ui, id });
  const head = trackHover(sectionGrip(div().id(id), { gh, id: group.id }).relative().w_full().h(tokens.size.rowH).rounded(tokens.radius.sm).cursor_pointer()
    .role("button").accessibility_label(`${group.label}, ${group.count}, ${isOpen ? "open" : "folded"}`)
    .children(isAt && gh?.isKeyboard ? [ringLayer({ id: `${id}-ring`, ui, isOn: true, radius: tokens.radius.sm })] : [])
    .child(trackStop(h_flex(), { gh, name: stop }).relative().size_full().items_center().gap(tokens.space.s3).px(tokens.space.s2)
      .child(div().min_w(0).truncate().text_size(tokens.type.md).font_weight(600).text_color(c.text).child(group.label))
      .child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(isLit ? c.text : c.textMuted).child(String(group.count)))
      .child(chevron({ id: `${id}-chevron`, ui, isOpen, color: isLit ? c.text : c.textSubtle })))
    .on_click((/** @type {any} */ _e, /** @type {any} */ cx) => {
      if (isSectionDragClick(gh)) return;
      if (gh) gh.at = `group:${group.id}`;
      toggleGithubGroup(group.id);
      cx.notify();
    }), { ui, id });
  return div().relative().flex_none().w_full().pb(HEAD_GAP).when(!isFirst, (/** @type {any} */ el) => el.pt(GROUP_GAP - ROW_GAP)).child(head)
    .children(sectionDropLine({ gh, ui, id: group.id, top: isFirst ? 0 : (GROUP_GAP - ROW_GAP) / 2 }));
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
  if (view.status === "loading") return list.child(githubSkeleton({ gh, ui, isNarrow: isNarrowPanel(gh) }));
  if (message) return list.child(messageBox({ gh, ui, message }));
  // Each group's row with its Tab stop.
  const holders = getStopHolders({ stops, at: gh?.at ?? null });
  return withListDrag(list, { gh, stops, offset: countGithubNotes(view) })
    .children(stops.map((stop, i) => {
      const name = getStopName(stop);
      return sectionTarget(stop.kind === "group"
        ? groupHead({ gh, ui, group: stop.group, isFirst: i === 0, isAt: at === stop.key, stop: name })
        : prRow({ gh, ui, view, row: stop.row, words: view.markedWords, isAt: at === stop.key, stop: holders.get(name) === stop.key ? name : null }), { gh, stop });
    }))
    .children(sectionDropLine({ gh, ui, id: null }))
    .when(more !== null, (/** @type {any} */ el) => el.child(div().flex_none().w_full().px(tokens.space.s4).pt(tokens.space.s5).pb(tokens.space.s3).text_size(tokens.type.sm).text_color(c.textSubtle).child(more ?? "")));
};
