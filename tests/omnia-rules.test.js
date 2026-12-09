import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../gh44-omnia/bin/omnia-rules", import.meta.url));
const RULE = readFileSync(fileURLToPath(new URL("../gh44-omnia/rules/omnia-agents.md", import.meta.url)), "utf8");

/** @param {{ terminalId?: string }} params */
const runRules = ({ terminalId }) => {
  const env = { ...process.env };
  delete env.HC_TERMINAL_ID;
  if (terminalId !== undefined) env.HC_TERMINAL_ID = terminalId;
  return spawnSync("bash", [SCRIPT], { input: '{"hook_event_name":"SessionStart"}', encoding: "utf8", env });
};

test("in Herdr it prints the rules as the SessionStart hook's additional context", () => {
  const r = runRules({ terminalId: "t7" });
  assert.equal(r.status, 0, r.stderr);
  const output = JSON.parse(r.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, "SessionStart");
  assert.equal(output.hookSpecificOutput.additionalContext, RULE);
});

test("outside Herdr it prints nothing", () => {
  for (const terminalId of [undefined, ""]) {
    const r = runRules({ terminalId });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "");
  }
});
