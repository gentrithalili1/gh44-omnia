import { test } from "node:test";
import assert from "node:assert/strict";
import { getPrNews, getSeen, markSeen, toPrActs } from "../gh44-omnia/mods/gh44-desk/model/githubNews.js";
import { getGithubGroups, getGithubRow } from "../gh44-omnia/mods/gh44-desk/model/githubList.js";
import { getNeedsMaxAge, getNeedsPageSize, getNeedsQuery, getSearchDocument } from "../gh44-omnia/mods/gh44-desk/model/githubQuery.js";
import { DEMO_LOGIN, DEMO_TEAMS, getDemoPrs } from "../gh44-omnia/mods/gh44-desk/model/githubDemo.js";

const ME = "me";
const TEAM = "o/web";
const NOW = Date.parse("2026-05-10T12:00:00Z");
const URL = "https://github.com/o/shop/pull/1";
const at = (hour) => `2026-05-10T${String(hour).padStart(2, "0")}:00:00Z`;
const who = (login) => ({ login, __typename: login.startsWith("bot") ? "Bot" : "User" });
const asks = (hour, by, reviewer) => ({ __typename: "ReviewRequestedEvent", createdAt: at(hour), actor: who(by), requestedReviewer: reviewer });
const review = (hour, by, state, id = `${by}${hour}`) => ({ __typename: "PullRequestReview", id, state, submittedAt: at(hour), author: who(by) });
const comment = (hour, by) => ({ __typename: "IssueComment", createdAt: at(hour), author: who(by) });
const said = (hour, by, id = `${by}${hour}`) => ({ author: who(by), createdAt: at(1), publishedAt: at(hour), pullRequestReview: { id } });
const toMe = { login: ME };
const toTeam = { name: "web", combinedSlug: TEAM };
const read = ({ author = "ana", items = [], threads = [], requested = [], teams = [TEAM], seen = getSeen({ stored: null, now: NOW }) }) => {
  const node = {
    author: { login: author }, timelineItems: { nodes: items }, reviewThreads: { nodes: threads.map((nodes) => ({ recent: { nodes } })) },
    reviewRequests: { nodes: requested.map((requestedReviewer) => ({ requestedReviewer })) },
  };
  return getPrNews({ pr: { url: URL, ...toPrActs({ node, login: ME }) }, teams, seen });
};

test("asked for a review, directly or through my team, while the request is open", () => {
  assert.deepEqual(read({ items: [asks(9, "ana", toMe)], requested: [toMe] }), { kind: "asked", by: "ana", at: at(9), team: null, isNew: true });
  assert.deepEqual(read({ items: [asks(9, "ana", toTeam)], requested: [toTeam] }), { kind: "asked", by: "ana", at: at(9), team: "web", isNew: true });
  assert.equal(read({ items: [asks(9, "ana", toTeam)], requested: [toTeam], teams: ["o/other"] }), null, "another team");
  assert.equal(read({ items: [asks(9, "ana", toMe)] }), null, "taken back");
  assert.equal(read({ items: [asks(9, "ana", { login: "bo" })], requested: [{ login: "bo" }] }), null);
  assert.equal(read({ items: [asks(9, "ana", toTeam), asks(9, "ana", toMe)], requested: [toMe, toTeam] }).team, null, "by name first");
});

test("asked again after I reviewed", () => {
  const news = read({ items: [asks(7, "ana", toMe), review(8, ME, "CHANGES_REQUESTED"), asks(9, "ana", toMe)], requested: [toMe] });
  assert.deepEqual([news.kind, news.at, news.isNew], ["askedAgain", at(9), true]);
  assert.equal(read({ items: [asks(7, "ana", toMe), asks(9, "ana", toMe)], requested: [toMe] }).kind, "asked", "asked twice, never reviewed");
});

test("on my PR: comments, review comments, approvals and change requests; not on someone else's", () => {
  const mine = (items) => read({ author: ME, items });
  assert.equal(mine([comment(9, "bo")]).kind, "commented");
  assert.equal(mine([review(9, "bo", "COMMENTED")]).kind, "commented");
  assert.equal(mine([review(9, "bo", "APPROVED")]).kind, "approved");
  assert.equal(mine([review(9, "bo", "CHANGES_REQUESTED")]).kind, "changesRequested");
  assert.equal(mine([review(9, "bo", "DISMISSED")]), null);
  assert.deepEqual([mine([review(8, "bo", "APPROVED"), comment(9, "cy")]).by, mine([review(9, "bo", "APPROVED"), comment(8, "cy")]).by], ["cy", "bo"], "the latest");
  assert.equal(read({ items: [comment(9, "bo"), review(9, "bo", "APPROVED")] }), null);
});

test("a reply comes after a comment of mine, at the time it was sent; a review of replies is no comment too", () => {
  const thread = [said(7, ME), said(9, "ana", "r1")];
  assert.deepEqual(read({ threads: [thread] }), { kind: "replied", by: "ana", at: at(9), team: null, isNew: true });
  assert.equal(read({ author: ME, threads: [thread], items: [review(9, "ana", "COMMENTED", "r1")] }).kind, "replied");
  assert.equal(read({ author: ME, threads: [thread], items: [review(9, "ana", "APPROVED", "r1")] }).kind, "approved", "the verdict says more");
  assert.equal(read({ threads: [[said(7, "ana"), said(8, ME)]] }), null, "before mine");
  assert.equal(read({ threads: [[said(7, "bo"), said(9, "ana")]] }), null, "not in it");
});

test("bots and my own acts are no news; what I did after it shows I saw it", () => {
  assert.equal(read({ author: ME, items: [comment(9, "bot-ci"), review(9, ME, "COMMENTED"), comment(9, "lint[bot]")] }), null);
  assert.equal(read({ items: [asks(9, "bot-assign", toMe)], requested: [toMe] }), null);
  assert.equal(read({ items: [asks(9, ME, toMe)], requested: [toMe] }), null);
  assert.equal(read({ author: ME, items: [comment(8, "bo"), comment(9, ME)] }).isNew, false);
  assert.equal(read({ author: ME, items: [comment(8, ME), comment(9, "bo")] }).isNew, true);
});

test("seen news is old until someone acts again; the first run keeps only the last day new", () => {
  const items = [comment(9, "bo")];
  const seen = getSeen({ stored: markSeen({ stored: null, url: URL, at: at(9), now: NOW }), now: NOW });
  assert.equal(read({ author: ME, items, seen }).isNew, false);
  assert.equal(read({ author: ME, items: [...items, comment(10, "bo")], seen }).isNew, true);
  const old = { ...comment(9, "bo"), createdAt: "2026-05-09T11:00:00Z" };
  assert.equal(read({ author: ME, items: [old] }).isNew, false);
  assert.equal(read({ author: ME, items: [old], seen: getSeen({ stored: { since: "2026-05-01T00:00:00Z" }, now: NOW }) }).isNew, true, "later runs keep the first one's start");
  assert.deepEqual(getSeen({ stored: { since: 5, prs: { a: 1, b: at(1) } }, now: NOW }).prs, { b: at(1) });
});

test("the seen list stays short, and a PR that leaves it is not new again", () => {
  const start = Date.parse("2026-05-01T00:00:00Z");
  let stored = { since: new Date(start).toISOString(), prs: {} };
  for (let i = 1; i <= 305; i++) stored = markSeen({ stored, url: `u${i}`, at: new Date(start + i * 60_000).toISOString(), now: NOW });
  assert.equal(Object.keys(stored.prs).length, 300);
  assert.equal(stored.prs.u5, undefined);
  assert.equal(stored.since, new Date(start + 5 * 60_000).toISOString());
});

test("new news puts a PR on top of Needs you, latest first; seen, it goes back to its group", () => {
  const teams = DEMO_TEAMS.filter((t) => t.isMine).map((t) => t.value);
  const prs = getDemoPrs({ repo: "orbit-labs/storefront", now: NOW });
  const group = (seen) => {
    const rows = prs.map((pr) => getGithubRow({ pr, login: DEMO_LOGIN, teams, agent: null, savedSkills: {}, skills: null, isStarting: false, seen, now: NOW }));
    return Object.fromEntries(getGithubGroups({ rows, sort: "newest", fold: {}, isNarrowed: false }).map((g) => [g.id, g.rows.map((r) => r.number)]));
  };
  const first = getSeen({ stored: null, now: NOW });
  assert.deepEqual(group(first).needs, [1277, 1281, 1291, 1288, 1279, 1286, 1284, 1287, 1283]);
  assert.deepEqual(group(first).team, [1272]);
  const pr = prs.find((p) => p.number === 1286);
  const after = group(getSeen({ stored: markSeen({ stored: null, url: pr.url, at: pr.acts[0].at, now: NOW }), now: NOW }));
  assert.equal(after.needs.includes(1286), false);
  assert.deepEqual(after.team.sort(), [1272, 1286]);
  const kinds = new Set(prs.flatMap((p) => p.acts.map((a) => a.kind)));
  assert.deepEqual([...kinds].sort(), ["approved", "asked", "askedAgain", "changesRequested", "commented", "replied"]);
});

test("the second query asks for my teams' requests and the history, the list's does not; its page fits, its pace holds the budget", () => {
  assert.match(getNeedsQuery("o/shop"), /\(author:@me OR review-requested:@me OR reviewed-by:@me\)/);
  assert.match(getSearchDocument({ hasComments: true }), /timelineItems/);
  assert.doesNotMatch(getSearchDocument({ hasComments: false }), /timelineItems/);
  assert.deepEqual([null, 0, 16, 90].map(getNeedsPageSize), [20, 10, 21, 50]);
  assert.equal(getNeedsMaxAge({ cost: 12, maxAge: 120_000 }), 120_000);
  assert.equal(getNeedsMaxAge({ cost: 58, maxAge: 120_000 }), 232_000);
});
