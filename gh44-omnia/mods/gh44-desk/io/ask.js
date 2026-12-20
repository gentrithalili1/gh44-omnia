// Permission answers on the terminal (slice 3.5; desk.js answer()): read the member's screen, find
// the dialog's key for the answer (model/permission.js), and send it with hc keys, the same key
// clean mode sends. A member that no longer waits on a permission gets nothing, so a late click
// never types a digit into its prompt. Demo mode sends nothing: it records the answer in
// omnia.desk.answerDemo, and the demo world plays it out (io/live.js, model/permission.js). Thin.
import { terminals, checking } from "herdr";
import { getPendingAsk, getAnswerKey, getDemoSession, DEFAULT_KEYS, isQuestionWait, withDemoAskSession, getDemoScreen } from "../model/permission.js";
import { DEMO_SHARED } from "../model/demo.js";
import { keys, readMany } from "./hc.js";
import { readStore, writeStore } from "./shared.js";
import { isDemo } from "./live.js";

/** @typedef {import("../model/permission.js").AnswerChoice} AnswerChoice */
/** @typedef {{ status: "sent", key: string } | { status: "failed", key: string, reason: string }} SendOutcome */

// The demo answers given so far ({ address: { choice, at } }).
/** @returns {import("../model/permission.js").DemoAnswers} */
export const readDemoAnswers = () => /** @type {any} */ (readStore("answerDemo")) ?? {};

// Questions asked and answered in demo mode (slice 4.2): { address: { at, answer? } }.
/** @returns {import("../model/permission.js").DemoQuestions} */
export const readDemoQuestions = () => /** @type {any} */ (readStore("questionDemo")) ?? {};

// Messages sent from clean mode in demo mode (slice 4.2): { address: [{ text, at }] }.
/** @returns {import("../model/permission.js").DemoSends} */
export const readDemoSends = () => /** @type {any} */ (readStore("sendDemo")) ?? {};

// A demo member's comp session after the answer given to it, its answered question and the
// messages sent to it (Tiles, Grid's demo islands, clean mode).
/** @param {string} id @returns {import("../model/permission.js").DemoEntry[]} */
export const readDemoSession = (id) => withDemoAskSession({
  entries: getDemoSession({
    entries: /** @type {Record<string, any[]>} */ (DEMO_SHARED.sessions ?? {})[id] ?? [],
    answer: readDemoAnswers()[id] ?? null,
  }),
  question: readDemoQuestions()[id] ?? null,
  sends: readDemoSends()[id] ?? null,
  now: Date.now(),
});

// The screen a demo member shows (its stand-in question menu while one waits), or null.
/** @param {string} id */
export const readDemoScreen = (id) => getDemoScreen({ question: readDemoQuestions()[id] ?? null });

/** @param {{ terminal: string, choice: AnswerChoice }} params */
const recordDemoAnswer = ({ terminal, choice }) => {
  if (checking()) return;
  writeStore({ name: "answerDemo", value: { ...readDemoAnswers(), [terminal]: { choice, at: Date.now() } } });
};

// Send `choice` to the member's permission dialog: the key its screen shows for it (Claude Code's
// usual key when the screen cannot be read).
/** @param {{ terminal: string, choice: AnswerChoice }} params @returns {Promise<SendOutcome>} */
export const sendPermissionAnswer = async ({ terminal, choice }) => {
  if (isDemo() || checking()) {
    recordDemoAnswer({ terminal, choice });
    return { status: "sent", key: DEFAULT_KEYS[choice] };
  }
  const t = /** @type {any[]} */ (terminals() ?? []).find((x) => x.address === terminal);
  const report = t?.report ?? null;
  if (!getPendingAsk({ status: report ?? { state: "idle" } })) {
    return { status: "failed", key: DEFAULT_KEYS[choice], reason: "it no longer waits on a permission" };
  }
  /** @type {string | null} */
  let screen = null;
  try {
    screen = (await readMany({ terminals: [terminal], lines: 0 }))[terminal] ?? null;
  } catch (error) {
    // The menu keys are Claude Code's usual ones: answer with those.
    console.log(`gh44-desk: screen of ${terminal} not read before an answer: ${error}`);
  }
  const key = getAnswerKey({ ask: getPendingAsk({ status: report, screen }), choice });
  if (key === null) return { status: "failed", key: DEFAULT_KEYS[choice], reason: "its menu has no such answer" };
  try {
    await keys({ terminal, keys: [key] });
  } catch (error) {
    return { status: "failed", key, reason: error instanceof Error ? error.message : String(error) };
  }
  return { status: "sent", key };
};

// Answer a question menu (AskUserQuestion) with its option's key (slice 4.2). A member that no
// longer waits on a question gets nothing. Demo mode records the answer, and the demo world plays
// it out (model/permission.js withDemoAsks).
/** @param {{ terminal: string, key: string, label: string }} params @returns {Promise<SendOutcome>} */
export const sendQuestionAnswer = async ({ terminal, key, label }) => {
  if (isDemo() || checking()) {
    if (!checking()) {
      const questions = readDemoQuestions();
      const asked = questions[terminal];
      if (!asked || asked.answer) return { status: "failed", key, reason: "it no longer waits on a question" };
      writeStore({ name: "questionDemo", value: { ...questions, [terminal]: { ...asked, answer: { key, label, at: Date.now() } } } });
    }
    return { status: "sent", key };
  }
  const t = /** @type {any[]} */ (terminals() ?? []).find((x) => x.address === terminal);
  if (!isQuestionWait(t?.report ?? null)) return { status: "failed", key, reason: "it no longer waits on a question" };
  try {
    await keys({ terminal, keys: [key] });
  } catch (error) {
    return { status: "failed", key, reason: error instanceof Error ? error.message : String(error) };
  }
  return { status: "sent", key };
};
