import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyTaskOp, updateTaskDoc, parseTaskArgs, getLeadAddress, getTaskId, resolveOwner, makeTaskId, readTaskDoc, formatTaskDoc,
  getOpOwner, withOpOwner, isConflict, ACTIVITY_MAX, CONFLICT_RETRIES,
} from "../gh44-omnia/mods/gh44-desk/model/taskDoc.js";
import { isDocName } from "../gh44-omnia/mods/gh44-desk/store.js";

const AT = "2026-12-20T03:00:00.000Z";
const LATER = "2026-12-20T04:00:00.000Z";

/** @param {Array<object>} ops */
const build = (ops, { actor = "t41", at = AT } = {}) =>
  ops.reduce((doc, op) => applyTaskOp({ doc, op, at, actor }), /** @type {any} */ (null));

const planned = () => build([
  { kind: "init", id: "t41-abc", title: "Omnia redesign", objective: "Land the design foundation." },
  { kind: "stepAdd", title: "Audit the current system", owner: "t42" },
  { kind: "stepAdd", title: "Pick a direction", owner: "you" },
]);

test("init makes the doc with its lead, title, objective and stamps", () => {
  const doc = build([{ kind: "init", id: "t41-abc", title: " Omnia redesign ", objective: "Decide.", space: "sp1" }]);
  assert.deepEqual(doc, {
    id: "t41-abc", title: "Omnia redesign", objective: "Decide.", space: "sp1", lead: "t41",
    steps: [], decisions: [], blockers: [], next: "", activity: [], updated: AT, updatedBy: "t41",
  });
});

test("init on an existing doc renames it and keeps the plan", () => {
  const doc = applyTaskOp({ doc: planned(), op: { kind: "init", title: "Renamed" }, at: LATER, actor: "t41" });
  assert.equal(doc.title, "Renamed");
  assert.equal(doc.objective, "Land the design foundation.");
  assert.equal(doc.steps.length, 2);
  assert.equal(doc.updated, LATER);
});

test("step add appends a todo step with its owner", () => {
  const doc = planned();
  assert.deepEqual(doc.steps, [
    { title: "Audit the current system", state: "todo", owner: "t42" },
    { title: "Pick a direction", state: "todo", owner: "you" },
  ]);
  const done = applyTaskOp({ doc, op: { kind: "stepAdd", title: "Already there", state: "done" }, at: AT, actor: "t41" });
  assert.deepEqual(done.steps[2], { title: "Already there", state: "done", owner: null, at: AT });
});

test("step set changes state, stamps done steps and records activity", () => {
  let doc = applyTaskOp({ doc: planned(), op: { kind: "stepSet", n: 1, state: "working" }, at: AT, actor: "t41" });
  doc = applyTaskOp({ doc, op: { kind: "stepSet", n: 1, state: "done" }, at: LATER, actor: "t41" });
  assert.deepEqual(doc.steps[0], { title: "Audit the current system", state: "done", owner: "t42", at: LATER });
  assert.deepEqual(doc.activity, [
    { at: AT, who: "t42", what: "started: Audit the current system", step: 1, state: "working" },
    { at: LATER, who: "t42", what: "finished: Audit the current system", step: 1, state: "done" },
  ]);
  const reopened = applyTaskOp({ doc, op: { kind: "stepSet", n: 1, state: "todo" }, at: LATER, actor: "t41" });
  assert.equal(reopened.steps[0].at, undefined);
  assert.equal(reopened.activity.at(-1).what, "reopened: Audit the current system");
});

test("step set: a step owned by you credits the agent that changed it", () => {
  const doc = applyTaskOp({ doc: planned(), op: { kind: "stepSet", n: 2, state: "blocked" }, at: AT, actor: "t41" });
  assert.deepEqual(doc.activity, [{ at: AT, who: "t41", what: "blocked on: Pick a direction", step: 2, state: "blocked" }]);
});

test("step set with an owner only reassigns and adds no activity", () => {
  const doc = applyTaskOp({ doc: planned(), op: { kind: "stepSet", n: 1, owner: "t44" }, at: AT, actor: "t41" });
  assert.equal(doc.steps[0].owner, "t44");
  assert.equal(doc.steps[0].state, "todo");
  assert.deepEqual(doc.activity, []);
  const unowned = applyTaskOp({ doc, op: { kind: "stepSet", n: 1, owner: null }, at: AT, actor: "t41" });
  assert.equal(unowned.steps[0].owner, null);
});

test("the same state again keeps the done time and adds no activity", () => {
  const done = applyTaskOp({ doc: planned(), op: { kind: "stepSet", n: 1, state: "done" }, at: AT, actor: "t41" });
  const again = applyTaskOp({ doc: done, op: { kind: "stepSet", n: 1, state: "done" }, at: LATER, actor: "t41" });
  assert.equal(again.steps[0].at, AT);
  assert.equal(again.activity.length, 1);
});

test("activity keeps the newest entries only", () => {
  let doc = planned();
  for (let i = 0; i < ACTIVITY_MAX + 5; i += 1) {
    doc = applyTaskOp({ doc, op: { kind: "stepSet", n: 1, state: i % 2 ? "todo" : "working" }, at: `t${i}`, actor: "t41" });
  }
  assert.equal(doc.activity.length, ACTIVITY_MAX);
  assert.equal(doc.activity.at(-1).at, `t${ACTIVITY_MAX + 4}`);
});

test("next sets and clears the next line", () => {
  const doc = applyTaskOp({ doc: planned(), op: { kind: "next", text: " Merge the commits. " }, at: AT, actor: "t41" });
  assert.equal(doc.next, "Merge the commits.");
  assert.equal(applyTaskOp({ doc, op: { kind: "next", text: "" }, at: AT, actor: "t41" }).next, "");
});

test("decide records an open question, then its answer", () => {
  let doc = applyTaskOp({ doc: planned(), op: { kind: "decide", q: "Allow readview.py?" }, at: AT, actor: "t43" });
  assert.deepEqual(doc.decisions, [{ q: "Allow readview.py?", state: "open", from: "t43", at: AT }]);
  doc = applyTaskOp({ doc, op: { kind: "decide", q: "allow READVIEW.py?", answer: "Yes" }, at: LATER, actor: "t41" });
  assert.deepEqual(doc.decisions, [{ q: "Allow readview.py?", state: "answered", answer: "Yes", from: "t43", by: "t41", at: LATER }]);
  doc = applyTaskOp({ doc, op: { kind: "decide", q: "Where tasks live", answer: "hc docs" }, at: LATER, actor: "you" });
  assert.deepEqual(doc.decisions[1], { q: "Where tasks live", state: "answered", answer: "hc docs", by: "you", at: LATER });
  assert.throws(
    () => applyTaskOp({ doc: applyTaskOp({ doc, op: { kind: "decide", q: "Open one" }, at: AT, actor: "t41" }), op: { kind: "decide", q: "Open one" }, at: AT, actor: "t41" }),
    /already open/,
  );
});

test("block adds a blocker from the agent or a named one; unblock removes it", () => {
  let doc = applyTaskOp({ doc: planned(), op: { kind: "block", what: "Herdr rejects needs_you" }, at: AT, actor: "t53" });
  doc = applyTaskOp({ doc, op: { kind: "block", what: "Waiting on review", from: "you" }, at: AT, actor: "t41" });
  assert.deepEqual(doc.blockers, [
    { what: "Herdr rejects needs_you", from: "t53", at: AT },
    { what: "Waiting on review", from: "you", at: AT },
  ]);
  doc = applyTaskOp({ doc, op: { kind: "unblock", n: 1 }, at: AT, actor: "t41" });
  assert.deepEqual(doc.blockers.map((b) => b.what), ["Waiting on review"]);
});

test("invalid changes throw with a message", () => {
  const doc = planned();
  const bad = [
    [null, { kind: "stepAdd", title: "x" }, /no task yet/],
    [null, { kind: "init", title: "No id" }, /id is missing/],
    [doc, { kind: "init", title: "  " }, /title is missing/],
    [doc, { kind: "stepAdd", title: "" }, /step's title is missing/],
    [doc, { kind: "stepAdd", title: "x", owner: "Bob" }, /not an address/],
    [doc, { kind: "stepAdd", title: "x", state: "nearly" }, /not one of todo, working, needs, done, blocked/],
    [doc, { kind: "stepSet", n: 3, state: "done" }, /step 3 does not exist: pick 1 to 2/],
    [doc, { kind: "stepSet", n: 0, state: "done" }, /step 0 does not exist/],
    [doc, { kind: "stepSet", n: 1 }, /a state or an owner/],
    [doc, { kind: "stepSet", n: 1, state: "finished" }, /not one of/],
    [doc, { kind: "decide", q: "" }, /question is missing/],
    [doc, { kind: "block", what: " " }, /blocker is missing/],
    [doc, { kind: "unblock", n: 1 }, /no blocker yet/],
    [doc, { kind: "rename", title: "x" }, /unknown task change: rename/],
  ];
  for (const [base, op, message] of bad) {
    assert.throws(() => applyTaskOp({ doc: base, op: /** @type {any} */ (op), at: AT, actor: "t41" }), message, JSON.stringify(op));
  }
  assert.throws(() => applyTaskOp({ doc, op: { kind: "next", text: "x" }, at: AT, actor: "" }), /who changes the task is missing/);
  assert.throws(() => applyTaskOp({ doc, op: /** @type {any} */ (null), at: AT, actor: "t41" }), /no task change given/);
});

test("applying never edits the doc it was given", () => {
  const doc = planned();
  const before = JSON.stringify(doc);
  applyTaskOp({ doc, op: { kind: "stepSet", n: 1, state: "done" }, at: AT, actor: "t41" });
  applyTaskOp({ doc, op: { kind: "block", what: "x" }, at: AT, actor: "t41" });
  assert.equal(JSON.stringify(doc), before);
});

test("readTaskDoc fills missing lists and rejects non-objects", () => {
  assert.equal(readTaskDoc(null), null);
  assert.equal(readTaskDoc([1]), null);
  const doc = readTaskDoc({ title: "Partial", steps: "nope" });
  assert.deepEqual(doc?.steps, []);
  assert.deepEqual(doc?.activity, []);
  assert.equal(doc?.title, "Partial");
});

// A fake hc: docs by name, with `conflicts` writes refused as if another writer got there first.
const fakeHc = ({ value = null, version = 0, conflicts = 0 } = {}) => {
  const state = { value, version, conflicts, calls: /** @type {string[]} */ ([]) };
  /** @param {string} method @param {any} params */
  const rpc = async (method, params) => {
    state.calls.push(method);
    if (method === "doc.get") return { value: state.value, version: state.version };
    if (method === "doc.set") {
      if (state.conflicts > 0) {
        state.conflicts -= 1;
        state.version += 1;
        throw Object.assign(new Error(`hc doc.set: document "${params.name}" is at version ${state.version}, not ${params.version}`), { kind: "conflict" });
      }
      if (params.version !== state.version) throw new Error("wrong version sent");
      state.value = params.value;
      state.version += 1;
      return { version: state.version };
    }
    throw new Error(`unexpected ${method}`);
  };
  return { rpc, state };
};

test("updateTaskDoc creates a doc at version 0 and says it is new", async () => {
  const hc = fakeHc();
  const result = await updateTaskDoc({ rpc: hc.rpc, name: "omnia.task.t41-abc", op: { kind: "init", id: "t41-abc", title: "T" }, at: AT, actor: "t41" });
  assert.equal(result.version, 1);
  assert.equal(result.isNew, true);
  assert.equal(hc.state.value.title, "T");
});

test("updateTaskDoc reads again and re-applies after a version conflict", async () => {
  const hc = fakeHc({ value: planned(), version: 4, conflicts: 2 });
  const pauses = /** @type {number[]} */ ([]);
  const pause = async (/** @type {number} */ attempt) => { pauses.push(attempt); };
  const result = await updateTaskDoc({ rpc: hc.rpc, name: "omnia.task.t41-abc", op: { kind: "stepSet", n: 1, state: "done" }, at: AT, actor: "t41", pause });
  assert.deepEqual(pauses, [1, 2]);
  assert.equal(result.version, 7);
  assert.equal(result.isNew, false);
  assert.equal(hc.state.value.steps[0].state, "done");
  assert.deepEqual(hc.state.calls, ["doc.get", "doc.set", "doc.get", "doc.set", "doc.get", "doc.set"]);
});

test("updateTaskDoc gives up after its retries and passes other errors on", async () => {
  const busy = fakeHc({ value: planned(), conflicts: CONFLICT_RETRIES + 1 });
  await assert.rejects(updateTaskDoc({ rpc: busy.rpc, name: "n", op: { kind: "next", text: "x" }, at: AT, actor: "t41" }), /is at version/);
  assert.equal(busy.state.calls.filter((c) => c === "doc.set").length, CONFLICT_RETRIES + 1);
  const broken = async () => { throw new Error("hc connect failed (1): no core"); };
  await assert.rejects(updateTaskDoc({ rpc: broken, name: "n", op: { kind: "next", text: "x" }, at: AT, actor: "t41" }), /no core/);
  const none = fakeHc();
  await assert.rejects(updateTaskDoc({ rpc: none.rpc, name: "n", op: { kind: "next", text: "x" }, at: AT, actor: "t41" }), /no task yet/);
});

test("isConflict knows hc's conflict by kind or message", () => {
  assert.equal(isConflict({ kind: "conflict" }), true);
  assert.equal(isConflict(new Error('document "x" is at version 7, not 1')), true);
  assert.equal(isConflict(new Error("bad name")), false);
});

test("a task's lead: itself with a task, its dragged lead, else its hc parent", () => {
  assert.equal(getLeadAddress({ address: "t41", parent: "t1", labels: { "omnia.task": "x" } }), "t41");
  assert.equal(getLeadAddress({ address: "t44", parent: "t41", labels: {} }), "t41");
  assert.equal(getLeadAddress({ address: "t44", parent: "t41", labels: { "omnia.lead": "t51" } }), "t51");
  assert.equal(getLeadAddress({ address: "t44", parent: "t41", labels: { "omnia.lead": "none" } }), null);
  assert.equal(getLeadAddress({ address: "t44" }), null);
});

test("the task id: --task, then the agent's label, then its lead's", () => {
  const self = { address: "t44", labels: { "omnia.task": "mine" } };
  const lead = { address: "t41", labels: { "omnia.task": "leads" } };
  assert.equal(getTaskId({ explicit: "given", self, lead }), "given");
  assert.equal(getTaskId({ self, lead }), "mine");
  assert.equal(getTaskId({ self: { address: "t44", labels: {} }, lead }), "leads");
  assert.equal(getTaskId({ self: { address: "t44" } }), null);
});

test("owners: me, none, an address, or a child's number under the lead", () => {
  const terminals = [
    { address: "t44", parent: "t41", labels: { "omnia.n": "3" } },
    { address: "t55", parent: "t51", labels: { "omnia.n": "3" } },
    { address: "t60", parent: "t1", labels: { "omnia.n": "4", "omnia.lead": "t41" } },
  ];
  assert.equal(resolveOwner({ owner: "me", actor: "t41", lead: "t41" }), "t41");
  assert.equal(resolveOwner({ owner: "None", actor: "t41", lead: "t41" }), null);
  assert.equal(resolveOwner({ owner: "T45", actor: "t41", lead: "t41" }), "t45");
  assert.equal(resolveOwner({ owner: "you", actor: "t41", lead: "t41" }), "you");
  assert.equal(resolveOwner({ owner: undefined, actor: "t41", lead: "t41" }), undefined);
  assert.equal(resolveOwner({ owner: "3", actor: "t41", lead: "t41", terminals }), "t44");
  assert.equal(resolveOwner({ owner: "4", actor: "t41", lead: "t41", terminals }), "t60");
  assert.throws(() => resolveOwner({ owner: "9", actor: "t41", lead: "t41", terminals }), /no child 9 under t41/);
});

test("getOpOwner and withOpOwner read and replace the owner an op names", () => {
  assert.equal(getOpOwner({ kind: "stepAdd", title: "x", owner: "3" }), "3");
  assert.equal(getOpOwner({ kind: "block", what: "x", from: "me" }), "me");
  assert.equal(getOpOwner({ kind: "next", text: "x" }), undefined);
  assert.deepEqual(withOpOwner({ op: { kind: "stepSet", n: 1, owner: "3" }, owner: "t44" }), { kind: "stepSet", n: 1, owner: "t44" });
  assert.equal(withOpOwner({ op: { kind: "block", what: "x", from: "none" }, owner: null }).from, undefined);
  assert.throws(() => getOpOwner(/** @type {any} */ ({ kind: "nope" })), /unknown task change/);
});

test("a new task id is a valid hc doc name, even for a long address", () => {
  const id = makeTaskId({ terminal: "t41", now: 1797732520397 });
  assert.match(id, /^t41-[a-z0-9]+$/);
  assert.ok(isDocName(`omnia.task.${id}`));
  const long = makeTaskId({ terminal: "Some-Machine/t4n", now: Number.MAX_SAFE_INTEGER });
  assert.ok(isDocName(`omnia.task.${long}`), long);
  assert.ok(long.startsWith("t4n-"));
});

test("parseTaskArgs reads every command", () => {
  assert.deepEqual(parseTaskArgs([]), { command: "help" });
  assert.deepEqual(parseTaskArgs(["step", "--help"]), { command: "help" });
  assert.deepEqual(parseTaskArgs(["show"]), { command: "show", task: null, isJson: false });
  assert.deepEqual(parseTaskArgs(["show", "--json", "--task", "x1"]), { command: "show", task: "x1", isJson: true });
  assert.deepEqual(parseTaskArgs(["init", "Omnia redesign", "Decide."]), { command: "update", task: null, op: { kind: "init", title: "Omnia redesign", objective: "Decide." } });
  assert.deepEqual(parseTaskArgs(["init", "T", "--objective", "O"]).op, { kind: "init", title: "T", objective: "O" });
  assert.deepEqual(parseTaskArgs(["init", "T"]).op, { kind: "init", title: "T" });
  assert.deepEqual(parseTaskArgs(["step", "add", "Audit", "--owner", "2"]).op, { kind: "stepAdd", title: "Audit", owner: "2" });
  assert.deepEqual(parseTaskArgs(["step", "add", "Audit", "--state", "done"]).op, { kind: "stepAdd", title: "Audit", state: "done" });
  assert.deepEqual(parseTaskArgs(["step", "3", "working"]).op, { kind: "stepSet", n: 3, state: "working" });
  assert.deepEqual(parseTaskArgs(["step", "3", "--state", "done"]).op, { kind: "stepSet", n: 3, state: "done" });
  assert.deepEqual(parseTaskArgs(["step", "3", "--owner", "me"]).op, { kind: "stepSet", n: 3, owner: "me" });
  assert.deepEqual(parseTaskArgs(["next", "Merge", "the", "commits."]).op, { kind: "next", text: "Merge the commits." });
  assert.deepEqual(parseTaskArgs(["decide", "Where?"]).op, { kind: "decide", q: "Where?" });
  assert.deepEqual(parseTaskArgs(["decide", "Where?", "hc docs"]).op, { kind: "decide", q: "Where?", answer: "hc docs" });
  assert.deepEqual(parseTaskArgs(["block", "Rejects key", "--from", "t53"]).op, { kind: "block", what: "Rejects key", from: "t53" });
  assert.deepEqual(parseTaskArgs(["unblock", "2"]).op, { kind: "unblock", n: 2 });
  assert.equal(parseTaskArgs(["--task", "t41-x", "next", "y"]).task, "t41-x");
});

test("parseTaskArgs refuses bad calls with a message", () => {
  const bad = [
    [["rename"], /unknown command "rename"/],
    [["init"], /init needs a title/],
    [["init", "a", "b", "c"], /quote each/],
    [["step"], /needs a number or "add"/],
    [["step", "x", "done"], /needs a number or "add", not "x"/],
    [["step", "0", "done"], /needs a number/],
    [["step", "2"], /needs a state/],
    [["step", "2", "finished"], /not one of/],
    [["step", "2", "done", "--state", "todo"], /one state/],
    [["step", "add"], /step add needs a title/],
    [["step", "add", "a", "b"], /quote it/],
    [["step", "2", "done", "--owner"], /--owner takes a value/],
    [["step", "2", "done", "--color", "red"], /unknown option --color/],
    [["show", "extra"], /no arguments/],
    [["decide"], /needs a question/],
    [["block"], /needs what blocks/],
    [["unblock"], /blocker's number/],
    [["unblock", "one"], /blocker's number/],
    [["next", "--task"], /--task takes a value/],
  ];
  for (const [args, message] of bad) assert.throws(() => parseTaskArgs(/** @type {string[]} */ (args)), message, args.join(" "));
});

test("formatTaskDoc prints the plan for a terminal", () => {
  let doc = planned();
  doc = applyTaskOp({ doc, op: { kind: "stepSet", n: 1, state: "done" }, at: AT, actor: "t41" });
  doc = applyTaskOp({ doc, op: { kind: "decide", q: "Allow it?" }, at: AT, actor: "t43" });
  doc = applyTaskOp({ doc, op: { kind: "decide", q: "Where", answer: "hc docs" }, at: AT, actor: "you" });
  doc = applyTaskOp({ doc, op: { kind: "block", what: "Rejects key", from: "t53" }, at: AT, actor: "t41" });
  doc = applyTaskOp({ doc, op: { kind: "next", text: "Merge." }, at: AT, actor: "t41" });
  const out = formatTaskDoc({ doc, name: "omnia.task.t41-abc", version: 6 });
  assert.equal(out, [
    "Omnia redesign  omnia.task.t41-abc v6",
    "Land the design foundation.",
    `Plan updated ${AT} by t41`,
    "",
    "Plan",
    `  1. [x] Audit the current system · t42 · ${AT}`,
    "  2. [ ] Pick a direction · you",
    "",
    "Open questions",
    "  - Allow it? (from t43)",
    "",
    "Blockers",
    "  1. Rejects key (from t53)",
    "",
    "Next: Merge.",
    "",
    "Decided",
    "  - Where: hc docs",
  ].join("\n"));
  assert.equal(formatTaskDoc({ doc: null, name: "omnia.task.x", version: 0 }), "omnia.task.x: no task yet (v0)");
});
