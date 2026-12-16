// Commit staged: the message the commit box starts with, the ticket it refers to, and what "Ask the
// agent to open PR" sends. Pure, so tests/ can load it without Herdr.
import { parseLink } from "../context/transcript.js";

// The commit type the box starts with; editable there.
const COMMIT_TYPE = "feat";
// No headline and no branch.
const FALLBACK_SUBJECT = "Staged changes";
// A ticket ID that starts a branch's last part: "abc-12-fix-login".
const BRANCH_TICKET = /^[a-z]{2,6}-\d+(?:-|$)/i;
// What "Ask <agent> to open PR" sends: the PR skill, told to leave the unstaged edits out.
const OPEN_PR_TEXT = "/gh44-create-pr Commit only the staged changes.";

/** @param {string} text */
const toSentence = (text) => {
  const trimmed = text.trim().replace(/\.+$/, "");
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
};

// "feat/review-tab-commit" -> "Review tab commit"; a ticket ID that starts its last part goes.
/** @param {string} branch */
const toBranchWords = (branch) => toSentence((branch.split("/").pop() ?? "").replace(BRANCH_TICKET, "").replace(/[-_]+/g, " "));

// "feat: <goal>", a blank line and "Refs <ticket>". No goal: the branch in words.
/** @param {{ goal: string | null, ticket: string | null, branch: string | null }} params */
export function toCommitMessage({ goal, ticket, branch }) {
  const subject = (goal?.trim() ? toSentence(goal) : "") || (branch ? toBranchWords(branch) : "") || FALLBACK_SUBJECT;
  return `${COMMIT_TYPE}: ${subject}${ticket ? `\n\nRefs ${ticket}` : ""}`;
}

// The ticket ID in a link.ticket label (an ID or a Linear issue URL); null: unset, "none", or not a ticket.
/** @param {string | undefined} label */
export function toTicketId(label) {
  const link = label ? parseLink(label) : null;
  return link?.kind === "ticket" ? link.ticket.id : null;
}

// "Ask <agent> to open PR" as a send the review's send path takes (queued while the agent works,
// held while it is blocked): its text and summary, carrying no drafts or rejected blocks.
/** @returns {{ text: string, summary: string, sent: { drafts: never[], rejected: never[] } }} */
export const toOpenPrSend = () => ({ text: OPEN_PR_TEXT, summary: "asked to open a PR", sent: { drafts: [], rejected: [] } });
