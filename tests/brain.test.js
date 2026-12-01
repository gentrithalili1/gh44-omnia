import { test } from "node:test";
import assert from "node:assert/strict";
import { readBrainConfig } from "../gh44-omnia/mods/gh44-omnia/brain/config.js";
import {
  toSnapshot, diffSnapshots, itemVersion, getCheckMinutes, mergeAlerts, parseGraphqlAnswer,
} from "../gh44-omnia/mods/gh44-omnia/brain/service/watch.mjs";
import { buildVerdictPrompt, parseVerdict, ruleVerdict, pickWork } from "../gh44-omnia/mods/gh44-omnia/brain/service/verdict.mjs";
import { getShownAlerts, toDismissal } from "../gh44-omnia/mods/gh44-omnia/brain/alerts.js";

const ME = "mara";
const T0 = "2026-12-01T09:00:00Z";
const T1 = "2026-12-01T09:15:00Z";
const BEFORE = "2026-12-01T08:00:00Z";
const BETWEEN = "2026-12-01T09:05:00Z";

/** @param {Record<string, unknown>} patch */
const pr = (patch = {}) => ({
  id: "PR_1", number: 1291, title: "Search: debounce", url: "https://github.com/o/r/pull/1291", repo: "o/r", author: ME, role: "author",
  isDraft: false, mergeable: "MERGEABLE", reviewDecision: null, ci: "passing", headCommittedAt: BEFORE, updatedAt: BEFORE,
  state: "open", mergedBy: null, reviews: [], comments: [], threads: [], ...patch,
});
/** @param {Record<string, unknown>} patch */
const comment = (patch = {}) => ({ author: "jonas", isBot: false, createdAt: BETWEEN, text: "Why not useDeferredValue?", ...patch });
/** @param {Record<string, unknown>} patch */
const review = (patch = {}) => ({ author: "jonas", isBot: false, state: "COMMENTED", submittedAt: BETWEEN, text: "Looks good overall", ...patch });
/** @param {{ before: any[], after: any[] }} params */
const diff = ({ before, after }) => diffSnapshots({
  previous: toSnapshot({ prs: before, takenAt: T0, login: ME }), next: toSnapshot({ prs: after, takenAt: T1, login: ME }), login: ME,
});
/** @param {Record<string, { kind: string }[]>} events */
const kinds = (events) => Object.fromEntries(Object.entries(events).map(([id, list]) => [id, list.map((e) => e.kind)]));

test("a missing or broken Brain config reads as off, on Haiku", () => {
  for (const saved of [undefined, null, "x", [], { isOn: "yes", model: "gpt" }]) {
    const c = readBrainConfig(saved);
    assert.equal(c.isOn, false);
    assert.equal(c.model, "haiku");
  }
  const saved = readBrainConfig({ isOn: true, model: "opus" });
  assert.equal(saved.isOn, true);
  assert.equal(saved.model, "opus");
});

test("the first check only builds the baseline", () => {
  const next = toSnapshot({ prs: [pr({ comments: [comment()] })], takenAt: T1, login: ME });
  assert.deepEqual(diffSnapshots({ previous: null, next, login: ME }), {});
});

test("new comments, reviews, CI and conflicts on my PR become events", () => {
  const events = diff({
    before: [pr({ ci: "passing" }), pr({ id: "PR_2", ci: "failing" })],
    after: [
      pr({ ci: "failing", mergeable: "CONFLICTING", comments: [comment()], reviews: [review(), review({ author: "priya", state: "CHANGES_REQUESTED" }), review({ author: "theo", state: "APPROVED" })] }),
      pr({ id: "PR_2", ci: "passing" }),
    ],
  });
  assert.deepEqual(kinds(events), { PR_1: ["newComment", "newReview", "changesRequested", "approved", "ciFailed", "conflicts"], PR_2: ["ciRecovered"] });
  assert.deepEqual(events.PR_1[0], { kind: "newComment", author: "jonas", at: BETWEEN, text: "Why not useDeferredValue?" });
});

test("a PR new in my review requests is reviewRequested; one that left as merged or closed says so", () => {
  const events = diff({
    before: [pr(), pr({ id: "PR_2" })],
    after: [pr({ state: "merged", mergedBy: "jonas" }), pr({ id: "PR_2", state: "closed" }), pr({ id: "PR_3", author: "priya", role: "reviewer" })],
  });
  assert.deepEqual(kinds(events), { PR_1: ["merged"], PR_2: ["closed"], PR_3: ["reviewRequested"] });
});

test("bots, my own comments, reviews and merges, and unchanged PRs make no events", () => {
  const seen = comment({ createdAt: BEFORE });
  const events = diff({
    before: [pr({ comments: [seen] }), pr({ id: "PR_2" }), pr({ id: "PR_3", role: "reviewer", author: "priya" }), pr({ id: "PR_4" })],
    after: [
      pr({ comments: [seen, comment({ author: "dependabot[bot]", isBot: true }), comment({ author: ME })], reviews: [review({ author: ME, state: "APPROVED" }), review({ author: "ci-bot", isBot: true })] }),
      pr({ id: "PR_2", state: "merged", mergedBy: ME }),
      pr({ id: "PR_3", role: "reviewer", author: "priya" }),
      pr({ id: "PR_5", author: ME }),
    ],
  });
  assert.deepEqual(events, {});
});

test("an item version changes with what changed on it, and only then", () => {
  assert.equal(itemVersion(pr()), itemVersion(pr()));
  for (const patch of [{ updatedAt: T1 }, { comments: [comment()] }, { reviews: [review()] }, { ci: "failing" }, { mergeable: "CONFLICTING" }, { state: "merged" }]) {
    assert.notEqual(itemVersion(pr(patch)), itemVersion(pr()));
  }
});

test("checks every 3 minutes while anything is in flight, else every 15", () => {
  const settled = toSnapshot({ prs: [pr(), pr({ id: "PR_2", ci: "failing" })], takenAt: T1, login: ME });
  assert.equal(getCheckMinutes({ snapshot: settled, waitingCount: 0 }), 15);
  assert.equal(getCheckMinutes({ snapshot: null, waitingCount: 0 }), 15);
  assert.equal(getCheckMinutes({ snapshot: settled, waitingCount: 2 }), 3);
  const running = toSnapshot({ prs: [pr(), pr({ id: "PR_2", ci: "pending" })], takenAt: T1, login: ME });
  assert.equal(getCheckMinutes({ snapshot: running, waitingCount: 0 }), 3);
});

test("a PR whose mergeable state GitHub has not worked out yet keeps the last known one", () => {
  const first = toSnapshot({ prs: [pr({ mergeable: "CONFLICTING" })], takenAt: T0, login: ME });
  const unknown = toSnapshot({ prs: [pr({ mergeable: "UNKNOWN" })], takenAt: T1, login: ME, previous: first });
  const back = toSnapshot({ prs: [pr({ mergeable: "CONFLICTING" })], takenAt: "2026-12-01T09:30:00Z", login: ME, previous: unknown });
  assert.deepEqual(diffSnapshots({ previous: unknown, next: back, login: ME }), {});
});

const SKILLS = { names: ["gh44-address-review", "gh44-code-review", "gh44-fix-ci", "ask"], defaults: { myChangesRequested: "gh44-address-review", myChecksFailing: "gh44-fix-ci", othersPullRequest: "gh44-code-review", myApproved: null } };
/** @param {Record<string, unknown>} patch */
const alert = (patch = {}) => ({
  id: "PR_1", number: 1291, title: "Search: debounce", url: "https://github.com/o/r/pull/1291", repo: "o/r", role: "author", situation: "myChangesRequested",
  version: "v1", since: T0, changedAt: T1, events: [{ kind: "changesRequested", author: "jonas", at: BETWEEN, text: "x".repeat(900), checkedAt: T1 }], verdict: null, notifiedAt: null, ...patch,
});

test("the verdict prompt has the PR facts, the events with comments cut, my role and the skills with each case default", () => {
  const prompt = buildVerdictPrompt({ alert: alert(), item: toSnapshot({ prs: [pr({ ci: "failing" })], takenAt: T1, login: ME }).items.PR_1, skills: SKILLS });
  for (const part of ["#1291", "Search: debounce", "o/r", "CI: failing", "You are the author", "changesRequested by jonas", "gh44-address-review", "myChecksFailing: gh44-fix-ci", "This PR's case: myChangesRequested (default gh44-address-review)"]) {
    assert.ok(prompt.includes(part), part);
  }
  assert.ok(!prompt.includes("x".repeat(400)));
});

test("a verdict naming a skill not in the list gets the case default; bad answers give null", () => {
  const text = "Sure.\n```json\n{\"needsYou\": true, \"urgency\": \"now\", \"skill\": \"made-up\", \"reason\": \"Jonas wants the debounce moved into the hook today please\"}\n```";
  assert.deepEqual(parseVerdict({ text, skills: SKILLS, caseDefault: "gh44-address-review" }), { needsYou: true, urgency: "now", skill: "gh44-address-review", reason: "Jonas wants the debounce moved into the hook", source: "model" });
  assert.equal(parseVerdict({ text: "{\"needsYou\": true, \"urgency\": \"now\", \"skill\": \"ask\", \"reason\": \"r\"}", skills: SKILLS, caseDefault: null })?.skill, "ask");
  assert.equal(parseVerdict({ text: "{\"needsYou\": false, \"urgency\": \"now\", \"skill\": \"ask\", \"reason\": \"r\"}", skills: SKILLS, caseDefault: null })?.urgency, "none");
  for (const bad of ["no json", "{\"needsYou\": true}", "{\"needsYou\": true, \"urgency\": \"later\", \"skill\": \"ask\", \"reason\": \"r\"}"]) {
    assert.equal(parseVerdict({ text: bad, skills: SKILLS, caseDefault: null }), null);
  }
});

test("without the model, the rules decide: blockers on my PR now, news today, merged or closed never", () => {
  /** @param {string[]} list @param {string} role */
  const rule = (list, role = "author") => ruleVerdict({ alert: alert({ role, events: list.map((kind) => ({ kind, author: "jonas", at: BETWEEN, text: null })) }), caseDefault: "gh44-address-review" });
  for (const kind of ["changesRequested", "ciFailed", "conflicts"]) assert.deepEqual([rule([kind]).urgency, rule([kind]).skill, rule([kind]).needsYou], ["now", "gh44-address-review", true]);
  for (const kind of ["newComment", "newReview", "approved"]) assert.equal(rule([kind]).urgency, "today");
  assert.equal(rule(["reviewRequested"], "reviewer").urgency, "today");
  for (const kind of ["merged", "closed"]) assert.deepEqual([rule([kind]).urgency, rule([kind]).needsYou], ["none", false]);
  assert.equal(rule(["newComment", "ciFailed"]).urgency, "now");
  assert.equal(rule(["newComment"]).source, "rule");
});

test("an unchanged item is never asked again, and at most 5 are asked per check", () => {
  const cachedVerdict = { needsYou: true, urgency: "today", skill: null, reason: "r", source: "model" };
  const alerts = Array.from({ length: 8 }, (_, i) => alert({ id: `PR_${i}`, version: `v${i}` }));
  const work = pickWork({ alerts, verdicts: { "PR_0@v0": cachedVerdict, "PR_1@old": cachedVerdict } });
  assert.deepEqual(work.cached, [{ id: "PR_0", verdict: cachedVerdict }]);
  assert.deepEqual(work.ask.map((a) => a.id), ["PR_1", "PR_2", "PR_3", "PR_4", "PR_5"]);
  assert.deepEqual(work.waiting.map((a) => a.id), ["PR_6", "PR_7"]);
});

test("Home groups what needs you into now and today; a dismissed alert stays gone until its item changes", () => {
  /** @param {string} urgency */
  const decided = (urgency) => ({ needsYou: urgency !== "none", urgency, skill: null, reason: "r", source: "model" });
  const now = alert({ id: "PR_1", verdict: decided("now") });
  const today = alert({ id: "PR_2", verdict: decided("today") });
  const none = alert({ id: "PR_3", verdict: decided("none") });
  const pending = alert({ id: "PR_4", verdict: null });
  const shown = getShownAlerts({ alerts: [now, today, none, pending], dismissed: [] });
  assert.deepEqual([shown.now.map((a) => a.id), shown.today.map((a) => a.id)], [["PR_1"], ["PR_2"]]);
  const dismissed = [toDismissal(now)];
  assert.deepEqual(getShownAlerts({ alerts: [now], dismissed }).now, []);
  // Changed after the dismissal: back, with only what is new since the dismissed version.
  const T2 = "2026-12-01T09:30:00Z";
  const fresh = { kind: "newComment", author: "priya", at: T2, text: "Ping", checkedAt: T2 };
  const changed = { ...now, version: "v2", changedAt: T2, events: [...now.events, fresh] };
  const back = getShownAlerts({ alerts: [changed], dismissed }).now;
  assert.deepEqual(back.map((a) => [a.id, a.since, a.events]), [["PR_1", T1, [fresh]]]);
});

test("an alert whose last verdict was none starts over with its new events; others keep theirs", () => {
  const previous = toSnapshot({ prs: [pr()], takenAt: T1, login: ME });
  const next = toSnapshot({ prs: [pr({ updatedAt: "2026-12-01T09:20:00Z" })], takenAt: "2026-12-01T09:30:00Z", login: ME });
  const found = { PR_1: [{ kind: "newComment", author: "priya", at: "2026-12-01T09:20:00Z", text: "Ping" }] };
  const none = { needsYou: false, urgency: "none", skill: null, reason: "r", source: "model" };
  const merge = (/** @type {any} */ verdict) => mergeAlerts({
    alerts: { PR_1: alert({ verdict }) }, events: found, previous, next, situations: {}, now: "2026-12-01T09:30:00Z",
  }).PR_1;
  const reset = merge(none);
  assert.deepEqual([reset.since, reset.events.map((e) => e.kind)], [T1, ["newComment"]]);
  assert.equal(reset.events[0].checkedAt, "2026-12-01T09:30:00Z");
  const kept = merge({ ...none, needsYou: true, urgency: "today" });
  assert.deepEqual([kept.since, kept.events.map((e) => e.kind)], [T0, ["changesRequested", "newComment"]]);
});

test("a fix goes failing, pending, passing: checks passing again; a run alone is no event", () => {
  const failing = toSnapshot({ prs: [pr({ ci: "failing" })], takenAt: T0, login: ME });
  const pending = toSnapshot({ prs: [pr({ ci: "pending" })], takenAt: T1, login: ME, previous: failing });
  assert.deepEqual(diffSnapshots({ previous: failing, next: pending, login: ME }), {});
  const passing = toSnapshot({ prs: [pr({ ci: "passing" })], takenAt: "2026-12-01T09:30:00Z", login: ME, previous: pending });
  assert.deepEqual(kinds(diffSnapshots({ previous: pending, next: passing, login: ME })), { PR_1: ["ciRecovered"] });
  const failingAgain = toSnapshot({ prs: [pr({ ci: "failing" })], takenAt: "2026-12-01T09:30:00Z", login: ME, previous: pending });
  assert.deepEqual(diffSnapshots({ previous: pending, next: failingAgain, login: ME }), {});
});

test("an empty COMMENTED review (a thread reply) gives only its comment; my own close gives no event", () => {
  const events = diff({
    before: [pr(), pr({ id: "PR_2" }), pr({ id: "PR_3" })],
    after: [pr({ comments: [comment()], reviews: [review({ text: "" })] }), pr({ id: "PR_2", state: "closed", closedBy: ME }), pr({ id: "PR_3", state: "closed", closedBy: "jonas" })],
  });
  assert.deepEqual(kinds(events), { PR_1: ["newComment"], PR_3: ["closed"] });
});

test("a GraphQL answer with errors still gives its data; only no data at all is a failure", () => {
  const partial = parseGraphqlAnswer(JSON.stringify({ data: { nodes: [null, { id: "PR_1" }] }, errors: [{ message: "SAML enforcement" }] }));
  assert.deepEqual(partial, { status: "success", data: { nodes: [null, { id: "PR_1" }] }, errors: ["SAML enforcement"] });
  assert.deepEqual(parseGraphqlAnswer(JSON.stringify({ errors: [{ message: "Bad credentials" }] })), { status: "error", message: "Bad credentials" });
  assert.equal(parseGraphqlAnswer("not json").status, "error");
});

test("a verdict reason is cut to 80 characters", () => {
  const long = "Supercalifragilisticexpialidocious ".repeat(4).trim();
  const verdict = parseVerdict({ text: JSON.stringify({ needsYou: true, urgency: "today", skill: "ask", reason: long }), skills: SKILLS, caseDefault: null });
  assert.equal(verdict?.reason.length, 80);
});
