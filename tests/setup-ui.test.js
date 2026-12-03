import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const UI_FILE = fileURLToPath(new URL("../setup/ui.sh", import.meta.url));
const UP = "\u001b[A";
const DOWN = "\u001b[B";

// Runs a prompt in bash with the keys as stdin; the answer comes back after "=>".
/** @param {{ mode: string, script: string, input?: string }} params */
const runPrompt = ({ mode, script, input = "" }) => {
  const result = spawnSync("bash", ["-c", `set -euo pipefail; source "$0"; ${script}`, UI_FILE], {
    input, encoding: "utf8", env: { ...process.env, UI_MODE: mode, NO_COLOR: "1" },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
/** @param {string} out */
const answerOf = (out) => out.split("=>").pop()?.trim();

test("lines show a mark, the name column and the note", () => {
  const out = runPrompt({ mode: "plain", script: 'ui_ok gh "GitHub CLI"; ui_fail jq; ui_warn "kept your cmd-k"' });
  assert.equal(out, "  ✓ gh         GitHub CLI\n  ✗ jq\n  ! kept your cmd-k\n");
});

test("ask takes the typed text, or the default on enter", () => {
  assert.equal(answerOf(runPrompt({ mode: "plain", script: 'ui_ask Org acme; echo "=>$ANSWER"', input: "orbit\n" })), "orbit");
  assert.equal(answerOf(runPrompt({ mode: "plain", script: 'ui_ask Org acme; echo "=>$ANSWER"', input: "\n" })), "acme");
  assert.equal(answerOf(runPrompt({ mode: "defaults", script: 'ui_ask Org acme; echo "=>$ANSWER"' })), "acme");
});

test("confirm returns yes or no, with the default on enter", () => {
  const confirm = 'if ui_confirm "Connect?" n; then echo "=>yes"; else echo "=>no"; fi';
  assert.equal(answerOf(runPrompt({ mode: "plain", script: confirm, input: "y\n" })), "yes");
  assert.equal(answerOf(runPrompt({ mode: "plain", script: confirm, input: "\n" })), "no");
  assert.equal(answerOf(runPrompt({ mode: "defaults", script: confirm })), "no");
});

test("a secret is never shown, and defaults skip it", () => {
  const out = runPrompt({ mode: "plain", script: 'ui_secret "Linear key"; echo "=>${#ANSWER}"', input: "lin_api_123\n" });
  assert.equal(answerOf(out), "11");
  assert.ok(!out.includes("lin_api_123"));
  assert.equal(answerOf(runPrompt({ mode: "defaults", script: 'ui_secret Key; echo "=>[$ANSWER]"' })), "[]");
});

test("pick one: arrows move, enter picks; typed number in plain mode", () => {
  const pick = 'ui_pick_one Theme 0 dark light none; echo "=>$ANSWER"';
  assert.equal(answerOf(runPrompt({ mode: "tty", script: pick, input: `${DOWN}${DOWN}\n` })), "none");
  assert.equal(answerOf(runPrompt({ mode: "tty", script: pick, input: `${UP}\n` })), "none");
  assert.equal(answerOf(runPrompt({ mode: "plain", script: pick, input: "2\n" })), "light");
  assert.equal(answerOf(runPrompt({ mode: "plain", script: pick, input: "9\n" })), "dark");
  assert.equal(answerOf(runPrompt({ mode: "defaults", script: pick })), "dark");
});

test("pick many: space toggles, + starts checked, answers keep list order", () => {
  const pick = 'ui_pick_many Tabs +GitHub +Linear On-call; echo "=>${ANSWERS[*]-}"';
  assert.equal(answerOf(runPrompt({ mode: "tty", script: pick, input: ` ${DOWN}${DOWN} \n` })), "Linear On-call");
  assert.equal(answerOf(runPrompt({ mode: "tty", script: pick, input: "\n" })), "GitHub Linear");
  assert.equal(answerOf(runPrompt({ mode: "plain", script: pick, input: "3 1\n" })), "GitHub On-call");
  assert.equal(answerOf(runPrompt({ mode: "plain", script: pick, input: "\n" })), "GitHub Linear");
  assert.equal(answerOf(runPrompt({ mode: "tty", script: pick, input: "  \n" })), "GitHub Linear");
  assert.equal(answerOf(runPrompt({ mode: "tty", script: 'ui_pick_many Tabs +A; echo "=>${ANSWERS[*]-}"', input: " \n" })), "");
});

test("a picked answer is shown on one line once given", () => {
  const out = runPrompt({ mode: "defaults", script: "ui_pick_many Tabs +GitHub +Linear On-call" });
  assert.equal(out, "  Tabs › GitHub, Linear\n");
});
