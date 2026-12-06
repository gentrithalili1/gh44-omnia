// The New agent box's attachments: every one is an inline token in the task. A token's text is what
// Claude gets (the task's value()), its label what the box shows. / @ and # typed at the cursor open
// a picker; a pasted GitHub PR or issue link becomes a token too. Pure, so tests/ can load it without Herdr.

import { AUTO_REPO, PR, ISSUE, IMAGE_ID } from "./newAgent.js";

/** @typedef {"/" | "@" | "#"} Trigger */

// The trigger word right before the cursor: / then a skill name, @ then a path, # then a number or
// words. At the start of the text or after whitespace, with no space in what is typed.
const TRIGGER_WORD = /(?:^|\s)(\/[\w:.-]*|@\S*|#[\w./-]*)$/;

// The / @ or # word being typed right before the cursor: its trigger, where it starts and what
// follows it; null when none. A # opens only on nothing or a letter or digit: "# " stays a heading.
/** @param {{ text: string, cursor: number }} params @returns {{ trigger: Trigger, start: number, typed: string } | null} */
export function getTriggerQuery({ text, cursor }) {
  const m = TRIGGER_WORD.exec(text.slice(0, cursor));
  if (!m) return null;
  /** @type {Trigger} */
  const trigger = m[1][0] === "/" ? "/" : m[1][0] === "@" ? "@" : "#";
  const typed = m[1].slice(1);
  if (trigger === "#" && typed && !/^[a-z0-9]/i.test(typed)) return null;
  return { trigger, start: cursor - m[1].length, typed };
}

// number: a bare #51 row, for a PR or issue the list doesn't have (or gh can't list).
/** @typedef {"skill" | "file" | "folder" | "pr" | "issue" | "number"} PickKind */
/** @typedef {"open" | "merged" | "closed"} LinkState */
// A picker row: its kind, the value its token is made of (a skill's name, a repo path, a link's URL)
// and a title (a skill's description, a link's title). A PR or issue has its number and state too.
/** @typedef {{ kind: PickKind, value: string, title: string, number?: number, state?: LinkState }} TriggerItem */

// Where a name's words start: after - _ : . / or a space, and at a capital in camelCase.
const WORD_START = /(?:^|[-_:./\s])([a-z0-9])|([A-Z])/g;

/** @param {{ text: string, q: string }} params q lowercase */
const hasWordStart = ({ text, q }) => [...text.matchAll(WORD_START)]
  .some((m) => text.slice(m.index + (m[1] ? m[0].length - 1 : 0)).toLowerCase().startsWith(q));

// q's letters in text in order, others between: "nag" in "newAgent.js".
/** @param {{ text: string, q: string }} params */
const hasLettersInOrder = ({ text, q }) => {
  let at = 0;
  for (const c of text.toLowerCase()) if (c === q[at]) at += 1;
  return at === q.length;
};

/** @param {string} path */
const nameOf = (path) => path.replace(/\/$/, "").split("/").pop() ?? path;

// An item's tier for what is typed (0 best), or -1 when it doesn't match. A skill by its name; a file
// or folder by its name's start, then its path, then its letters in order; a PR or issue by its
// number's start or its title.
/** @param {{ item: TriggerItem, q: string }} params */
const getTier = ({ item, q }) => {
  switch (item.kind) {
    case "skill": {
      const name = item.value.toLowerCase();
      if (name.startsWith(q)) return 0;
      if (hasWordStart({ text: item.value, q })) return 1;
      return name.includes(q) ? 2 : -1;
    }
    case "file":
    case "folder": {
      if (nameOf(item.value).toLowerCase().startsWith(q)) return 0;
      if (hasWordStart({ text: item.value, q })) return 1;
      if (item.value.toLowerCase().includes(q)) return 2;
      return hasLettersInOrder({ text: item.value, q }) ? 3 : -1;
    }
    case "pr":
    case "issue": {
      if (String(item.number ?? "").startsWith(q) || item.title.toLowerCase().startsWith(q)) return 0;
      if (hasWordStart({ text: item.title, q })) return 1;
      return item.title.toLowerCase().includes(q) ? 2 : -1;
    }
    case "number": return item.value.startsWith(q) ? 0 : -1;
    default: {
      /** @type {never} */
      const unknownKind = item.kind;
      return unknownKind;
    }
  }
};

const TIERS = [0, 1, 2, 3];
// How long past its exec timeout a loading list waits before it is read again (ms).
const LOAD_SLACK_MS = 2000;

// The items matching what is typed, best tier first; each tier keeps the items' order.
/** @param {{ items: TriggerItem[], typed: string, limit: number }} params @returns {TriggerItem[]} */
export function getTriggerMatches({ items, typed, limit }) {
  const q = typed.toLowerCase();
  const ranked = items.map((item) => ({ item, at: getTier({ item, q }) })).filter((x) => x.at !== -1);
  return TIERS.flatMap((at) => ranked.filter((x) => x.at === at).map((x) => x.item)).slice(0, limit);
}

// A repo's @ rows from `git ls-files`: its folders (each with a trailing /), then its files, sorted.
/** @param {string} stdout @returns {TriggerItem[]} */
export function readRepoPaths(stdout) {
  const files = stdout.split("\n").map((l) => l.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b));
  /** @type {Set<string>} */
  const folders = new Set();
  for (const file of files) {
    const parts = file.split("/").slice(0, -1);
    parts.forEach((_p, i) => folders.add(`${parts.slice(0, i + 1).join("/")}/`));
  }
  return [
    ...[...folders].sort((a, b) => a.localeCompare(b)).map((value) => ({ kind: /** @type {const} */ ("folder"), value, title: "" })),
    ...files.map((value) => ({ kind: /** @type {const} */ ("file"), value, title: "" })),
  ];
}

/** @type {Record<string, LinkState>} */
const LINK_STATES = { OPEN: "open", MERGED: "merged", CLOSED: "closed" };

// A gh state (OPEN, MERGED, CLOSED) as a token's dot reads it; null for anything else.
/** @param {unknown} state @returns {LinkState | null} */
export const readLinkState = (state) => (typeof state === "string" ? LINK_STATES[state.toUpperCase()] ?? null : null);

/** @param {{ json: string, kind: "pr" | "issue" }} params @returns {TriggerItem[]} */
const readLinks = ({ json, kind }) => {
  /** @type {unknown} */
  let parsed = [];
  try { parsed = JSON.parse(json || "[]"); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((x) => {
    if (!x || typeof x.url !== "string" || typeof x.number !== "number") return [];
    const state = readLinkState(x.state);
    return [{ kind, value: x.url, title: typeof x.title === "string" ? x.title : "", number: x.number, ...(state ? { state } : {}) }];
  });
};

// A repo's # rows from `gh pr list` and `gh issue list` (--json number,title,state,url): its PRs, then its issues.
/** @param {{ prs: string, issues: string }} params @returns {TriggerItem[]} */
export const readLinkList = ({ prs, issues }) => [...readLinks({ json: prs, kind: "pr" }), ...readLinks({ json: issues, kind: "issue" })];

/** @typedef {import("gpui-base").InlineToken} InlineToken */
/** @typedef {import("gpui-base").InlineTokenSpan} InlineTokenSpan */
/** @typedef {import("gpui-base").InputRange} InputRange */
// A token's kind, the start of its id (<kind>:<value>). number: a bare #51, typed without the list.
/** @typedef {"skill" | "file" | "folder" | "pr" | "issue" | "number" | "docs" | "note" | "image"} TokenKind */
const TOKEN_KINDS = /** @type {const} */ (["skill", "file", "folder", "pr", "issue", "number", "docs", "note", "image"]);
// A note's label: "Note · " and its first words.
const NOTE_WORDS = 4;

// A path inside root as a repo path ("src/app.js"); outside it (or without a root), as given.
/** @param {{ path: string, root: string | null }} params */
const toRepoPath = ({ path, root }) => {
  const top = root?.replace(/\/+$/, "");
  return top && path.startsWith(`${top}/`) ? path.slice(top.length + 1) : path;
};

// A docs link's label: its host and the last part of its path.
/** @param {string} url */
const getDocsLabel = (url) => {
  const m = /^\w+:\/\/([^/?#]+)([^?#]*)/.exec(url);
  if (!m) return url;
  const last = m[2].split("/").filter(Boolean).pop();
  return last ? `${m[1]}/${last}` : m[1];
};

// A PR's or issue's label: #51, or owner/repo#51 when it is not the picked repo (Auto takes the link's).
/** @param {{ url: string, repo: string | null }} params */
const getLinkLabel = ({ url, repo }) => {
  const m = /github\.com\/([\w.-]+)\/([\w.-]+)\/(?:pull|issues)\/(\d+)/.exec(url);
  if (!m) return url;
  return !repo || repo === AUTO_REPO || repo === m[2] ? `#${m[3]}` : `${m[1]}/${m[2]}#${m[3]}`;
};

// The token for a pick. value: a skill's name, a path (absolute, or relative to the repo), a link's
// URL, a #number's digits, a note's words (an image has none: the box keeps its picture). root: the repo's folder, so its files
// read as repo paths. repo: the picked repo, for a link's label. number: an image's.
/** @param {{ kind: TokenKind, value: string, root?: string | null, repo?: string | null, number?: number }} params @returns {InlineToken} */
export function toToken({ kind, value, root = null, repo = null, number = 1 }) {
  switch (kind) {
    case "skill": return { id: `skill:${value}`, text: `/${value}`, label: `/${value}` };
    case "file": {
      const path = toRepoPath({ path: value, root });
      return { id: `file:${path}`, text: `@${path}`, label: nameOf(path) };
    }
    case "folder": {
      const path = `${toRepoPath({ path: value, root }).replace(/\/+$/, "")}/`;
      return { id: `folder:${path}`, text: `@${path}`, label: `${nameOf(path)}/` };
    }
    case "pr":
    case "issue": return { id: `${kind}:${value}`, text: value, label: getLinkLabel({ url: value, repo }) };
    case "number": return { id: `number:${value}`, text: `#${value}`, label: `#${value}` };
    case "docs": return { id: `docs:${value}`, text: value, label: getDocsLabel(value) };
    case "note": {
      const words = value.trim();
      return { id: `note:${words}`, text: `\n\nInstructions: ${words}`, label: `Note · ${words.split(/\s+/).slice(0, NOTE_WORDS).join(" ")}` };
    }
    case "image": return { id: `image:${number}`, text: `[Image #${number}]`, label: `[Image #${number}]` };
    default: {
      /** @type {never} */
      const unknownKind = kind;
      return unknownKind;
    }
  }
}

// A token's kind, from its id; null for a token this box didn't make.
/** @param {InlineToken} token @returns {TokenKind | null} */
export const getTokenKind = (token) => TOKEN_KINDS.find((k) => token.id.startsWith(`${k}:`)) ?? null;

// The next pasted image's number in this task: one more than the highest image token's.
/** @param {InlineTokenSpan[]} spans */
export const getNextImageNumber = (spans) => spans.reduce((max, s) => {
  const m = IMAGE_ID.exec(s.token.id);
  return m ? Math.max(max, Number(m[1])) : max;
}, 0) + 1;

const GITHUB_RUN = /https:\/\/github\.com\/\S+/g;

/** @param {{ a: InputRange, b: InputRange }} params */
const overlaps = ({ a, b }) => a.start < b.end && b.start < a.end;

// A GitHub PR or issue link that was just put in whole (all of it is in what changed from before to after)
// and touches the cursor: the whole link (a PR tab like /files with it), its kind and repo. null
// when none, or when it is part of a token (taken: the tokens' ranges).
/**
 * @param {{ before: string, after: string, cursor: number, taken?: InputRange[] }} params
 * @returns {{ range: InputRange, kind: "pr" | "issue", url: string, owner: string, repo: string, number: number } | null}
 */
export function findPastedGithubLink({ before, after, cursor, taken = [] }) {
  if (before === after) return null;
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const changed = { start: head, end: after.length - tail };
  for (const m of after.matchAll(GITHUB_RUN)) {
    const range = { start: m.index, end: m.index + m[0].length };
    // Pasted whole: the change holds all of it (typing one, or an edit inside one, is no paste).
    if (cursor < range.start || cursor > range.end || changed.start > range.start || changed.end < range.end) continue;
    if (taken.some((t) => overlaps({ a: range, b: t }))) continue;
    const pr = PR.exec(m[0]);
    const issue = ISSUE.exec(m[0]);
    const link = pr?.index === 0 ? { kind: /** @type {const} */ ("pr"), m: pr } : issue?.index === 0 ? { kind: /** @type {const} */ ("issue"), m: issue } : null;
    if (!link) continue;
    const owner = /github\.com\/([\w.-]+)\//.exec(link.m[0])?.[1] ?? "";
    return { range, kind: link.kind, url: link.m[0], owner, repo: link.m[1], number: Number(link.m[2]) };
  }
  return null;
}

/** @typedef {"passing" | "failing" | "pending"} LinkChecks */
const FAILED = ["FAILURE", "ERROR", "CANCELLED", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"];
const PASSED = ["SUCCESS", "NEUTRAL", "SKIPPED"];

// A PR's CI from gh's statusCheckRollup (check runs: conclusion; status contexts: state): failing
// when any failed, pending while any runs, else passing; null without checks.
/** @param {unknown} rollup @returns {LinkChecks | null} */
const readChecks = (rollup) => {
  if (!Array.isArray(rollup) || rollup.length === 0) return null;
  const results = rollup.map((c) => String(c?.conclusion || c?.state || "").toUpperCase());
  if (results.some((r) => FAILED.includes(r))) return "failing";
  return results.every((r) => PASSED.includes(r)) ? "passing" : "pending";
};

// A PR or issue as `gh pr view` / `gh issue view` (--json state,title[,statusCheckRollup]) tells
// it: its state, title and CI; null when gh's output is not that.
/** @param {string} stdout @returns {{ state: LinkState | null, title: string, checks: LinkChecks | null } | null} */
export function readLinkView(stdout) {
  /** @type {unknown} */
  let parsed = null;
  try { parsed = JSON.parse(stdout); } catch { return null; }
  if (!parsed || typeof parsed !== "object") return null;
  const view = /** @type {Record<string, unknown>} */ (parsed);
  return { state: readLinkState(view.state), title: typeof view.title === "string" ? view.title : "", checks: readChecks(view.statusCheckRollup) };
}

// The task as the box draws it: each token's label in place of its text, and the cursor where it
// lands then (after a token when it was in or after it). For where the cursor's line is.
/** @param {{ text: string, spans: InlineTokenSpan[], cursor: number }} params @returns {{ text: string, cursor: number }} */
export function getShownText({ text, spans, cursor }) {
  let shown = "";
  let at = 0;
  let shownCursor = cursor;
  for (const s of [...spans].sort((a, b) => a.range.start - b.range.start)) {
    const label = s.token.label ?? s.token.text;
    shown += text.slice(at, s.range.start) + label;
    if (cursor >= s.range.end) shownCursor -= s.range.end - s.range.start - label.length;
    else if (cursor > s.range.start) shownCursor = shown.length;
    at = s.range.end;
  }
  return { text: shown + text.slice(at), cursor: shownCursor };
}

// Whether a trigger's list should be read: never read, or stuck loading past its timeout plus slack
// (a read whose task never settled, such as one a mod reload stranded).
/** @param {{ list: { status: string, since?: number } | undefined, now: number, timeoutMs: number }} params */
export const shouldLoadList = ({ list, now, timeoutMs }) => !list || (list.status === "loading" && now - (list.since ?? 0) > timeoutMs + LOAD_SLACK_MS);
