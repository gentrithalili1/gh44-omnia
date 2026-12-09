// What the Overview sends to its agent: the links as markdown, and a row's skill command. Pure.
import { ASK_ACTION, getAskPrompt } from "../settings.js";
import { WHOLE_TICKET_ID } from "./transcript.js";
import { quoteSlackThread } from "./slack.js";

/** @typedef {import("./transcript.js").AgentLinks} AgentLinks */
/** @typedef {import("./link-details.js").TicketDetails} TicketDetails */
/** @typedef {import("./slack.js").SlackThreadsByUrl} SlackThreadsByUrl */

// ---------- send to agent ----------

/** @param {{ label: string, url: string | null }} link */
const toMarkdownLink = ({ label, url }) => (url ? `[${label}](${url})` : label);

// One line per link: the ticket (with Linear's title once known), the PRs, the Slack threads, the docs.
/** @param {{ links: AgentLinks, tickets: TicketDetails, slackThreads: SlackThreadsByUrl }} params */
const toLinkLines = ({ links, tickets, slackThreads }) => {
  const { ticket } = links;
  const details = ticket ? tickets[ticket.id] : undefined;
  const ticketTitle = details?.status === "success" ? ` ${details.issue.title}` : "";
  return [
    ...(ticket ? [`- Ticket: ${toMarkdownLink({ label: ticket.id, url: details?.status === "success" ? details.issue.url : ticket.url })}${ticketTitle}`] : []),
    ...links.pullRequests.map((pr) => `- PR: ${toMarkdownLink({ label: `${pr.repo}#${pr.number}`, url: pr.url })}`),
    ...links.slackThreads.map((thread) => `- Slack thread: ${thread.url}${quoteSlackThread(slackThreads[thread.url])}`),
    ...links.docs.map((doc) => `- Doc: ${toMarkdownLink({ label: doc.title, url: doc.url })}`),
  ];
};

// What Send to agent pastes: the links.
/** @param {{ links: AgentLinks, tickets: TicketDetails, slackThreads?: SlackThreadsByUrl }} params */
export function toAgentMarkdown({ links, tickets, slackThreads = {} }) {
  const linkLines = toLinkLines({ links, tickets, slackThreads });
  return linkLines.length ? ["**Links**", ...linkLines].join("\n") : "";
}

// ---------- run in the agent ----------

// A skill's name as a slash command takes it; a repo skill's comes from its folder's name.
const SKILL_NAME = /^[\w:.-]+$/;
// What a row sends as its ref: a PR's own URL, or a ticket ID.
const PULL_REQUEST_REF = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;

// What an Overview row's action sends to its agent: the skill's slash command with the PR URL or
// ticket ID, as a new tab would start it. Ask asks the agent to read it, as Ask does in a new tab.
// It is typed into the agent, so a skill or ref that is not one sends nothing.
/**
 * @param {{ skill: string, ref: string }} params
 * @returns {{ status: "success", text: string } | { status: "error", reason: "badSkill" | "badRef" }}
 */
export function toAgentCommand({ skill, ref }) {
  if (!SKILL_NAME.test(skill)) return { status: "error", reason: "badSkill" };
  if (!PULL_REQUEST_REF.test(ref) && !WHOLE_TICKET_ID.test(ref)) return { status: "error", reason: "badRef" };
  return { status: "success", text: skill === ASK_ACTION ? getAskPrompt(ref) : `/${skill} ${ref}` };
}

// A Slack row's Catch up: the agent reads the thread (through its Slack tools) and answers.
/** @param {string} url */
export const toCatchUpPrompt = (url) => `Read this Slack thread and tell me what's asked and what's new: ${url}`;
