// Pure, so tests/ can load it.
// What parts/github*.js draw and step through, over io/github.js's GithubView: the list's children
// in order, the keyboard's stops, a title cut at its marked words, and what shows in place of a list.

import { getAge, getAgentStatus } from "./githubList.js";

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

/** @type {Record<import("./githubNews.js").GithubNewsKind, string>} */
const NEWS_WORDS = {
  asked: "asked you", askedAgain: "asked again", commented: "commented", replied: "replied", approved: "approved", changesRequested: "wants changes",
};
/** @param {LinePart[]} parts */
const toLineText = (parts) => parts.map((p, i) => `${i === 0 ? "" : p.isJoined ? " " : " · "}${p.text}`).join("");

// A name up to this long stays whole beside a team's, which gives way for it.
const NAME_WHOLE = 14;
/** @typedef {import("./githubList.js").GithubPart & { canGive?: boolean, isJoined?: boolean, state?: string }} LinePart isJoined: goes on from the part before, with no dot between. canGive: cut with … when the line is too narrow. state: an agent's, drawn as its mark. */
/** @typedef {{ person: { name: string, avatar: string | null }, head: LinePart[], tail: LinePart[], hasFacts: boolean, text: string, isNew: boolean }} RowLine */

// A row's second line, after the picture of the person it names. head always shows; tail drops from its
// end when there is no room. Who opened the PR and its number, then its age, with its size and labels
// after it (hasFacts). A start under way says its step there; an agent on it takes their place, and so does news, with its own time; on a PR
// an agent has, news only until it is seen. text: why the PR is where it is, for the icon's tip and VoiceOver.
/** @param {{ row: GithubRow, now: number }} params @returns {RowLine} */
export const getRowLine = ({ row, now }) => {
  const { news, reason, typeId, action, agent } = row;
  const number = { text: `#${row.number}`, tone: null };
  const author = { name: row.author, avatar: row.avatar };
  const name = { text: row.author, tone: null, canGive: true };
  if (row.step) {
    return { person: author, head: [name, { text: row.step, tone: "working", state: "working", canGive: true }], tail: [number], hasFacts: false, text: row.step, isNew: false };
  }
  const isAgent = action.kind === "agent" && agent !== null;
  if (isAgent && !news?.isNew) {
    return { person: author, head: [name, { ...getAgentStatus({ agent, now }), state: agent.state }], tail: [number], hasFacts: false, text: toLineText(reason), isNew: false };
  }
  if (!news) {
    return { person: author, head: [name, number], tail: row.age ? [{ text: row.age, tone: null }] : [], hasFacts: true, text: toLineText(reason), isNew: false };
  }
  // The news is the state: said once, in its color.
  const isState = (typeId === "myApproved" && news.kind === "approved") || (typeId === "myChangesRequested" && news.kind === "changesRequested");
  const toned = isAgent ? [] : reason.filter((p) => p.tone !== null);
  const states = [...(isState ? [] : toned), ...(typeId === "myApproved" && row.pr.ci === "pending" ? [{ text: "checks running", tone: null }] : [])];
  // The green check beside the title says a good state; the red icon stands for several, so those keep their words.
  const shownStates = states.filter((p) => p.tone !== "done");
  const tone = isState ? toned[0]?.tone ?? null : null;
  const age = getAge({ iso: news.at, now });
  /** @type {LinePart[]} */
  const head = [
    { text: news.by, tone, canGive: !news.team || news.by.length > NAME_WHOLE },
    { text: news.team ? "asked" : NEWS_WORDS[news.kind], tone, isJoined: true },
    ...(news.team ? [{ text: news.team, tone, canGive: true, isJoined: true }] : []),
  ];
  const when = age ? [{ text: age, tone: null }] : [];
  return {
    person: { name: news.by, avatar: news.avatar }, hasFacts: false, text: toLineText([...head, ...when, ...states]),
    // A team's name gives way before the time goes.
    head: news.team ? [...head, ...when] : head, tail: [...(news.team ? [] : when), number, ...shownStates], isNew: news.isNew,
  };
};

// About what a label takes: its letters, and its dot, padding and the gap after it.
const LABEL_W = { letter: 7, rest: 30 };
// Labels in rows no wider than width: a box that wraps by itself is measured one row high, and the rest spills out.
/** @template {{ name: string }} T @param {{ labels: T[], width: number }} params @returns {T[][]} */
export const getLabelRows = ({ labels, width }) => {
  /** @type {T[][]} */
  const rows = [];
  let left = 0;
  for (const label of labels) {
    const own = label.name.length * LABEL_W.letter + LABEL_W.rest;
    if (rows.length === 0 || own > left) {
      rows.push([]);
      left = width;
    }
    rows[rows.length - 1].push(label);
    left -= own;
  }
  return rows;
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
