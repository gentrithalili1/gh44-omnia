import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const GUARD = fileURLToPath(new URL("../tools/desk-shot-guard.sh", import.meta.url));
const SHOT = fileURLToPath(new URL("../tools/desk-shot.sh", import.meta.url));
const DESK_LAYOUT = fileURLToPath(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url));

// Stand-ins for herdr-app and hc: they print the JSON files the test wrote into the stub folder.
const HERDR_STUB = `#!/usr/bin/env bash
case "$1" in
  status) cat "$STUB/status.json" ;;
  ls) cat "$STUB/ls.json" ;;
  *) exit 1 ;;
esac
`;
const HC_STUB = `#!/usr/bin/env bash
[ "$1" = ls ] && cat "$STUB/hc.json"
`;

const PROBE_TAB = "tb-probe";
const REAL_TAB = "tb-real";
// The core's terminals: two probes (the probe space's pane and an hc run probe), a real agent and a
// plain shell.
const TERMINALS = [
  { address: "t1r8", agent: "probe", state: "live" },
  { address: "t1r7", agent: "probe", state: "live", name: "desk-shot-probe" },
  { address: "t9", agent: "claude", state: "live" },
  { address: "t10", state: "live" },
];
const LS = { spaces: [
  { id: "sp-probe", name: "desk-shot", tabs: [{ id: PROBE_TAB, terminals: [{ terminal: "t1r8" }] }] },
  { id: "sp-real", name: "THU-5485", tabs: [{ id: REAL_TAB, terminals: [{ terminal: "t9" }, { terminal: "t10" }] }] },
] };

/**
 * Runs the guard on a window showing `layout` with `status`; demo: Desk's demo world on or off.
 * @param {{ layout: unknown, status: Record<string, unknown>, demo?: boolean }} params
 */
const guard = ({ layout, status, demo = true }) => {
  const root = mkdtempSync(join(tmpdir(), "desk-shot-guard-"));
  const home = join(root, "home");
  const stub = join(root, "stub");
  const bin = join(root, "bin");
  mkdirSync(join(home, "layouts"), { recursive: true });
  mkdirSync(stub);
  mkdirSync(bin);
  writeFileSync(join(bin, "herdr-app"), HERDR_STUB);
  writeFileSync(join(bin, "hc"), HC_STUB);
  chmodSync(join(bin, "herdr-app"), 0o755);
  chmodSync(join(bin, "hc"), 0o755);
  writeFileSync(join(home, "layouts", "shown.json"), JSON.stringify(layout));
  writeFileSync(join(home, "shared.json"), JSON.stringify({ "omnia.desk.demo": demo }));
  writeFileSync(join(stub, "status.json"), JSON.stringify({ layout: "shown", errors: [], ...status }));
  writeFileSync(join(stub, "ls.json"), JSON.stringify(LS));
  writeFileSync(join(stub, "hc.json"), JSON.stringify({ terminals: TERMINALS }));
  const run = spawnSync("bash", [GUARD], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, HERDR_APP_HOME: home, STUB: stub }, encoding: "utf8" });
  return { code: run.status, err: run.stderr };
};

const deskLayout = JSON.parse(readFileSync(DESK_LAYOUT, "utf8"));

test("guard: Desk on the probe space's tab with its demo world on may be shot", () => {
  const out = guard({ layout: deskLayout, status: { tab: PROBE_TAB, agent: "t1r8" } });
  assert.equal(out.code, 0, out.err);
  assert.equal(out.err, "");
});

test("guard: Desk's stage tab block on a real tab is refused, naming each real pane", () => {
  const out = guard({ layout: deskLayout, status: { tab: REAL_TAB, agent: "t1r8" } });
  assert.equal(out.code, 1);
  assert.match(out.err, /terminal t9 is not a probe \(agent: claude\)/);
  assert.match(out.err, /terminal t10 is not a probe \(agent: none\)/);
});

test("guard: gh44-desk without its demo world is refused", () => {
  const out = guard({ layout: deskLayout, status: { tab: PROBE_TAB, agent: "t1r8" }, demo: false });
  assert.equal(out.code, 1);
  assert.match(out.err, /gh44-desk is shown without its demo world/);
});

test("guard: an agent block on a real agent is refused, on the probe it passes", () => {
  const layout = { id: "root", type: "row", children: [{ id: "a", type: "block", content: { agent: "focused" } }] };
  assert.equal(guard({ layout, status: { tab: PROBE_TAB, agent: "t9" } }).code, 1);
  assert.equal(guard({ layout, status: { tab: PROBE_TAB, agent: "t1r7" } }).code, 0);
});

test("guard: a terminal block counts by its address, an unknown one is refused", () => {
  const block = (terminal) => ({ id: "root", type: "row", children: [{ id: "t", type: "block", content: { terminal } }] });
  assert.equal(guard({ layout: block("t1r7"), status: { tab: REAL_TAB } }).code, 0);
  assert.equal(guard({ layout: block("t10"), status: { tab: PROBE_TAB } }).code, 1);
  assert.match(guard({ layout: block("t404"), status: { tab: PROBE_TAB } }).err, /terminal t404 is not a probe \(agent: unknown\)/);
});

test("guard: what the layout does not draw does not count (the blank layout, no tab block)", () => {
  const blank = { id: "root", type: "row", background: "chrome", children: [] };
  assert.equal(guard({ layout: blank, status: { tab: REAL_TAB, agent: "t9" } }).code, 0);
});

test("desk-shot: the guard runs before the capture, and every run and --stop close the probe space", () => {
  const script = readFileSync(SHOT, "utf8");
  const guardAt = script.indexOf('if ! HERDR_APP_HOME="$home" "$GUARD"; then');
  const shotAt = script.indexOf('app shot "$ROOT/.shots/$scene.png"');
  assert.ok(guardAt > 0 && shotAt > guardAt, "the guard comes right before app shot");
  // The warm-up shots (thrown away) check the guard first too.
  const toggleAt = script.indexOf("# --toggle-kid: the switch's frames");
  const captures = script.slice(0, toggleAt).split("app shot").slice(0, -1);
  assert.equal(captures.length, 2, "the real capture and the warm-up one");
  // Round 8: --toggle-kid's frames, after the real capture, check the guard before the first.
  const frames = script.slice(toggleAt);
  assert.ok(frames.indexOf('"$GUARD"') > 0 && frames.indexOf('"$GUARD"') < frames.indexOf("app shot"), "the switch's frames only while the guard passes");
  const warm = script.slice(script.indexOf("warm_shot() {"), script.indexOf('app shot "$ROOT/.shots/.warm-$scene.png"'));
  assert.match(warm, /"\$GUARD" >\/dev\/null 2>&1 \|\| return 0/, "a warm-up shot only while the guard passes");
  const traps = script.split("\n").filter((l) => /^\s*trap /.test(l));
  assert.ok(traps.length >= 2 && traps.every((l) => l.includes('cleanup_probe "$home"')), "each EXIT trap closes the probe space");
  const stop = script.slice(script.indexOf('if [[ "${stop:-false}" == true ]]; then'));
  assert.match(stop.slice(0, stop.indexOf("exit 0")), /cleanup_probe "\$SHOT_HOME"/);
});
