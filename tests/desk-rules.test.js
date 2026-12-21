import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ruleHit, matches, parseToken, tokenText, ruleText, valueLabel, takeTokens, getUnknownToken, flipToken, addToken, readRules,
  getLeads, getMachines, getRuleFieldItems, getRuleValueItems, STATUS_VALUES,
} from "../gh44-omnia/mods/gh44-desk/model/rules.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getDemoInput } from "../gh44-omnia/mods/gh44-desk/model/demo.js";

const NOW = 1_800_000_000_000;
const world = getDeskWorld(getDemoInput({ now: NOW }));
const member = (id) => world.members.find((m) => m.id === id);
const hitIds = (rules, unseen = null) => world.members.filter((m) => matches({ member: m, rules, world, unseen })).map((m) => m.id);

test("status rules: a state, working takes quiet agents, unseen reads the not-seen set", () => {
  assert.equal(ruleHit({ member: member("t43"), rule: { field: "status", op: "is", value: "needs" }, world }), true);
  assert.equal(ruleHit({ member: member("t71"), rule: { field: "status", op: "is", value: "working" }, world }), true);
  assert.equal(ruleHit({ member: member("t42"), rule: { field: "status", op: "is", value: "unseen" }, world, unseen: new Set(["t42"]) }), true);
  assert.equal(ruleHit({ member: member("t42"), rule: { field: "status", op: "is", value: "unseen" }, world }), false);
});

test("space, lead, machine and name rules", () => {
  assert.equal(ruleHit({ member: member("t53"), rule: { field: "space", op: "is", value: "theme" }, world }), true);
  // lead: the agent's root, so the lead itself and every child match
  assert.deepEqual(hitIds([{ field: "lead", op: "is", value: "t51" }]), ["t51", "t52", "t53"]);
  assert.deepEqual(hitIds([{ field: "machine", op: "is", value: "mini" }]), ["t71"]);
  assert.equal(ruleHit({ member: member("t43"), rule: { field: "name", op: "is", value: "CLEAN" }, world }), true);
  assert.equal(ruleHit({ member: member("t43"), rule: { field: "name", op: "is", value: "" }, world }), false);
});

test("any of the is rules on one field, all fields together, every is not holds", () => {
  const needsOrBlocked = [{ field: "status", op: "is", value: "needs" }, { field: "status", op: "is", value: "blocked" }];
  assert.deepEqual(hitIds(needsOrBlocked), ["t43", "t53", "t61"]);
  assert.deepEqual(hitIds([...needsOrBlocked, { field: "space", op: "is", value: "omnia" }]), ["t43"]);
  assert.deepEqual(hitIds([{ field: "space", op: "is", value: "omnia" }, { field: "status", op: "not", value: "working" }]), ["t42", "t43", "t46"]);
  assert.deepEqual(hitIds([{ field: "space", op: "not", value: "omnia" }, { field: "space", op: "not", value: "theme" }]), ["t61", "t62", "t71"]);
  assert.equal(hitIds([]).length, world.members.length);
});

test("parseToken matches by start, aliases, quotes, negation; unknown keys and values give null", () => {
  assert.deepEqual(parseToken({ isNot: false, key: "is", raw: "need", world }), { field: "status", op: "is", value: "needs" });
  assert.deepEqual(parseToken({ isNot: false, key: "is", raw: "needs-you", world }), { field: "status", op: "is", value: "needs" });
  assert.deepEqual(parseToken({ isNot: false, key: "is", raw: "new", world }), { field: "status", op: "is", value: "unseen" });
  assert.deepEqual(parseToken({ isNot: false, key: "is", raw: "Not-Seen", world }), { field: "status", op: "is", value: "unseen" });
  assert.deepEqual(parseToken({ isNot: true, key: "space", raw: "theme", world }), { field: "space", op: "not", value: "theme" });
  assert.deepEqual(parseToken({ isNot: false, key: "space", raw: "gh44-br", world }), { field: "space", op: "is", value: "brain" });
  assert.deepEqual(parseToken({ isNot: false, key: "lead", raw: '"omnia re"', world }), { field: "lead", op: "is", value: "t41" });
  assert.deepEqual(parseToken({ isNot: false, key: "on", raw: "this", world }), { field: "machine", op: "is", value: "local" });
  assert.deepEqual(parseToken({ isNot: false, key: "on", raw: "mi", world }), { field: "machine", op: "is", value: "mini" });
  assert.equal(parseToken({ isNot: false, key: "is", raw: "sleeping", world }), null);
  assert.equal(parseToken({ isNot: false, key: "space", raw: "nowhere", world }), null);
  assert.equal(parseToken({ isNot: false, key: "at", raw: "x", world }), null);
  assert.equal(parseToken({ isNot: false, key: "is", raw: "", world }), null);
});

test("tokenText, ruleText and valueLabel say a rule as the comp does", () => {
  assert.equal(tokenText({ rule: { field: "space", op: "is", value: "theme" }, world }), "space:theme");
  assert.equal(tokenText({ rule: { field: "status", op: "not", value: "done" }, world }), "-is:done");
  assert.equal(tokenText({ rule: { field: "lead", op: "is", value: "t41" }, world }), 'lead:"Omnia redesign"');
  assert.equal(tokenText({ rule: { field: "machine", op: "is", value: "local" }, world }), "on:local");
  assert.equal(ruleText({ rule: { field: "space", op: "is", value: "theme" }, world }), "space is gh44-theme");
  assert.equal(ruleText({ rule: { field: "status", op: "not", value: "needs" }, world }), "status is not needs you");
  assert.equal(ruleText({ rule: { field: "name", op: "is", value: "audit" }, world }), "name contains “audit”");
  assert.equal(valueLabel({ rule: { field: "status", op: "is", value: "unseen" }, world }), "not seen");
  assert.equal(valueLabel({ rule: { field: "lead", op: "is", value: "t99" }, world }), "a closed lead");
  assert.equal(valueLabel({ rule: { field: "machine", op: "is", value: "local" }, world }), "this computer");
});

test("takeTokens: a token followed by a space becomes a rule; ↵ takes the last one; unknown stays text", () => {
  const typed = takeTokens({ text: "is:needs space:the", tokens: [], isAll: false, world });
  assert.deepEqual(typed, { text: "space:the", tokens: [{ field: "status", op: "is", value: "needs" }], isChanged: true });
  const entered = takeTokens({ text: typed.text, tokens: typed.tokens, isAll: true, world });
  assert.deepEqual(entered.tokens.map((t) => t.value), ["needs", "theme"]);
  assert.equal(entered.text, "");
  const kept = takeTokens({ text: "clean is:zzz ", tokens: [], isAll: true, world });
  assert.deepEqual(kept, { text: "clean is:zzz ", tokens: [], isChanged: false });
  const mid = takeTokens({ text: "fix -is:done new", tokens: [], isAll: false, world });
  assert.deepEqual(mid, { text: "fix new", tokens: [{ field: "status", op: "not", value: "done" }], isChanged: true });
  // A rule already there is not added twice, but the token still leaves the text.
  const twice = takeTokens({ text: "is:needs x", tokens: [{ field: "status", op: "not", value: "needs" }], isAll: false, world });
  assert.deepEqual(twice, { text: "x", tokens: [{ field: "status", op: "not", value: "needs" }], isChanged: true });
});

test("getUnknownToken says what a key takes", () => {
  assert.deepEqual(getUnknownToken({ query: "is:zz", world }), { key: "is", values: [...STATUS_VALUES, "closed"] });
  assert.deepEqual(getUnknownToken({ query: "foo space:", world }), { key: "space", values: ["omnia", "theme", "brain", "herdr-mods"] });
  assert.deepEqual(getUnknownToken({ query: "-lead:x", world }), { key: "lead", values: ['"Omnia redesign"', '"State tokens"'] });
  assert.deepEqual(getUnknownToken({ query: "on:", world }), { key: "on", values: ["local", "mini"] });
  assert.equal(getUnknownToken({ query: "clean", world }), null);
  assert.equal(getUnknownToken({ query: "this:is", world }), null);
});

test("chips flip and join once", () => {
  const tokens = [{ field: "status", op: "is", value: "needs" }, { field: "space", op: "is", value: "theme" }];
  assert.deepEqual(flipToken({ tokens, index: 1 })[1], { field: "space", op: "not", value: "theme" });
  assert.equal(tokens[1].op, "is");
  assert.equal(addToken({ tokens, rule: { field: "status", op: "not", value: "needs" } }), tokens);
  assert.equal(addToken({ tokens, rule: { field: "status", op: "is", value: "done" } }).length, 3);
  assert.deepEqual(readRules([{ field: "space", op: "is", value: "x" }, { field: "nope", op: "is", value: "x" }, null, { field: "status", op: "maybe", value: "x" }]),
    [{ field: "space", op: "is", value: "x" }]);
});

test("leads and machines for hints and the picker", () => {
  assert.deepEqual(getLeads(world).map((m) => m.id), ["t41", "t51"]);
  assert.deepEqual(getMachines(world), ["local", "mini"]);
});

test("the two-step picker: fields, then values with their tokens as hints", () => {
  const fields = getRuleFieldItems();
  assert.deepEqual(fields.map((e) => e.kind === "item" ? `${e.label} ${e.kbd}` : e.label), ["Filter by", "Status is:", "Space space:", "Lead lead:", "Machine on:"]);
  assert.deepEqual(fields[1].action, { kind: "ruleField", field: "status" });
  // The search's funnel ends with Recently closed, which filters at once; a view's picker has none.
  const search = getRuleFieldItems({ hasClosed: true });
  assert.deepEqual(search.at(-1).label, "Recently closed");
  assert.equal(search.at(-1).kbd, "is:closed");
  assert.deepEqual(search.at(-1).action, { kind: "addFilter", rule: { field: "status", op: "is", value: "closed" } });
  const status = getRuleValueItems({ field: "status", world });
  assert.equal(status[0].label, "Status is");
  assert.deepEqual(status.slice(1).map((e) => e.label), ["Needs you", "Blocked", "Working", "Idle", "Done", "Not seen"]);
  assert.deepEqual(status[6].pre, { kind: "unseenDot" });
  assert.deepEqual(status[1].action, { kind: "addFilter", rule: { field: "status", op: "is", value: "needs" } });
  const spaces = getRuleValueItems({ field: "space", world });
  assert.deepEqual(spaces.slice(1).map((e) => `${e.label} ${e.kbd}`), ["gh44-omnia space:omnia", "gh44-theme space:theme", "gh44-brain space:brain", "herdr-mods space:herdr-mods"]);
  assert.deepEqual(spaces[1].pre, { kind: "spaceDot", hue: "seafoam" });
  const leads = getRuleValueItems({ field: "lead", world });
  assert.deepEqual(leads.slice(1).map((e) => e.kbd), ['lead:"Omnia redesign"', 'lead:"State tokens"']);
  const machines = getRuleValueItems({ field: "machine", world });
  assert.deepEqual(machines.slice(1).map((e) => `${e.label} ${e.icon}`), ["This computer laptop", "mini server"]);
  assert.equal(machines[0].label, "Machine is");
});

test("is:closed: the Recently closed filter parses, reads and never matches a live agent", () => {
  const rule = parseToken({ isNot: false, key: "is", raw: "closed", world });
  assert.deepEqual(rule, { field: "status", op: "is", value: "closed" });
  assert.equal(tokenText({ rule, world }), "is:closed");
  assert.equal(ruleText({ rule, world }), "status is recently closed");
  assert.equal(world.members.some((m) => ruleHit({ member: m, rule, world })), false);
});
