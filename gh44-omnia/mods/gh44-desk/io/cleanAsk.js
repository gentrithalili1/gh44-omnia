// Clean mode talks (slice 4.2; desk.js sendInput, answer()): the ❯ input sends a message with hc
// send, a digit or a key button answers the permission or question the member waits on. Permission
// answers go through io/answer.js answerMember (once, deny: an open task-doc decision the member
// raised is recorded, as tiles do) or io/ask.js sendPermissionAnswer (the session answer); question
// answers through io/ask.js sendQuestionAnswer. A typed answer (a deny's reason, your own answer, a
// multi-select's picks; round 8, the answer dock) goes as its steps: hc keys, and hc send --force
// for its text. A message to a member that waits on you is queued
// for the end of its turn (io/changes.js sendToAgent), since hc refuses to type into a dialog. Demo
// mode sends nothing: messages land in omnia.desk.sendDemo and play out (model/permission.js
// withDemoAsks). Returns outcomes; the part picks the copy. Thin.
import { checking } from "herdr";
import { answerMember } from "./answer.js";
import { sendPermissionAnswer, sendQuestionAnswer, readDemoSends } from "./ask.js";
import { sendToAgent } from "./changes.js";
import { keys, send } from "./hc.js";
import { isDemo } from "./live.js";
import { readStore, writeStore } from "./shared.js";
import { readTask } from "./task.js";
import { showToast } from "./toasts.js";
import { getQueuedText } from "../model/changes.js";
import { readTaskDoc } from "../model/taskDoc.js";
import { getMember } from "../model/world.js";
import { DEMO_REPLY_MS } from "../model/permission.js";

/** @typedef {import("../model/world.js").DeskMember} DeskMember */
/** @typedef {import("../model/world.js").DeskWorld} DeskWorld */
/** @typedef {import("../model/permission.js").AnswerChoice} AnswerChoice */
/** @typedef {import("../model/permission.js").AnswerStep} AnswerStep */
/** @typedef {{ status: "sent", key: string } | { status: "failed", key: string, reason: string }} AnswerOutcome */
/** @typedef {{ status: "sent" } | { status: "queued" } | { status: "failed", reason: string }} SendOutcome */

// The short name a queued message's toasts use (io/changes.js `what`).
const MESSAGE_WHAT = "your message";
// How many demo messages a member keeps (the newest).
const DEMO_SENDS_KEPT = 20;

// The open decision this member raised in its team's task doc, for answerMember to record.
/** @param {{ world: DeskWorld, member: DeskMember }} params @returns {{ docName: string | null, decision: string | null }} */
const readDecision = ({ world, member }) => {
  const shown = readTask({ root: getMember({ world, id: member.root }) });
  if (shown.status !== "ready") return { docName: null, decision: null };
  const decisions = readTaskDoc(shown.doc)?.decisions ?? [];
  return { docName: shown.name, decision: decisions.find((d) => d.state === "open" && d.from === member.id)?.q ?? null };
};

/** @param {{ world: DeskWorld, member: DeskMember, choice: AnswerChoice, cx: any }} params @returns {Promise<AnswerOutcome>} */
export const answerCleanPermission = async ({ world, member, choice, cx }) => {
  switch (choice) {
    case "once":
    case "deny": {
      const { docName, decision } = isDemo() ? { docName: null, decision: null } : readDecision({ world, member });
      const outcome = await answerMember({ terminal: member.id, choice, docName, decision, cx });
      return outcome.status === "sent" ? { status: "sent", key: outcome.key } : outcome;
    }
    case "session":
      return sendPermissionAnswer({ terminal: member.id, choice });
    default:
      throw new Error(`unknown permission answer: ${choice}`);
  }
};

/** @param {{ member: DeskMember, key: string, label: string }} params @returns {Promise<AnswerOutcome>} */
export const answerCleanQuestion = ({ member, key, label }) => sendQuestionAnswer({ terminal: member.id, key, label });

// A typed answer's steps, in order, to the member's terminal. Demo mode sends nothing (no menu waits).
/** @param {{ member: DeskMember, steps: AnswerStep[] }} params @returns {Promise<SendOutcome>} */
export const sendCleanAnswerSteps = async ({ member, steps }) => {
  if (checking() || isDemo()) return { status: "sent" };
  try {
    for (const step of steps) {
      if (step.kind === "keys") {
        if (step.keys.length > 0) await keys({ terminal: member.id, keys: step.keys });
      } else await send({ terminal: member.id, text: step.text, isForced: true });
    }
    return { status: "sent" };
  } catch (error) {
    return { status: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
};

// Demo mode: the message lands in the member's session at once, and its reply DEMO_REPLY_MS later
// (a second write, so every part draws the member idle again).
/** @param {{ member: DeskMember, text: string, cx: any }} params */
const sendDemoMessage = ({ member, text, cx }) => {
  const at = Date.now();
  const sends = readDemoSends();
  writeStore({ name: "sendDemo", value: { ...sends, [member.id]: [...(sends[member.id] ?? []), { text, at }].slice(-DEMO_SENDS_KEPT) } });
  cx.spawn(async (/** @type {any} */ acx) => {
    await acx.sleep(DEMO_REPLY_MS + 50);
    const now = readDemoSends();
    const list = now[member.id] ?? [];
    writeStore({ name: "sendDemo", value: { ...now, [member.id]: list.map((s) => (s.at === at ? { ...s, isReplied: true } : s)) } });
  });
};

/**
 * Send what the person typed to the member: now with hc send (Claude Code queues it mid-turn
 * itself), or queued for the end of the turn while it waits on you.
 * @param {{ member: DeskMember, text: string, cx: any }} params
 * @returns {Promise<SendOutcome>}
 */
export const sendCleanMessage = async ({ member, text, cx }) => {
  const isWaiting = member.state === "needs";
  if (isWaiting) {
    // io/changes.js queues it (the member is not ready) and toasts "Queued your message for …";
    // demo mode has no queue, only the toast.
    if (isDemo()) showToast({ text: getQueuedText({ text: MESSAGE_WHAT, label: member.label }) });
    else sendToAgent({ member, text, cx, what: MESSAGE_WHAT });
    return { status: "queued" };
  }
  if (checking()) return { status: "sent" };
  if (isDemo()) {
    sendDemoMessage({ member, text, cx });
    return { status: "sent" };
  }
  try {
    await send({ terminal: member.id, text });
    return { status: "sent" };
  } catch (error) {
    return { status: "failed", reason: error instanceof Error ? error.message : String(error) };
  }
};

// The request for the keyboard on a member's clean input (io/mode.js writes it on a switch to Clean).
/** @returns {{ id: string, at: number } | null} */
export const readFocusAsk = () => /** @type {any} */ (readStore("focusInput"));
