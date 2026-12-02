// Slack I/O for the panel: the user token, who it is, the channels to watch, and the files the Brain
// watcher writes about Slack (slack.json, knowledge.json). The token sits in a file only the user
// can read, like the Sentry token; the watcher's own Node script checks it, so it never shows in the
// process list or a log.
import { exec, appHome, readTextFile } from "herdr";
import { loadBrainConfig, saveBrainConfig } from "../brain/client.js";
import { isSlackUserToken } from "../brain/config.js";
import { readSlackFile } from "../brain/service/watch-slack.mjs";
import { readKnowledgeFile } from "../brain/knowledge.js";
import { findNode, lastLine, saveSecretFile, NODE_FLAGS, NO_NODE } from "../ai/client.js";

const getDataFolder = () => `${appHome()}/hub`;
const getTokenFile = () => `${getDataFolder()}/slack-token`;
const getSlackFile = () => `${getDataFolder()}/brain/slack.json`;
const getKnowledgeFile = () => `${getDataFolder()}/brain/knowledge.json`;
const getServiceFile = () => `${appHome()}/mods/gh44-omnia/brain/service/main.mjs`;
const SERVICE_TIMEOUT_MS = 60_000;

/** @typedef {{ status: "error", reason: "auth" | "failed" | "noNode", message?: string }} SlackError */
/** @typedef {{ status: "success", user: string, team: string }} SlackAccount */

/** @param {string | null} text */
const parseJson = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

export const hasSlackToken = async () => Boolean((await readTextFile(getTokenFile()))?.trim());

// Whether the watcher reads Slack: with a saved token, or through Claude's Slack connector.
export const hasSlackSource = async () => (await hasSlackToken()) || (await loadBrainConfig()).isSlackViaClaude;

// Reading Slack through Claude's claude.ai Slack connector, saved in the Brain config.
/** @param {boolean} isOn */
export async function saveSlackViaClaude(isOn) {
  return saveBrainConfig({ ...(await loadBrainConfig()), isSlackViaClaude: isOn });
}

// One watcher command, its JSON answer.
/** @param {string[]} args @returns {Promise<any>} */
async function runSlackCommand(args) {
  const node = await findNode(await loadBrainConfig());
  if (!node) return { status: "error", reason: "noNode", message: NO_NODE };
  const r = await exec(node, [...NODE_FLAGS, getServiceFile(), ...args, "--home", getDataFolder()], { timeout: SERVICE_TIMEOUT_MS });
  return parseJson(lastLine(r.stdout)) ?? { status: "error", reason: "failed", message: lastLine(r.stderr) || `The watcher exited with ${r.code}` };
}

// Checks the token with Slack (auth.test) first and keeps it only when Slack accepts it. The folder
// is the user's alone (700) before the token is written, and the file then 600.
/** @param {string} token @returns {Promise<SlackError | SlackAccount>} */
export async function saveSlackToken(token) {
  const value = token.trim();
  if (!isSlackUserToken(value)) return { status: "error", reason: "failed", message: "This needs a Slack user token (xoxp-…), not a bot or app token" };
  return saveSecretFile({
    folder: getDataFolder(), file: getTokenFile(), content: `${value}\n`,
    /** @returns {Promise<SlackError | SlackAccount>} */
    check: async (pending) => {
      const r = await runSlackCommand(["slack-auth", "--token-file", pending]);
      if (r.status !== "success") return { status: "error", reason: r.reason === "auth" ? "auth" : "failed", message: r.message };
      return { status: "success", user: String(r.user ?? ""), team: String(r.team ?? "") };
    },
  });
}

/** @returns {Promise<SlackError | { status: "success" }>} */
export async function removeSlackToken() {
  const r = await exec("rm", ["-f", getTokenFile()]);
  return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: r.stderr.trim() };
}

// Who the saved token is. auth: no token, or Slack turned it down.
/** @returns {Promise<SlackError | SlackAccount>} */
export async function loadSlackAccount() {
  if (!(await hasSlackToken())) return { status: "error", reason: "auth" };
  const r = await runSlackCommand(["slack-auth"]);
  if (r.status !== "success") return { status: "error", reason: r.reason === "auth" ? "auth" : "failed", message: r.message };
  return { status: "success", user: String(r.user ?? ""), team: String(r.team ?? "") };
}

// The channels I am in, for the picker.
/** @returns {Promise<SlackError | { status: "success", channels: import("../brain/config.js").SlackChannel[] }>} */
export async function loadSlackChannels() {
  const r = await runSlackCommand(["slack-channels"]);
  if (r.status !== "success" || !Array.isArray(r.channels)) return { status: "error", reason: r.reason === "auth" ? "auth" : "failed", message: r.message };
  return { status: "success", channels: r.channels };
}

// The watched channels, saved in the Brain config the watcher reads each check.
/** @param {import("../brain/config.js").SlackChannel[]} channels */
export async function saveSlackChannels(channels) {
  return saveBrainConfig({ ...(await loadBrainConfig()), slackChannels: channels });
}

export const loadSlackItems = async () => readSlackFile(parseJson(await readTextFile(getSlackFile())));

export const loadKnowledge = async () => readKnowledgeFile(parseJson(await readTextFile(getKnowledgeFile())));

// The clipboard, through pbcopy (Herdr has no clipboard call for mods).
/** @param {string} text @returns {Promise<{ status: "success" } | SlackError>} */
export async function copyText(text) {
  const r = await exec("sh", ["-c", 'printf %s "$0" | pbcopy', text]);
  return r.code === 0 ? { status: "success" } : { status: "error", reason: "failed", message: r.stderr.trim() };
}
