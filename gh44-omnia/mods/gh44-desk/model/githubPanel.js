// Pure, so tests/ can load it.
// What parts/github*.js draw and step through, over io/github.js's GithubView: the list's children
// in order, the keyboard's stops, a title cut at its marked words, and what shows in place of a list.

/** @typedef {import("./githubList.js").GithubGroup} GithubGroup */
/** @typedef {import("./githubList.js").GithubRow} GithubRow */
/** @typedef {{ kind: "group", key: string, group: GithubGroup } | { kind: "pr", key: string, row: GithubRow }} GithubStop */

// The list's children, each a stop for ↑ ↓: a group's head, then its rows unless folded.
/** @param {GithubGroup[]} groups @returns {GithubStop[]} */
export const getGithubStops = (groups) => groups.flatMap((group) => [
  { kind: /** @type {const} */ ("group"), key: `group:${group.id}`, group },
  ...(group.isFolded ? [] : group.rows.map((row) => ({ kind: /** @type {const} */ ("pr"), key: `pr:${row.id}`, row }))),
]);

// The stop a step goes to, held at both ends. With none, or one that left the list: ↓ takes the
// first PR, ↑ the last stop.
/** @param {{ stops: GithubStop[], at: string | null, step: number }} params @returns {GithubStop | null} */
export const stepGithubStop = ({ stops, at, step }) => {
  const from = stops.findIndex((s) => s.key === at);
  if (from < 0) return (step > 0 ? stops.find((s) => s.kind === "pr") ?? stops[0] : stops[stops.length - 1]) ?? null;
  return stops[Math.max(0, Math.min(stops.length - 1, from + step))];
};

/** @typedef {{ text: string, isMarked: boolean }} TitlePiece */
// A title in pieces, the typed words marked wherever they show, any case.
/** @param {{ title: string, words: string[] }} params @returns {TitlePiece[]} */
export const getTitlePieces = ({ title, words }) => {
  // The longest first, so "checkout" marks whole beside "check".
  const patterns = words.filter(Boolean).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (patterns.length === 0) return [{ text: title, isMarked: false }];
  // split keeps what the group matched, at the odd places.
  return title.split(new RegExp(`(${patterns.join("|")})`, "gi")).map((text, i) => ({ text, isMarked: i % 2 === 1 })).filter((p) => p.text !== "");
};

// Which piece of a reason line gives way when it is too narrow: the longest, never the last (the age).
/** @param {{ text: string }[]} parts */
export const getShrinkingPart = (parts) => {
  const able = parts.length > 1 ? parts.slice(0, -1) : parts;
  return able.reduce((best, p, i) => (p.text.length > able[best].text.length ? i : best), 0);
};

/** @typedef {{ title: string, text: string, command: string | null, action: "retry" | "clear" | null }} GithubMessage */

/** @type {Record<string, string>} */
const ERROR_TEXT = { rateLimit: "GitHub's hourly limit is used up. It frees up within the hour.", failed: "gh gave no reason." };

// What the panel says in place of the list; null when it has one, or loads.
/** @param {Pick<import("../io/github.js").GithubView, "status" | "reason" | "message" | "groups" | "isNarrowed">} view @returns {GithubMessage | null} */
export const getGithubMessage = ({ status, reason, message, groups, isNarrowed }) => {
  switch (status) {
    case "loading":
      return null;
    case "idle":
      return { title: "No GitHub repo", text: "The active space's folder is not a repo on GitHub.", command: null, action: null };
    case "empty":
      return { title: "No open pull requests", text: "PRs opened in this repo show here.", command: null, action: null };
    case "notConnected":
      return reason === "missing"
        ? { title: "gh is not installed", text: "Omnia reads PRs with GitHub's gh. Install it and log in, then try again.", command: "brew install gh", action: "retry" }
        : { title: "GitHub is not connected", text: "Omnia reads PRs with your gh login. Run this in a terminal, then try again.", command: "gh auth login", action: "retry" };
    case "error":
      return {
        title: reason === "rateLimit" ? "GitHub's limit is reached" : "Could not load pull requests",
        text: reason === "rateLimit" ? ERROR_TEXT.rateLimit : message || ERROR_TEXT.failed, command: null, action: "retry",
      };
    case "ready":
      if (groups.length > 0) return null;
      return isNarrowed
        ? { title: "No match", text: "No pull request matches the search and filters.", command: null, action: "clear" }
        : { title: "Nothing here", text: "No open pull request in this view.", command: null, action: null };
    default: {
      /** @type {never} */
      const unknownStatus = status;
      throw new Error(`unknown GitHub status: ${unknownStatus}`);
    }
  }
};

/** @typedef {{ id: string, text: string, action: "retry" | null }} GithubNote */
// The lines over the list: a refresh that failed, a pasted query that runs as is.
/** @param {Pick<import("../io/github.js").GithubView, "refreshError" | "isPasted" | "status">} view @returns {GithubNote[]} */
export const getGithubNotes = ({ refreshError, isPasted, status }) => (status !== "ready" ? [] : [
  ...(refreshError ? [{
    id: "refresh", action: /** @type {const} */ ("retry"),
    text: refreshError.reason === "rateLimit" ? "Not refreshed: GitHub's hourly limit is used up." : `Not refreshed: ${refreshError.message || ERROR_TEXT.failed}`,
  }] : []),
  ...(isPasted ? [{ id: "pasted", text: "Your GitHub query runs as is. Scope and filters are off until you clear it.", action: null }] : []),
]);

// Under a list GitHub has more of; null when every match is loaded.
/** @param {Pick<import("../io/github.js").GithubView, "hasMore" | "shownCount" | "total" | "status">} view */
export const getMoreText = ({ hasMore, shownCount, total, status }) => (status === "ready" && hasMore && shownCount > 0 ? `Showing ${shownCount} of ${total}. Search to find the others.` : null);
