// Pure, so tests/ can load it.
// The GitHub panel tab's list: whose move each PR is (six groups), a row's one-line reason, and
// what its button does. Needs you comes first, new news
// on top of it (githubNews.js); the default sort puts a group's most pressing type on top.
import { getMyReviewState, getReplies, getUnresolvedThreads } from "../lib/omnia/filters.js";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "../lib/omnia/time.js";
import { plural } from "../lib/omnia/guards.js";
import { getPrNews } from "./githubNews.js";
import { OPEN_CHOICE, OPEN_LABEL, getGithubType, getGithubTypeId, getGithubTypeRank, getTypeChoice } from "./githubTypes.js";

/** @typedef {import("./githubTypes.js").GithubPr} GithubPr */
/** @typedef {import("./githubTypes.js").GithubTypeId} GithubTypeId */
/** @typedef {"needs" | "agent" | "team" | "wait" | "draft" | "rest"} GithubGroupId */
// The agent on a PR. state: a Desk state (model/states.js); since: ms, null when unknown.
/** @typedef {{ id: string, name: string, state: string, since: number | null, space: string | null }} GithubAgent */
// A piece of the reason line, drawn joined by " · ". tone: a color role, null for the line's own color.
/** @typedef {{ text: string, tone: string | null }} GithubPart */
// kind agent: go to it. run: start the skill. open: the page at url. starting: a start is under way.
/** @typedef {{ kind: "agent" | "run" | "open" | "starting", label: string, tip: string, skill: string | null, url: string }} GithubAction */
// news: the latest thing someone else did that concerns me: { kind: "asked" | "askedAgain" | "commented" | "replied" | "approved" | "changesRequested",
// by, avatar, at (ISO), team (the team of mine that was asked, else null), isNew (not seen yet) } | null
// step: what a start is at, "Fetching…", until its tab is open.
// avatar: a picture's image() path, null while it is missing. age: the PR's, "2d". A label's color: "#rrggbb" from GitHub.
/**
 * @typedef {{ id: string, number: number, title: string, url: string, typeId: GithubTypeId, typeLabel: string, icon: string, tone: string,
 *   author: string, avatar: string | null, age: string | null, additions: number, deletions: number, labels: { name: string, color: string | null }[], group: GithubGroupId, reason: GithubPart[], agent: GithubAgent | null, action: GithubAction, step: string | null,
 *   news: (import("./githubNews.js").GithubNews & { avatar: string | null }) | null, pr: GithubPr }} GithubRow
 */
/** @typedef {{ id: GithubGroupId, label: string, count: number, isFolded: boolean, rows: GithubRow[] }} GithubGroup */

/** @type {{ id: GithubGroupId, label: string }[]} */
export const GITHUB_GROUPS = [
  { id: "needs", label: "Needs you" },
  { id: "agent", label: "Agents on it" },
  { id: "team", label: "For your team" },
  { id: "wait", label: "Waiting on others" },
  { id: "draft", label: "Drafts" },
  { id: "rest", label: "Everyone else" },
];

// The sort that also orders a group by type; any other sort is kept as it is.
const TYPE_ORDERED_SORT = "newest";

/** @param {number} ms "12m", "2h", "3d" */
export const formatElapsed = (ms) => {
  if (ms < HOUR_MS) return `${Math.max(1, Math.floor(ms / MINUTE_MS))}m`;
  return ms < DAY_MS ? `${Math.floor(ms / HOUR_MS)}h` : `${Math.floor(ms / DAY_MS)}d`;
};

// How long ago an ISO date was; null for none or a bad one.
/** @param {{ iso: string | null | undefined, now: number }} params */
export const getAge = ({ iso, now }) => {
  const at = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(at) ? formatElapsed(now - at) : null;
};

// "ana", "ana and bo", "ana, bo and cy". Herdr's runtime has no Intl.
/** @param {string[]} names */
const formatNames = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** @type {Record<string, string>} */
const AGENT_WORD = { working: "working", quiet: "quiet", needs: "needs you", blocked: "blocked", done: "done", idle: "idle" };
/** @type {Record<string, string>} */
const AGENT_TONE = { working: "working", quiet: "working", needs: "needsText", blocked: "blockedText", done: "done", idle: "textSubtle" };
// States worth a time: how long it works or waits.
const TIMED_STATES = ["working", "quiet", "needs", "blocked"];

// "working 25m", in its color.
/** @param {{ agent: GithubAgent, now: number }} params @returns {GithubPart} */
export const getAgentStatus = ({ agent, now }) => {
  const elapsed = agent.since !== null && TIMED_STATES.includes(agent.state) ? ` ${formatElapsed(now - agent.since)}` : "";
  return { text: `${AGENT_WORD[agent.state] ?? agent.state}${elapsed}`, tone: AGENT_TONE[agent.state] ?? null };
};

// A done agent leaves the PR to its type again, as in the old GitHub tab.
/** @param {GithubAgent | null} agent */
const isOnIt = (agent) => agent !== null && agent.state !== "done";

// Whose move a PR is; mine while its news is new. An approved PR whose checks still run waits, as in the old GitHub tab.
/** @param {{ pr: GithubPr, login: string | null, teams: string[], agent: GithubAgent | null, isNews: boolean, typeId: GithubTypeId }} params @returns {GithubGroupId} */
const getGithubGroupId = ({ pr, login, teams, agent, isNews, typeId }) => {
  if (isNews) return "needs";
  if (isOnIt(agent)) return "agent";
  if (pr.isDraft) return "draft";
  switch (typeId) {
    case "myPullRequest":
      return "wait";
    case "myApproved":
      return pr.ci === "pending" ? "wait" : "needs";
    case "othersPullRequest":
      if (login && pr.requestedUsers.includes(login)) return "needs";
      return pr.requestedTeams.some((t) => teams.includes(t.value)) ? "team" : "rest";
    case "myConflicts":
    case "myChecksFailing":
    case "myChangesRequested":
    case "myUnresolvedComments":
    case "myDraft":
    case "othersReadyToApprove":
    case "othersReplied":
      return "needs";
    default: {
      /** @type {never} */
      const unknownType = typeId;
      throw new Error(`unknown PR type: ${unknownType}`);
    }
  }
};

/** @param {string} text @param {string | null} [tone] @returns {GithubPart} */
const part = (text, tone = null) => ({ text, tone });

/** @param {{ pr: GithubPr, login: string | null, typeId: GithubTypeId }} params @returns {GithubPart[]} */
const getTypeReason = ({ pr, login, typeId }) => {
  switch (typeId) {
    case "myConflicts": return [part("Conflicts", "blockedText")];
    case "myChecksFailing": return [part("Checks failing", "blockedText")];
    case "myChangesRequested": return [part("Changes requested", "blockedText")];
    case "myUnresolvedComments": return [part(plural({ count: getUnresolvedThreads({ pr, login }).length, word: "open comment" }), "blockedText")];
    case "myApproved": return pr.ci === "pending" ? [part("Approved", "done"), part("checks running")] : [part("Ready to merge", "done")];
    case "myDraft": return [part("Draft")];
    case "myPullRequest": {
      if (pr.ci === "pending") return [part("Checks running")];
      const asked = pr.requestedUsers[0] ?? pr.requestedTeams[0]?.label;
      return [part(asked ? `Waiting for ${asked}` : "No reviewer yet")];
    }
    case "othersReadyToApprove": return [part(pr.author), part("ready to approve", "done")];
    case "othersReplied": return [part(`${formatNames([...new Set(getReplies({ pr, login }).map((t) => t.last?.author ?? ""))])} replied`)];
    case "othersPullRequest": return [
      part(pr.author),
      ...(getMyReviewState({ pr, login }) === "rereview" ? [part("again")] : []),
      ...(pr.ci === "failing" ? [part("checks failing", "blockedText")] : []),
    ];
    default: {
      /** @type {never} */
      const unknownType = typeId;
      throw new Error(`unknown PR type: ${unknownType}`);
    }
  }
};

// The newest reply to me: a replied PR opens there, not at its top.
/** @param {{ pr: GithubPr, login: string | null, typeId: GithubTypeId }} params */
const getOpenUrl = ({ pr, login, typeId }) => {
  if (typeId !== "othersReplied") return pr.url;
  const replies = getReplies({ pr, login }).flatMap((t) => (t.last ? [t.last] : []));
  return replies.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.url || pr.url;
};

// skills: the installed skills' names; null while they are not listed, and then every one counts.
/** @param {{ pr: GithubPr, choice: string, agent: GithubAgent | null, skills: string[] | null, step: string | null, openUrl: string }} params @returns {GithubAction} */
const getAction = ({ pr, choice, agent, skills, step, openUrl }) => {
  // Before the rest: any skill may be starting, whatever the type's own is.
  if (step) return { kind: "starting", label: step, tip: `${step.replace("…", "")} for #${pr.number}`, skill: null, url: pr.url };
  if (agent && isOnIt(agent)) return { kind: "agent", label: "Go to agent", tip: `Go to ${agent.name}`, skill: null, url: pr.url };
  if (choice === OPEN_CHOICE) return { kind: "open", label: "Open", tip: OPEN_LABEL, skill: null, url: openUrl };
  if (skills && !skills.includes(choice)) return { kind: "open", label: "Open", tip: `${OPEN_LABEL} (/${choice} is not installed)`, skill: null, url: openUrl };
  return { kind: "run", label: choice, tip: `Run /${choice} on #${pr.number}`, skill: choice, url: pr.url };
};

/**
 * @param {{ pr: GithubPr, login: string | null, teams: string[], agent: GithubAgent | null, savedSkills: unknown, skills: string[] | null,
 *   step?: string | null, seen: Parameters<typeof getPrNews>[0]["seen"], now: number, getAvatar?: (login: string) => string | null }} params
 * @returns {GithubRow}
 */
export const getGithubRow = ({ pr, login, teams, agent, savedSkills, skills, step = null, seen, now, getAvatar = () => null }) => {
  const news = getPrNews({ pr, teams, seen });
  const typeId = getGithubTypeId({ pr, login });
  const type = getGithubType(typeId);
  const age = getAge({ iso: pr.createdAt, now });
  const reason = agent && isOnIt(agent)
    ? [part(agent.name), getAgentStatus({ agent, now })]
    : [...getTypeReason({ pr, login, typeId }), ...(age ? [part(age)] : [])];
  return {
    id: pr.id, number: pr.number, title: pr.title, url: pr.url, typeId, typeLabel: type.label, icon: type.icon, tone: type.tone,
    author: pr.author, avatar: getAvatar(pr.author), age, additions: pr.additions, deletions: pr.deletions,
    labels: pr.labels.map((name) => ({ name, color: pr.labelColors[name] ?? null })),
    group: getGithubGroupId({ pr, login, teams, agent, isNews: news?.isNew === true, typeId }), reason, agent, news: news && { ...news, avatar: getAvatar(news.by) },
    action: getAction({ pr, agent, skills, step, choice: getTypeChoice({ saved: savedSkills, typeId }), openUrl: getOpenUrl({ pr, login, typeId }) }), step, pr,
  };
};

/** @param {GithubRow} row 0: no news, or seen. */
const getNewsTime = ({ news }) => (news?.isNew ? Date.parse(news.at) : 0);

// The rows in their groups, empty groups left out. Newest first also puts a group's most pressing
// type on top; Needs you starts with the new news, latest first. While the list is narrowed no group stays folded, so no match hides.
// order: every group's id (githubOrder.js).
/** @param {{ rows: GithubRow[], sort: string, fold: Record<string, boolean>, isNarrowed: boolean, order?: GithubGroupId[] }} params @returns {GithubGroup[]} */
export const getGithubGroups = ({ rows, sort, fold, isNarrowed, order = GITHUB_GROUPS.map((g) => g.id) }) => order.flatMap((id) => {
  const label = GITHUB_GROUPS.find((g) => g.id === id)?.label ?? "";
  const own = rows.filter((r) => r.group === id);
  if (own.length === 0) return [];
  if (sort === TYPE_ORDERED_SORT) own.sort((a, b) => getGithubTypeRank(a.typeId) - getGithubTypeRank(b.typeId));
  if (id === "needs") own.sort((a, b) => getNewsTime(b) - getNewsTime(a));
  return [{ id, label, count: own.length, isFolded: fold[id] === true && !isNarrowed, rows: own }];
});

// The label Desk (and any agent, `hc label … link.pr=<url>`) puts on an agent that works on a PR.
export const PR_LABEL = "link.pr";
// Most urgent first, as the old GitHub tab picks one of several.
const AGENT_RANK = ["needs", "blocked", "done", "working", "quiet", "idle"];
/** @param {{ agent: GithubAgent, other: GithubAgent }} params */
const isMoreUrgent = ({ agent, other }) => AGENT_RANK.indexOf(agent.state) < AGENT_RANK.indexOf(other.state);

/** @param {string} url */
const toUrlKey = (url) => url.replace(/\/+$/, "").toLowerCase();

// Finds the agent on a PR: labelled with it, or on its branch in a worktree of the PR's repo. One in
// the main checkout works on whatever it was asked, so its branch says nothing; nor does a fork's
// branch name, often main. worktreeOf: the repo its folder is a linked worktree of, else null. The
// agents are gone through once, not for every PR.
/**
 * @param {{ repo: string,
 *   members: { id: string, name: string, state: string, since: number | null, space: string | null, branch: string | null, worktreeOf: string | null, labels: Record<string, string> }[] }} params
 * @returns {(pr: Pick<GithubPr, "url" | "branch" | "isFork">) => GithubAgent | null}
 */
export const makePrAgentFinder = ({ repo, members }) => {
  /** @type {Map<string, GithubAgent>} */
  const byUrl = new Map();
  /** @type {Map<string, GithubAgent>} */
  const byBranch = new Map();
  /** @param {{ to: Map<string, GithubAgent>, key: string, agent: GithubAgent }} params */
  const add = ({ to, key, agent }) => {
    const other = to.get(key);
    if (!other || isMoreUrgent({ agent, other })) to.set(key, agent);
  };
  for (const { id, name, state, since, space, branch, worktreeOf, labels } of members) {
    const agent = { id, name, state, since, space };
    const linked = labels[PR_LABEL];
    // An agent linked to another PR works on that one, whatever branch its folder is on.
    if (linked && linked !== "none") add({ to: byUrl, key: toUrlKey(linked), agent });
    else if (branch && worktreeOf === repo) add({ to: byBranch, key: branch, agent });
  }
  return (pr) => {
    const linked = byUrl.get(pr.url.toLowerCase()) ?? null;
    const onBranch = pr.isFork ? null : byBranch.get(pr.branch) ?? null;
    return linked && onBranch ? (isMoreUrgent({ agent: onBranch, other: linked }) ? onBranch : linked) : linked ?? onBranch;
  };
};
