// The GitHub panel tab's list and menus as they are drawn (model/githubPanel.js, model/githubMenus.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { followPlace, getGithubMessage, getGithubNotes, getGithubStops, getMoreText, getPlace, getRowLine, getShrinkingPart, getTitlePieces, stepGithubStop } from "../gh44-omnia/mods/gh44-desk/model/githubPanel.js";
import { getFilterMenu, getFilterOptions, getFirstIndex, getRepoGroups, getPickStrip, getScopeGroups, getScopeValue, getShownChips, readScopeValue, stepFoot, getRowMenuGroups, hasRowSearch, stepOption } from "../gh44-omnia/mods/gh44-desk/model/githubMenus.js";
import { getStopAt, getStopHolders, getStopName } from "../gh44-omnia/mods/gh44-desk/model/githubFocus.js";
import { DESK_GITHUB_DEFAULTS, NO_ASSIGNEE } from "../gh44-omnia/mods/gh44-desk/model/githubFilters.js";

const row = (/** @type {string} */ id) => /** @type {any} */ ({ id });
const GROUPS = /** @type {any[]} */ ([
  { id: "needs", label: "Needs you", count: 2, isFolded: false, rows: [row("a"), row("b")] },
  { id: "wait", label: "Waiting on others", count: 1, isFolded: true, rows: [row("c")] },
]);

test("the stops are the heads and the rows of open groups; steps hold at the ends", () => {
  const stops = getGithubStops(GROUPS);
  assert.deepEqual(stops.map((s) => s.key), ["group:needs", "pr:a", "pr:b", "group:wait"]);
  const step = (/** @type {string | null} */ at, /** @type {number} */ by) => stepGithubStop({ stops, at, step: by })?.key;
  assert.equal(step(null, 1), "pr:a", "the first PR, not its head");
  assert.equal(step(null, -1), "group:wait");
  assert.equal(step("pr:b", 1), "group:wait");
  assert.equal(step("group:wait", 1), "group:wait");
  assert.equal(step("group:needs", -1), "group:needs");
  assert.equal(step("pr:gone", 1), "pr:a");
  assert.equal(stepGithubStop({ stops: [], at: null, step: 1 }), null);
});

test("each head and open group has one Tab stop: the row last used, else its first", () => {
  const listed = (/** @type {string} */ id, /** @type {string} */ group) => /** @type {any} */ ({ id, group });
  const stops = getGithubStops(/** @type {any[]} */ ([
    { ...GROUPS[0], rows: [listed("a", "needs"), listed("b", "needs")] }, { ...GROUPS[1], isFolded: false, rows: [listed("c", "wait")] },
  ]));
  const holders = (/** @type {string | null} */ at) => Object.fromEntries(getStopHolders({ stops, at }));
  assert.deepEqual(holders(null), { "head:needs": "group:needs", "rows:needs": "pr:a", "head:wait": "group:wait", "rows:wait": "pr:c" });
  assert.equal(holders("pr:b")["rows:needs"], "pr:b");
  assert.equal(holders("pr:b")["rows:wait"], "pr:c");
  assert.equal(holders("pr:gone")["rows:needs"], "pr:a");
  for (const at of [null, "group:wait", "pr:b", "pr:gone"]) {
    for (const stop of stops) assert.equal(holders(at)[getStopName(stop)], getStopAt({ stops, name: getStopName(stop), at })?.key);
  }
});

test("typed words are marked in a title, any case, special characters too", () => {
  const cut = (/** @type {string} */ title, /** @type {string[]} */ words) => getTitlePieces({ title, words }).map((p) => (p.isMarked ? `[${p.text}]` : p.text)).join("");
  assert.equal(cut("Checkout: keep the promo", ["check", "checkout", "promo"]), "[Checkout]: keep the [promo]");
  assert.equal(cut("Fix (a+b)", ["(a+b)"]), "Fix [(a+b)]");
  assert.equal(cut("Cart cart", ["cart"]), "[Cart] [cart]");
  assert.equal(cut("Plain", []), "Plain");
});

test("the longest piece of a reason gives way, never the age", () => {
  const at = (/** @type {string[]} */ texts) => getShrinkingPart(texts.map((text) => ({ text })));
  assert.equal(at(["priya-s", "again", "checks failing", "1h"]), 2);
  assert.equal(at(["Draft", "a very long age"]), 0);
  assert.equal(at(["Draft"]), 0);
});

test("a row says its news with its own time, beside the PR's state; an agent's row only while it is new", () => {
  const now = Date.parse("2026-01-10T12:00:00Z");
  const red = { text: "Conflicts", tone: "blockedText" };
  const age = { text: "4d", tone: null };
  /** @param {Record<string, any>} rest @param {Record<string, any> | null} news */
  const line = (rest, news) => getRowLine({ now, row: /** @type {any} */ ({ typeId: "myConflicts", reason: [red, age], agent: null, action: { kind: "run" }, pr: { ci: "passing" }, news: news && { by: "ines-m", at: "2026-01-10T11:50:00Z", team: null, isNew: true, ...news }, ...rest }) });
  const said = (/** @type {ReturnType<typeof getRowLine>} */ l) => l.text;
  /** What gives way, first to last. @param {ReturnType<typeof getRowLine>} l */
  const giving = (l) => l.parts.filter((p) => p.give).sort((a, b) => Number(b.give) - Number(a.give)).map((p) => p.text);
  assert.equal(said(line({}, null)), "Conflicts · 4d");
  const mine = line({}, { kind: "commented" });
  assert.equal(said(mine), "Conflicts · ines-m commented · 10m");
  assert.deepEqual(giving(mine), ["ines-m", "Conflicts"], "never what happened or when");
  assert.deepEqual(giving(line({}, null)), ["Conflicts"]);
  assert.equal(mine.isNew, true);
  const others = { typeId: "othersPullRequest", reason: [{ text: "ines-m", tone: null }, { text: "checks failing", tone: "blockedText" }, age] };
  assert.equal(said(line(others, { kind: "askedAgain" })), "ines-m asked again · checks failing · 10m");
  assert.equal(said(line(others, { kind: "asked", team: "web" })), "ines-m asked web · checks failing · 10m");
  assert.deepEqual(giving(line(others, { kind: "asked", team: "web" })), ["ines-m", "checks failing", "web"]);
  const refused = line({ typeId: "myChangesRequested", reason: [{ text: "Changes requested", tone: "blockedText" }, age] }, { kind: "changesRequested" });
  assert.equal(said(refused), "ines-m wants changes · 10m");
  assert.deepEqual(refused.parts.slice(0, 2).map((p) => p.tone), ["blockedText", "blockedText"], "in the state's color");
  assert.equal(said(line({ typeId: "myApproved", reason: [{ text: "Approved", tone: "done" }, { text: "checks running", tone: null }, age], pr: { ci: "pending" } }, { kind: "approved" })), "ines-m approved · checks running · 10m");
  const onIt = { agent: { state: "working" }, action: { kind: "agent" }, reason: [{ text: "fixer", tone: null }, { text: "working 5m", tone: "working" }] };
  assert.equal(said(line(onIt, { kind: "commented", isNew: false })), "fixer · working 5m");
  assert.equal(said(line(onIt, { kind: "commented" })), "ines-m commented · 10m");
});

test("each state says what to do; a list or a load says nothing", () => {
  const view = { status: /** @type {any} */ ("ready"), reason: /** @type {string | null} */ (null), message: "", groups: /** @type {any[]} */ ([]), isNarrowed: false };
  assert.equal(getGithubMessage({ ...view, status: "loading" }), null);
  assert.equal(getGithubMessage({ ...view, groups: GROUPS }), null);
  assert.equal(getGithubMessage({ ...view, isNarrowed: true })?.action, "clear");
  assert.equal(getGithubMessage(view)?.action, null);
  assert.equal(getGithubMessage({ ...view, status: "notConnected", reason: "auth" })?.command, "gh auth login");
  assert.equal(getGithubMessage({ ...view, status: "notConnected", reason: "missing" })?.command, "brew install gh");
  assert.equal(getGithubMessage({ ...view, status: "error", reason: "failed", message: "HTTP 502" })?.text, "HTTP 502");
  assert.equal(getGithubMessage({ ...view, status: "error", reason: "rateLimit" })?.action, "retry");
  assert.equal(getGithubMessage({ ...view, status: "empty" })?.title, "No open pull requests");
  assert.equal(getGithubMessage({ ...view, status: "idle", reason: "noRepo" })?.title, "No GitHub repo");
});

test("notes over the list, and the line under one GitHub has more of", () => {
  assert.deepEqual(getGithubNotes({ status: "ready", refreshError: { reason: "failed", message: "timeout" }, isPasted: true }).map((n) => [n.id, n.action]), [["refresh", "retry"], ["pasted", null]]);
  assert.deepEqual(getGithubNotes({ status: "error", refreshError: null, isPasted: true }), []);
  assert.equal(getMoreText({ status: "ready", hasMore: true, shownCount: 100, total: 240 }), "Showing 100 of 240. Search to find the others.");
  assert.equal(getMoreText({ status: "ready", hasMore: false, shownCount: 4, total: 4 }), null);
});

test("the scope menu: scopes, saved sets with a ×, the set in use checked", () => {
  const scopes = [{ value: "all", label: "Pull requests" }, { value: "mine", label: "Authored by me" }];
  assert.deepEqual(getScopeGroups({ scopes, sets: [] }).map((g) => g.title), ["Show"]);
  const [, saved] = getScopeGroups({ scopes, sets: [{ id: "7", name: "Team", isActive: true }] });
  assert.equal(saved.options[0].isRemovable, true);
  assert.ok(existsSync(new URL(`../gh44-omnia/mods/gh44-desk/ui/icons/${saved.options[0].icon}.svg`, import.meta.url)));
  assert.equal(getScopeValue({ scope: "mine", activeSet: { id: "7", name: "Team" } }), saved.options[0].value);
  assert.deepEqual(readScopeValue(saved.options[0].value), { kind: "set", id: "7" });
  assert.deepEqual(readScopeValue(getScopeValue({ scope: "mine", activeSet: null })), { kind: "scope", id: "mine" });
  assert.equal(getRepoGroups({ repos: [{ value: "o/a", label: "a", isActive: true, isShown: true }] })[0].options[0].hint, "active agent");
});

const names = ["ana", "bo", "cy", "di", "ed", "flo", "gus", "hal"];
const DEFS = /** @type {any[]} */ ([
  { title: "Author", field: "authors", isMulti: true, hasAvatars: true, options: names.map((n) => ({ value: n, label: n })) },
  { title: "Assignee", field: "assignees", isMulti: true, hasAvatars: true, options: [{ value: NO_ASSIGNEE, label: "Assigned to nobody" }] },
  { title: "Sort", field: "sort", isMulti: false, hasAvatars: false, options: [{ value: "newest", label: "Newest" }, { value: "oldest", label: "Oldest" }] },
]);

test("a filter's options: checkboxes and discs for lists, neither for a choice", () => {
  const filters = { ...DESK_GITHUB_DEFAULTS, authors: ["bo"] };
  assert.deepEqual(getFilterOptions({ def: DEFS[0], filters, pinned: filters, query: "B" }), [{ value: "bo", label: "bo", isChecked: true, avatar: "B", avatarUrl: null }]);
  assert.equal(getFilterOptions({ def: DEFS[1], filters, pinned: filters, query: "" })[0].avatar, undefined, "nobody is not a person");
  assert.equal(getFilterOptions({ def: DEFS[2], filters, pinned: filters, query: "" })[0].isChecked, undefined);
});

test("the Filters menu opens one section; ↑ ↓ step through its options and the buttons", () => {
  const view = { filterDefs: DEFS, filters: { ...DESK_GITHUB_DEFAULTS, sort: "oldest" }, isNarrowed: true, canSaveSet: true };
  assert.deepEqual(getFilterMenu({ view, open: null, query: "", isNaming: false, pinned: view.filters, changedSet: { name: "Mine" } }).actions.map((a) => a.label), ['Update "Mine"', "Clear filters", "Save as set…"]);
  const closed = getFilterMenu({ view, open: null, query: "", isNaming: false, pinned: view.filters, changedSet: null });
  assert.deepEqual(closed.items.map((i) => `${i.kind}:${i.key}`), ["section:authors", "section:assignees", "section:sort", "action:clear", "action:name"]);
  assert.equal(getFirstIndex({ items: closed.items, open: null }), 0);
  assert.equal(closed.sections[2].count, 1);
  const open = getFilterMenu({ view, open: "authors", query: "", isNaming: false, pinned: view.filters, changedSet: null });
  assert.equal(open.sections[0].hasSearch, true, "eight people");
  assert.equal(open.items.length, 3 + 8 + 2);
  assert.equal(getFirstIndex({ items: open.items, open: "authors" }), 1);
  const sort = getFilterMenu({ view, open: "sort", query: "", isNaming: false, pinned: view.filters, changedSet: null });
  assert.equal(sort.sections[2].hasSearch, false);
  assert.equal(sort.sections[2].value, "oldest");
  const none = getFilterMenu({ view, open: "sort", query: "zz", isNaming: false, pinned: view.filters, changedSet: null });
  assert.equal(getFirstIndex({ items: none.items, open: "sort" }), 2, "no option: the section's head");
  assert.deepEqual(getFilterMenu({ view, open: null, query: "", isNaming: true, pinned: view.filters, changedSet: null }).actions.map((a) => a.label), ["Save"]);
  assert.deepEqual(getFilterMenu({ view: { ...view, isNarrowed: false, canSaveSet: false }, open: null, query: "", isNaming: false, pinned: view.filters, changedSet: null }).actions, []);
  assert.deepEqual(getFilterMenu({ view: { ...view, isNarrowed: false }, open: null, query: "", isNaming: false, pinned: view.filters, changedSet: null }).actions.map((a) => a.key), ["name"], "only another scope");
});

test("a list's picks as its menu opened go first, and a click moves no row", () => {
  const def = /** @type {any} */ ({ field: "labels", title: "Label", isMulti: true, options: ["a", "b", "c", "d"].map((v) => ({ value: v, label: v })) });
  const at = (/** @type {string[]} */ labels) => /** @type {any} */ ({ labels });
  const order = (/** @type {string[]} */ now) => getFilterOptions({ def, filters: at(now), pinned: at(["d", "b"]), query: "" }).map((o) => o.value).join("");
  assert.equal(order(["d", "b"]), "bdac");
  assert.equal(order(["c"]), "bdac");
  assert.equal(getFilterOptions({ def, filters: at(["c"]), pinned: at(["d"]), query: "" })[3].isChecked, true);
});

test("under a list of several: the count, whether all options are there, and Tab's buttons", () => {
  const filters = { ...DESK_GITHUB_DEFAULTS, authors: ["bo", "cy"] };
  const [authors, , checks] = DEFS;
  assert.equal(getPickStrip({ def: checks, filters }), null, "a choice of one");
  assert.deepEqual(getPickStrip({ def: authors, filters }), { count: 2, feet: ["clear"], note: null });
  assert.deepEqual(getPickStrip({ def: { ...authors, optionsStatus: "loading" }, filters: DESK_GITHUB_DEFAULTS }), { count: 0, feet: [], note: { text: "Loading authors…", isError: false } });
  const failed = getPickStrip({ def: { ...authors, optionsStatus: "error" }, filters });
  assert.deepEqual(failed?.feet, ["retry", "clear"]);
  assert.equal(failed?.note?.text, "Couldn't load all authors");
  const feet = failed?.feet ?? [];
  assert.equal(stepFoot({ feet, foot: null, step: 1 }), "retry");
  assert.equal(stepFoot({ feet, foot: "retry", step: 1 }), "clear");
  assert.equal(stepFoot({ feet, foot: "clear", step: 1 }), undefined);
  assert.equal(stepFoot({ feet, foot: "retry", step: -1 }), null);
  assert.equal(stepFoot({ feet, foot: null, step: -1 }), undefined);
});

test("a chip with nothing picked stays in its place while its menu is open", () => {
  const chips = [{ field: "authors", title: "Author", text: "bo" }, { field: "sort", title: "Sort", text: "Oldest" }];
  assert.equal(getShownChips({ chips, defs: DEFS, open: null }), chips);
  assert.equal(getShownChips({ chips, defs: DEFS, open: "sort" }), chips);
  assert.deepEqual(getShownChips({ chips, defs: DEFS, open: "assignees" }).map((c) => `${c.title} ${c.text}`), ["Author bo", "Assignee Any", "Sort Oldest"]);
});

test("a row's menu: a line between its sections, also once a search leaves some out; off items are stepped over", () => {
  const item = (/** @type {string} */ id, isDisabled = false) => ({ id, label: `gh44-${id}`, icon: "play", tip: null, isDisabled });
  const sections = [{ id: "case", title: null, items: [item("debug", true), item("review")] }, { id: "skills", title: "Other skills", items: [item("ship")] }, { id: "links", title: null, items: [item("open")] }];
  const groups = getRowMenuGroups({ sections, query: "" });
  assert.deepEqual(groups.map((g) => [g.title, g.hasLine, g.options.map((o) => o.value)]), [["", false, ["debug", "review"]], ["Other skills", true, ["ship"]], ["", true, ["open"]]]);
  assert.deepEqual(getRowMenuGroups({ sections, query: "SHI" }).map((g) => g.hasLine), [false], "no line over the first");
  const options = groups.flatMap((g) => g.options);
  assert.equal(stepOption({ options, index: -1, step: 1 }), 1);
  assert.equal(stepOption({ options, index: 1, step: -1 }), 3, "past the one that is off, round the end");
  assert.equal(stepOption({ options: [{ isDisabled: true }], index: 0, step: 1 }), 0);
  assert.equal(hasRowSearch(sections), false);
  assert.equal(hasRowSearch([{ id: "a", title: null, items: Array.from({ length: 13 }, (_, i) => item(String(i))) }]), true);
});

test("a lit PR that leaves its group leaves the highlight in its place", () => {
  const listOf = (/** @type {Record<string, string[]>} */ groups) => getGithubStops(/** @type {any[]} */ (Object.entries(groups)
    .map(([id, prs]) => ({ id, label: id, count: prs.length, isFolded: false, rows: prs.map((p) => ({ id: p, group: id })) }))));
  const before = listOf({ needs: ["a", "b", "c"], agents: ["d"] });
  const after = (/** @type {string} */ at, /** @type {Record<string, string[]>} */ groups, list = "x") => followPlace({ stops: listOf(groups), at, list, place: getPlace({ stops: before, at, list: "x" }) });
  assert.equal(after("pr:a", { needs: ["b", "c"], agents: ["a", "d"] }), "pr:b", "the next row, not the PR in its new group");
  assert.equal(after("pr:b", { needs: ["a", "c"], agents: ["d"] }), "pr:c");
  assert.equal(after("pr:c", { needs: ["a", "b"], agents: ["c", "d"] }), "pr:b", "the last one was lit");
  assert.equal(after("pr:a", { needs: ["b", "a", "c"], agents: ["d"] }), "pr:a", "it only moved inside its group");
  assert.equal(after("pr:d", { needs: ["a", "b", "c", "d"] }), "pr:d", "its group is gone: what stands there now");
  assert.equal(after("pr:b", { needs: ["a"], agents: ["d"] }, "other filters"), "pr:b", "another list");
  assert.equal(getPlace({ stops: before, at: "group:needs", list: "x" }), null);
  assert.equal(followPlace({ stops: before, at: "group:needs", list: "x", place: null }), "group:needs");
});
