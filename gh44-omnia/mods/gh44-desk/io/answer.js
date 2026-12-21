// Answering a permission from a pane head or a peek (slice 5.2; desk.js answer()): the menu key goes
// to the member's terminal with hc keys, and when the ask is an open decision in the task doc, the
// answer is recorded there as decided by you (updateTaskDoc, compare-and-set). Demo mode sends
// nothing: demo addresses are the comp's ids. Returns an outcome; the part picks the toast. Thin.
import { checking } from "herdr";
import { rpc } from "./hc.js";
import { sendPermissionAnswer } from "./ask.js";
import { updateTaskDoc, OWNER_YOU } from "../model/taskDoc.js";
import { isDemo } from "./live.js";

// How an answer reads in the task doc's decision.
const ANSWER_WORDS = { once: "Allowed once", deny: "Denied" };

// The most a retry after a doc conflict waits, times its attempt (as bin/omnia-task spreads writers).
const RETRY_PAUSE_MS = 40;

/**
 * @typedef {{ status: "sent", key: string, isRecorded: boolean }
 *   | { status: "failed", key: string, reason: string }} AnswerOutcome
 */

/**
 * @param {{ terminal: string, choice: "once" | "deny", docName?: string | null, decision?: string | null, cx: any }} params
 * @returns {Promise<AnswerOutcome>}
 */
export const answerMember = async ({ terminal, choice, docName = null, decision = null, cx }) => {
  // The key the member's dialog shows for the answer (slice 3.5, io/ask.js); demo mode records it only.
  const sent = await sendPermissionAnswer({ terminal, choice });
  if (sent.status === "failed") return { status: "failed", key: sent.key, reason: sent.reason };
  const { key } = sent;
  if (isDemo() || checking()) return { status: "sent", key, isRecorded: false };
  if (!docName || !decision) return { status: "sent", key, isRecorded: false };
  try {
    await updateTaskDoc({
      rpc, name: docName, op: { kind: "decide", q: decision, answer: ANSWER_WORDS[choice] }, at: new Date().toISOString(), actor: OWNER_YOU,
      pause: (attempt) => cx.sleep(Math.random() * RETRY_PAUSE_MS * attempt),
    });
    return { status: "sent", key, isRecorded: true };
  } catch (error) {
    // The key reached the agent; only the doc kept the decision open.
    console.log(`gh44-desk: answer to "${decision}" not recorded in ${docName}: ${error}`);
    return { status: "sent", key, isRecorded: false };
  }
};
