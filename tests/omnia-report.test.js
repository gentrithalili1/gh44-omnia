import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../gh44-omnia/bin/", import.meta.url));

const HC_STUB = `#!/usr/bin/env bash
[ "$1" = label ] && printf '%s\\t%s\\n' "$2" "$3" >> "$HOME/calls.log"
exit 0
`;
// omnia-task stub: `show --json` prints $HOME/plan.json (none: fails), anything else is logged.
const TASK_STUB = `#!/usr/bin/env bash
if [ "$1" = show ]; then cat "$HOME/plan.json"; else printf 'task %s\\n' "$*" >> "$HOME/calls.log"; fi
`;

/** @param {{ args: string[], steps?: { owner: string, state: string }[], terminalId?: string }} params */
const runReport = ({ args, steps, terminalId = "t7" }) => {
  const home = mkdtempSync(join(tmpdir(), "omnia-report-"));
  const bin = join(home, "bin");
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  mkdirSync(bin);
  for (const file of ["omnia-report", "omnia-lib.sh"]) copyFileSync(join(BIN, file), join(bin, file));
  for (const [path, text] of [[join(home, ".local", "bin", "hc"), HC_STUB], [join(bin, "omnia-task"), TASK_STUB]]) {
    writeFileSync(path, text);
    chmodSync(path, 0o755);
  }
  if (steps) writeFileSync(join(home, "plan.json"), JSON.stringify({ steps }));
  const r = spawnSync("bash", [join(bin, "omnia-report"), ...args], { encoding: "utf8", env: { ...process.env, HOME: home, HC_TERMINAL_ID: terminalId } });
  const log = join(home, "calls.log");
  return { ...r, calls: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [] };
};

test("a report is kept on the sub agent as one line with its time and state", () => {
  const r = runReport({ args: ["done", "Fixed `it`.\n\n12 tests   pass. "] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.calls.length, 1);
  assert.match(r.calls[0], /^t7\tomnia\.result=\d{10} done Fixed `it`\. 12 tests pass\.$/);
});

test("it moves the one open plan step the sub agent owns", () => {
  const steps = [{ owner: "t7", state: "done" }, { owner: "t8", state: "working" }, { owner: "t7", state: "working" }];
  assert.equal(runReport({ args: ["done", "x"], steps }).calls[1], "task step 3 done");
  assert.equal(runReport({ args: ["blocked", "x"], steps }).calls[1], "task step 3 blocked");
});

test("with two open steps, or none, the plan stays as it is", () => {
  const open = { owner: "t7", state: "working" };
  assert.equal(runReport({ args: ["done", "x"], steps: [open, open] }).calls.length, 1);
  assert.equal(runReport({ args: ["done", "x"], steps: [{ owner: "t8", state: "working" }] }).calls.length, 1);
});

test("bad calls say what is wrong and report nothing", () => {
  for (const [args, message] of [
    [["finished", "x"], /the state is done or blocked, not finished/],
    [["done"], /takes a state and one quoted report/],
    [["done", "two", "words"], /takes a state and one quoted report/],
    [["done", "  \n"], /the report is empty/],
    [["done", "x".repeat(901)], /901 characters, 900 at most: put the detail in a file/],
  ]) {
    const r = runReport({ args });
    assert.equal(r.status, 1, args.join(" "));
    assert.match(r.stderr, message);
    assert.deepEqual(r.calls, []);
  }
  assert.match(runReport({ args: ["done", "x"], terminalId: "" }).stderr, /no HC_TERMINAL_ID/);
});
