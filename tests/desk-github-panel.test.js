// The GitHub panel tab's list and menus as they are drawn (model/githubPanel.js, model/githubMenus.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { followPlace, getGithubMessage, getGithubNotes, getGithubStops, getLabelRows, getMoreText, getPlace, getRowLine, getTitlePieces, stepGithubStop } from "../gh44-omnia/mods/gh44-desk/model/githubPanel.js";
import { getFilterMenu, getFilterOptions, getFirstIndex, getRepoGroups, getPickStrip, getScopeGroups, getScopeValue, getShownChips, readScopeValue, stepFoot, getRowMenuGroups, stepOption } from "../gh44-omnia/mods/gh44-desk/model/githubMenus.js";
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

test("a row's second line: who and #number, then age, size and labels; an agent or news takes their place", () => {
  const now = Date.parse("2026-01-10T12:00:00Z");
  const red = { text: "Conflicts", tone: "blockedText" };
  const age = { text: "4d", tone: null };
  /** @param {Record<string, any>} rest @param {Record<string, any> | null} news */
  const line = (rest, news) => getRowLine({ now, row: /** @type {any} */ ({
    number: 7, author: "mara-k", avatar: "mara.png", typeId: "myConflicts", reason: [red, age], agent: null, action: { kind: "run" }, age: "4d", pr: { ci: "passing" },
    news: news && { by: "ines-m", avatar: "ines.png", at: "2026-01-10T11:50:00Z", team: null, isNew: true, ...news }, ...rest,
  }) });
  const texts = (/** @type {{ text: string }[]} */ parts) => parts.map((p) => p.text);
  /** What may be cut. @param {ReturnType<typeof getRowLine>} l */
  const giving = (l) => texts(l.head.filter((p) => p.canGive));

  const plain = line({}, null);
  assert.deepEqual([texts(plain.head), texts(plain.tail), plain.hasFacts], [["mara-k", "#7"], ["4d"], true]);
  assert.equal(plain.text, "Conflicts · 4d", "the icon's tip says why it is here");

  const mine = line({}, { kind: "commented" });
  assert.deepEqual(mine.person, { name: "ines-m", avatar: "ines.png" }, "the picture is of who is named");
  assert.deepEqual([texts(mine.head), texts(mine.tail), mine.hasFacts, mine.isNew], [["ines-m", "commented"], ["10m", "#7", "Conflicts"], false, true]);
  assert.equal(mine.text, "ines-m commented · 10m · Conflicts");
  assert.deepEqual(giving(mine), ["ines-m"], "never what happened");
  const asked = line({}, { kind: "asked", team: "web" });
  assert.deepEqual([texts(asked.head), texts(asked.tail)], [["ines-m", "asked", "web", "10m"], ["#7", "Conflicts"]], "the team is cut before the time goes");
  assert.deepEqual(giving(asked), ["web"], "the name stays whole");
  assert.deepEqual(giving(line({}, { kind: "asked", team: "web", by: "a-very-long-login" })), ["a-very-long-login", "web"]);

  const refused = line({ typeId: "myChangesRequested", reason: [{ text: "Changes requested", tone: "blockedText" }, age] }, { kind: "changesRequested" });
  assert.equal(refused.text, "ines-m wants changes · 10m", "the news is the state: said once");
  assert.deepEqual(refused.head.slice(0, 2).map((p) => p.tone), ["blockedText", "blockedText"], "in the state's color");
  assert.equal(line({ typeId: "myApproved", reason: [{ text: "Approved", tone: "done" }, age], pr: { ci: "pending" } }, { kind: "approved" }).text, "ines-m approved · 10m · checks running");

  const ready = line({ typeId: "othersReadyToApprove", reason: [{ text: "mara-k", tone: null }, { text: "ready to approve", tone: "done" }, age] }, { kind: "replied" });
  assert.deepEqual([texts(ready.head), texts(ready.tail)], [["ines-m", "replied"], ["10m", "#7"]], "the green check says a good state");
  assert.equal(ready.text, "ines-m replied · 10m · ready to approve", "its words stay in the tip");

  const onIt = { agent: { state: "working", since: now - 300_000 }, action: { kind: "agent" }, reason: [{ text: "fixer", tone: null }, { text: "working 5m", tone: "working" }] };
  const seen = line(onIt, { kind: "commented", isNew: false });
  assert.deepEqual([texts(seen.head), texts(seen.tail), seen.person.name], [["mara-k", "working 5m"], ["#7"], "mara-k"]);
  assert.equal(seen.text, "fixer · working 5m");
  assert.equal(line(onIt, { kind: "commented" }).text, "ines-m commented · 10m");

  const starting = line({ step: "Making a worktree…", action: { kind: "starting" } }, { kind: "commented" });
  assert.deepEqual([texts(starting.head), texts(starting.tail), starting.person.name, starting.isNew], [["mara-k", "Making a worktree…"], ["#7"], "mara-k", false], "a start's step comes before news");
});

test("labels stand in rows that fit; one too wide for any gets its own", () => {
  const rows = (/** @type {string[]} */ names) => getLabelRows({ labels: names.map((name) => ({ name })), width: 200 }).map((r) => r.map((l) => l.name));
  assert.deepEqual(rows([]), []);
  assert.deepEqual(rows(["bug", "cart", "ready-for-review", "ui"]), [["bug", "cart"], ["ready-for-review", "ui"]]);
  assert.deepEqual(rows(["bug", "a-label-that-is-far-too-long-for-it", "ui"]), [["bug"], ["a-label-that-is-far-too-long-for-it"], ["ui"]]);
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

test("a row's menu: a line between its sections; off items are stepped over", () => {
  const item = (/** @type {string} */ id, isDisabled = false) => ({ id, label: `gh44-${id}`, icon: "play", tip: null, isDisabled });
  const sections = [{ id: "case", title: null, items: [item("debug", true), item("review")] }, { id: "skills", title: "Other skills", items: [item("ship")] }, { id: "links", title: null, items: [item("open")] }];
  const groups = getRowMenuGroups(sections);
  assert.deepEqual(groups.map((g) => [g.title, g.hasLine, g.options.map((o) => o.value)]), [["", false, ["debug", "review"]], ["Other skills", true, ["ship"]], ["", true, ["open"]]]);
  const options = groups.flatMap((g) => g.options);
  assert.equal(stepOption({ options, index: -1, step: 1 }), 1);
  assert.equal(stepOption({ options, index: 1, step: -1 }), 3, "past the one that is off, round the end");
  assert.equal(stepOption({ options: [{ isDisabled: true }], index: 0, step: 1 }), 0);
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
