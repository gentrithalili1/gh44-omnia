import { test } from "node:test";
import assert from "node:assert/strict";
import { findStartAgent, readRowMatch, getLeadWaitMs, NEW_AGENT_WAIT_MS } from "../gh44-omnia/mods/gh44-agents/startMatch.js";

// Herdr's agents and spaces as starts.js findNewAgent hands them over: isLocal is the address test only.
const spaces = [
  { id: "web", machine: null, name: "web" },
  { id: "vps-web", machine: "vps", name: "web" },
  { id: "vps-api", machine: "vps", name: "api" },
];

test("a tab on this computer: the new agent in a new tab of that space", () => {
  const agents = [
    { address: "t1", space: "web", tab: "tab1", cwd: "/c/web", isLocal: true },
    { address: "t2", space: "web", tab: "tab2", cwd: "/c/web", isLocal: true },
    { address: "t3", space: "api", tab: "tab3", cwd: "/c/api", isLocal: true },
  ];
  const match = { kind: "tab", space: "web", knownTabs: ["tab1"] };
  assert.equal(findStartAgent({ known: ["t1", "t3"], match, agents, spaces }), "t2");
  // Before its tab shows, nothing: not an older agent in that space, nor a new one elsewhere.
  assert.equal(findStartAgent({ known: ["t1"], match, agents: agents.filter((a) => a.address !== "t2"), spaces }), null);
});

test("a tab on another machine: its agent counts though its address is remote", () => {
  const agents = [
    { address: "vps/t1", space: "vps-web", tab: "tab1", cwd: "/c/web", isLocal: false },
    { address: "vps/t2", space: "vps-web", tab: "tab2", cwd: "/c/web", isLocal: false },
    { address: "vps/t3", space: "vps-api", tab: "tab3", cwd: "/c/api", isLocal: false },
  ];
  assert.equal(findStartAgent({ known: ["vps/t1"], match: { kind: "tab", space: "vps-web", knownTabs: ["tab1"] }, agents, spaces }), "vps/t2");
  // A folder match still takes only this computer's agents.
  assert.equal(findStartAgent({ known: [], match: { kind: "folder", folder: "/c/api" }, agents, spaces }), null);
});

test("a new space on another machine: the agent in the one new space of that name there", () => {
  const agents = [{ address: "vps/t7", space: "vps-web", tab: "tab7", cwd: "/c/web", isLocal: false }];
  const match = { kind: "space", machine: "vps", name: "web", knownSpaces: ["web", "vps-api"] };
  assert.equal(findStartAgent({ known: [], match, agents, spaces }), "vps/t7");
  // The space was there before the start: not it.
  assert.equal(findStartAgent({ known: [], match: { ...match, knownSpaces: ["vps-web"] }, agents, spaces }), null);
  // Its agent without a tab yet is not picked.
  assert.equal(findStartAgent({ known: [], match, agents: [{ ...agents[0], tab: null }], spaces }), null);
});

test("an ambiguous match bails: two new spaces of that name on the machine", () => {
  const twice = [...spaces, { id: "vps-web-2", machine: "vps", name: "web" }];
  const agents = [
    { address: "vps/t7", space: "vps-web", tab: "tab7", cwd: "/c/web", isLocal: false },
    { address: "vps/t8", space: "vps-web-2", tab: "tab8", cwd: "/c/web", isLocal: false },
  ];
  assert.equal(findStartAgent({ known: [], match: { kind: "space", machine: "vps", name: "web", knownSpaces: [] }, agents, spaces: twice }), null);
});

test("a lead started from a row: waits for its row, then matches the folder gh44-omnia reports", () => {
  assert.deepEqual(readRowMatch({ rowId: "r1", started: undefined }), { status: "waiting" });
  assert.deepEqual(readRowMatch({ rowId: "r1", started: { id: "r2", folder: "/c/other" } }), { status: "waiting" });
  assert.deepEqual(readRowMatch({ rowId: "r1", started: { id: "r1", folder: "" } }), { status: "failed" });
  assert.deepEqual(readRowMatch({ rowId: "r1", started: { id: "r1" } }), { status: "failed" });
  const row = readRowMatch({ rowId: "r1", started: { id: "r1", folder: "/w/feature" } });
  assert.deepEqual(row, { status: "found", match: { kind: "folder", folder: "/w/feature" } });
  const agents = [
    { address: "t1", space: "main", tab: "tab1", cwd: "/w/main", isLocal: true },
    { address: "t2", space: "feature", tab: "tab2", cwd: "/w/feature/", isLocal: true },
  ];
  assert.equal(row.status === "found" ? findStartAgent({ known: ["t1"], match: row.match, agents, spaces }) : null, "t2");
});

test("a lead's crown waits 60 s for a tab or space, 10 min for a row's folder; a section's place 60 s", () => {
  assert.equal(NEW_AGENT_WAIT_MS.watch, 60_000);
  assert.equal(NEW_AGENT_WAIT_MS.handover, 600_000);
  assert.equal(getLeadWaitMs({ rowId: null }), 60_000);
  assert.equal(getLeadWaitMs({ rowId: "r1" }), 600_000);
});
