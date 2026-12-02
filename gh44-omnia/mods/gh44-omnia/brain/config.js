// The Brain setup the panel saves and the background watcher reads: whether it watches your work,
// which model judges what it finds, the Slack channels it reads, my calendar email, and where node,
// claude and gh live.
// Pure, so tests/ and the Node service can load it without Herdr.
import { MODELS } from "../ai/models.js";

/**
 * @typedef {{
 *   isOn: boolean,
 *   model: import("../ai/models.js").Model,
 *   nodePath: string | null,
 *   claudePath: string | null,
 *   ghPath: string | null,
 *   slackChannels: SlackChannel[],
 *   isSlackViaClaude: boolean,
 *   calendarEmail: string | null,
 * }} BrainConfig
 */
// isSlackViaClaude: without a Slack token, read Slack through Claude's claude.ai Slack connector.
// calendarEmail: mine as the calendar lists attendees, so an event I declined is left out. Optional.
// A Slack channel the watcher reads besides mentions and DMs: its id, and its name for the panel.
/** @typedef {{ id: string, name: string }} SlackChannel */

// The name hc knows the watcher by: one per machine.
export const SERVICE_NAME = "gh44-brain";
// A verdict is a short, cheap call: the cheapest model is enough.
/** @type {import("../ai/models.js").Model} */
const DEFAULT_MODEL = "haiku";

/** @param {unknown} value @returns {Record<string, any>} */
const toRecord = (value) => (value && typeof value === "object" && !Array.isArray(value) ? /** @type {Record<string, any>} */ (value) : {});
/** @param {unknown} value @returns {value is string} */
const isText = (value) => typeof value === "string" && value.length > 0;

// A Slack user token (xoxp-), also a rotating one (xoxe.xoxp-); bot and app tokens can't search.
const SLACK_USER_TOKEN = /^(xoxe\.)?xoxp-\S+$/;
/** @param {string} token */
export const isSlackUserToken = (token) => SLACK_USER_TOKEN.test(token);

// A watched channel picked with a token has Slack's id; one typed for the connector has only its name.
const SLACK_CHANNEL_ID = /^[CG][A-Z0-9]{6,}$/;
/** @param {SlackChannel} channel */
export const hasSlackChannelId = (channel) => SLACK_CHANNEL_ID.test(channel.id);

/** @param {unknown} saved @returns {SlackChannel[]} */
const readSlackChannels = (saved) => (Array.isArray(saved) ? saved : [])
  .map(toRecord)
  .filter((c) => isText(c.id))
  .map((c) => ({ id: String(c.id), name: isText(c.name) ? c.name : String(c.id) }));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// An email as the calendar compares it: lowercase; anything else is none.
/** @param {unknown} value @returns {string | null} */
export const toCalendarEmail = (value) => {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  return EMAIL.test(email) ? email : null;
};

// A saved config read back safely: unknown or broken fields fall back to their defaults.
/** @param {unknown} saved @returns {BrainConfig} */
export function readBrainConfig(saved) {
  const s = toRecord(saved);
  return {
    isOn: s.isOn === true,
    model: MODELS.find((m) => m.id === s.model)?.id ?? DEFAULT_MODEL,
    nodePath: isText(s.nodePath) ? s.nodePath : null,
    claudePath: isText(s.claudePath) ? s.claudePath : null,
    ghPath: isText(s.ghPath) ? s.ghPath : null,
    slackChannels: readSlackChannels(s.slackChannels),
    isSlackViaClaude: s.isSlackViaClaude === true,
    calendarEmail: toCalendarEmail(s.calendarEmail),
  };
}
