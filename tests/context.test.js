import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getContextTicketId, toLinearContext, toGithubContext, toTicketContext, needsQuickCheck, getQuickCheckKey, QUICK_CHECK_MS,
  canStartGather, readGather, getNewSinceGather, toAgentMarkdown, formatAgo, isTicketId,
} from "../gh44-omnia/mods/gh44-omnia/context/state.js";
import {
  buildGatherPrompt, parseGather, toGatherOutcome, GATHER_TIMEOUT_MS, GATHER_MODEL, ALLOWED_TOOLS, DISALLOWED_TOOLS,
} from "../gh44-omnia/mods/gh44-omnia/context/service/gather.mjs";

test("the ticket ID comes from the tab name first, then the space's branch", () => {
  assert.equal(getContextTicketId({ tabName: "WEB-412 plan", branch: "thu-9-other" }), "WEB-412");
  assert.equal(getContextTicketId({ tabName: "plan", branch: "gentrit/thu-123-keep-promo-code" }), "THU-123");
  assert.equal(getContextTicketId({ tabName: "ask · ENG-7", branch: null }), "ENG-7");
  assert.equal(getContextTicketId({ tabName: "2", branch: "feature/ABCDEF-90001" }), "ABCDEF-90001");
});

test("a branch that names a version before the ticket gives the ticket: the last key wins", () => {
  assert.equal(getContextTicketId({ tabName: "2", branch: "bump-react-19-thu-123" }), "THU-123");
  assert.equal(getContextTicketId({ tabName: "2", branch: "upgrade-node-22-thu-123" }), "THU-123");
});

test("a hub tab named after a PR takes the ID from that PR's branch, else its title", () => {
  const pullRequests = [
    { number: 1284, branch: "web-412-keep-promo-code", title: "Checkout: keep the promo code" },
    { number: 1291, branch: "search-debounce", title: "WEB-420 Search: debounce suggestions" },
  ];
  assert.equal(getContextTicketId({ tabName: "#1284 code-review", branch: "main", pullRequests }), "WEB-412");
  assert.equal(getContextTicketId({ tabName: "#1291 code-review", branch: null, pullRequests }), "WEB-420");
  // The space's branch is a PR's branch: that PR's title.
  assert.equal(getContextTicketId({ tabName: "2", branch: "search-debounce", pullRequests }), "WEB-420");
});

test("no ticket ID anywhere gives null; words that only look like keys do not count", () => {
  assert.equal(getContextTicketId({ tabName: "zsh", branch: "main" }), null);
  assert.equal(getContextTicketId({ tabName: "2", branch: "feat/add-2fa" }), null);
  assert.equal(getContextTicketId({ tabName: "2", branch: "release-candidate-2024" }), null);
  assert.equal(getContextTicketId({ tabName: "2", branch: null, pullRequests: [] }), null);
});

// What Linear's API answers for the ticket query (context/client.js).
const LINEAR_ANSWER = {
  status: "success",
  data: {
    issue: {
      identifier: "WEB-412", title: "Checkout: keep the promo code after a failed payment", url: "https://linear.app/orbit/issue/WEB-412",
      state: { name: "In Progress", type: "started" },
      parent: { identifier: "WEB-400", title: "Checkout reliability", url: "https://linear.app/orbit/issue/WEB-400", state: { name: "In Progress" } },
      comments: { nodes: [
        { id: "c1", body: "Keep it for 30 min, same as the cart TTL.", createdAt: "2026-12-01T10:00:00Z", url: "https://linear.app/orbit/issue/WEB-412#comment-c1", user: { name: "Lena" } },
        { id: "c2", body: "Repro: Visa 3DS test card.", createdAt: "2026-12-02T10:00:00Z", url: "https://linear.app/orbit/issue/WEB-412#comment-c2", user: null },
      ] },
      relations: { nodes: [{ type: "related", relatedIssue: { identifier: "WEB-398", title: "Cart drawer skeleton", url: "https://linear.app/orbit/issue/WEB-398", state: { name: "In Review" } } }] },
      inverseRelations: { nodes: [{ type: "blocks", issue: { identifier: "WEB-390", title: "Payment retries", url: "https://linear.app/orbit/issue/WEB-390", state: { name: "Done" } } }] },
      attachments: { nodes: [{ title: "Sentry: promo lost", url: "https://sentry.io/issues/1", sourceType: "sentry" }] },
    },
  },
};

// What gh and git print in the agent's repo.
const GITHUB_ANSWER = {
  pullRequests: JSON.stringify([
    { number: 1284, title: "WEB-412 Keep promo code through 3DS retry", url: "https://github.com/orbit/storefront/pull/1284", state: "OPEN", isDraft: true, headRefName: "web-412-keep-promo-code", updatedAt: "2026-12-03T08:00:00Z" },
  ]),
  issues: JSON.stringify([
    { number: 1190, title: "Promo code lost after payment retry", url: "https://github.com/orbit/storefront/issues/1190", state: "OPEN", updatedAt: "2026-11-27T08:00:00Z" },
  ]),
  commits: "a1b2c3d4e5f6\u001fWEB-412 keep the promo code\u001f2026-12-03T07:00:00Z\n0f9e8d7c6b5a\u001fwip web-412\u001f2026-12-02T07:00:00Z\n",
  branches: "origin/HEAD\norigin/main\norigin/web-412-keep-promo-code\norigin/web-398-cart-skeleton\n",
};

test("the quick check reads Linear's ticket, comments, parent, related and attachments", () => {
  const linear = toLinearContext(LINEAR_ANSWER);
  assert.equal(linear.status, "success");
  if (linear.status !== "success") return;
  assert.deepEqual(linear.ticket, { id: "WEB-412", title: "Checkout: keep the promo code after a failed payment", state: "In Progress", stateType: "started", url: "https://linear.app/orbit/issue/WEB-412" });
  assert.equal(linear.comments.length, 2);
  assert.deepEqual(linear.comments[0], { id: "c1", author: "Lena", body: "Keep it for 30 min, same as the cart TTL.", createdAt: "2026-12-01T10:00:00Z", url: "https://linear.app/orbit/issue/WEB-412#comment-c1" });
  assert.equal(linear.comments[1].author, "Someone");
  assert.equal(linear.parent?.id, "WEB-400");
  assert.deepEqual(linear.related.map((r) => r.id), ["WEB-398", "WEB-390"]);
  assert.deepEqual(linear.attachments, [{ title: "Sentry: promo lost", url: "https://sentry.io/issues/1" }]);
  // 2 comments, the parent, 2 related, 1 attachment.
  assert.equal(linear.count, 6);
});

test("the quick check reads gh's PRs and issues, git's commits and the remote branches that name the ticket", () => {
  const github = toGithubContext({ id: "WEB-412", ...GITHUB_ANSWER });
  assert.equal(github.status, "success");
  if (github.status !== "success") return;
  assert.deepEqual(github.pullRequests, [{ number: 1284, title: "WEB-412 Keep promo code through 3DS retry", url: "https://github.com/orbit/storefront/pull/1284", state: "OPEN", isDraft: true, branch: "web-412-keep-promo-code" }]);
  assert.deepEqual(github.issues.map((i) => i.number), [1190]);
  assert.deepEqual(github.commits, [
    { sha: "a1b2c3d4e5f6", subject: "WEB-412 keep the promo code", date: "2026-12-03T07:00:00Z" },
    { sha: "0f9e8d7c6b5a", subject: "wip web-412", date: "2026-12-02T07:00:00Z" },
  ]);
  assert.deepEqual(github.branches, ["origin/web-412-keep-promo-code"]);
  assert.equal(github.count, 5);
});

test("the context object has the ticket header and a count per source", () => {
  const context = toTicketContext({ id: "WEB-412", linear: toLinearContext(LINEAR_ANSWER), github: toGithubContext({ id: "WEB-412", ...GITHUB_ANSWER }), checkedAt: 1000 });
  assert.equal(context.title, "Checkout: keep the promo code after a failed payment");
  assert.equal(context.state, "In Progress");
  assert.deepEqual(context.counts, { linear: 6, github: 5 });
  assert.equal(context.checkedAt, 1000);
});

test("a Linear auth error shows a message, and GitHub still shows", () => {
  const linear = toLinearContext({ status: "error", reason: "auth" });
  assert.equal(linear.status, "error");
  if (linear.status !== "error") return;
  assert.equal(linear.reason, "auth");
  assert.match(linear.message, /Linear key/);
  const context = toTicketContext({ id: "WEB-412", linear, github: toGithubContext({ id: "WEB-412", ...GITHUB_ANSWER }), checkedAt: 0 });
  assert.equal(context.title, null);
  assert.deepEqual(context.counts, { linear: null, github: 5 });
});

test("Linear without the ticket, broken gh output and a failed gh read as errors, not crashes", () => {
  const missing = toLinearContext({ status: "success", data: { issue: null } });
  assert.equal(missing.status, "error");
  assert.equal(toLinearContext({ status: "error", reason: "failed", message: "Entity not found" }).status, "error");
  const broken = toGithubContext({ id: "WEB-412", pullRequests: "not json", issues: "[]", commits: "", branches: "" });
  assert.equal(broken.status, "error");
  const notRepo = toGithubContext({ id: "WEB-412", pullRequests: null, issues: null, commits: "", branches: "" });
  assert.equal(notRepo.status, "error");
});

// join-com/frontend has GitHub issues turned off: gh issue list exits 1 there, gh pr list works.
test("a repo with issues turned off still shows its PRs, with no issues", () => {
  const pr = { number: 7, title: "WEB-412 cart", url: "https://github.com/a/b/pull/7", state: "OPEN", isDraft: false, headRefName: "web-412-cart" };
  const context = toGithubContext({ id: "WEB-412", pullRequests: JSON.stringify([pr]), issues: null, commits: "", branches: "" });
  assert.equal(context.status, "success");
  assert.equal(context.status === "success" && context.pullRequests.length, 1);
  assert.deepEqual(context.status === "success" && context.issues, []);
});

test("switching between two agents within 5 min doesn't fetch again; older than that, it does", () => {
  const now = 10 * QUICK_CHECK_MS;
  const a = getQuickCheckKey({ id: "WEB-412", folder: "/code/storefront/WEB-412" });
  const b = getQuickCheckKey({ id: "WEB-420", folder: "/code/storefront/WEB-420" });
  /** @type {Record<string, { checkedAt: number }>} */
  const checks = {};
  assert.equal(needsQuickCheck({ checks, key: a, now, loading: new Set() }), true);
  checks[a] = { checkedAt: now };
  assert.equal(needsQuickCheck({ checks, key: b, now: now + 1000, loading: new Set() }), true);
  checks[b] = { checkedAt: now + 1000 };
  assert.equal(needsQuickCheck({ checks, key: a, now: now + 2000, loading: new Set() }), false);
  assert.equal(needsQuickCheck({ checks, key: b, now: now + QUICK_CHECK_MS - 1, loading: new Set() }), false);
  assert.equal(needsQuickCheck({ checks, key: a, now: now + QUICK_CHECK_MS + 1, loading: new Set() }), true);
  // A check on its way is not started twice.
  assert.equal(needsQuickCheck({ checks: {}, key: a, now, loading: new Set([a]) }), false);
  assert.equal(QUICK_CHECK_MS, 5 * 60_000);
});

test("the same ticket in another repo folder is checked on its own", () => {
  const web = getQuickCheckKey({ id: "WEB-412", folder: "/code/storefront" });
  const api = getQuickCheckKey({ id: "WEB-412", folder: "/code/api" });
  assert.notEqual(web, api);
  assert.equal(needsQuickCheck({ checks: { [web]: { checkedAt: 0 } }, key: api, now: 1, loading: new Set() }), true);
  assert.equal(getQuickCheckKey({ id: "WEB-412", folder: null }), getQuickCheckKey({ id: "WEB-412", folder: null }));
});


// What the gather's claude answers: its notes, then the JSON block.
const GATHER_ANSWER = `I read the ticket, the PR and two Slack threads.

\`\`\`json
{
  "summary": "The promo code is dropped when a 3DS challenge fails. Product wants it kept for 30 min.",
  "points": [
    { "kind": "decided", "text": "Keep the code for 30 min, same as the cart TTL.", "source": { "kind": "linear", "label": "WEB-412", "url": "https://linear.app/orbit/issue/WEB-412" } },
    { "kind": "open", "text": "Does a PayPal return hit the same path?", "source": { "kind": "slack", "label": "#checkout", "url": "https://orbit.slack.com/archives/C1/p1" } },
    { "kind": "risk", "text": "Customers are charged without the discount today.", "source": { "kind": "github", "label": "#1190" } },
    { "kind": "maybe", "text": "Not a kind the tab knows." },
    { "kind": "open", "text": "" }
  ],
  "nextStep": "Move the code to the cart API, then cover PayPal returns.",
  "links": [
    { "kind": "slack", "label": "#checkout thread", "url": "https://orbit.slack.com/archives/C1/p1" },
    { "kind": "github", "label": "#1284", "url": "https://github.com/orbit/storefront/pull/1284" },
    { "kind": "fax", "label": "nope", "url": "x" }
  ]
}
\`\`\``;

test("the gather prompt names the ticket and every source, and asks for the JSON answer", () => {
  const prompt = buildGatherPrompt({ id: "WEB-412", title: "Keep the promo code", url: "https://linear.app/orbit/issue/WEB-412", links: ["https://github.com/orbit/storefront/pull/1284"] });
  for (const word of ["WEB-412", "Linear", "GitHub", "Slack", "https://github.com/orbit/storefront/pull/1284", "decided", "open", "risk", "nextStep", "```json"]) {
    assert.ok(prompt.includes(word), `the prompt names ${word}`);
  }
});

test("the gather runs haiku with read-only tools: Linear, Slack and gh reads allowed, edits and writes not", () => {
  assert.equal(GATHER_MODEL, "haiku");
  assert.equal(GATHER_TIMEOUT_MS, 3 * 60_000);
  assert.ok(ALLOWED_TOOLS.some((tool) => tool.startsWith("mcp__claude_ai_Linear__")));
  assert.ok(ALLOWED_TOOLS.some((tool) => tool.startsWith("mcp__claude_ai_Slack__slack_search")));
  assert.ok(ALLOWED_TOOLS.includes("Bash(gh pr view:*)"));
  assert.ok(!ALLOWED_TOOLS.some((tool) => /Edit|Write|send|save|create|update|delete/i.test(tool)), "no write tool is allowed");
  for (const tool of ["Edit", "Write", "NotebookEdit", "mcp__claude_ai_Slack__slack_send_message", "mcp__claude_ai_Linear__save_issue"]) {
    assert.ok(DISALLOWED_TOOLS.includes(tool), `${tool} is disallowed`);
  }
});

test("the gather denies every write, even ones the person's own settings allow", () => {
  const writes = [
    "Bash(gh pr comment:*)", "Bash(gh pr review:*)", "Bash(gh pr merge:*)", "Bash(gh pr edit:*)", "Bash(gh pr close:*)", "Bash(gh pr create:*)",
    "Bash(gh issue comment:*)", "Bash(gh issue edit:*)", "Bash(gh issue close:*)", "Bash(gh issue create:*)", "Bash(gh api:*)",
    "Bash(git push:*)", "Bash(git commit:*)",
    // git log and git show can write a file (--output); a prefix rule can't tell, so both are denied whole.
    "Bash(git log:*)", "Bash(git show:*)",
    "mcp__claude_ai_Slack__slack_send_message", "mcp__claude_ai_Slack__slack_send_message_draft", "mcp__claude_ai_Slack__slack_schedule_message",
    "mcp__claude_ai_Slack__slack_create_canvas", "mcp__claude_ai_Slack__slack_update_canvas", "mcp__claude_ai_Slack__slack_add_reaction",
  ];
  for (const tool of writes) assert.ok(DISALLOWED_TOOLS.includes(tool), `${tool} is denied`);
  for (const prefix of ["save", "create", "delete", "update", "merge", "submit", "resolve", "share", "unshare", "mark", "retire", "restore", "prepare"]) {
    assert.ok(DISALLOWED_TOOLS.some((tool) => tool.startsWith(`mcp__claude_ai_Linear__${prefix}_`)), `a Linear ${prefix}_ tool is denied`);
  }
  assert.ok(!ALLOWED_TOOLS.some((tool) => tool.startsWith("Bash(git ")), "git is not allowed: --output writes files");
  assert.ok(!ALLOWED_TOOLS.some((tool) => DISALLOWED_TOOLS.includes(tool)));
});

test("the gather answer reads into the summary, the points with their sources, the next step and the links", () => {
  const gather = parseGather(GATHER_ANSWER);
  assert.ok(gather);
  assert.equal(gather.summary, "The promo code is dropped when a 3DS challenge fails. Product wants it kept for 30 min.");
  assert.deepEqual(gather.points.map((p) => p.kind), ["decided", "open", "risk"]);
  assert.deepEqual(gather.points[1].source, { kind: "slack", label: "#checkout", url: "https://orbit.slack.com/archives/C1/p1" });
  assert.deepEqual(gather.points[2].source, { kind: "github", label: "#1190", url: null });
  assert.equal(gather.nextStep, "Move the code to the cart API, then cover PayPal returns.");
  assert.deepEqual(gather.links.map((l) => l.kind), ["slack", "github"]);
});

test("broken gather output is rejected", () => {
  assert.equal(parseGather(""), null);
  assert.equal(parseGather("I could not find anything."), null);
  assert.equal(parseGather("```json\n{ not json\n```"), null);
  assert.equal(parseGather('```json\n{ "points": [] }\n```'), null);
  assert.equal(parseGather('```json\n{ "summary": "", "points": [] }\n```'), null);
  assert.equal(parseGather('```json\n{ "summary": "ok", "points": "nope" }\n```'), null);
  // A bare JSON answer without the fence still reads.
  assert.equal(parseGather('{ "summary": "ok", "points": [], "nextStep": "" }')?.summary, "ok");
});

test("a finished gather is saved with the counts it saw; a timeout or a failed run saves nothing", () => {
  const counts = { linear: 6, github: 5 };
  const ok = toGatherOutcome({ id: "WEB-412", run: { text: GATHER_ANSWER, isError: false, isTimedOut: false, costUsd: 0.01 }, counts, gatheredAt: "2026-12-03T10:00:00Z" });
  assert.equal(ok.status, "success");
  if (ok.status !== "success") return;
  assert.equal(ok.gather.id, "WEB-412");
  assert.deepEqual(ok.gather.counts, counts);
  assert.equal(ok.gather.gatheredAt, "2026-12-03T10:00:00Z");
  const timedOut = toGatherOutcome({ id: "WEB-412", run: { text: "", isError: true, isTimedOut: true, costUsd: null }, counts, gatheredAt: "x" });
  assert.deepEqual(timedOut, { status: "error", reason: "timeout", message: "The gather stopped after 3 minutes. Nothing was saved." });
  assert.equal(toGatherOutcome({ id: "WEB-412", run: { text: "no json", isError: false, isTimedOut: false, costUsd: null }, counts, gatheredAt: "x" }).status, "error");
  assert.equal(toGatherOutcome({ id: "WEB-412", run: { text: GATHER_ANSWER, isError: true, isTimedOut: false, costUsd: null }, counts, gatheredAt: "x" }).status, "error");
});

test("a saved gather reads back whole; a broken file reads as none", () => {
  const ok = toGatherOutcome({ id: "WEB-412", run: { text: GATHER_ANSWER, isError: false, isTimedOut: false, costUsd: 0.01 }, counts: { linear: 1, github: 2 }, gatheredAt: "2026-12-03T10:00:00Z" });
  if (ok.status !== "success") throw new Error("expected a gather");
  assert.deepEqual(readGather(JSON.parse(JSON.stringify(ok.gather))), ok.gather);
  assert.equal(readGather(null), null);
  assert.equal(readGather({ id: "WEB-412" }), null);
});

test("a second click while a gather runs does nothing", () => {
  assert.equal(canStartGather({ running: null }), true);
  assert.equal(canStartGather({ running: "WEB-412" }), false);
  assert.equal(canStartGather({ running: "WEB-420" }), false);
});

test("the stale dot counts Linear and GitHub items added since the last gather", () => {
  const gather = { counts: { linear: 3, github: 2 } };
  assert.equal(getNewSinceGather({ counts: { linear: 5, github: 3 }, gather }), 3);
  assert.equal(getNewSinceGather({ counts: { linear: 4, github: 2 }, gather }), 1);
  // Equal or lower counts: no dot.
  assert.equal(getNewSinceGather({ counts: { linear: 3, github: 2 }, gather }), 0);
  assert.equal(getNewSinceGather({ counts: { linear: 1, github: 0 }, gather }), 0);
  // One source lower does not hide the other's new items.
  assert.equal(getNewSinceGather({ counts: { linear: 1, github: 4 }, gather }), 2);
  // No gather yet, or a source the check or the gather could not count: nothing from it.
  assert.equal(getNewSinceGather({ counts: { linear: 9, github: 9 }, gather: null }), 0);
  assert.equal(getNewSinceGather({ counts: { linear: null, github: 4 }, gather }), 2);
  assert.equal(getNewSinceGather({ counts: { linear: 9, github: 9 }, gather: { counts: { linear: null, github: null } } }), 0);
});

test("the markdown for the agent has the summary, the points and the links after a gather", () => {
  const context = toTicketContext({ id: "WEB-412", linear: toLinearContext(LINEAR_ANSWER), github: toGithubContext({ id: "WEB-412", ...GITHUB_ANSWER }), checkedAt: 0 });
  const outcome = toGatherOutcome({ id: "WEB-412", run: { text: GATHER_ANSWER, isError: false, isTimedOut: false, costUsd: null }, counts: context.counts, gatheredAt: "2026-12-03T10:00:00Z" });
  if (outcome.status !== "success") throw new Error("expected a gather");
  const markdown = toAgentMarkdown({ context, gather: outcome.gather });
  assert.match(markdown, /^## WEB-412: Checkout: keep the promo code after a failed payment/);
  assert.ok(markdown.includes("The promo code is dropped when a 3DS challenge fails."));
  assert.ok(markdown.includes("**Decided**\n- Keep the code for 30 min, same as the cart TTL. ([WEB-412](https://linear.app/orbit/issue/WEB-412))"));
  assert.ok(markdown.includes("- Customers are charged without the discount today. (#1190)"));
  assert.ok(markdown.includes("**Next step:** Move the code to the cart API, then cover PayPal returns."));
  assert.ok(markdown.includes("- [#checkout thread](https://orbit.slack.com/archives/C1/p1)"));
  assert.ok(markdown.includes("- [#1284](https://github.com/orbit/storefront/pull/1284)"));
  // The ticket and the PR are listed once, though the check and the gather both have them.
  assert.equal(markdown.split("https://github.com/orbit/storefront/pull/1284)").length - 1, 1);
});

test("before a gather, the markdown for the agent has only the links", () => {
  const context = toTicketContext({ id: "WEB-412", linear: toLinearContext(LINEAR_ANSWER), github: toGithubContext({ id: "WEB-412", ...GITHUB_ANSWER }), checkedAt: 0 });
  const markdown = toAgentMarkdown({ context, gather: null });
  assert.equal(markdown, [
    "## WEB-412: Checkout: keep the promo code after a failed payment",
    "",
    "**Links**",
    "- [WEB-412](https://linear.app/orbit/issue/WEB-412)",
    "- [WEB-400](https://linear.app/orbit/issue/WEB-400)",
    "- [WEB-398](https://linear.app/orbit/issue/WEB-398)",
    "- [WEB-390](https://linear.app/orbit/issue/WEB-390)",
    "- [#1284](https://github.com/orbit/storefront/pull/1284)",
    "- [#1190](https://github.com/orbit/storefront/issues/1190)",
  ].join("\n"));
  // Without Linear: the ID alone as the title.
  const noLinear = toTicketContext({ id: "WEB-412", linear: toLinearContext({ status: "error", reason: "auth" }), github: toGithubContext({ id: "WEB-412", ...GITHUB_ANSWER }), checkedAt: 0 });
  assert.match(toAgentMarkdown({ context: noLinear, gather: null }), /^## WEB-412\n/);
});

test("under a minute, a missing or a future date reads as just now; older ages in their largest unit with ago", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  assert.equal(formatAgo({ at: "2026-12-03T12:00:00Z", now }), "just now");
  assert.equal(formatAgo({ at: "2026-12-03T11:59:48Z", now }), "just now");
  assert.equal(formatAgo({ at: "nope", now }), "just now");
  assert.equal(formatAgo({ at: "2026-12-04T12:00:00Z", now }), "just now");
  assert.equal(formatAgo({ at: "2026-12-03T11:30:00Z", now }), "30m ago");
  assert.equal(formatAgo({ at: "2026-12-03T10:00:00Z", now }), "2h ago");
  assert.equal(formatAgo({ at: "2026-11-30T12:00:00Z", now }), "3d ago");
});

test("WEB-41's check does not count WEB-412's branches and commits", () => {
  const github = toGithubContext({
    id: "WEB-41", pullRequests: "[]", issues: "[]",
    commits: "aaa\u001fWEB-412 keep the promo code\u001f2026-12-03T07:00:00Z\nbbb\u001fweb-41: fix the cart\u001f2026-12-02T07:00:00Z\nccc\u001fFixes WEB-41.\u001f2026-12-01T07:00:00Z\n",
    branches: "origin/web-412-keep-promo-code\norigin/web-41-cart\norigin/gentrit/WEB-41\norigin/xweb-41\n",
  });
  assert.equal(github.status, "success");
  if (github.status !== "success") return;
  assert.deepEqual(github.commits.map((c) => c.sha), ["bbb", "ccc"]);
  assert.deepEqual(github.branches, ["origin/web-41-cart", "origin/gentrit/WEB-41"]);
  assert.equal(github.count, 4);
});

test("only a whole ticket ID is one", () => {
  assert.equal(isTicketId("WEB-412"), true);
  assert.equal(isTicketId("web-412"), false);
  assert.equal(isTicketId("WEB-412; rm -rf"), false);
  assert.equal(isTicketId("../WEB-1"), false);
});

// Herdr loads mods through a symlink (~/.config/herdr-app/mods/gh44-omnia -> the repo), so the
// panel runs gather.mjs by its symlinked path. It must still run, not exit 0 silently.
test("gather.mjs runs when started through a symlinked mod folder", () => {
  const scriptsFolder = fileURLToPath(new URL("../gh44-omnia/mods/gh44-omnia", import.meta.url));
  const tempFolder = mkdtempSync(join(tmpdir(), "gather-link-"));
  const linkedMod = join(tempFolder, "gh44-omnia");
  symlinkSync(scriptsFolder, linkedMod);
  try {
    const r = spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", join(linkedMod, "context/service/gather.mjs"), "--id", "x"], { encoding: "utf8" });
    assert.deepEqual(JSON.parse(r.stdout.trim()), { status: "error", reason: "failed", message: "--id, --cwd and --home are required" });
  } finally {
    rmSync(tempFolder, { recursive: true, force: true });
  }
});
