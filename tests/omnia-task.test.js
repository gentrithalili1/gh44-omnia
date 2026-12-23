import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TASK = fileURLToPath(new URL("../gh44-omnia/bin/omnia-task", import.meta.url));

// hc stub: `hc connect` answers JSON-RPC from $HOME/hc.json ({ terminals, docs }) and saves it.
// $HC_CONFLICTS refuses that many doc.set calls as if another writer got there first.
const HC_STUB = `#!/usr/bin/env node
const fs = require("node:fs");
const file = process.env.HOME + "/hc.json";
const world = JSON.parse(fs.readFileSync(file, "utf8"));
if (process.argv[2] !== "connect") process.exit(3);
const input = fs.readFileSync(0, "utf8").split("\\n").filter(Boolean);
const answer = (request) => {
  const { method, params } = request;
  const error = (message, kind) => ({ error: { code: -32000, message, data: { kind } } });
  world.calls.push(method);
  switch (method) {
    case "terminal.get": {
      const t = world.terminals[params.terminal];
      return t ? { result: t } : error("no terminal " + params.terminal, "not_found");
    }
    case "terminal.list": return { result: { terminals: Object.values(world.terminals) } };
    case "terminal.label": {
      const t = world.terminals[params.terminal];
      Object.assign(t.labels, params.labels);
      return { result: t };
    }
    case "doc.get": return { result: world.docs[params.name] ?? { value: null, version: 0 } };
    case "doc.set": {
      const doc = world.docs[params.name] ?? { value: null, version: 0 };
      if (world.conflicts > 0) {
        world.conflicts -= 1;
        doc.version += 1;
        world.docs[params.name] = doc;
        return error("document \\"" + params.name + "\\" is at version " + doc.version + ", not " + params.version, "conflict");
      }
      if (doc.version !== params.version) return error("document is at version " + doc.version + ", not " + params.version, "conflict");
      world.docs[params.name] = { value: params.value, version: doc.version + 1 };
      return { result: { version: doc.version + 1 } };
    }
    default: return error("no method " + method, "invalid_params");
  }
};
for (const line of input) {
  const request = JSON.parse(line);
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, ...answer(request) }) + "\\n");
}
fs.writeFileSync(file, JSON.stringify(world));
`;

// The lead t41 with children 1 · audit (t42) and 2 · clean-view (t43), and t50 dragged to it.
const TERMINALS = {
  t41: { address: "t41", parent: null, labels: { "herdr.space": "sp1", "omnia.role": "lead" } },
  t42: { address: "t42", parent: "t41", labels: { "omnia.n": "1" } },
  t43: { address: "t43", parent: "t41", labels: { "omnia.n": "2" } },
  t50: { address: "t50", parent: "t9", labels: { "omnia.lead": "t41", "omnia.n": "3" } },
};

const makeHome = ({ conflicts = 0 } = {}) => {
  const home = mkdtempSync(join(tmpdir(), "omnia-task-"));
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "hc"), HC_STUB);
  chmodSync(join(bin, "hc"), 0o755);
  writeFileSync(join(home, "hc.json"), JSON.stringify({ terminals: structuredClone(TERMINALS), docs: {}, conflicts, calls: [] }));
  return home;
};

const readWorld = (home) => JSON.parse(readFileSync(join(home, "hc.json"), "utf8"));

const run = ({ home, args, as = "t41" }) => {
  const env = { ...process.env, HOME: home, HC_TERMINAL_ID: as };
  if (as === null) delete env.HC_TERMINAL_ID;
  return spawnSync(process.execPath, [TASK, ...args], { encoding: "utf8", env });
};

const taskDoc = (home) => {
  const world = readWorld(home);
  const id = world.terminals.t41.labels["omnia.task"];
  return { id, ...world.docs[`omnia.task.${id}`] };
};

test("--help prints the commands and exits 0", () => {
  const r = run({ home: makeHome(), args: ["--help"] });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /step <n> todo\|working\|needs\|done\|blocked/);
  assert.match(r.stdout, /init "<title>"/);
});

test("init creates the doc, labels the lead and prints the task", () => {
  const home = makeHome();
  const r = run({ home, args: ["init", "Omnia redesign", "Decide the direction."] });
  assert.equal(r.status, 0, r.stderr);
  const { id, value, version } = taskDoc(home);
  assert.match(id, /^t41-[a-z0-9]+$/);
  assert.equal(r.stdout.trim(), `task ${id} created (v1)`);
  assert.equal(version, 1);
  assert.equal(value.title, "Omnia redesign");
  assert.equal(value.objective, "Decide the direction.");
  assert.equal(value.lead, "t41");
  assert.equal(value.space, "sp1");
  assert.equal(value.updatedBy, "t41");
});

test("a lead builds and moves its plan; owners resolve from child numbers", () => {
  const home = makeHome();
  run({ home, args: ["init", "Omnia redesign"] });
  for (const args of [
    ["step", "add", "Audit the current system", "--owner", "1"],
    ["step", "add", "Clean view", "--owner", "t43"],
    ["step", "add", "Dragged-in work", "--owner", "3"],
    ["step", "add", "Pick a direction", "--owner", "you"],
    ["step", "1", "working"],
    ["step", "1", "done"],
    ["step", "2", "--owner", "me"],
    ["next", "Merge the children's commits."],
    ["decide", "Where tasks live", "hc docs"],
    ["block", "Herdr rejects needs_you", "--from", "2"],
  ]) {
    const r = run({ home, args });
    assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
    assert.match(r.stdout, /^task t41-[a-z0-9]+ updated \(v\d+\)$/m);
  }
  const { value, version } = taskDoc(home);
  assert.equal(version, 11);
  assert.deepEqual(value.steps.map((s) => [s.title, s.state, s.owner]), [
    ["Audit the current system", "done", "t42"],
    ["Clean view", "todo", "t41"],
    ["Dragged-in work", "todo", "t50"],
    ["Pick a direction", "todo", "you"],
  ]);
  assert.deepEqual(value.activity.map((a) => [a.who, a.what]), [
    ["t42", "started: Audit the current system"],
    ["t42", "finished: Audit the current system"],
  ]);
  assert.equal(value.next, "Merge the children's commits.");
  assert.deepEqual(value.decisions.map((d) => [d.q, d.state, d.answer]), [["Where tasks live", "answered", "hc docs"]]);
  assert.deepEqual(value.blockers.map((b) => [b.what, b.from]), [["Herdr rejects needs_you", "t43"]]);
});

test("a child updates its lead's task", () => {
  const home = makeHome();
  run({ home, args: ["init", "Omnia redesign"] });
  run({ home, args: ["step", "add", "Audit", "--owner", "1"] });
  const r = run({ home, args: ["step", "1", "done"], as: "t42" });
  assert.equal(r.status, 0, r.stderr);
  const { value } = taskDoc(home);
  assert.equal(value.steps[0].state, "done");
  assert.equal(value.updatedBy, "t42");
  const dragged = run({ home, args: ["decide", "Allow readview.py?"], as: "t50" });
  assert.equal(dragged.status, 0, dragged.stderr);
  assert.deepEqual(taskDoc(home).value.decisions[0].from, "t50");
  assert.equal(readWorld(home).terminals.t42.labels["omnia.task"], undefined);
});

test("show prints the plan, --json the doc", () => {
  const home = makeHome();
  run({ home, args: ["init", "Omnia redesign", "Decide."] });
  run({ home, args: ["step", "add", "Audit", "--owner", "1"] });
  const text = run({ home, args: ["show"] });
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /^Omnia redesign {2}omnia\.task\.t41-[a-z0-9]+ v2$/m);
  assert.match(text.stdout, / {2}1\. \[ \] Audit · t42/);
  const json = run({ home, args: ["show", "--json"], as: "t43" });
  assert.equal(JSON.parse(json.stdout).title, "Omnia redesign");
});

test("a version conflict reads again and retries, then gives up after 3 retries", () => {
  const home = makeHome();
  run({ home, args: ["init", "Omnia redesign"] });
  writeFileSync(join(home, "hc.json"), JSON.stringify({ ...readWorld(home), conflicts: 2, calls: [] }));
  const ok = run({ home, args: ["next", "Merge."] });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /updated \(v4\)/);
  assert.equal(taskDoc(home).value.next, "Merge.");
  writeFileSync(join(home, "hc.json"), JSON.stringify({ ...readWorld(home), conflicts: 9, calls: [] }));
  const busy = run({ home, args: ["next", "Again."] });
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /^omnia-task: hc doc\.set: document .* is at version/);
  assert.equal(readWorld(home).calls.filter((c) => c === "doc.set").length, 4);
});

test("errors exit 1 with a message", () => {
  const home = makeHome();
  const cases = [
    [{ args: ["step", "1", "done"] }, /there is no task yet: start one with omnia-task init/],
    [{ args: ["show"] }, /there is no task yet/],
    [{ args: ["step", "x"] }, /step needs a number or "add", not "x"/],
    [{ args: ["frobnicate"] }, /unknown command "frobnicate"/],
    [{ args: ["next", "x"], as: null }, /no HC_TERMINAL_ID/],
  ];
  for (const [call, message] of cases) {
    const r = run({ home, ...call });
    assert.equal(r.status, 1, call.args.join(" "));
    assert.match(r.stderr, message);
  }
  run({ home, args: ["init", "T"] });
  const r = run({ home, args: ["step", "add", "x", "--owner", "7"] });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no child 7 under t41/);
  assert.match(run({ home, args: ["step", "4", "done"] }).stderr, /there is no step yet/);
  run({ home, args: ["step", "add", "Only one"] });
  assert.match(run({ home, args: ["step", "4", "done"] }).stderr, /step 4 does not exist: pick 1 to 1/);
});

test("--task works from a plain shell, as the person", () => {
  const home = makeHome();
  run({ home, args: ["init", "T"] });
  const { id } = taskDoc(home);
  const r = run({ home, args: ["--task", id, "decide", "Ship it?", "Yes"], as: null });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(taskDoc(home).value.decisions[0].by, "you");
});
