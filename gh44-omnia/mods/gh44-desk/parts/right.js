// The right island (344px; desk.js renderRight): a head with the title, the shown team's lead and
// ×, over Overview, Changes or Factory for the active tab's team. Overview (slice 5.2, desk.js
// overviewHTML) draws model/overview.js from the team's task doc (io/task.js), the lead's child
// reports and first prompt (io/overview.js); Needs you answers a permission in place. Changes
// (slice 5.3, desk.js changesHTML) draws the team's files grouped by agent from io/changes.js; a
// file opens its diff on the stage, Ask for a PR sends /gh44-create-pr. Show and hide do not
// animate (spike C2), so when the island opens its content fades in over 180ms instead (A9).
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { checking, settings } from "herdr";
import { islandHead, iconButton, button, chevron, hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { glyph } from "../ui/glyphs.js";
import { icon } from "../ui/icons.js";
import { enter, fadeIn, isEntered } from "../ui/motion.js";
import { RIGHT_TITLES, isRightOpen } from "../model/right.js";
import { getMember } from "../model/world.js";
import { getOverview, NOTHING_WAITS, NO_BLOCKERS, PLAN_TITLE } from "../model/overview.js";
import { DEMO_SHARED } from "../model/demo.js";
import { readStore, writeStore } from "../io/shared.js";
import { readWorld, isDemo } from "../io/live.js";
import { readTabs, toggleRight } from "../io/tabs.js";
import { putOnStage } from "../io/stage.js";
import { showToast } from "../io/toasts.js";
import { readTask } from "../io/task.js";
import { readChildReports, readFirstPrompt } from "../io/overview.js";
import { answerMember } from "../io/answer.js";
import { readChangeGroups, openFileDiff, sendToAgent } from "../io/changes.js";
import { readReviewStore } from "../io/review.js";
import { getChangesSummary, getGroupViews, getNoChanges, getDiffPath, fitPath, NO_TEAM, READING, PR_COMMAND } from "../model/changes.js";
import { emptyState } from "./stub.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/overview.js").Owner} Owner */
/** @typedef {import("../model/overview.js").NeedsItem} NeedsItem */
/** @typedef {import("../model/world.js").DeskMember} DeskMember */

const EMPTY_TEXT = {
  overview: "Open an agent's tab to see its task here.",
  factory: "Open an agent's tab to see its task here.",
};
const BODY_KEY = "right-body";
// The lead's child reports are read again this often while Overview shows (Q20).
const REPORTS_MS = 15_000;
const READING_DOC = "Reading the task doc…";
const FACTORY_TITLE = "Factory · later";
const FACTORY_TEXT = "Pipelines of tickets, a stage per ticket and the gates that wait for you. A ticket that runs opens as a team tab like any other, its agents as tiles and its gates as needs-you rows in the sidebar.";
// desk.css sizes Overview reads that the tokens do not name.
const PIP_H = 4;
const PIP_GAP = 3;
const ACTIVITY_ROW_PAD = 3;
const PLAN_EMPTY_TOP = 24;
const LINE = { title: 1.3, text: 1.5, step: 1.4, empty: 1.55 };
// desk.css .file and .cg-act: rows and actions sit 22px in, under the glyph and name.
const FILE_INDENT = 22;
// Lilex advances 0.6 em: a file path (sm) and its counts (xs) in px per character, for the comp's
// rtl ellipsis that cuts a long folder at its start (model/changes.js fitPath).
const MONO_ADVANCE = 0.6;
// The counts' 4px space between +add and −del, and the pending count's icon, gap and margin.
const NUMS_GAP = 4;
const PENDING_EXTRA = 12 + 2 + 6;
// Characters kept free so the estimate never lets GPUI cut the end as well.
const PATH_SLACK = 2;

/**
 * @typedef {{ root: string | null, reports: import("../model/overview.js").ChildReport[], prompt: string | null,
 *   isActivityOpen: boolean, isReading: boolean, isAgain?: boolean }} OverviewView
 */

// Fade the body in each time the island opens. A hidden copy may not render, so it counts the
// openings (omnia.desk.rightOpened) rather than watching open and closed go by.
/** @param {{ view: any, cx: any, motion: import("../model/motion.js").Motion }} params */
const followOpen = ({ view, cx, motion }) => {
  const opened = readStore("rightOpened");
  if (view.rightOpened === undefined) view.rightOpened = opened;
  if (opened === view.rightOpened || !cx || checking()) return;
  view.rightOpened = opened;
  enter({ stages: view.stages, key: BODY_KEY, cx, motion });
};

// The active tab's team root, or null (no tab, a shell tab).
/** @param {{ world: import("../model/world.js").DeskWorld }} params */
const readShownRoot = ({ world }) => {
  const { tabs, active } = readTabs({ world });
  const shown = tabs.find((t) => t.id === active) ?? null;
  return shown?.kind === "team" ? getMember({ world, id: shown.root }) : null;
};

// The demo world's first prompt (comp D.sessions), as Overview shows it for a team without a plan.
/** @param {string} id */
const getDemoPrompt = (id) => {
  const sessions = /** @type {Record<string, { k: string, text?: string }[]>} */ (DEMO_SHARED.sessions ?? {});
  return (sessions[id] ?? []).find((e) => e.k === "user")?.text ?? null;
};

// Read the shown lead's child reports, and its first prompt once per lead.
/** @param {{ view: { ov: OverviewView }, cx: any }} params */
const refreshReads = async ({ view, cx }) => {
  const ov = view.ov;
  if (checking() || isDemo() || readStore("right") !== "overview") return;
  // One read at a time; a lead that shows meanwhile is read right after.
  if (ov.isReading) {
    ov.isAgain = true;
    return;
  }
  const root = readShownRoot({ world: readWorld() });
  if (!root) return;
  ov.isReading = true;
  try {
    const isNewRoot = ov.root !== root.id;
    const prompt = isNewRoot ? await readFirstPrompt({ member: root }) : ov.prompt;
    const reports = await readChildReports({ member: root });
    const isChanged = isNewRoot || prompt !== ov.prompt || JSON.stringify(reports) !== JSON.stringify(ov.reports);
    Object.assign(ov, { root: root.id, prompt, reports });
    if (isChanged) cx.notify();
  } catch (error) {
    console.log(`gh44-desk: Overview's transcript reads skipped this round: ${error}`);
  } finally {
    ov.isReading = false;
  }
  if (!ov.isAgain) return;
  ov.isAgain = false;
  await refreshReads({ view, cx });
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  /** @type {OverviewView} */
  view.ov = { root: null, reports: [], prompt: null, isActivityOpen: false, isReading: false };
  if (checking()) return;
  cx.spawn(async (cx) => {
    for (;;) {
      await cx.sleep(REPORTS_MS);
      await refreshReads({ view, cx });
    }
  });
};

// A new lead on Overview: drop the last one's reads and read this one's one timer tick later
// (a timer from render's own cx never fires, so it uses init's AsyncContext, 06 change 39).
/** @param {{ view: any, root: DeskMember | null }} params */
const followRoot = ({ view, root }) => {
  const ov = /** @type {OverviewView} */ (view.ov);
  const id = root?.id ?? null;
  if (view.ovAsked === id) return;
  view.ovAsked = id;
  if (ov.root !== id) Object.assign(ov, { root: null, reports: [], prompt: null });
  if (!id || checking() || isDemo() || !view.asyncCx) return;
  view.asyncCx.timer.after(0, (cx) => void refreshReads({ view, cx }));
};

// ---------- Overview pieces (desk.css .ov) ----------

// h3: sm, 600, fg-muted, 24 above and 8 below; the count in mono xs fg-subtle.
/** @param {{ ui: Ui, text: string, n?: number | null }} params */
const heading = ({ ui, text, n = null }) => {
  const { tokens, c } = ui;
  return h_flex().w_full().items_end().gap(tokens.space.s3).mt(tokens.space.s7).mb(tokens.space.s4)
    .child(div().text_size(tokens.type.sm).font_weight(600).text_color(c.textMuted).child(text))
    .when(n !== null, (el) => el.child(div().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(String(n))));
};

/** @param {{ ui: Ui, text: string }} params */
const updatedLine = ({ ui, text }) => div().w_full().text_size(ui.tokens.type.xs).text_color(ui.c.textSubtle).child(text);

// Hovering an owner outlines its tile on the desk (omnia.desk.hl); a click puts it on the stage.
/** @param {{ id: string, isOn: boolean }} params */
const handleOwnerHover = ({ id, isOn }) => {
  if (isOn) writeStore({ name: "hl", value: id });
  else if (readStore("hl") === id) writeStore({ name: "hl", value: null });
};

/** @param {{ id: string }} params */
const handleOpen = ({ id }) => {
  if (readStore("hl") === id) writeStore({ name: "hl", value: null });
  putOnStage({ id });
};

// An owner chip (desk.js ownerChip): "you" as quiet text, a member as a button that shows it.
/** @param {{ ui: Ui, key: string, owner: Owner, isYou?: boolean }} params */
const ownerChip = ({ ui, key, owner, isYou = false }) => {
  const { tokens, c } = ui;
  const look = (/** @type {string} */ color) => div().relative().px(tokens.space.s2).text_size(tokens.type.xs).text_color(color);
  if (isYou) return look(c.textMuted).child("you");
  if (!owner) return null;
  const id = `owner-${key}`;
  const isHover = isHovered({ ui, id });
  return trackHover(div().id(id).relative().flex_none().rounded(tokens.radius.sm).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.hover, radius: tokens.radius.sm }))
    .child(look(isHover ? c.text : c.textMuted).child(owner.label))
    .tooltip(`Show ${owner.label}`)
    .on_click(() => handleOpen({ id: owner.id })), { ui, id, onHover: (isOn) => handleOwnerHover({ id: owner.id, isOn }) });
};

// A plan row (desk.css .steps li): the 14px glyph, then the title and its owner and date.
/** @param {{ ui: Ui, key: string, state: string, title: string, owner?: Owner, isYou?: boolean, who?: string | null }} params */
const stepRow = ({ ui, key, state, title, owner = null, isYou = false, who = null }) => {
  const { tokens, c } = ui;
  const chip = ownerChip({ ui, key, owner, isYou });
  return h_flex().w_full().items_start().gap(tokens.space.s4).py(tokens.space.s2)
    .child(div().flex_none().mt(2).child(glyph({ id: `step-${key}`, state, tokens, motion: ui.motion, isLabelled: true, isAgent: false })))
    .child(v_flex().flex_1().min_w(0)
      .child(div().w_full().text_size(tokens.type.base).line_height(LINE.step).text_color(state === "done" ? c.textMuted : c.text).child(title))
      .when(Boolean(chip) || Boolean(who), (el) => el.child(h_flex().items_center().gap(tokens.space.s3).mt(2).text_size(tokens.type.xs).text_color(c.textSubtle)
        .when(Boolean(chip), (row) => row.child(chip))
        .when(Boolean(who), (row) => row.child(div().child(who ?? ""))))));
};

// One Needs you, Blockers or Decided entry (desk.css .decision): a hairline above each. The comp's
// :first-of-type exception never matches inside .ov (earlier divs come first), so the first has one too.
/** @param {{ ui: Ui, id: string, q: string, detail?: string | null, actions?: any[] }} params */
const decision = ({ ui, id, q, detail = null, actions = [] }) => {
  const { tokens, c } = ui;
  return v_flex().id(id).w_full().py(tokens.space.s4).border_t(1).border_color(c.hairline)
    .child(div().w_full().text_size(tokens.type.base).line_height(LINE.step).text_color(c.text).child(q))
    .when(Boolean(detail), (el) => el.child(div().mt(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle).child(detail ?? "")))
    .when(actions.length > 0, (el) => el.child(h_flex().flex_wrap().gap(tokens.space.s3).mt(tokens.space.s4).children(actions)));
};

/** @param {{ ui: Ui, text: string }} params */
const quietLine = ({ ui, text }) => div().w_full().text_size(ui.tokens.type.sm).text_color(ui.c.textSubtle).child(text);

// Allow once or Deny a member's permission, then the comp's toast (desk.js answer()).
/** @param {{ item: NeedsItem, choice: "once" | "deny", docName: string | null, cx: any }} params */
const handleAnswer = ({ item, choice, docName, cx }) => {
  const from = item.from;
  if (!from) return;
  cx.spawn(async (/** @type {any} */ acx) => {
    const outcome = await answerMember({ terminal: from.id, choice, docName, decision: item.decision, cx: acx });
    switch (outcome.status) {
      case "sent":
        showToast({ text: `Sent ${outcome.key} to ${from.label} (hc keys, same terminal).` });
        return;
      case "failed":
        showToast({ text: `Could not answer ${from.label}: ${outcome.reason}` });
        return;
      default:
        throw new Error(`unknown answer outcome: ${/** @type {any} */ (outcome).status}`);
    }
  });
};

/** @param {{ ui: Ui, items: NeedsItem[], docName: string | null }} params */
const needsList = ({ ui, items, docName }) => items.map((item, i) => {
  const from = item.from;
  const actions = [
    ...(item.canAnswer && from ? [
      button({ id: `ny-${item.key}-once`, ui, label: "Allow once", variant: "primary", onClick: (cx) => handleAnswer({ item, choice: "once", docName, cx }) }),
      button({ id: `ny-${item.key}-deny`, ui, label: "Deny", variant: "ghost", onClick: (cx) => handleAnswer({ item, choice: "deny", docName, cx }) }),
    ] : []),
    ...(from ? [button({ id: `ny-${item.key}-open`, ui, label: `Open ${from.label}`, variant: item.canAnswer ? "ghost" : "default", onClick: () => handleOpen({ id: from.id }) })] : []),
  ];
  return decision({ ui, id: `ny-${item.key}`, q: item.q, detail: item.detail, actions });
});

// Recent activity, folded (desk.css details.activity): the chevron crossfades as it opens (A3).
/** @param {{ ui: Ui, view: any, items: import("../model/overview.js").ActivityItem[] }} params */
const activity = ({ ui, view, items }) => {
  const { tokens, c } = ui;
  const ov = /** @type {OverviewView} */ (view.ov);
  const id = "ov-activity";
  const isOpen = ov.isActivityOpen;
  const isHover = isHovered({ ui, id });
  const summary = trackHover(h_flex().id(id).mt(tokens.space.s7).items_center().gap(tokens.space.s3).cursor_pointer()
    .child(chevron({ id: `${id}-chev`, ui, isOpen, color: isHover ? c.text : c.textMuted }))
    .child(div().text_size(tokens.type.sm).font_weight(600).text_color(isHover ? c.text : c.textMuted).child("Recent activity"))
    .child(div().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(String(items.length)))
    .on_click((_e, cx) => {
      ov.isActivityOpen = !ov.isActivityOpen;
      cx.notify();
    }), { ui, id });
  return v_flex().w_full().child(summary)
    .when(isOpen, (el) => el.child(v_flex().w_full().mt(tokens.space.s4).children(items.map((x) => h_flex().w_full().justify_between().items_start()
      .gap(tokens.space.s4).py(ACTIVITY_ROW_PAD)
      .child(div().flex_1().min_w(0).text_size(tokens.type.sm).text_color(c.textMuted).child(x.text))
      .child(div().flex_none().font_family(ui.mono).text_size(tokens.type.xs).text_color(c.textSubtle).child(x.ago))))));
};

// The title, objective and the line under them (desk.css .ov h2, .objective, .updated).
/** @param {{ ui: Ui, title: string, objective: string, note: string }} params */
const header = ({ ui, title, objective, note }) => {
  const { tokens, c } = ui;
  return [
    div().w_full().mb(tokens.space.s3).text_size(tokens.type.lg).font_weight(600).line_height(LINE.title).text_color(c.text).child(title),
    ...(objective ? [div().w_full().mb(tokens.space.s3).text_size(tokens.type.base).line_height(LINE.text).text_color(c.textMuted).child(objective)] : []),
    updatedLine({ ui, text: note }),
  ];
};

// The comp's "Want a plan here?" (.empty with 24px above): no inline code look (06 change 45).
/** @param {{ ui: Ui, text: string }} params */
const planHint = ({ ui, text }) => {
  const { tokens, c } = ui;
  return v_flex().w_full().mt(PLAN_EMPTY_TOP).gap(tokens.space.s3)
    .child(div().text_size(tokens.type.base).font_weight(500).text_color(c.text).child(PLAN_TITLE))
    .child(div().w_full().text_size(tokens.type.sm).line_height(LINE.empty).text_color(c.textSubtle).child(text));
};

/** @param {{ ui: Ui, pips: string[] }} params */
const pipRow = ({ ui, pips }) => {
  const { tokens, c } = ui;
  const PIP_COLOR = { done: c.done, working: c.working, needs: c.needs, blocked: c.blocked };
  return h_flex().w_full().gap(PIP_GAP).mt(tokens.space.s5).mb(tokens.space.s2)
    .children(pips.map((state) => div().flex_1().h(PIP_H).rounded(PIP_H / 2).bg(PIP_COLOR[/** @type {keyof typeof PIP_COLOR} */ (state)] ?? c.selected)));
};

/** @param {{ view: any, ui: Ui, root: DeskMember | null }} params */
const overviewBody = ({ view, ui, root }) => {
  if (!root) return [emptyState({ ui, title: "Nothing selected", text: EMPTY_TEXT.overview })];
  const task = readTask({ root });
  if (task.status === "loading") return header({ ui, title: root.name, objective: "", note: READING_DOC });
  const world = readWorld();
  const ov = /** @type {OverviewView} */ (view.ov);
  const isOwnRead = ov.root === root.id;
  const model = getOverview({
    doc: task.status === "ready" ? task.doc : null,
    root,
    members: world.members,
    now: world.now,
    reports: isOwnRead ? ov.reports : [],
    firstPrompt: isDemo() ? getDemoPrompt(root.id) : isOwnRead ? ov.prompt : null,
  });
  const docName = task.status === "ready" ? task.name : null;
  switch (model.kind) {
    case "none":
      return [emptyState({ ui, title: "Nothing selected", text: EMPTY_TEXT.overview })];
    case "plain":
      return [
        ...header({ ui, title: model.title, objective: model.objective, note: model.note }),
        heading({ ui, text: "Now" }),
        stepRow({ ui, key: "now", state: model.now.state, title: model.now.text, who: model.now.who }),
        ...(model.needs.length ? [heading({ ui, text: "Needs you", n: model.needs.length }), ...needsList({ ui, items: model.needs, docName })] : []),
        planHint({ ui, text: model.planText }),
      ];
    case "task":
      return [
        ...header({ ui, title: model.title, objective: model.objective, note: model.updated }),
        pipRow({ ui, pips: model.pips }),
        updatedLine({ ui, text: model.doneLine }),
        heading({ ui, text: "Plan", n: model.steps.length }),
        ...model.steps.map((s, i) => stepRow({ ui, key: `s${i}`, state: s.state, title: s.title, owner: s.owner, isYou: s.isYou, who: s.at || null })),
        heading({ ui, text: "Needs you", n: model.needs.length }),
        ...(model.needs.length ? needsList({ ui, items: model.needs, docName }) : [quietLine({ ui, text: NOTHING_WAITS })]),
        heading({ ui, text: "Blockers", n: model.blockers.length }),
        ...(model.blockers.length
          ? model.blockers.map((b) => decision({ ui, id: `bl-${b.key}`, q: b.what, detail: b.detail,
            actions: b.from ? [button({ id: `bl-${b.key}-open`, ui, label: `Open ${b.from.label}`, onClick: () => handleOpen({ id: b.from?.id ?? "" }) })] : [] }))
          : [quietLine({ ui, text: NO_BLOCKERS })]),
        heading({ ui, text: "Next" }),
        div().w_full().text_size(ui.tokens.type.base).line_height(LINE.text).text_color(ui.c.text).child(model.next),
        ...(model.decided.length
          ? [heading({ ui, text: "Decided", n: model.decided.length }), ...model.decided.map((d) => decision({ ui, id: `dd-${d.key}`, q: d.q, detail: d.detail }))]
          : []),
        activity({ ui, view, items: model.activity }),
      ];
    default:
      throw new Error(`unknown overview kind: ${/** @type {any} */ (model).kind}`);
  }
};

// ---------- Changes pieces (desk.css .ch-sum, .cg, .file) ----------

// Hovering a group outlines its author's tile on the desk (omnia.desk.hl), as an owner does.
/** @param {{ ui: Ui, id: string, author: string, children: any[] }} params */
const changeGroup = ({ ui, id, author, children }) => trackHover(v_flex().id(id).w_full().mb(ui.tokens.space.s6).children(children),
  { ui, id, onHover: (isOn) => handleOwnerHover({ id: author, isOn }) });

// The group head: the author's glyph and name (a link to its terminal), pending comments, the status.
/** @param {{ ui: Ui, group: import("../model/changes.js").GroupView, member: DeskMember }} params */
const groupHead = ({ ui, group, member }) => {
  const { tokens, c } = ui;
  const whoId = `cg-who-${group.agent}`;
  const isHover = isHovered({ ui, id: whoId });
  const isReady = group.status === "ready";
  return h_flex().w_full().min_h(tokens.size.rowH).items_center().gap(tokens.space.s3).mb(tokens.space.s2)
    .child(glyph({ id: `cg-glyph-${group.agent}`, state: member.state, tokens, motion: ui.motion, isLabelled: true }))
    .child(trackHover(div().id(whoId).min_w(0).truncate().cursor_pointer().text_size(tokens.type.base).font_weight(600).text_color(c.text)
      .when(isHover, (el) => el.underline())
      .child(member.label)
      .tooltip(`Show ${member.label}`)
      .on_click(() => handleOpen({ id: member.id })), { ui, id: whoId }))
    .when(group.pending > 0, (el) => el.child(div().flex_none().whitespace_nowrap().text_size(tokens.type.xs).font_weight(500).text_color(c.action)
      .child(`${group.pending} pending`)))
    .child(div().flex_1().min_w(tokens.space.s3))
    .child(h_flex().flex_none().items_center().gap(tokens.space.s2).whitespace_nowrap().text_size(tokens.type.xs)
      .text_color(isReady ? c.action : c.textSubtle).font_weight(isReady ? 500 : 400)
      .child(div().child(group.statusText))
      .when(Boolean(group.commit), (el) => el.child(div().font_family(ui.mono).child(group.commit ?? ""))));
};

// One file (desk.css .file): mono, the folder in fg-subtle, +add −del on the right; the tab's diff
// is the current one (surface-active). A click opens its diff on the stage.
/** @param {{ ui: Ui, file: import("../model/changes.js").FileRow, group: import("../model/changes.js").GroupView, width: number | null }} params */
const fileRow = ({ ui, file, group, width }) => {
  const { tokens, c } = ui;
  // The room the path has: the body less its padding, the indent, the row's gap and the counts.
  const nums = `+${file.add}−${file.del}`.length * tokens.type.xs * MONO_ADVANCE + NUMS_GAP
    + (file.pending ? String(file.pending).length * tokens.type.xs * MONO_ADVANCE + PENDING_EXTRA : 0);
  const room = width === null ? null : width - 2 * tokens.space.s6 - FILE_INDENT - tokens.space.s3 - tokens.space.s4 - nums;
  const shown = fitPath({ path: file.path, maxChars: room === null ? null : Math.floor(room / (tokens.type.sm * MONO_ADVANCE)) - PATH_SLACK });
  const id = `cg-file-${group.agent}-${file.path}`;
  const isHover = isHovered({ ui, id });
  const radius = tokens.radius.sm;
  const notes = file.pending === 1 ? "1 comment" : `${file.pending} comments`;
  return trackHover(div().id(id).relative().w_full().min_h(tokens.size.rowH).rounded(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-cur`, ui, isOn: file.isCurrent, color: c.selected, radius }))
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover && !file.isCurrent, color: c.hover, radius }))
    .child(h_flex().relative().w_full().min_h(tokens.size.rowH).items_center().gap(tokens.space.s4).pl(FILE_INDENT).pr(tokens.space.s3)
      .font_family(ui.mono).text_size(tokens.type.sm)
      .child(h_flex().flex_1().min_w(0).overflow_hidden().whitespace_nowrap()
        .when(Boolean(shown.dir), (el) => el.child(div().flex_shrink(1).min_w(0).truncate().text_color(file.isCurrent ? c.onActive : c.textSubtle).child(shown.dir)))
        .child(div().flex_none().text_color(c.textCode).child(shown.name)))
      .child(h_flex().flex_none().items_center().text_size(tokens.type.xs)
        .when(file.pending > 0, (el) => el.child(h_flex().items_center().gap(2).mr(tokens.space.s3).text_color(c.action)
          .child(icon({ name: "note", size: tokens.size.iconSm, color: c.action }))
          .child(div().child(String(file.pending)))
          .tooltip(`${notes} not sent`)))
        .child(div().text_color(c.add).child(`+${file.add}`))
        .child(div().w(4))
        .child(div().text_color(c.del).child(`−${file.del}`))))
    .tooltip(file.path)
    .on_click(() => openFileDiff({ path: file.path, author: group.agent, worktree: group.worktree })), { ui, id });
};

// Changes for the shown team (desk.js changesHTML): the summary, then a group per agent.
/** @param {{ view: any, ui: Ui, root: DeskMember | null }} params */
const changesBody = ({ view, ui, root }) => {
  const { tokens, c } = ui;
  if (!root) return [emptyState({ ui, ...NO_TEAM })];
  const world = readWorld();
  const read = readChangeGroups({ world, root });
  switch (read.status) {
    case "none":
      return [emptyState({ ui, ...NO_TEAM })];
    case "loading":
      return [quietLine({ ui, text: READING })];
    case "ready":
      break;
    default:
      throw new Error(`unknown changes status: ${/** @type {any} */ (read).status}`);
  }
  if (!read.groups.length) return [emptyState({ ui, ...getNoChanges({ name: root.name }) })];
  const { tabs, active } = readTabs({ world });
  const current = getDiffPath(tabs.find((t) => t.id === active));
  // Slice 5.5: review comments not sent yet, as "n pending" on the author and a count per file.
  const groups = getGroupViews({ groups: read.groups, current, pending: readReviewStore() });
  return [
    div().w_full().mb(tokens.space.s6).text_size(tokens.type.sm).line_height(LINE.text).text_color(c.textMuted).child(getChangesSummary({ groups: read.groups })),
    ...groups.flatMap((group) => {
      const member = getMember({ world, id: group.agent });
      if (!member) return [];
      return [changeGroup({ ui, id: `cg-${group.agent}`, author: group.agent, children: [
        groupHead({ ui, group, member }),
        ...group.files.map((file) => fileRow({ ui, file, group, width: view.rightW ?? null })),
        ...(group.canAskPr ? [h_flex().w_full().gap(tokens.space.s3).pt(tokens.space.s3).pl(FILE_INDENT)
          .child(button({ id: `cg-pr-${group.agent}`, ui, label: "Ask for a PR", variant: "primary", onClick: (cx) => sendToAgent({ member, text: PR_COMMAND, cx }) }))
          .child(button({ id: `cg-open-${group.agent}`, ui, label: "Open agent", variant: "ghost", onClick: () => handleOpen({ id: member.id }) }))] : []),
      ] })];
    }),
  ];
};

/** @param {{ view: any, ui: Ui, kind: string, root: DeskMember | null }} params */
const body = ({ view, ui, kind, root }) => {
  switch (kind) {
    case "overview":
      return overviewBody({ view, ui, root });
    case "changes":
      return changesBody({ view, ui, root });
    case "factory":
      return [emptyState({ ui, title: FACTORY_TITLE, text: FACTORY_TEXT })];
    default:
      throw new Error(`unknown right island: ${kind}`);
  }
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const right = readStore("right");
  followOpen({ view, cx: view.asyncCx, motion: ui.motion });
  const kind = /** @type {keyof typeof RIGHT_TITLES} */ (isRightOpen(right) ? right : "overview");
  const world = readWorld();
  const root = readShownRoot({ world });
  if (!view.ov) view.ov = { root: null, reports: [], prompt: null, isActivityOpen: false, isReading: false };
  if (kind === "overview") followRoot({ view, root });
  const isIn = checking() || !(BODY_KEY in view.stages) || isEntered({ stages: view.stages, key: BODY_KEY });
  return v_flex().id("right").size_full().bg(c.island)
    // The island's width in layout units (window points / zoom, spike 0.3), for Changes' paths.
    .on_size_change(({ width }, cx) => {
      const w = Math.round(width / (Number(settings()?.zoom ?? 1) || 1));
      if (w === view.rightW) return;
      view.rightW = w;
      cx.notify();
    })
    .child(islandHead({ id: "right-head", ui, children: [
      div().flex_none().text_size(tokens.type.base).font_weight(600).text_color(c.text).whitespace_nowrap().child(RIGHT_TITLES[kind]),
      div().min_w(0).truncate().text_size(tokens.type.xs).text_color(c.textSubtle).child(root?.name ?? ""),
      div().flex_1().min_w(tokens.space.s3),
      iconButton({ id: "right-close", ui, iconName: "x", size: "sm", tooltip: "Close", onClick: () => toggleRight({ pick: kind }) }),
    ] }))
    .child(fadeIn(v_flex().id(BODY_KEY).flex_1().min_h(0).overflow_y_scroll().px(tokens.space.s6).pt(tokens.space.s6).pb(tokens.space.s7)
      .children(body({ view, ui, kind, root })), { isIn, motion: ui.motion, ms: ui.motion.base }));
};
