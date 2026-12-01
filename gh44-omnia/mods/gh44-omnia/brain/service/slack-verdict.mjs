// What a Slack message means for me: the model's prompt for a batch of messages and its answer, the
// actions a message may pick, the rules that stand in when the model can't answer, and which messages
// get asked this check. Pure, so tests/ can load it; the watcher (main.mjs) runs the model.
import { fence, DATA_RULE, MAX_REASON_WORDS, MAX_REASON_CHARS } from "./verdict.mjs";

/** @typedef {import("./watch-slack.mjs").SlackItem} SlackItem */
/** @typedef {import("./verdict.mjs").SkillLists} SkillLists */
/** @typedef {import("./verdict.mjs").Urgency} Urgency */
/** @typedef {"aboutWork" | "asksYou" | "problem" | "decided" | "fyi"} SlackIntent */
// action: a linked item's skill, or REPLY_ACTION, TELL_AGENT_ACTION, OPEN_ACTION. knowledge: one
// sentence about the linked item for its details and its agent, or null. source: the model's; the
// rules' after the model failed; or waiting: the rules' until the model gets to it (asked again).
/**
 * @typedef {{ intent: SlackIntent, needsYou: boolean, urgency: Urgency, action: string, reason: string, knowledge: string | null,
 *   source: "model" | "rule" | "waiting" }} SlackVerdict
 */

// Draft a reply in a new Claude tab, without sending anything.
export const REPLY_ACTION = "reply";
// Hand the message's fact to the agent already on the linked item.
export const TELL_AGENT_ACTION = "tellAgent";
// Open the message in Slack.
export const OPEN_ACTION = "open";
// The Ask built-in: Claude reads it and waits for questions.
const ASK_ACTION = "ask";
/** @type {SlackIntent[]} */
const INTENTS = ["aboutWork", "asksYou", "problem", "decided", "fyi"];
/** @type {Urgency[]} */
const URGENCIES = ["now", "today", "none"];
// Messages per model call.
const BATCH_SIZE = 10;
const MAX_KNOWLEDGE_CHARS = 200;
const MAX_MESSAGE_TEXT = 600;
const MAX_CONTEXT_TEXT = 300;
const DEBUG_SKILL = /debug/;

// The key a verdict is cached by: the newest message and its edit.
/** @param {{ version: string }} item */
export const slackVerdictKey = (item) => item.version;

/** @param {{ link: import("./watch-slack.mjs").SlackLink, skills: SkillLists }} params */
const tabOf = ({ link, skills }) => (link.kind === "issue" ? skills.linear : skills.github);

// The actions a message may pick: its linked items' skills, reply, the agent when linked, open.
/** @param {{ item: SlackItem, skills: SkillLists }} params @returns {string[]} */
function getAllowedActions({ item, skills }) {
  const linked = item.links.flatMap((link) => tabOf({ link, skills }).names);
  return [...new Set([...linked, REPLY_ACTION, ...(item.links.length > 0 ? [TELL_AGENT_ACTION] : []), OPEN_ACTION])];
}

// The action when the model gives none that fits: a decision goes to the agent on the linked item;
// a linked message runs the item's case default; a question gets a reply; a problem the GitHub
// tab's debug skill, else Ask; anything else opens.
/** @param {{ intent: SlackIntent, item: SlackItem, skills: SkillLists }} params @returns {string} */
export function getFallbackAction({ intent, item, skills }) {
  const [link] = item.links;
  if (intent === "decided") return link ? TELL_AGENT_ACTION : OPEN_ACTION;
  if (link) return tabOf({ link, skills }).defaults[link.situation] ?? OPEN_ACTION;
  if (intent === "asksYou") return REPLY_ACTION;
  if (intent === "problem") return skills.github.names.find((name) => DEBUG_SKILL.test(name)) ?? ASK_ACTION;
  return OPEN_ACTION;
}

/** @param {SlackItem} item */
const describeWhy = (item) => {
  switch (item.why) {
    case "mention": return "mentions you";
    case "dm": return "DM to you";
    case "linked": return "linked";
    default: {
      /** @type {never} */
      const unknownWhy = item.why;
      return unknownWhy;
    }
  }
};

/** @param {{ item: SlackItem, skills: SkillLists }} params */
const describeLinks = ({ item, skills }) => item.links.map((link) => {
  const caseDefault = tabOf({ link, skills }).defaults[link.situation] ?? "(open it)";
  return `${link.ref} (${link.kind}, case ${link.situation}, default ${caseDefault})`;
}).join("; ");

/** @param {{ item: SlackItem, skills: SkillLists }} params */
const describeItem = ({ item, skills }) => [
  `- id ${item.id} · ${item.isDm ? "DM" : `in ${fence(`#${item.channelName}`)}`} · from ${fence(item.author)}${item.isBot ? " (bot)" : ""} · ${describeWhy(item)}`,
  ...(item.context.length > 0 ? [`  Thread before: ${item.context.map((text) => fence(text.slice(0, MAX_CONTEXT_TEXT))).join(" ")}`] : []),
  `  Message: ${fence(item.text.slice(0, MAX_MESSAGE_TEXT))}`,
  `  Linked: ${describeLinks({ item, skills }) || "nothing"}`,
].join("\n");

// One prompt for a batch of messages: what to decide, the actions, and each message with its links.
/** @param {{ items: SlackItem[], skills: SkillLists }} params @returns {string} */
export function buildSlackPrompt({ items, skills }) {
  return [
    "Decide for each Slack message below what it means for the engineer, whether it needs them and how soon. Answer with one JSON array, one object per message, and nothing else:",
    '[{"id": "<the message id>", "intent": "aboutWork" | "asksYou" | "problem" | "decided" | "fyi", "needsYou": true or false, "urgency": "now" | "today" | "none", "action": "<an action>", "reason": "<8 words at most>", "knowledge": "<one sentence>" or null}]',
    "",
    "- intent: aboutWork: news on their PR or issue; asksYou: a question or request to them; problem: something broke; decided: a decision was made; fyi: nothing to do.",
    "- now: it blocks work they can unblock (a failed deploy of their PR, a direct question that waits). today: worth a look today. none: nothing to do.",
    "- action: a skill of the linked item's tab, reply (draft an answer), tellAgent (only for a linked item: hand the fact to the agent working on it), or open (read it in Slack).",
    "- knowledge: one sentence with the fact the message adds about the linked item (a decision, a failure), for whoever works on it; null when there is none or nothing is linked.",
    DATA_RULE,
    "",
    `GitHub skills: ${skills.github.names.join(", ") || "(none)"}`,
    `Linear skills: ${skills.linear.names.join(", ") || "(none)"}`,
    "",
    "Messages:",
    ...items.map((item) => describeItem({ item, skills })),
  ].join("\n");
}

/** @param {string} reason */
const cutReason = (reason) => reason.trim().split(/\s+/).slice(0, MAX_REASON_WORDS).join(" ").slice(0, MAX_REASON_CHARS);

/** @param {string} text @returns {unknown[] | null} */
const parseArray = (text) => {
  const match = text.match(/\[[\s\S]*\]/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/** @param {{ answer: Record<string, unknown>, item: SlackItem, skills: SkillLists }} params @returns {SlackVerdict | null} */
function toSlackVerdict({ answer, item, skills }) {
  const intent = INTENTS.find((i) => i === answer.intent);
  const urgency = URGENCIES.find((u) => u === answer.urgency);
  if (!intent || !urgency || typeof answer.needsYou !== "boolean" || typeof answer.reason !== "string") return null;
  const isNeeded = answer.needsYou && urgency !== "none";
  const action = typeof answer.action === "string" && getAllowedActions({ item, skills }).includes(answer.action)
    ? answer.action
    : getFallbackAction({ intent, item, skills });
  const knowledge = item.links.length > 0 && typeof answer.knowledge === "string" && answer.knowledge.trim()
    ? answer.knowledge.trim().slice(0, MAX_KNOWLEDGE_CHARS)
    : null;
  return { intent, needsYou: isNeeded, urgency: isNeeded ? urgency : "none", action, reason: cutReason(answer.reason), knowledge, source: "model" };
}

// The model's answer for a batch: a verdict per message id it answered well; an action off the
// message's list falls back by rule. Messages it skipped or garbled are left out.
/** @param {{ text: string, items: SlackItem[], skills: SkillLists }} params @returns {Record<string, SlackVerdict>} */
export function parseSlackVerdicts({ text, items, skills }) {
  const answers = parseArray(text) ?? [];
  /** @type {Record<string, SlackVerdict>} */
  const verdicts = {};
  for (const raw of answers) {
    const answer = /** @type {Record<string, unknown>} */ (raw && typeof raw === "object" ? raw : {});
    const item = items.find((i) => i.id === answer.id);
    const verdict = item ? toSlackVerdict({ answer, item, skills }) : null;
    if (item && verdict) verdicts[item.id] = verdict;
  }
  return verdicts;
}

// The verdict when the model can't give one: a mention or a DM needs you today; a message only
// linked to your work shows in the Slack tab, not on Home.
/** @param {{ item: SlackItem, skills: SkillLists }} params @returns {SlackVerdict} */
export function ruleSlackVerdict({ item, skills }) {
  const isAsked = item.why === "mention" || item.why === "dm";
  /** @type {SlackIntent} */
  const intent = isAsked ? "asksYou" : "aboutWork";
  const reason = item.why === "mention" ? "Mentions you" : item.why === "dm" ? "Direct message" : `About ${item.links[0]?.ref ?? "your work"}`;
  return {
    intent, needsYou: isAsked, urgency: isAsked ? "today" : "none", action: getFallbackAction({ intent, item, skills }), reason, knowledge: null, source: "rule",
  };
}

/** @param {SlackItem} item */
const isToMe = (item) => item.why === "mention" || item.why === "dm";

// Items the model should judge: no verdict yet, or the rules' stand-in while it waits.
/** @param {SlackItem[]} items */
export const getUnjudged = (items) => items.filter((i) => !i.verdict || i.verdict.source === "waiting");

// The model calls Slack claims ahead of quiet Linear picks: one per BATCH_SIZE mentions and DMs waiting.
/** @param {{ items: SlackItem[], verdicts: Record<string, SlackVerdict> }} params */
export const countUrgentSlackCalls = ({ items, verdicts }) => Math.ceil(items.filter((i) => isToMe(i) && !verdicts[slackVerdictKey(i)]).length / BATCH_SIZE);

// This check's Slack verdict work: items with a cached verdict for their version, batches of
// BATCH_SIZE for the calls left (mentions and DMs first), and how many wait for a later check.
/**
 * @param {{ items: SlackItem[], verdicts: Record<string, SlackVerdict>, callsLeft: number }} params
 * @returns {{ cached: { id: string, verdict: SlackVerdict }[], batches: SlackItem[][], waiting: SlackItem[] }}
 */
export function pickSlackWork({ items, verdicts, callsLeft }) {
  const cached = items.filter((i) => verdicts[slackVerdictKey(i)]).map((i) => ({ id: i.id, verdict: verdicts[slackVerdictKey(i)] }));
  const unasked = items.filter((i) => !verdicts[slackVerdictKey(i)]);
  const open = [...unasked.filter(isToMe), ...unasked.filter((i) => !isToMe(i))];
  /** @type {SlackItem[][]} */
  const batches = [];
  for (let at = 0; at < open.length && batches.length < Math.max(0, callsLeft); at += BATCH_SIZE) batches.push(open.slice(at, at + BATCH_SIZE));
  return { cached, batches, waiting: open.slice(batches.flat().length) };
}
