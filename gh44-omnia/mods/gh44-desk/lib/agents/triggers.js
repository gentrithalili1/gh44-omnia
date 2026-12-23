// The New agent box's attachments: every one is an inline token in the task. A token's text is what
// Claude gets (the task's value()), its label what the box shows. / @ and # typed at the cursor open
// a picker; a pasted GitHub PR or issue link becomes a token too. Pure, so tests/ can load it without Herdr.

import { AUTO_REPO, PR, ISSUE } from "./newAgent.js";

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
    // Paths match through getPathMatches, over their index.
    case "folder": return -1;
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

// How long past its exec timeout a loading list waits before it is read again (ms).
const LOAD_SLACK_MS = 2000;

// The items matching what is typed (skills, PRs and issues; paths use getPathMatches), best tier
// first; each tier keeps the items' order.
/** @param {{ items: TriggerItem[], typed: string, limit: number }} params @returns {TriggerItem[]} */
export function getTriggerMatches({ items, typed, limit }) {
  const q = typed.toLowerCase();
  if (!q) return items.slice(0, limit);
  /** @type {TriggerItem[][]} */
  const tiers = [[], [], []];
  for (const item of items) {
    const at = getTier({ item, q });
    if (at !== -1) tiers[at].push(item);
    if (tiers[0].length >= limit) break;
  }
  return tiers.flat().slice(0, limit);
}

// A repo's paths, folders (with a trailing /) first, then files. text: all of them lowercase, one
// per line; names: each one's last part, lowercase, each after a newline; starts and nameStarts:
// where each line starts in them. Matching only uses indexOf on these (native and fast; Herdr's
// regex engine is too slow to scan megabytes inside its slice budget).
/** @typedef {{ paths: string[], text: string, starts: number[], names: string, nameStarts: number[] }} PathIndex */

// Paths handled per step of readRepoPathSteps: Herdr stops a script slice that runs past about
// 50-100 ms, and a big repo has tens of thousands of files.
const PATH_CHUNK = 2000;
// The most hits one keystroke looks at in a tier: bounds a common letter in a big repo.
const PATH_SCAN_MAX = 1500;
// What can come right before a word inside a path.
const PATH_WORD_BEFORE = "/-_. ";

// A repo's @ index from `git ls-files`, a chunk at a time: the caller awaits between steps (yield),
// so no slice runs long. Folders, then files, each sorted.
/** @param {string} stdout @param {{ chunk?: number }} [options] @returns {Generator<void, PathIndex, void>} */
export function* readRepoPathSteps(stdout, { chunk = PATH_CHUNK } = {}) {
  const lines = stdout.split("\n");
  /** @type {string[]} */
  const files = [];
  /** @type {Set<string>} */
  const folders = new Set();
  for (let from = 0; from < lines.length; from += chunk) {
    for (const line of lines.slice(from, from + chunk)) {
      const file = line.trim();
      if (!file) continue;
      files.push(file);
      // Each folder above the file, deepest first, until one is known (its parents are too).
      for (let i = file.lastIndexOf("/"); i > 0; i = file.lastIndexOf("/", i - 1)) {
        const folder = file.slice(0, i + 1);
        if (folders.has(folder)) break;
        folders.add(folder);
      }
    }
    yield;
  }
  // git already sorts; the plain sort keeps that true for any input (a comparator sort is too slow).
  files.sort();
  yield;
  const paths = [...[...folders].sort(), ...files];
  /** @type {string[]} */
  const textPieces = [];
  /** @type {string[]} */
  const namePieces = [];
  /** @type {number[]} */
  const starts = [];
  /** @type {number[]} */
  const nameStarts = [];
  let at = 0;
  let nameAt = 0;
  for (let from = 0; from < paths.length; from += chunk) {
    const lower = paths.slice(from, from + chunk).map((p) => p.toLowerCase());
    for (const line of lower) {
      const name = line.slice(line.lastIndexOf("/", line.length - 2) + 1);
      starts.push(at);
      at += line.length + 1;
      nameStarts.push(nameAt + 1);
      nameAt += name.length + 1;
      namePieces.push(name);
    }
    textPieces.push(lower.join("\n"));
    yield;
  }
  return { paths, text: textPieces.join("\n"), starts, names: `\n${namePieces.join("\n")}`, nameStarts };
}

// readRepoPathSteps run to the end in one go: for small inputs and tests.
/** @param {string} stdout @returns {PathIndex} */
export function readRepoPaths(stdout) {
  const steps = readRepoPathSteps(stdout);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** @param {string} path @returns {TriggerItem} */
const toPathItem = (path) => ({ kind: path.endsWith("/") ? "folder" : "file", value: path, title: "" });

// The line holding a text offset: the last start at or before it.
/** @param {{ starts: number[], offset: number }} params */
const lineAt = ({ starts, offset }) => {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
};

// The paths matching what is typed, at most limit, best tier first, each tier in the index's
// order: the name starts with it, then a word in the path does (after / - _ . or a space), then
// the path holds it, then holds its letters in order ("nag" in "newagent.js"). Each tier is a run
// of indexOf calls that stops at limit, and looks at PATH_SCAN_MAX hits at most.
/** @param {{ index: PathIndex, typed: string, limit: number }} params @returns {TriggerItem[]} */
export function getPathMatches({ index, typed, limit }) {
  const q = typed.toLowerCase();
  if (!q) return index.paths.slice(0, limit).map(toPathItem);
  const { text, starts, names, nameStarts } = index;
  /** @type {Set<number>} */
  const found = new Set();
  const isFull = () => found.size >= limit;
  // 0: names starting with q.
  for (let o = names.indexOf(`\n${q}`), n = 0; o !== -1 && !isFull() && n < PATH_SCAN_MAX; o = names.indexOf(`\n${q}`, o + 1), n += 1) {
    found.add(lineAt({ starts: nameStarts, offset: o + 1 }));
  }
  // 1 and 2 in one pass over q's places: a word start first, the rest after.
  /** @type {number[]} */
  const inside = [];
  for (let o = text.indexOf(q), n = 0; o !== -1 && !isFull() && n < PATH_SCAN_MAX; o = text.indexOf(q, o + 1), n += 1) {
    const line = lineAt({ starts, offset: o });
    if (found.has(line)) continue;
    const before = o === starts[line] ? "/" : text[o - 1];
    if (PATH_WORD_BEFORE.includes(before)) found.add(line);
    else if (inside.length < limit) inside.push(line);
  }
  for (const line of inside) if (!isFull()) found.add(line);
  // 3: letters in order inside one line, from each place of the first letter.
  const [first, ...more] = q;
  for (let o = text.indexOf(first), n = 0; o !== -1 && !isFull() && n < PATH_SCAN_MAX; n += 1) {
    const line = lineAt({ starts, offset: o });
    const end = line + 1 < starts.length ? starts[line + 1] - 1 : text.length;
    // The rest of the letters inside this line only: a search in text would run on past it.
    const rest = text.slice(o + 1, end);
    let at = -1;
    const hasAll = more.every((c) => (at = rest.indexOf(c, at + 1)) !== -1);
    if (hasAll) found.add(line);
    // On to the next line: one match per line is enough.
    o = text.indexOf(first, end);
  }
  return [...found].map((i) => toPathItem(index.paths[i]));
}

/** @type {Record<string, LinkState>} */
const LINK_STATES = { OPEN: "open", MERGED: "merged", CLOSED: "closed" };

// A gh state (OPEN, MERGED, CLOSED) as a token's dot reads it; null for anything else.
/** @param {unknown} state @returns {LinkState | null} */
const readLinkState = (state) => (typeof state === "string" ? LINK_STATES[state.toUpperCase()] ?? null : null);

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
// URL, a #number's digits, a note's words, an image's PNG file. root: the repo's folder, so its files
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
    // Its text names its file: the task carries it even when the token turns back into text.
    case "image": return { id: `image:${number}`, text: `[Image #${number}: ${value}]`, label: `[Image #${number}]` };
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

// The next pasted image's number in this task: one more than the highest [Image #n] in its text.
/** @param {string} text */
export const getNextImageNumber = (text) => Math.max(0, ...[...text.matchAll(IMAGE_NUMBER)].map((m) => Number(m[1]))) + 1;

const IMAGE_NUMBER = /\[Image #(\d+)/g;
const GITHUB_RUN = /https:\/\/github\.com\/\S+/g;

/** @param {{ a: InputRange, b: InputRange }} params */
export const overlaps = ({ a, b }) => a.start < b.end && b.start < a.end;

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
