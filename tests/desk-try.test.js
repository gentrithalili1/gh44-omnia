import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, lstatSync, readlinkSync, symlinkSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../desk-try.sh", import.meta.url));
const RELOAD = fileURLToPath(new URL("../reload.sh", import.meta.url));
const MOD = fileURLToPath(new URL("../gh44-omnia/mods/gh44-desk", import.meta.url));

// A stand-in for herdr-app: a window showing $HERDR_APP_HOME/shown, every check passing,
// every `do` logged to $HERDR_APP_HOME/do.log. STUB_FLAKY=once fails the first check with
// "interrupted", as herdr-app check does when it runs out of time on a busy machine;
// STUB_FLAKY=error fails every check with another error.
const HERDR_STUB = `#!/usr/bin/env bash
shown="$HERDR_APP_HOME/shown"
case "$1" in
  status) echo '{"layout":"'"$(cat "$shown")"'","errors":[]}' ;;
  check)
    if [ "\${STUB_FLAKY:-}" = error ]; then echo "count: $HERDR_APP_HOME" >> "$HERDR_APP_HOME/checks.log"; echo "ReferenceError: x is not defined"; exit 1; fi
    if [ -n "\${STUB_FLAKY:-}" ] && [ ! -e "$HERDR_APP_HOME/checked" ]; then touch "$HERDR_APP_HOME/checked"; echo interrupted; exit 1; fi
    [ -f "$2/main.js" ] || exit 1 ;;
  do)
    echo "$2 \${3:-}" >> "$HERDR_APP_HOME/do.log"
    [ "$2" = layout.switch ] && echo "$3" | sed 's/.*"name":"\\([^"]*\\)".*/\\1/' > "$shown"
    ;;
esac
exit 0
`;

const makeHome = () => {
  const root = mkdtempSync(join(tmpdir(), "desk-try-"));
  const appHome = join(root, "app");
  const bin = join(root, "bin");
  mkdirSync(join(appHome, "mods"), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(bin, "herdr-app"), HERDR_STUB);
  chmodSync(join(bin, "herdr-app"), 0o755);
  writeFileSync(join(appHome, "shown"), "gh44-omnia\n");
  writeFileSync(join(appHome, "keys.json"), `${JSON.stringify({ global: { "cmd-t": "tab.new" }, "layout:gh44-omnia": { "cmd-1": "x" } }, null, 2)}\n`);
  return { root, appHome, bin };
};

const runTry = ({ home, args, flaky = "" }) => spawnSync("bash", [SCRIPT, ...args], {
  encoding: "utf8",
  env: { ...process.env, STUB_FLAKY: flaky, HERDR_APP_HOME: home.appHome, DESK_TRY_BIN: join(home.root, "local-bin"), PATH: `${home.bin}:${process.env.PATH}` },
});

const readKeys = (home) => JSON.parse(readFileSync(join(home.appHome, "keys.json"), "utf8"));
const doLog = (home) => (existsSync(join(home.appHome, "do.log")) ? readFileSync(join(home.appHome, "do.log"), "utf8").trim().split("\n") : []);
const backups = (home) => readdirSync(home.appHome).filter((f) => f.startsWith("keys.json.bak-"));

test("--switch links the mod, copies the layout, merges only Desk's key sections and switches", () => {
  const home = makeHome();
  const r = runTry({ home, args: ["--switch"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const link = join(home.appHome, "mods", "gh44-desk");
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(readlinkSync(link), MOD);
  assert.ok(existsSync(join(home.appHome, "layouts", "gh44-desk.json")));
  const keys = readKeys(home);
  assert.deepEqual(keys.global, { "cmd-t": "tab.new" });
  assert.deepEqual(keys["layout:gh44-omnia"], { "cmd-1": "x" });
  assert.equal(keys["layout:gh44-desk"]["cmd-shift-n"], "gh44-desk.new");
  assert.equal(keys["mod:gh44-desk"].escape, "gh44-desk.escape");
  assert.equal(backups(home).length, 1, "keys backed up once");
  assert.deepEqual(doLog(home), ['layout.switch {"name":"gh44-desk"}']);
  assert.equal(readFileSync(join(home.appHome, ".desk-try-previous"), "utf8").trim(), "gh44-omnia");
});

test("a second run changes nothing it already did: no new keys backup", () => {
  const home = makeHome();
  assert.equal(runTry({ home, args: [] }).status, 0);
  const r = runTry({ home, args: [] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(backups(home).length, 1);
  assert.deepEqual(doLog(home), [], "no switch without --switch");
});

test("--remove switches back and restores everything it touched", () => {
  const home = makeHome();
  const before = readKeys(home);
  assert.equal(runTry({ home, args: ["--switch"] }).status, 0);
  const r = runTry({ home, args: ["--remove"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(existsSync(join(home.appHome, "mods", "gh44-desk")), false);
  assert.equal(existsSync(join(home.appHome, "layouts", "gh44-desk.json")), false);
  assert.equal(existsSync(join(home.appHome, ".desk-try-previous")), false);
  assert.deepEqual(readKeys(home), before);
  assert.equal(readFileSync(join(home.appHome, "shown"), "utf8").trim(), "gh44-omnia");
});

test("--demo switches and turns the demo world on", () => {
  const home = makeHome();
  const r = runTry({ home, args: ["--demo"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(doLog(home), ['layout.switch {"name":"gh44-desk"}', "gh44-desk.demo:on"]);
});

test("a gh44-desk link to another checkout stops it and stays; --remove leaves it too", () => {
  const home = makeHome();
  const other = join(home.root, "other-desk");
  mkdirSync(other);
  symlinkSync(other, join(home.appHome, "mods", "gh44-desk"));
  const r = runTry({ home, args: ["--switch"] });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not this checkout/);
  assert.equal(readlinkSync(join(home.appHome, "mods", "gh44-desk")), other);
  assert.deepEqual(doLog(home), []);
  assert.equal(runTry({ home, args: ["--remove"] }).status, 0);
  assert.equal(readlinkSync(join(home.appHome, "mods", "gh44-desk")), other);
});

test("a check that runs out of time once is tried again", () => {
  const home = makeHome();
  const r = runTry({ home, args: [], flaky: "once" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(join(home.appHome, "checked")), "the first check failed");
  assert.match(r.stdout, /mod linked and checked/);
});

test("a check that fails for another reason is not tried again and shows why", () => {
  const home = makeHome();
  const r = runTry({ home, args: [], flaky: "error" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ReferenceError: x is not defined/);
  assert.match(r.stderr, /herdr-app check failed/);
  assert.equal(readFileSync(join(home.appHome, "checks.log"), "utf8").trim().split("\n").length, 1);
});

// reload.sh with every mod linked, on the layout shown.
const runReload = ({ shown, flaky = "" }) => {
  const home = makeHome();
  const mods = join(MOD, "..");
  for (const name of readdirSync(mods)) symlinkSync(join(mods, name), join(home.appHome, "mods", name));
  writeFileSync(join(home.appHome, "shown"), `${shown}\n`);
  const r = spawnSync("bash", [RELOAD], {
    encoding: "utf8", env: { ...process.env, STUB_FLAKY: flaky, HERDR_APP_HOME: home.appHome, PATH: `${home.bin}:${process.env.PATH}` },
  });
  return { home, r };
};
const switchesTo = (name) => ['layout.switch {"name":"main"}', `layout.switch {"name":"${name}"}`];

test("reload.sh tries an interrupted check again and comes back to the layout shown", () => {
  const { home, r } = runReload({ shown: "gh44-desk", flaky: "once" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(doLog(home), switchesTo("gh44-desk"));
  assert.deepEqual(doLog(runReload({ shown: "main" }).home), switchesTo("gh44-omnia"));
});

test("reload.sh stops at any other failure, once, and leaves the window alone", () => {
  const { home, r } = runReload({ shown: "gh44-desk", flaky: "error" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ReferenceError/);
  assert.equal(readFileSync(join(home.appHome, "checks.log"), "utf8").trim().split("\n").length, 1);
  assert.deepEqual(doLog(home), []);
});
