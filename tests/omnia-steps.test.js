import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const STEPS = fileURLToPath(new URL("../gh44-omnia/bin/omnia-steps", import.meta.url));

// A fake hc in $HOME/.local/bin (omnia-lib.sh puts it first on PATH): `get` prints the terminal with
// the labels in labels.json, `label` sets one key=value there (an empty value removes it).
const FAKE_HC = `#!/usr/bin/env bash
dir=$(dirname "$0")
case $1 in
  get) jq -c --arg t "$2" '{address: $t, labels: .}' "$dir/labels.json" ;;
  label)
    key=\${3%%=*} value=\${3#*=}
    if [ -z "$value" ]; then jq -c --arg k "$key" 'del(.[$k])' "$dir/labels.json" > "$dir/next.json"
    else jq -c --arg k "$key" --arg v "$value" '.[$k] = $v' "$dir/labels.json" > "$dir/next.json"; fi
    mv "$dir/next.json" "$dir/labels.json" ;;
esac
`;

const setup = () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "omnia-steps-")));
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "hc"), FAKE_HC);
  chmodSync(join(bin, "hc"), 0o755);
  const labelsFile = join(bin, "labels.json");
  writeFileSync(labelsFile, "{}");
  /** @param {string[]} args @param {Record<string, string>} [env] */
  const run = (args, env = { HC_TERMINAL_ID: "t9" }) =>
    spawnSync("bash", [STEPS, ...args], { encoding: "utf8", env: { ...process.env, HC_TERMINAL_ID: "", HOME: home, ...env } });
  /** @returns {Record<string, string>} */
  const labels = () => JSON.parse(readFileSync(labelsFile, "utf8"));
  /** @returns {{ title: string, status: string, why?: string, startedAt?: number, endedAt?: number }[]} */
  const steps = () => JSON.parse(labels()["omnia.steps"]).steps;
  return { run, labels, steps };
};

test("omnia-steps set writes every step as todo, in order", () => {
  const { run, steps } = setup();
  const r = run(["set", "Read the code", "Add the hook", "Wire the view"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(steps(), [
    { title: "Read the code", status: "todo" },
    { title: "Add the hook", status: "todo" },
    { title: "Wire the view", status: "todo" },
  ]);
});

test("omnia-steps step stamps the start when doing and the end when done", () => {
  const { run, steps } = setup();
  run(["set", "One", "Two"]);
  assert.equal(run(["step", "1", "doing"]).status, 0);
  const doing = steps()[0];
  assert.equal(doing.status, "doing");
  assert.equal(typeof doing.startedAt, "number");
  assert.equal(doing.endedAt, undefined);
  assert.equal(run(["step", "1", "done"]).status, 0);
  const done = steps()[0];
  assert.equal(done.status, "done");
  assert.equal(done.startedAt, doing.startedAt, "the start stays");
  assert.ok((done.endedAt ?? 0) >= (done.startedAt ?? 0));
  assert.deepEqual(steps()[1], { title: "Two", status: "todo" }, "only that step changes");
});

test("omnia-steps step blocked keeps the reason, and doing drops it again", () => {
  const { run, steps } = setup();
  run(["set", "One"]);
  run(["step", "1", "blocked", "Toast on every failure, or only the second?"]);
  assert.equal(steps()[0].status, "blocked");
  assert.equal(steps()[0].why, "Toast on every failure, or only the second?");
  run(["step", "1", "doing"]);
  assert.equal(steps()[0].why, undefined);
});

test("omnia-steps step todo resets a step to its title", () => {
  const { run, steps } = setup();
  run(["set", "One"]);
  run(["step", "1", "done"]);
  run(["step", "1", "todo"]);
  assert.deepEqual(steps()[0], { title: "One", status: "todo" });
});

test("omnia-steps clear removes the label", () => {
  const { run, labels } = setup();
  run(["set", "One"]);
  assert.equal(run(["clear"]).status, 0);
  assert.equal(labels()["omnia.steps"], undefined);
});

test("omnia-steps rejects a missing step, a bad number and a bad status", () => {
  const { run, steps } = setup();
  run(["set", "One"]);
  for (const args of [["step", "2", "done"], ["step", "0", "done"], ["step", "x", "done"], ["step", "1", "finished"], ["set"], ["nope"]]) {
    const r = run(args);
    assert.equal(r.status, 1, args.join(" "));
    assert.match(r.stderr, /omnia-steps: /);
  }
  assert.deepEqual(steps(), [{ title: "One", status: "todo" }], "nothing changed");
});

test("omnia-steps does nothing outside Herdr", () => {
  const { run, labels } = setup();
  const r = run(["set", "One"], {});
  assert.equal(r.status, 0);
  assert.deepEqual(labels(), {});
});
