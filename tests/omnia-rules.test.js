import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../gh44-omnia/bin/omnia-rules", import.meta.url));
const RULES_DIR = fileURLToPath(new URL("../gh44-omnia/rules", import.meta.url));
// The hook prints every rules/*.md in name order, concatenated (cat).
const RULE = readdirSync(RULES_DIR)
  .filter((name) => name.endsWith(".md"))
  .sort()
  .map((name) => readFileSync(`${RULES_DIR}/${name}`, "utf8"))
  .join("");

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

// A session of a terminal with this role, in a home with an hc stub and the lead brief.
/** @param {{ role: string, source: string }} params */
const runAs = ({ role, source }) => {
  const home = mkdtempSync(join(tmpdir(), "omnia-rules-"));
  const app = join(home, "app");
  mkdirSync(join(home, ".local", "bin"), { recursive: true });
  mkdirSync(join(app, "mods", "gh44-agents"), { recursive: true });
  writeFileSync(join(app, "mods", "gh44-agents", "lead-brief.md"), "BRIEF");
  const hc = join(home, ".local", "bin", "hc");
  writeFileSync(hc, `#!/usr/bin/env bash\n[ "$1" = get ] && echo '{"labels":{"omnia.role":"${role}"}}'\nexit 0\n`);
  chmodSync(hc, 0o755);
  const r = spawnSync("bash", [SCRIPT], {
    input: JSON.stringify({ hook_event_name: "SessionStart", source }), encoding: "utf8",
    env: { ...process.env, HOME: home, HERDR_APP_HOME: app, HC_TERMINAL_ID: "t7" },
  });
  assert.equal(r.status, 0, r.stderr);
  return { app, context: JSON.parse(r.stdout).hookSpecificOutput.additionalContext };
};

test("a lead is told to read its brief again after compaction or /clear", () => {
  for (const source of ["compact", "clear"]) {
    const { app, context } = runAs({ role: "lead", source });
    assert.ok(context.startsWith(RULE));
    assert.ok(context.includes(`Read ${join(app, "mods", "gh44-agents", "lead-brief.md")} before your next action`), context.slice(RULE.length));
  }
});

test("a fresh lead, or a compacted agent that leads nobody, gets the rules alone", () => {
  assert.equal(runAs({ role: "lead", source: "startup" }).context, RULE);
  assert.equal(runAs({ role: "", source: "compact" }).context, RULE);
});
