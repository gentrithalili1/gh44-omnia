// Pure, so tests/ can load it.
// What parts/github*.js draw and step through, over io/github.js's GithubView: the list's children
// in order, the keyboard's stops, a title cut at its marked words, and what shows in place of a list.

import { getAge } from "./githubList.js";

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

// Where the lit PR stands: list, the filters it was seen under; index, among its group's rows; order, among all stops.
/** @typedef {{ list: string, key: string, group: string, index: number, order: number }} GithubPlace */
/** @param {{ stops: GithubStop[], at: string | null, list: string }} params @returns {GithubPlace | null} */
export const getPlace = ({ stops, at, list }) => {
  const order = stops.findIndex((s) => s.key === at);
  const stop = stops[order];
  if (stop?.kind !== "pr") return null;
  const { group } = stop.row;
  return { list, key: stop.key, group, index: stops.filter((s) => s.kind === "pr" && s.row.group === group).indexOf(stop), order };
};

// The lit stop once its PR went to another group or off the same list: the row now in its place, the
// group's last when it was the last, or what comes there with the group gone.
/** @param {{ stops: GithubStop[], at: string | null, list: string, place: GithubPlace | null }} params @returns {string | null} */
export const followPlace = ({ stops, at, list, place }) => {
  if (!place || place.key !== at || place.list !== list || stops.length === 0) return at;
  const own = stops.filter((s) => s.kind === "pr" && s.row.group === place.group);
  if (own.some((s) => s.key === at)) return at;
  const next = own[Math.min(place.index, own.length - 1)]
    ?? stops.find((s) => s.kind === "group" && s.group.id === place.group)
    ?? stops[Math.min(place.order, stops.length - 1)];
  return next.key;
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

/** @type {Record<import("./githubNews.js").GithubNewsKind, string>} */
const NEWS_WORDS = {
  asked: "asked you", askedAgain: "asked again", commented: "commented", replied: "replied", approved: "approved", changesRequested: "wants changes",
};
/** @param {LinePart[]} parts */
const toLineText = (parts) => parts.map((p, i) => `${i === 0 ? "" : p.isJoined ? " " : " · "}${p.text}`).join("");
const isMine = (/** @type {string} */ typeId) => typeId.startsWith("my");

// What gives way first on a line that is too narrow; what says nothing never does.
export const GIVE = { first: 3, next: 2, last: 1 };
/** @typedef {import("./githubList.js").GithubPart & { give?: number, isJoined?: boolean }} LinePart isJoined: goes on from the part before, with no dot between. */

// A row's second line. With news it says that, with its own time, beside the state of the PR (the toned
// parts of its reason: conflicts, checks failing); on a PR an agent has, only until it is seen.
// What happened and when always stay whole: the person's name gives way first, then the state (the
// row's icon still tells it), then a team's name. text: the whole line, for the tip and VoiceOver.
/** @param {{ row: GithubRow, now: number }} params @returns {{ parts: LinePart[], text: string, isAgent: boolean, isNew: boolean }} */
export const getRowLine = ({ row, now }) => {
  const { news, reason, typeId, action } = row;
  const isAgent = action.kind === "agent" && row.agent !== null;
  if (!news || (isAgent && !news.isNew)) {
    const shrinking = getShrinkingPart(reason);
    return { parts: reason.map((p, i) => (i === shrinking ? { ...p, give: GIVE.first } : p)), text: toLineText(reason), isAgent, isNew: false };
  }
  // The news is the state: said once, in its color.
  const isState = (typeId === "myApproved" && news.kind === "approved") || (typeId === "myChangesRequested" && news.kind === "changesRequested");
  const toned = isAgent ? [] : reason.filter((p) => p.tone !== null);
  const states = [...(isState ? [] : toned), ...(typeId === "myApproved" && row.pr.ci === "pending" ? [{ text: "checks running", tone: null }] : [])];
  const tone = isState ? toned[0]?.tone ?? null : null;
  /** @type {LinePart[]} */
  const said = [
    { text: news.by, tone, give: GIVE.first },
    { text: news.team ? "asked" : NEWS_WORDS[news.kind], tone, isJoined: true },
    ...(news.team ? [{ text: news.team, tone, give: GIVE.last, isJoined: true }] : []),
  ];
  const giving = states.map((p) => ({ ...p, give: GIVE.next }));
  const parts = isMine(typeId) && !isState ? [...giving, ...said] : [...said, ...giving];
  const age = getAge({ iso: news.at, now });
  const line = [...parts, ...(age ? [{ text: age, tone: null }] : [])];
  return { parts: line, text: toLineText(line), isAgent: false, isNew: news.isNew };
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
