import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../gh44-omnia/bin/omnia-alert", import.meta.url));

// An hc stub in $HOME/.local/bin (omnia-alert puts it first on PATH): `get` prints the child,
// `send` logs its terminal and text.
const HC_STUB = `#!/usr/bin/env bash
case $1 in
  get) cat "$HOME/me.json" ;;
  send) printf '%s\\t%s\\n' "$2" "$3" >> "$HOME/sent.log" ;;
  label) printf '%s\\t%s\\n' "$2" "$3" >> "$HOME/labels.log" ;;
esac
`;

/** @param {{ input: object, me?: object, terminalId?: string }} params */
const runAlert = ({ input, me = { address: "t7", name: "fix-login", parent: "t1" }, terminalId = "t7" }) => {
  const home = mkdtempSync(join(tmpdir(), "omnia-alert-"));
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  writeFileSync(join(home, ".local", "bin", "hc"), HC_STUB);
  chmodSync(join(home, ".local", "bin", "hc"), 0o755);
  writeFileSync(join(home, "me.json"), JSON.stringify(me));
  const env = { ...process.env, HOME: home, OMNIA_ALERT_SYNC: "1" };
  delete env.HC_TERMINAL_ID;
  if (terminalId) env.HC_TERMINAL_ID = terminalId;
  const r = spawnSync("bash", [SCRIPT], { input: JSON.stringify(input), encoding: "utf8", env });
  const lines = (/** @type {string} */ name) => (existsSync(join(home, name)) ? readFileSync(join(home, name), "utf8").trim().split("\n") : []);
  return { ...r, home, sent: lines("sent.log"), labels: lines("labels.log") };
};

test("a finished turn sends its parent a one-line done alert with the reply's last line", () => {
  const r = runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Fixed it.\n\n- **Committed** `abc123`, 12 tests pass.\n" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) done: Committed abc123, 12 tests pass."]);
});

test("a reply that ends in a question is blocked", () => {
  const r = runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Push it and open a PR?" } });
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) blocked: Push it and open a PR?"]);
});

test("without last_assistant_message it reads the last assistant text from the transcript", () => {
  const dir = mkdtempSync(join(tmpdir(), "omnia-alert-transcript-"));
  const transcript = join(dir, "t.jsonl");
  const line = (type, text) => JSON.stringify({ type, message: { content: [{ type: "text", text }] } });
  writeFileSync(transcript, [line("assistant", "Working."), line("user", "ok"), line("assistant", "All done, PR #12 open.")].join("\n"));
  const r = runAlert({ input: { hook_event_name: "Stop", transcript_path: transcript } });
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) done: All done, PR #12 open."]);
});

test("a permission prompt sends needs-permission; other notifications send nothing", () => {
  const r = runAlert({ input: { hook_event_name: "Notification", notification_type: "permission_prompt", message: "Claude needs your permission to use Bash" } });
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) needs-permission: Claude needs your permission to use Bash"]);
  assert.deepEqual(runAlert({ input: { hook_event_name: "Notification", notification_type: "idle_prompt", message: "waiting" } }).sent, []);
});

test("a long result is cut to 300 characters", () => {
  const r = runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "x".repeat(400) } });
  assert.equal(r.sent[0], `t1\t[omnia] child fix-login (t7) done: ${"x".repeat(300)}`);
});

test("it sends nothing outside Herdr, without a parent, or on a Stop hook's own continuation", () => {
  const stop = { hook_event_name: "Stop", last_assistant_message: "Done." };
  for (const r of [
    runAlert({ input: stop, terminalId: "" }),
    runAlert({ input: stop, me: { address: "t7", name: "top", parent: null } }),
    runAlert({ input: { ...stop, stop_hook_active: true } }),
  ]) {
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "");
    assert.deepEqual(r.sent, []);
  }
});

test("it labels the child with its report, before the alert, for Omnia Desk", () => {
  assert.deepEqual(runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Done." } }).labels, ["t7\tomnia.report=done"]);
  assert.deepEqual(runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Which one?" } }).labels, ["t7\tomnia.report=blocked"]);
  assert.deepEqual(runAlert({ input: { hook_event_name: "Notification", notification_type: "permission_prompt", message: "Bash" } }).labels,
    ["t7\tomnia.report=needs-permission"]);
});

test("without a parent or a state it sets no label", () => {
  assert.deepEqual(runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Done." }, me: { address: "t7", name: "top", parent: null } }).labels, []);
  assert.deepEqual(runAlert({ input: { hook_event_name: "Notification", notification_type: "idle_prompt", message: "waiting" } }).labels, []);
});

const reported = ({ at = Math.floor(Date.now() / 1000), text }) =>
  ({ address: "t7", name: "fix-login", parent: "t1", labels: { "omnia.result": `${at} ${text}` } });

test("a report from omnia-report is sent whole in place of the reply's last line, and used once", () => {
  const long = `Fixed the redirect. ${"x".repeat(500)}`;
  const r = runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Anything else?" }, me: reported({ text: `done ${long}` }) });
  assert.deepEqual(r.sent, [`t1\t[omnia] child fix-login (t7) done: ${long}`]);
  assert.deepEqual(r.labels, ["t7\tomnia.result=", "t7\tomnia.report=done"]);
});

test("a blocked report is blocked, also when the reply does not end in a question", () => {
  const r = runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "I stopped here." }, me: reported({ text: "blocked No access to the repo." }) });
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) blocked: No access to the repo."]);
});

test("an old report, from a turn that was interrupted, is dropped", () => {
  const r = runAlert({ input: { hook_event_name: "Stop", last_assistant_message: "Renamed it." }, me: reported({ at: 1000, text: "done Old news." }) });
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) done: Renamed it."]);
  assert.equal(r.labels[0], "t7\tomnia.result=");
});

test("a permission prompt leaves the report for the end of the turn", () => {
  const r = runAlert({ input: { hook_event_name: "Notification", notification_type: "permission_prompt", message: "Bash" }, me: reported({ text: "done Early." }) });
  assert.deepEqual(r.sent, ["t1\t[omnia] child fix-login (t7) needs-permission: Bash"]);
  assert.deepEqual(r.labels, ["t7\tomnia.report=needs-permission"]);
});
