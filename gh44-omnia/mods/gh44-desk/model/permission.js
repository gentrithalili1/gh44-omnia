// Pure, so tests/ can load it.
// A permission Claude Code waits on (03 §4.7, desk.js answer(), session.js pendingAsk): what it
// asks (tool and command), why, and the menu it shows, so Allow once and Deny send the key of the
// option on the screen. Tiles (3.5), Overview's Needs you (5.2), Peek (2.11) and clean mode (4.2)
// read the same ask. Sources, best first: hc's status (report.kind permission, msg "approve Bash:
// touch x"), the screen (`hc read`: the dialog under the last rule), the transcript's last tool call
// without a result. The demo world's ask is the comp's session entry, and its answers play out as
// session.js answer() does.
import { REASONS } from "./states.js";

/** @typedef {"once" | "session" | "deny"} AnswerChoice */
/** @typedef {{ key: string, label: string, choice: AnswerChoice | null }} AskOption */
/**
 * @typedef {{ tool: string, command: string, options: AskOption[], why: string | null, question: string | null }} PendingAsk
 */

// Claude Code's permission menu when the screen is not at hand (03 §2.3; desk.js answer()).
export const DEFAULT_KEYS = { once: "1", session: "2", deny: "3" };
export const DEFAULT_OPTIONS = /** @type {AskOption[]} */ ([
  { key: DEFAULT_KEYS.once, label: "Yes", choice: "once" },
  { key: DEFAULT_KEYS.session, label: "Yes, for this session", choice: "session" },
  { key: DEFAULT_KEYS.deny, label: "No", choice: "deny" },
]);
const ANSWER_CHOICES = /** @type {AnswerChoice[]} */ (["once", "session", "deny"]);

// hc's report msg for a permission: "approve Bash: touch x", "approve Update: /a/note.txt".
const APPROVE_MSG = /^approve\s+([^:]+?):\s*([\s\S]*)$/;
// Screen pieces of the dialog (spikes/data/evidence, tests/fixtures/desk-permission).
const RULE = /^\s*─{4,}\s*$/;
const DASHED = /^\s*╌{4,}\s*$/;
const OPTION = /^\s*(?:❯\s*)?(\d)\.\s+(.+?)\s*$/;
// The row the menu's cursor is on.
const CURSOR = /^\s*❯/;
const QUESTION = /^\s*(Do you want .+\?)\s*$/;
const HC_NOTE = /^\[hc\]/;
// A title row carries a right-aligned hint ("Fetch · from the web-fetch agent      ctrl+x r …").
const COLUMN_GAP = /\s{2,}/;
const SENTENCE = /\S\s+\S/;
const YES = /^yes\b/i;
const NO = /^no\b/i;
// What a tool call's input names, in this order (Bash, Edit/Write/Read, WebFetch, Grep/Glob).
const INPUT_FIELDS = ["command", "file_path", "url", "pattern", "path"];

/** @param {unknown} value */
const text = (value) => (typeof value === "string" ? value.trim() : "");

// The member or hc status waits on a permission: hc's record (blocked, kind permission) or a Desk
// member (needs, reason Permission).
/** @param {{ state?: string | null, kind?: string | null, reason?: string | null } | null | undefined} status */
export const isPermissionWait = (status) => Boolean(status)
  && ((status?.state === "blocked" && status?.kind === "permission") || (status?.state === "needs" && status?.reason === REASONS.permission));

// "approve Bash: touch x" → { tool: "Bash", command: "touch x" }.
/** @param {string | null | undefined} msg @returns {{ tool: string, command: string } | null} */
export const parseApproveMsg = (msg) => {
  const m = APPROVE_MSG.exec(text(msg));
  return m ? { tool: m[1].trim(), command: m[2].trim() } : null;
};

// Which answer an option gives: the first Yes allows once, a later Yes for the session or a mode,
// No denies. Anything else (a typed answer) is no permission answer.
/** @param {{ label: string, yesBefore: boolean }} params @returns {AnswerChoice | null} */
const choiceOf = ({ label, yesBefore }) => {
  if (NO.test(label)) return "deny";
  if (YES.test(label)) return yesBefore ? "session" : "once";
  return null;
};

/**
 * The permission dialog on a terminal's screen, or null: the last run of numbered options under
 * the last rule, with a Yes and a No among them (a question menu has neither).
 * @param {string | null | undefined} screen
 * cursor: the option row ❯ points at (0 when none does), for a key that moves to another row.
 * @returns {{ tool: string | null, title: string | null, detail: string | null, body: string | null, warning: string | null, question: string | null, options: AskOption[], cursor: number } | null}
 */
export const getScreenAsk = (screen) => {
  const lines = String(screen ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => !HC_NOTE.test(l));
  let last = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (OPTION.test(lines[i])) {
      last = i;
      break;
    }
  }
  if (last < 0) return null;
  let first = last;
  while (first > 0 && OPTION.test(lines[first - 1])) first -= 1;
  /** @type {AskOption[]} */
  const options = [];
  let yesBefore = false;
  const cursor = Math.max(0, lines.slice(first, last + 1).findIndex((l) => CURSOR.test(l)));
  for (const line of lines.slice(first, last + 1)) {
    const [, key, label] = /** @type {RegExpExecArray} */ (OPTION.exec(line));
    const choice = choiceOf({ label, yesBefore });
    if (choice === "once") yesBefore = true;
    options.push({ key, label, choice });
  }
  if (!options.some((o) => o.choice === "deny") || !options.some((o) => o.choice === "once")) return null;
  let top = -1;
  for (let i = first - 1; i >= 0; i -= 1) {
    if (RULE.test(lines[i])) {
      top = i;
      break;
    }
  }
  const dialog = lines.slice(top + 1, first);
  const dashed = dialog.map((l, i) => (DASHED.test(l) ? i : -1)).filter((i) => i >= 0);
  const head = (dashed.length > 0 ? dialog.slice(0, dashed[0]) : dialog).map((l) => l.trim()).filter(Boolean);
  const body = dashed.length > 1 ? dialog.slice(dashed[0] + 1, dashed[dashed.length - 1]).map((l) => l.trim()).filter(Boolean).join("\n") : null;
  const tail = (dashed.length > 0 ? dialog.slice(dashed[dashed.length - 1] + 1) : []).map((l) => l.trim()).filter(Boolean);
  const questionLine = dialog.map((l) => QUESTION.exec(l)).find(Boolean);
  const title = head[0] ? head[0].split(COLUMN_GAP)[0] : null;
  const warning = tail.filter((l) => !QUESTION.test(l)).join(" ") || null;
  return {
    tool: title ? title.split(/[\s·]+/)[0] : null,
    title,
    detail: head.slice(1).join(" ") || null,
    body: body || null,
    warning,
    question: questionLine ? questionLine[1] : null,
    options,
    cursor,
  };
};

/** @param {unknown} tail @returns {any[]} */
const entriesOf = (tail) => {
  if (Array.isArray(tail)) return tail;
  return String(tail ?? "").split("\n").filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      // A line cut in half at the read's start: not an entry.
      return [];
    }
  });
};

/** @param {any} entry @returns {any[]} */
const blocksOf = (entry) => (Array.isArray(entry?.message?.content) ? entry.message.content : []);

// The transcript's last tool call that has no result yet (the one Claude Code asks about), as
// { tool, command, why }, or null. tail: JSONL text or parsed entries.
/** @param {unknown} tail @returns {{ tool: string, command: string, why: string | null } | null} */
export const getTranscriptAsk = (tail) => {
  const entries = entriesOf(tail);
  const answered = new Set(entries.flatMap((e) => blocksOf(e).filter((b) => b?.type === "tool_result").map((b) => b.tool_use_id)));
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const calls = blocksOf(entries[i]).filter((b) => b?.type === "tool_use" && !answered.has(b.id));
    const call = calls[calls.length - 1];
    if (!call) continue;
    const input = call.input ?? {};
    const field = INPUT_FIELDS.find((f) => text(input[f]));
    return { tool: text(call.name) || "Tool", command: field ? text(input[field]) : "", why: text(input.description) || null };
  }
  return null;
};

/**
 * The permission a member waits on, or null. status: hc's report or the Desk member (a status that
 * waits on no permission gives null whatever the screen shows); screen: its `hc read` text;
 * transcriptTail: the end of its transcript. Without a status, only a dialog on the screen counts.
 * @param {{ status?: { state?: string | null, kind?: string | null, reason?: string | null, msg?: string | null } | null, screen?: string | null, transcriptTail?: unknown }} params
 * @returns {PendingAsk | null}
 */
export const getPendingAsk = ({ status = null, screen = null, transcriptTail = null }) => {
  if (status && !isPermissionWait(status)) return null;
  const onScreen = screen ? getScreenAsk(screen) : null;
  if (!status && !onScreen) return null;
  const fromMsg = parseApproveMsg(status?.msg);
  const fromTranscript = transcriptTail ? getTranscriptAsk(transcriptTail) : null;
  return {
    tool: fromMsg?.tool || onScreen?.tool || fromTranscript?.tool || "Tool",
    command: fromMsg?.command || fromTranscript?.command || onScreen?.body || onScreen?.detail || "",
    options: onScreen?.options ?? DEFAULT_OPTIONS,
    // The dialog's warning, else the call's own description, else the dialog's line when it is a
    // sentence ("Claude wants to fetch content from example.com", not an Edit's bare file name).
    why: onScreen?.warning || fromTranscript?.why || (onScreen?.detail && SENTENCE.test(onScreen.detail) ? onScreen.detail : null),
    question: onScreen?.question ?? null,
  };
};

// The key that gives `choice` on this ask's menu; null when the menu has no such option (a menu
// without "for the session"). Without an ask, Claude Code's usual keys.
/** @param {{ ask: PendingAsk | null, choice: AnswerChoice }} params @returns {string | null} */
export const getAnswerKey = ({ ask, choice }) => {
  if (!ANSWER_CHOICES.includes(choice)) throw new Error(`unknown permission answer: ${choice}`);
  if (!ask) return DEFAULT_KEYS[choice];
  return ask.options.find((o) => o.choice === choice)?.key ?? null;
};

// ---------- Demo world (comp session.js pendingAsk, answer) ----------

/** @typedef {{ k: string, text?: string, tool?: string, cmd?: string, why?: string, name?: string, arg?: string, out?: string[] }} DemoEntry */
/** @typedef {Record<string, { choice: AnswerChoice, at: number }>} DemoAnswers */

// The comp's ask entry of a demo session, as an ask.
/** @param {DemoEntry[] | null | undefined} entries @returns {PendingAsk | null} */
export const getDemoAsk = (entries) => {
  const e = (entries ?? []).find((x) => x.k === "ask");
  return e ? { tool: e.tool ?? "Tool", command: e.cmd ?? "", options: DEFAULT_OPTIONS, why: e.why ?? null, question: null } : null;
};

// What the demo agent does after an answer (session.js answer(), verbatim).
const DEMO_AFTER = {
  allow: { note: "Wiring parser into a mod pane", out: "parsed 38.2 MB in 0.11s: 412 prompts, 1,906 replies", say: "Fast enough: 0.11s for the full file, about 4ms per new turn. Next I wire it into a mod pane.", status: "Working… (2s · esc to interrupt)" },
  deny: { note: "Waiting for direction", say: "Understood, I won't run it. Tell me what to do instead." },
};

// A demo session after its answer: the ask turns into the tool run (allowed) or a reply (denied).
/** @param {{ entries: DemoEntry[] | null | undefined, answer?: { choice: AnswerChoice } | null }} params @returns {DemoEntry[]} */
export const getDemoSession = ({ entries, answer = null }) => {
  const list = entries ?? [];
  const i = list.findIndex((e) => e.k === "ask");
  if (!answer || i < 0) return list;
  const ask = list[i];
  const after = answer.choice === "deny"
    ? [{ k: "say", text: DEMO_AFTER.deny.say }]
    : [
      { k: "tool", name: ask.tool, arg: String(ask.cmd ?? "").replace(/\\\n\s*/g, ""), out: [DEMO_AFTER.allow.out] },
      { k: "say", text: DEMO_AFTER.allow.say },
      { k: "status", text: DEMO_AFTER.allow.status },
    ];
  return [...list.slice(0, i), ...after, ...list.slice(i + 1)];
};

// The demo world's terminals after the answers given in demo mode: an allowed agent works again, a
// denied one waits for direction (session.js answer()), from the moment of the answer.
/**
 * @template {{ terminals: any[] }} I
 * @param {{ input: I, answers: DemoAnswers | null | undefined }} params @returns {I}
 */
export const withDemoAnswers = ({ input, answers }) => {
  const given = answers && typeof answers === "object" ? answers : {};
  if (Object.keys(given).length === 0) return input;
  return {
    ...input,
    terminals: input.terminals.map((t) => {
      const answer = given[t.address];
      if (!answer || !isPermissionWait(t.report)) return t;
      const isDeny = answer.choice === "deny";
      const state = isDeny ? "idle" : "working";
      return { ...t, status: state, status_ms: answer.at, report: { ...t.report, state, kind: null, msg: isDeny ? DEMO_AFTER.deny.note : DEMO_AFTER.allow.note } };
    }),
  };
};

// ---------- Clean mode's ask (slice 4.2; comps/shared/clean.js askBlock, desk.js sendInput) ----------

/**
 * @typedef {{ key: string, label: string, description: string | null }} QuestionOption
 * @typedef {{ label: string, isDone: boolean }} QuestionTab
 * @typedef {{ kind: "permission", ask: PendingAsk, cursor: number }
 *   | { kind: "question", title: string | null, question: string, options: QuestionOption[], hasOther: boolean, otherKey: string | null,
 *       isMulti: boolean, checked: string[], cursor: number, rowCount: number, tabs: QuestionTab[] | null }
 *   | { kind: "terminal", reason: "auth" | "menu", question: string | null }} CleanAsk
 * @typedef {{ kind: "permission", choice: AnswerChoice, key: string } | { kind: "question", key: string, label: string }} DigitAnswer
 * @typedef {{ kind: "denyWithReason", text: string } | { kind: "other", text: string } | { kind: "picks", keys: string[], text: string | null }} TypedAnswer
 * @typedef {{ kind: "keys", keys: string[] } | { kind: "text", text: string }} AnswerStep
 */

// hc's report msg for a question: "answer: Which color do you prefer? (Red · Blue)" (spike 0.2).
const ANSWER_MSG = /^answer:\s*([\s\S]*?)(?:\s*\(([^()]*)\))?\s*$/;
const MSG_OPTION_GAP = /\s+·\s+/;
// A question menu's option: "❯ 1. Red", "  2. Blue" (c10-screen-question.txt).
const MENU_OPTION = /^(\s*(?:❯\s*)?)(\d)\.\s+(.+?)\s*$/;
// Options that open Claude Code's own text field, not an answer a key gives.
const FREE_TEXT = /^(type something|chat about this)/i;
// A multi-select option's checkbox ("[ ] Red", "[✔] Red") and a ticked one. Round 8: Clean answers
// these too (checked against Claude Code 2.1: a digit toggles its row, the cursor stays).
const CHECKBOX = /^(\[[ x✔✓]?\]|[☐☒☑◻◼✔✓])\s+/;
const TICKED = /[x✔✓☒☑◼]/;
const ASK_PREFIX = /^Ask\s*·\s*/;
// A multi-question header: "Ask  Scope ✔   Branch   Submit" (2.1) or "←  ☐ Color  ✔ Submit  →".
const TABS = /(←|→|\bSubmit\b)/;
const TAB_GAP = /\s{2,}/;
const TAB_MARK = /^[☐☒☑✔✓]\s*|\s*[☐☒☑✔✓]$/g;
const TAB_DONE = /[☒☑✔✓]/;
// A multi-select menu's last row, under "Type something else": Submit, or Next among several questions.
const SUBMIT_ROW = /^\s*(❯\s*)?(Submit|Next)\s*$/;
// Claude Code's key hint under a menu ("↑/↓ to navigate · enter to select · esc to cancel").
const MENU_HINT = /^\s*(↑|enter to|esc to)/;

// The member or hc status waits on an AskUserQuestion menu: hc's record (blocked, kind question)
// or a Desk member (needs, reason Question). A child's "blocked" report to its lead is no menu.
/** @param {{ state?: string | null, kind?: string | null, reason?: string | null } | null | undefined} status */
export const isQuestionWait = (status) => Boolean(status)
  && ((status?.state === "blocked" && status?.kind === "question") || (status?.state === "needs" && status?.reason === REASONS.question));

// The member or hc status waits on something only the terminal can answer: a sign-in, or a wait
// hc names no kind for.
/** @param {{ state?: string | null, kind?: string | null, reason?: string | null } | null | undefined} status @returns {"auth" | "menu" | null} */
const getTerminalWait = (status) => {
  if (!status) return null;
  if ((status.state === "blocked" && status.kind === "auth") || (status.state === "needs" && status.reason === REASONS.auth)) return "auth";
  // hc's record has no reason; a Desk member's blocked is red (an error, a child's question), not a wait.
  if ((status.state === "blocked" && status.reason === undefined && !status.kind) || (status.state === "needs" && !status.reason)) return "menu";
  return null;
};

// "answer: Which color do you prefer? (Red · Blue)" → { question, labels: ["Red", "Blue"] }.
/** @param {string | null | undefined} msg @returns {{ question: string, labels: string[] } | null} */
export const parseAnswerMsg = (msg) => {
  const m = ANSWER_MSG.exec(text(msg));
  if (!m || !m[1].trim()) return null;
  return { question: m[1].trim(), labels: (m[2] ?? "").split(MSG_OPTION_GAP).map((l) => l.trim()).filter(Boolean) };
};

// An agent's words as Desk shows them (sidebar second line, tooltip, tile note, peek, Overview):
// hc's raw request msg reads as the comp's note. "answer: Merge two sections? (Yes · No)" → "Merge
// two sections?"; "approve Bash: python3 readview.py" → "Bash · python3 readview.py"; else as is.
/** @param {string | null | undefined} msg @returns {string | null} */
export const getNoteText = (msg) => {
  const raw = text(msg);
  if (!raw) return null;
  const answer = parseAnswerMsg(raw);
  if (answer) return answer.question;
  const approve = parseApproveMsg(raw);
  if (approve) return approve.command ? `${approve.tool} · ${approve.command}` : approve.tool;
  return raw;
};

// "Ask  Scope ✔   Branch   Submit" → its tabs, Ask and the arrows left out.
/** @param {string} line @returns {QuestionTab[]} */
const parseTabs = (line) => line.trim().split(TAB_GAP)
  .filter((t) => t && t !== "Ask" && t !== "←" && t !== "→")
  .map((t) => ({ label: t.replace(TAB_MARK, "").trim(), isDone: TAB_DONE.test(t) && !/^Submit$/.test(t.replace(TAB_MARK, "").trim()) }));

/**
 * A question menu on a terminal's screen (Claude Code's AskUserQuestion, under the last rule), or
 * null. Options that open a text field are left out, counted in hasOther, their key in otherKey.
 * isMulti: checkboxes (checked: the ticked keys); tabs: several questions (the shown one, or their
 * review with Submit answers); cursor: the row ❯ is on, of rowCount rows (a multi-select's Submit
 * row is the last, rowCount itself).
 * @param {string | null | undefined} screen
 * @returns {{ status: "ok", title: string | null, question: string | null, options: QuestionOption[], hasOther: boolean, otherKey: string | null,
 *   isMulti: boolean, checked: string[], cursor: number, rowCount: number, tabs: QuestionTab[] | null } | null}
 */
export const getScreenQuestion = (screen) => {
  const lines = String(screen ?? "").replace(/\r/g, "").split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => !HC_NOTE.test(l));
  let top = -1;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (RULE.test(lines[i])) {
      top = i;
      break;
    }
  }
  if (top < 0) return null;
  const dialog = lines.slice(top + 1);
  const first = dialog.findIndex((l) => MENU_OPTION.test(l));
  if (first < 0) return null;
  const allHead = dialog.slice(0, first).map((l) => l.trim()).filter(Boolean);
  const tabLine = allHead.find((l) => TABS.test(l)) ?? null;
  const head = allHead.filter((l) => l !== tabLine);
  // Several questions: the shown one's words (or the review's "Scope: Large" lines), no title.
  const question = tabLine ? head.map((l) => l.replace(TAB_GAP, " ")).join(" · ") || null : head.length > 0 ? head[head.length - 1] : null;
  // Claude Code's title row: "Ask · Color" (the header after "Ask · ").
  const title = !tabLine && head.length > 1 ? head[0].replace(ASK_PREFIX, "") : null;
  /** @type {(QuestionOption & { indent: number, isOn: boolean, isCursor: boolean })[]} */
  const all = [];
  let isMulti = false;
  let isSubmitCursor = false;
  for (const line of dialog.slice(first)) {
    if (SUBMIT_ROW.test(line)) {
      isSubmitCursor = /❯/.test(line);
      break;
    }
    const m = MENU_OPTION.exec(line);
    if (m) {
      const box = CHECKBOX.exec(m[3]);
      if (box) isMulti = true;
      all.push({ key: m[2], label: box ? m[3].slice(box[0].length) : m[3], description: null, indent: m[1].length, isOn: Boolean(box && TICKED.test(box[1])), isCursor: /❯/.test(m[1]) });
      continue;
    }
    const last = all[all.length - 1];
    const indent = line.length - line.trimStart().length;
    if (!line.trim()) continue;
    // A description sits deeper than its option's number; the key hint ends the menu.
    if (!last || MENU_HINT.test(line) || indent <= last.indent) break;
    last.description = last.description ? `${last.description} ${line.trim()}` : line.trim();
  }
  const options = all.filter((o) => !FREE_TEXT.test(o.label)).map(({ key, label, description }) => ({ key, label, description }));
  const cursor = isSubmitCursor ? all.length : Math.max(0, all.findIndex((o) => o.isCursor));
  return {
    status: "ok", title, question, options, hasOther: options.length < all.length, otherKey: all.find((o) => FREE_TEXT.test(o.label))?.key ?? null,
    isMulti, checked: all.filter((o) => o.isOn && !FREE_TEXT.test(o.label)).map((o) => o.key), cursor, rowCount: all.length,
    tabs: tabLine ? parseTabs(tabLine) : null,
  };
};

/**
 * What clean mode draws under a member's session while it waits (03 §2.4): a permission (with its
 * menu), a question menu (its options become buttons), a wait only the terminal can answer, or null.
 * status: the Desk member or hc's report; screen: its `hc read` text; transcriptTail: the end of its
 * transcript (the permission's why).
 * @param {{ status?: { state?: string | null, kind?: string | null, reason?: string | null, msg?: string | null } | null, screen?: string | null, transcriptTail?: unknown }} params
 * @returns {CleanAsk | null}
 */
export const getCleanAsk = ({ status = null, screen = null, transcriptTail = null }) => {
  if (!status) return null;
  if (isPermissionWait(status)) {
    const ask = getPendingAsk({ status, screen, transcriptTail });
    return ask ? { kind: "permission", ask, cursor: (screen ? getScreenAsk(screen)?.cursor : null) ?? 0 } : null;
  }
  if (isQuestionWait(status)) {
    const fromMsg = parseAnswerMsg(status.msg);
    const onScreen = screen ? getScreenQuestion(screen) : null;
    const question = onScreen?.question || fromMsg?.question || "";
    if (onScreen && onScreen.options.length > 0) {
      const { status: _status, ...rest } = onScreen;
      return { kind: "question", ...rest, question };
    }
    // No menu on the screen (not read yet, or scrolled): the msg names the options in order.
    if (fromMsg && fromMsg.labels.length > 0) {
      return {
        kind: "question", title: null, question, hasOther: false, otherKey: null, isMulti: false, checked: [], cursor: 0, rowCount: fromMsg.labels.length, tabs: null,
        options: fromMsg.labels.map((label, i) => ({ key: String(i + 1), label, description: null })),
      };
    }
    return { kind: "terminal", reason: "menu", question: question || null };
  }
  const wait = getTerminalWait(status);
  return wait ? { kind: "terminal", reason: wait, question: text(status.msg) || null } : null;
};

// A text typed in the clean input that answers the ask instead of going to the agent: one digit
// that is a key of the menu shown (desk.js sendInput: 1, 2 or 3 while a permission waits). The
// digit names the option on the screen, so a two-option menu's 2 denies.
/** @param {{ text: string, cleanAsk: CleanAsk | null }} params @returns {DigitAnswer | null} */
export const getDigitAnswer = ({ text: typed, cleanAsk }) => {
  const digit = String(typed ?? "").trim();
  if (!/^\d$/.test(digit) || !cleanAsk) return null;
  switch (cleanAsk.kind) {
    case "permission": {
      const option = cleanAsk.ask.options.find((o) => o.key === digit && o.choice !== null);
      return option?.choice ? { kind: "permission", choice: option.choice, key: digit } : null;
    }
    case "question": {
      const option = cleanAsk.options.find((o) => o.key === digit);
      return option ? { kind: "question", key: digit, label: option.label } : null;
    }
    case "terminal":
      return null;
    default:
      throw new Error(`unknown clean ask: ${/** @type {any} */ (cleanAsk).kind}`);
  }
};

/** @param {{ from: number, to: number }} params @returns {string[]} */
const moveKeys = ({ from, to }) => Array.from({ length: Math.abs(to - from) }, () => (to > from ? "down" : "up"));

/**
 * The keys and text that give a typed answer in Claude Code's menu (round 8, the answer dock;
 * checked against Claude Code 2.1 with a scratch agent): a deny with a reason moves to No and
 * presses ⇥, then the reason goes with ↵; your own answer presses the "Type something else" key,
 * then the text; a multi-select toggles what changed (a digit toggles its row, the cursor stays),
 * moves to Submit or Next and presses ↵, your own answer typed on its row on the way. Null when
 * the menu has no such answer.
 * @param {{ cleanAsk: CleanAsk, answer: TypedAnswer }} params
 * @returns {AnswerStep[] | null}
 */
export const getAnswerSteps = ({ cleanAsk, answer }) => {
  switch (answer.kind) {
    case "denyWithReason": {
      if (cleanAsk.kind !== "permission") return null;
      const deny = cleanAsk.ask.options.findIndex((o) => o.choice === "deny");
      if (deny < 0) return null;
      return [{ kind: "keys", keys: [...moveKeys({ from: cleanAsk.cursor, to: deny }), "tab"] }, { kind: "text", text: answer.text }];
    }
    case "other":
      if (cleanAsk.kind !== "question" || !cleanAsk.otherKey) return null;
      return [{ kind: "keys", keys: [cleanAsk.otherKey] }, { kind: "text", text: answer.text }];
    case "picks": {
      if (cleanAsk.kind !== "question" || !cleanAsk.isMulti) return null;
      const toggles = cleanAsk.options.map((o) => o.key).filter((key) => answer.keys.includes(key) !== cleanAsk.checked.includes(key));
      if (!answer.text || !cleanAsk.otherKey) return [{ kind: "keys", keys: [...toggles, ...moveKeys({ from: cleanAsk.cursor, to: cleanAsk.rowCount }), "enter"] }];
      const other = Number(cleanAsk.otherKey) - 1;
      return [
        { kind: "keys", keys: [...toggles, cleanAsk.otherKey, ...moveKeys({ from: cleanAsk.cursor, to: other })] },
        // Its ↵ moves to Submit or Next.
        { kind: "text", text: answer.text },
        { kind: "keys", keys: ["enter"] },
      ];
    }
    default:
      throw new Error(`unknown typed answer: ${/** @type {any} */ (answer).kind}`);
  }
};

// The clean input's placeholder (round 8, the answer dock): while something waits, what typing
// does; else "Message <name>".
/** @param {{ label: string, cleanAsk: CleanAsk | null }} params */
export const getInputPlaceholder = ({ label, cleanAsk }) => {
  switch (cleanAsk?.kind) {
    case "permission":
      return `Or tell ${label} what to do instead, ↵ denies with it`;
    case "question":
      if (cleanAsk.otherKey) return cleanAsk.isMulti ? "Add your own answer, or ↵ to submit the picks" : "Or type your own answer, ↵ sends it";
      return cleanAsk.isMulti ? "↵ submits the picks" : `Pick 1–${cleanAsk.options.length}`;
    case "terminal":
    case undefined:
      return `Message ${label}`;
    default:
      throw new Error(`unknown clean ask: ${/** @type {any} */ (cleanAsk).kind}`);
  }
};

const DONT_ASK_COMMANDS = /don't ask again for\s+(.+?)\s+commands\b/i;
const DONT_ASK = /don't ask again for\s+(.+?)\s*$/i;
const GENERIC_SESSION = /^yes,? for this session$/i;
const YES_AND = /^yes,?\s+(and\s+)?/i;
const AFTER_HINT = /\s+(·|\().*$/;

// The second key's label in the permission block: "Allow <x> this session" from the menu's own
// words (03 §4.7), or null when the menu offers no session answer. "Yes, and don't ask again for
// python3 commands in …" → "Allow python3 this session"; "Yes, and switch to auto mode · …" →
// "Switch to auto mode". Claude Code's usual menu (no screen) names a Bash command's program.
/** @param {PendingAsk} ask @returns {string | null} */
export const getSessionLabel = (ask) => {
  const option = ask.options.find((o) => o.choice === "session");
  if (!option) return null;
  const label = option.label.trim();
  const commands = DONT_ASK_COMMANDS.exec(label);
  if (commands) return `Allow ${commands[1]} this session`;
  const what = DONT_ASK.exec(label);
  if (what) return `Allow ${what[1].replace(AFTER_HINT, "")} this session`;
  if (GENERIC_SESSION.test(label)) {
    const program = ask.tool === "Bash" ? ask.command.trim().split(/\s+/)[0] ?? "" : "";
    return program ? `Allow ${program} this session` : "Allow this session";
  }
  const rest = label.replace(YES_AND, "").replace(AFTER_HINT, "").trim();
  return rest ? `${rest[0].toUpperCase()}${rest.slice(1)}` : "Allow this session";
};

// ---------- Demo questions and sends (slice 4.2) ----------

// screen: the menu a render scene shows instead of the stand-in question (a multi-select, several questions).
/** @typedef {Record<string, { at: number, answer?: { key: string, label: string, at: number } | null, screen?: string }>} DemoQuestions */
/** @typedef {Record<string, { text: string, at: number }[]>} DemoSends */

// The comp has no question menu: this one stands in for the clean-question scene, drawn as Claude
// Code draws AskUserQuestion (c10-screen-question.txt), so demo mode parses a screen too.
export const DEMO_QUESTION = {
  msg: "answer: Where should omnia-task keep the task doc? (hc doc · JSON file)",
  screen: [
    "────────────────────────────────────────",
    "  Ask · Task doc",
    "  Where should omnia-task keep the task doc?",
    "  ❯ 1. hc doc",
    "       omnia.task.<id>, read live by Desk",
    "    2. JSON file",
    "       In the worktree, next to the code",
    "    3. Type something else",
    "  ↑/↓ to navigate · enter to select · esc to cancel",
  ].join("\n"),
  note: "Writing the hc doc helpers",
  /** @param {string} label */
  say: (label) => `Going with **${label}**. Writing the helpers in \`bin/omnia-task\` next.`,
};

// How long a demo agent works on a message before it replies (session.js send: 1400 ms).
export const DEMO_REPLY_MS = 1_400;

// The comp's reply to a message (session.js send, verbatim): the first line quoted, up to 60 chars.
/** @param {string} sent */
export const getDemoReply = (sent) => {
  const first = sent.split("\n")[0].replace(/[:\s]+$/, "");
  return `Got it. Continuing with that: **${first.slice(0, 60)}${first.length > 60 ? "…" : ""}**`;
};

// The demo world's terminals after the questions asked and the messages sent in demo mode: a member
// with an open question waits on it, an answered one works on; a message makes its member work for
// DEMO_REPLY_MS, then idle (session.js send).
/**
 * @template {{ terminals: any[] }} I
 * @param {{ input: I, questions?: DemoQuestions | null, sends?: DemoSends | null, now: number }} params @returns {I}
 */
export const withDemoAsks = ({ input, questions = null, sends = null, now }) => {
  const asked = questions && typeof questions === "object" ? questions : {};
  const sent = sends && typeof sends === "object" ? sends : {};
  if (Object.keys(asked).length === 0 && Object.keys(sent).length === 0) return input;
  return {
    ...input,
    terminals: input.terminals.map((t) => {
      const q = asked[t.address];
      const last = (sent[t.address] ?? []).at(-1) ?? null;
      const qAt = q ? (q.answer?.at ?? q.at) : -Infinity;
      if (last && last.at >= qAt) {
        const isWorking = now - last.at < DEMO_REPLY_MS;
        const state = isWorking ? "working" : "idle";
        const at = isWorking ? last.at : last.at + DEMO_REPLY_MS;
        return { ...t, status: state, status_ms: at, report: { ...(t.report ?? {}), state, kind: null, msg: isWorking ? "Working on your message" : "Turn ended" } };
      }
      if (!q) return t;
      if (q.answer) {
        return { ...t, status: "working", status_ms: q.answer.at, report: { ...(t.report ?? {}), state: "working", kind: null, msg: DEMO_QUESTION.note } };
      }
      return { ...t, status: "blocked", status_ms: q.at, report: { ...(t.report ?? {}), state: "blocked", kind: "question", msg: DEMO_QUESTION.msg } };
    }),
  };
};

// A demo session with its answered question and its messages: an answer adds the comp-style reply,
// a message adds the prompt and, after DEMO_REPLY_MS, the comp's reply (session.js send).
/**
 * @param {{ entries: DemoEntry[], question?: DemoQuestions[string] | null, sends?: { text: string, at: number }[] | null, now: number }} params
 * @returns {DemoEntry[]}
 */
export const withDemoAskSession = ({ entries, question = null, sends = null, now }) => {
  /** @type {{ at: number, add: DemoEntry[] }[]} */
  const events = [];
  if (question?.answer) events.push({ at: question.answer.at, add: [{ k: "say", text: DEMO_QUESTION.say(question.answer.label) }] });
  for (const s of sends ?? []) {
    events.push({ at: s.at, add: now - s.at < DEMO_REPLY_MS ? [{ k: "user", text: s.text }] : [{ k: "user", text: s.text }, { k: "say", text: getDemoReply(s.text) }] });
  }
  if (events.length === 0) return entries;
  // The comp's status line ("Working…") goes once the member moves on.
  const kept = entries.filter((e) => e.k !== "status");
  return [...kept, ...events.sort((a, b) => a.at - b.at).flatMap((e) => e.add)];
};

// The screen a demo member shows: the stand-in question while it waits on one, else nothing.
/** @param {{ question?: DemoQuestions[string] | null }} params @returns {string | null} */
export const getDemoScreen = ({ question = null }) => (question && !question.answer ? question.screen ?? DEMO_QUESTION.screen : null);
