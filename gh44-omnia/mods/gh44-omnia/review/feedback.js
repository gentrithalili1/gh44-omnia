// Sending a review to an agent that may be busy: what to do for its status, putting a queued
// review's drafts back, and the blocks new since the last send. Pure, so tests/ can load it without Herdr.
import { hashLines, countBlocks } from "./diff.js";

/** @typedef {import("./diff.js").DiffFile} DiffFile */
/** @typedef {import("./diff.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./comments.js").DraftComment} DraftComment */
/** @typedef {import("./comments.js").RejectedNote} RejectedNote */

// send: now. queue: hold it, it goes on the first tick the agent is idle or done. hold: the agent
// waits on a permission prompt, nothing goes and the drafts stay. fail: the agent is gone.
/** @typedef {"send" | "queue" | "hold" | "fail"} SendStep */

// status null: the agent closed.
/** @param {{ status: import("herdr").AgentInfo["status"] | null }} params @returns {SendStep} */
export function getSendStep({ status }) {
  if (status === null) return "fail";
  switch (status) {
    case "idle": case "done": return "send";
    case "working": return "queue";
    case "blocked": return "hold";
    default: {
      /** @type {never} */
      const unknownStatus = status;
      return unknownStatus;
    }
  }
}

// A queued review cancelled (or refused): its drafts back before the ones added since, its rejected
// blocks no longer named.
/**
 * @template {RejectedNote} T
 * @param {{ drafts: DraftComment[], rejected: T[], sent: { drafts: DraftComment[], rejected: T[] } }} params
 * @returns {{ drafts: DraftComment[], rejected: T[] }}
 */
export function restoreReview({ drafts, rejected, sent }) {
  const rejectedIds = new Set(sent.rejected.map((r) => r.id));
  return {
    drafts: [...sent.drafts, ...drafts.filter((d) => !sent.drafts.some((s) => s.id === d.id))],
    rejected: rejected.map((r) => (rejectedIds.has(r.id) ? { ...r, isSent: false } : r)),
  };
}

// ---------- new since the last send ----------

// A block by its file and content, not its place: a block that only moved keeps its key.
/** @param {{ path: string, block: ChangeBlock }} params */
export const toBlockKey = ({ path, block }) => `${path}\0${hashLines([...block.oldLines.map((l) => `-${l}`), ...block.newLines.map((l) => `+${l}`)])}`;

// The ids of the blocks whose key the last send did not see. seenKeys null: no send yet, nothing is new.
/** @param {{ files: DiffFile[], seenKeys: Set<string> | null }} params @returns {Set<string>} */
export function findNewBlocks({ files, seenKeys }) {
  if (!seenKeys) return new Set();
  return new Set(files.flatMap((file) => file.blocks.filter((block) => !seenKeys.has(toBlockKey({ path: file.path, block }))).map((block) => block.id)));
}

// The tab's badge: the new blocks (isNew, blue) once a send saw the rest, else every block left.
/** @param {{ files: DiffFile[], seenKeys: Set<string> | null }} params @returns {{ count: number, isNew: boolean }} */
export function getReviewBadge({ files, seenKeys }) {
  const fresh = findNewBlocks({ files, seenKeys }).size;
  return fresh > 0 ? { count: fresh, isNew: true } : { count: countBlocks(files), isNew: false };
}
