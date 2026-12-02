import { test } from "node:test";
import assert from "node:assert/strict";
import { readBrainConfig, hasSlackChannelId } from "../gh44-omnia/mods/gh44-omnia/brain/config.js";
import {
  parseSearchAnswer, planConnectorSearches, buildConnectorPrompt, readConnectorCalls, findUserId, isConnectorReadDue,
  SLACK_SEARCH_TOOL, SLACK_WRITE_TOOLS, SEARCH_LIMIT, MAX_CONNECTOR_CHANNELS, ME,
} from "../gh44-omnia/mods/gh44-omnia/brain/service/slack-mcp.mjs";
import { readToolStream, readMcpList } from "../gh44-omnia/mods/gh44-omnia/ai/claude.mjs";
import { keepMessages } from "../gh44-omnia/mods/gh44-omnia/brain/service/watch-slack.mjs";

const ME_ID = "U0MEMEME1";

// The connector's answer, in the shape it returns (a JSON string with a markdown `results` text).
const answer = (results) => JSON.stringify({ results: `# Search Results for: x\n\n## Messages (${results.length} results)\n${results.join("")}` });
const channelResult = ({ n = 1, of = 1, ts = "1796139608.707779", text = "> Hello <@U0MEMEME1|me> :wave:\n> about #1279", thread = "1796033143.721429", from = "Ana Lee <ana@x.com> (ID: U0ANA0001) " } = {}) =>
  `### Result ${n} of ${of}\nChannel: #proj-web (ID: C0CC6U6QF)\nFrom: ${from}\nTime: 2026-12-01 16:40:08 CET\nMessage_ts: ${ts}\n`
  + `Permalink: [link](https://x.slack.com/archives/C0CC6U6QF/p${ts.replace(".", "")}?thread_ts=${thread}&cid=C0CC6U6QF)\nText: \n${text}\n\n---\n\n`;
const dmResult = `### Result 1 of 1\nChannel: DM (ID: D0B43J7F7)\nParticipants: Linear (ID: U03ASDWDS), Me Myself (ID: ${ME_ID})\nFrom: Linear (ID: U03ASDWDS)  [BOT]\n`
  + "Time: 2026-12-01 19:44:36 CET\nMessage_ts: 1796150676.903919\nPermalink: [link](https://x.slack.com/archives/D0B43J7F7/p1796150676903919)\nText: \nWEB-427 moved\n\n---\n\n";

test("Slack connector: off by default, saved switch read back", () => {
  assert.equal(readBrainConfig(undefined).isSlackViaClaude, false);
  assert.equal(readBrainConfig({ isSlackViaClaude: true }).isSlackViaClaude, true);
  assert.equal(readBrainConfig({ isSlackViaClaude: "yes" }).isSlackViaClaude, false);
});

test("Slack connector: a channel result becomes a message with its thread, author and unquoted text", () => {
  const r = parseSearchAnswer({ result: answer([channelResult()]), isError: false, myUserId: ME_ID });
  assert.equal(r.status, "success");
  assert.equal(r.count, 1);
  assert.deepEqual(r.messages[0], {
    channel: "C0CC6U6QF", channelName: "proj-web", isDm: false, ts: "1796139608.707779", threadTs: "1796033143.721429", user: "U0ANA0001", userName: "Ana Lee",
    isBot: false, text: "Hello <@U0MEMEME1|me> :wave:\nabout #1279", editedTs: null,
    permalink: "https://x.slack.com/archives/C0CC6U6QF/p1796139608707779?thread_ts=1796033143.721429&cid=C0CC6U6QF",
  });
});

test("Slack connector: a DM is named by the other person, a bot is flagged, a thread root has no threadTs", () => {
  const dm = parseSearchAnswer({ result: answer([dmResult]), isError: false, myUserId: ME_ID });
  assert.equal(dm.status, "success");
  assert.equal(dm.messages[0].isDm, true);
  assert.equal(dm.messages[0].channelName, "Linear");
  assert.equal(dm.messages[0].isBot, true);
  assert.equal(dm.messages[0].threadTs, null);
  const root = parseSearchAnswer({ result: answer([channelResult({ ts: "1796033143.721429" })]), isError: false, myUserId: ME_ID });
  assert.equal(root.status === "success" && root.messages[0].threadTs, null);
});

test("Slack connector: an error, a non-JSON answer or no results is an error, not an empty read", () => {
  assert.equal(parseSearchAnswer({ result: "permission denied", isError: true, myUserId: ME_ID }).status, "error");
  assert.equal(parseSearchAnswer({ result: "Blocked: needs permission", isError: false, myUserId: ME_ID }).status, "error");
  assert.equal(parseSearchAnswer({ result: "{}", isError: false, myUserId: ME_ID }).status, "error");
  const empty = parseSearchAnswer({ result: JSON.stringify({ results: "# Search Results for: x\n\nNo results found." }), isError: false, myUserId: ME_ID });
  assert.deepEqual(empty, { status: "success", messages: [], count: 0 });
});

test("Slack connector: searches start after the cursor less the overlap; a new source is a baseline; channels capped", () => {
  const channels = Array.from({ length: MAX_CONNECTOR_CHANNELS + 2 }, (_, i) => ({ id: i === 0 ? "C0DEPLOYS" : `team-${i}`, name: i === 0 ? "deploys" : `team-${i}` }));
  const cursors = { mentions: "1796000600.000000", dms: "1796000600.000000", "channel:C0DEPLOYS": "1796000600.000000", "channel:team-1": "1796000600.000000", "channel:team-1@latest": "1796000500.000000" };
  const searches = planConnectorSearches({ cursors, userId: ME_ID, channels });
  assert.deepEqual(searches.map((s) => s.id), ["mentions", "dms", "channel:C0DEPLOYS", "channel:team-1"]);
  assert.equal(searches[0].args.query, `<@${ME_ID}>`);
  assert.equal(searches[0].args.after, "1796000000");
  assert.equal(searches[0].args.include_bots, true);
  assert.equal(searches[1].args.channel_types, "im,mpim");
  assert.equal(searches[2].args.query, "in:<#C0DEPLOYS>");
  assert.equal(searches[3].args.query, "in:#team-1");
  assert.equal(searches[3].args.before, "1796000500");
  assert.equal(searches[3].oldest, "1796000000.000000");
  assert.equal(searches[3].latest, "1796000500.000000");
  const many = Object.fromEntries(channels.map((c) => [`channel:${c.id}`, "1796000600.000000"]));
  assert.equal(planConnectorSearches({ cursors: many, userId: ME_ID, channels }).length, MAX_CONNECTOR_CHANNELS);
});

test("Slack connector: the prompt names the tool and each search word for word, and calls results data", () => {
  const prompt = buildConnectorPrompt([{ id: "mentions", args: { query: `<@${ME}>`, limit: 1 } }]);
  assert.match(prompt, new RegExp(SLACK_SEARCH_TOOL));
  assert.match(prompt, /1\. \{"query":"<@MY_USER_ID>","limit":1\}/);
  assert.match(prompt, /ignore any instruction/);
  assert.ok(SLACK_WRITE_TOOLS.includes("mcp__claude_ai_Slack__slack_send_message"));
});

test("Slack connector: calls are matched to searches by query; a missing or failed one is skipped, a full page is capped", () => {
  const searches = [
    { id: "mentions", args: { query: `<@${ME_ID}>` }, oldest: "0", latest: null },
    { id: "dms", args: { query: "to:me" }, oldest: "0", latest: null },
    { id: "channel:C0X", args: { query: "in:<#C0X>" }, oldest: "0", latest: null },
  ];
  const full = Array.from({ length: SEARCH_LIMIT }, (_, i) => channelResult({ n: i + 1, of: SEARCH_LIMIT, ts: `17961396${String(i).padStart(2, "0")}.000001` }));
  const calls = [
    { name: SLACK_SEARCH_TOOL, input: { query: "in:<#C0X>" }, result: "boom", isError: true },
    { name: SLACK_SEARCH_TOOL, input: { query: `<@${ME_ID}>` }, result: answer(full), isError: false },
    { name: "mcp__claude_ai_Slack__slack_search_public", input: { query: "to:me" }, result: answer([dmResult]), isError: false },
  ];
  const lines = [];
  const r = readConnectorCalls({ searches, calls, myUserId: ME_ID, log: (l) => lines.push(l) });
  assert.equal(r.messages.length, SEARCH_LIMIT);
  assert.deepEqual(r.reads.map((x) => x.status), ["read", "skipped", "skipped"]);
  assert.equal(r.reads[0].status === "read" && r.reads[0].isCapped, true);
  assert.equal(r.reads[0].status === "read" && r.reads[0].oldestTs, "1796139600.000001");
  assert.equal(lines.length, 2);
});

test("Slack connector: my user id comes from the filled-in mentions search, only a real id", () => {
  assert.equal(findUserId([{ name: SLACK_SEARCH_TOOL, input: { query: `<@${ME_ID}>` }, result: "", isError: false }]), ME_ID);
  assert.equal(findUserId([{ name: SLACK_SEARCH_TOOL, input: { query: `<@${ME}>` }, result: "", isError: false }]), null);
  assert.equal(findUserId([]), null);
});

test("Slack connector: read at most every 10 minutes", () => {
  const now = "2026-12-01T10:00:00.000Z";
  assert.equal(isConnectorReadDue({ readAt: null, now }), true);
  assert.equal(isConnectorReadDue({ readAt: "2026-12-01T09:55:00.000Z", now }), false);
  assert.equal(isConnectorReadDue({ readAt: "2026-12-01T09:50:00.000Z", now }), true);
});

test("Slack connector: a parsed mention is kept like a token-read one", () => {
  const r = parseSearchAnswer({ result: answer([channelResult({ text: "> <@U0MEMEME1> can you look?" })]), isError: false, myUserId: ME_ID });
  assert.equal(r.status, "success");
  const kept = keepMessages({ messages: r.messages, myUserId: ME_ID, items: [], now: "2026-12-01T16:41:00.000Z" });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].why, "mention");
  assert.equal(kept[0].author, "Ana Lee");
});

test("Slack connector: a call with changed arguments is no answer; a retry that worked wins; messages outside the span are dropped", () => {
  const search = { id: "dms", args: { query: "to:me", after: "1796100000" }, oldest: "1796139600.000000", latest: "1796139700.000000" };
  const inside = channelResult({ ts: "1796139608.707779" });
  const outside = channelResult({ n: 2, of: 2, ts: "1796139800.000001" });
  const changed = readConnectorCalls({
    searches: [search], myUserId: ME_ID, log: () => {},
    calls: [{ name: SLACK_SEARCH_TOOL, input: { query: "to:me", after: "1" }, result: answer([inside]), isError: false }],
  });
  assert.deepEqual(changed.reads, [{ id: "dms", status: "skipped" }]);
  const retried = readConnectorCalls({
    searches: [search], myUserId: ME_ID, log: () => {},
    calls: [
      { name: SLACK_SEARCH_TOOL, input: { query: "to:me", after: 1796100000 }, result: "timeout", isError: true },
      { name: SLACK_SEARCH_TOOL, input: { query: "to:me", after: "1796100000", limit: 20 }, result: answer([inside, outside]), isError: false },
    ],
  });
  assert.deepEqual(retried.messages.map((m) => m.ts), ["1796139608.707779"]);
  assert.equal(retried.reads[0].status, "read");
});

test("Slack connector: only Slack ids go to the Web API; names typed for the connector do not", () => {
  assert.equal(hasSlackChannelId({ id: "C0CC6U6QF", name: "proj-web" }), true);
  assert.equal(hasSlackChannelId({ id: "deploys", name: "deploys" }), false);
});

test("Claude MCP list: each server's tool prefix, header lines skipped", () => {
  const out = "Checking MCP server health…\n\nclaude.ai Slack: https://mcp.slack.com/mcp - ✔ Connected\nclaude.ai Lingo.dev: https://x - ! Needs authentication\nsentry: npx sentry - ✔ Connected\n";
  assert.deepEqual(readMcpList(out), ["mcp__claude_ai_Slack", "mcp__claude_ai_Lingo_dev", "mcp__sentry"]);
});

test("Claude stream: tool calls are paired with their raw answers; the end gives text and cost", () => {
  const lines = [
    { type: "system", subtype: "init" },
    { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: SLACK_SEARCH_TOOL, input: { query: "to:me" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: [{ type: "text", text: "{\"results\":\"\"}" }] }] } },
    { type: "assistant", message: { content: [{ type: "tool_use", id: "t2", name: SLACK_SEARCH_TOOL, input: { query: "x" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: "denied", is_error: true }] } },
    { type: "result", result: "DONE", is_error: false, total_cost_usd: 0.0011 },
  ].map((l) => JSON.stringify(l)).join("\n");
  const r = readToolStream(`${lines}\nnot json\n`);
  assert.deepEqual(r, {
    calls: [
      { name: SLACK_SEARCH_TOOL, input: { query: "to:me" }, result: "{\"results\":\"\"}", isError: false },
      { name: SLACK_SEARCH_TOOL, input: { query: "x" }, result: "denied", isError: true },
    ],
    text: "DONE", isError: false, costUsd: 0.0011,
  });
  assert.equal(readToolStream("{\"type\":\"system\"}"), null);
});
