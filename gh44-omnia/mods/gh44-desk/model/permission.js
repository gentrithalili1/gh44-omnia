// Pure, so tests/ can load it.
// A permission Claude Code waits on (03 §4.7, desk.js answer(), session.js pendingAsk): what it
// asks (tool and command), why, and the menu it shows, so Allow once and Deny send the key of the
// option on the screen. Pane heads (3.5) and Peek (2.11) read the same ask.
// Sources, best first: hc's status (report.kind permission, msg "approve Bash: touch x"), the
// screen (`hc read`: the dialog under the last rule), the transcript's last tool call without a
// result. The demo world's ask is the comp's session entry, and its answers play out as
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

// ---------- Question msgs ----------

// hc's report msg for a question: "answer: Which color do you prefer? (Red · Blue)" (spike 0.2).
const ANSWER_MSG = /^answer:\s*([\s\S]*?)(?:\s*\(([^()]*)\))?\s*$/;
const MSG_OPTION_GAP = /\s+·\s+/;

// "answer: Which color do you prefer? (Red · Blue)" → { question, labels: ["Red", "Blue"] }.
/** @param {string | null | undefined} msg @returns {{ question: string, labels: string[] } | null} */
export const parseAnswerMsg = (msg) => {
  const m = ANSWER_MSG.exec(text(msg));
  if (!m || !m[1].trim()) return null;
  return { question: m[1].trim(), labels: (m[2] ?? "").split(MSG_OPTION_GAP).map((l) => l.trim()).filter(Boolean) };
};

// An agent's words as Desk shows them (sidebar second line, tooltip, tile note, peek):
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
