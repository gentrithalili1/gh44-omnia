import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, symlinkSync, lstatSync, readlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SETUP_FILE = fileURLToPath(new URL("../setup.sh", import.meta.url));
const UNINSTALL_FILE = fileURLToPath(new URL("../uninstall.sh", import.meta.url));
const REPO = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const MODS = readdirSync(fileURLToPath(new URL("../gh44-omnia/mods", import.meta.url)));

// A stand-in for the Herdr app: always open, every mod passes its check (with STUB_FLAKY=once each
// mod's first check fails with "interrupted", with always every check fails for another reason), and the Omnia panel answers setup.sh's two
// commands the way setup-answers.js does.
const HERDR_STUB = `#!/usr/bin/env bash
hub="$HERDR_APP_HOME/hub"
case "$1" in
  status) echo '{"layout":"'"\${STUB_LAYOUT:-main}"'","errors":'"\${STUB_ERRORS:-[]}"'}' ;;
  --version) echo 'Herdr 0.1.18' ;;
  check)
    case "\${STUB_FLAKY:-}" in
      always) exit 1 ;;
      once) seen="$HERDR_APP_HOME/checked-$(basename "$2")"; [ -e "$seen" ] || { touch "$seen"; echo interrupted; exit 1; } ;;
    esac
    exit 0 ;;
  do)
    [ "$2" = layout.switch ] && echo "$3" >> "$HERDR_APP_HOME/switches.log"
    case "$2" in
      gh44-omnia.setup-state) mkdir -p "$hub"; cp "$STUB_STATE" "$hub/setup-state.json" ;;
      gh44-omnia.setup-apply) [ -f "$hub/setup-answers.json" ] && mv "$hub/setup-answers.json" "$hub/applied.json" ;;
    esac
    ;;
esac
exit 0
`;

// A stand-in for Claude Code's plugin commands: logs each call; a marketplace added is listed after.
const CLAUDE_STUB = `#!/usr/bin/env bash
echo "$*" >> "$HOME/claude.log"
case "$1 $2 $3" in
  "plugin marketplace list") [ -f "$HOME/marketplace.json" ] && cat "$HOME/marketplace.json" || echo '[]' ;;
  "plugin marketplace add") echo '[{"name":"gh44-omnia","source":"directory","path":"'"$4"'"}]' > "$HOME/marketplace.json" ;;
  "plugin list --json") echo '[]' ;;
esac
exit 0
`;

const STATE = { tabs: { github: true, linear: true, oncall: false }, skills: { github: ["gh44-code-review"], linear: ["gh44-plan"] }, sidebar: true };

/** @param {{ keys?: object, skills?: string[], blockingMod?: string }} params */
const makeHome = ({ keys, skills = [], blockingMod } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "omnia-setup-"));
  const appHome = join(root, "herdr-app");
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "herdr-app"), HERDR_STUB, { mode: 0o755 });
  writeFileSync(join(bin, "claude"), CLAUDE_STUB, { mode: 0o755 });
  writeFileSync(join(root, "state.json"), JSON.stringify(STATE));
  mkdirSync(join(appHome, "mods"), { recursive: true });
  if (keys) writeFileSync(join(appHome, "keys.json"), JSON.stringify(keys));
  if (blockingMod) mkdirSync(join(appHome, "mods", blockingMod));
  for (const skill of skills) mkdirSync(join(root, ".claude", "skills", skill), { recursive: true });
  return { root, appHome, bin };
};

/** @param {{ home: ReturnType<typeof makeHome>, args?: string[], input?: string, mode?: string, errors?: string[], layout?: string, flaky?: string }} params */
const runSetup = ({ home, args = [], input = "", mode, errors = [], layout = "main", flaky = "" }) => {
  const env = {
    ...process.env, STUB_FLAKY: flaky, HOME: home.root, HERDR_APP_HOME: home.appHome, STUB_STATE: join(home.root, "state.json"), STUB_ERRORS: JSON.stringify(errors), STUB_LAYOUT: layout,
    PATH: `${home.bin}${process.platform === "win32" ? ";" : ":"}${process.env.PATH}`, NO_COLOR: "1",
  };
  if (mode) env.UI_MODE = mode;
  return spawnSync("bash", [SETUP_FILE, ...args], { input, encoding: "utf8", env });
};
/** @param {string} file */
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

test("--yes copies the mods and layout, merges the layout keys and hands the current settings back", () => {
  const home = makeHome({ keys: { global: { "cmd-t": "tab.new" } } });
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  for (const mod of MODS) assert.ok(existsSync(join(home.appHome, "mods", mod, ".gh44-omnia")), mod);
  assert.ok(existsSync(join(home.appHome, "layouts", "gh44-omnia.json")));
  const keys = readJson(join(home.appHome, "keys.json"));
  assert.deepEqual(keys.global, { "cmd-t": "tab.new" });
  assert.equal(keys["layout:gh44-omnia"]["cmd-2"], "gh44-omnia-tabs.files");
  const applied = readJson(join(home.appHome, "hub", "applied.json"));
  assert.deepEqual(applied.tabs, STATE.tabs);
  assert.equal(applied.sidebar, true);
  assert.deepEqual(applied.skills.github, { offered: ["gh44-code-review"], picked: ["gh44-code-review"] });
  assert.match(r.stdout, /▸ Checking what Omnia needs/);
  assert.match(r.stdout, /Linear: ⚙ › Linear/);
  rmSync(home.root, { recursive: true, force: true });
});

test("a key you bound in the Omnia layout stays yours unless you say so", () => {
  const home = makeHome({ keys: { "layout:gh44-omnia": { "cmd-2": "my.panel" } } });
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const keys = readJson(join(home.appHome, "keys.json"));
  assert.equal(keys["layout:gh44-omnia"]["cmd-2"], "my.panel");
  assert.equal(keys["layout:gh44-omnia"]["cmd-3"], "gh44-omnia-tabs.changes");
  assert.match(r.stdout, /kept yours/);
  assert.ok(readdirSync(home.appHome).some((name) => name.startsWith("keys.json.bak-")), "the old keys.json is kept");
  rmSync(home.root, { recursive: true, force: true });
});

test("a key still on the command Omnia gave it before takes the new one without asking", () => {
  const home = makeHome({ keys: { "layout:gh44-omnia": { "cmd-z": "gh44-agents.undo-close" } } });
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(readJson(join(home.appHome, "keys.json"))["layout:gh44-omnia"]["cmd-z"], "gh44-omnia.undo");
  assert.doesNotMatch(r.stdout, /kept yours/);
  rmSync(home.root, { recursive: true, force: true });
});

test("a remote machine that needs a login is a warning; any other Herdr error stops the setup", () => {
  const home = makeHome();
  const login = "layout coolify: coolify needs login; run hc machine login coolify";
  const r = runSetup({ home, args: ["--yes"], errors: [login] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /coolify needs login/);
  assert.ok(existsSync(join(home.appHome, "hub", "applied.json")));
  const broken = runSetup({ home, args: ["--yes"], errors: [login, "mod gh44-agents: main.js failed"] });
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /reports errors: \["mod gh44-agents: main.js failed"\]/);
  rmSync(home.root, { recursive: true, force: true });
});

test("a setup run while the Omnia layout is shown switches away and back, so relinked mods load fresh", () => {
  const home = makeHome();
  const switches = () => readFileSync(join(home.appHome, "switches.log"), "utf8").trim().split("\n").map((line) => JSON.parse(line).name);
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.deepEqual(switches(), ["gh44-omnia"]);
  rmSync(join(home.appHome, "switches.log"));
  const r = runSetup({ home, args: ["--yes"], layout: "gh44-omnia" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(switches(), ["main", "gh44-omnia"]);
  rmSync(home.root, { recursive: true, force: true });
});

test("a mod folder that is not Omnia's stops the setup before anything is copied", () => {
  const home = makeHome({ blockingMod: MODS[0] });
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /is not Omnia's/);
  assert.equal(readdirSync(join(home.appHome, "mods")).length, 1);
  rmSync(home.root, { recursive: true, force: true });
});

test("typed answers pick the tabs, the sidebar and the skills the rows offer", () => {
  const home = makeHome({ skills: ["gh44-code-review", "my-review"] });
  // Repos folder: ~/Code. Tabs: GitHub only. Sidebar: off. GitHub skills: my-review only.
  const r = runSetup({ home, mode: "plain", input: "~/Code\n1\n2\n2\n" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readJson(join(home.appHome, "hub", "new-agent.json")), { reposFolder: "~/Code" });
  assert.ok(existsSync(join(home.root, ".local", "bin", "omnia-child")), "omnia-child is linked");
  assert.ok(existsSync(join(home.root, ".local", "bin", "omnia-work")), "omnia-work is linked");
  assert.ok(existsSync(join(home.root, ".local", "share", "gh44-omnia", "rules", "omnia-agents.md")), "the agent rule is copied beside omnia-rules");
  assert.ok(existsSync(join(home.root, ".local", "share", "gh44-omnia", "rules", "omnia-terminals.md")), "the terminal rule is copied beside omnia-rules");
  assert.ok(!existsSync(join(home.root, ".claude", "rules")), "nothing goes in ~/.claude/rules");
  const applied = readJson(join(home.appHome, "hub", "applied.json"));
  assert.deepEqual(applied.tabs, { github: true, linear: false, oncall: false });
  assert.equal(applied.sidebar, false);
  assert.deepEqual(applied.skills, { github: { offered: ["gh44-code-review", "my-review"], picked: ["my-review"] } });
  assert.doesNotMatch(r.stdout, /Connecting/, "no Linear or On-call tab, nothing to connect");
  rmSync(home.root, { recursive: true, force: true });
});

test("unknown flags stop with the usage", () => {
  const r = spawnSync("bash", [SETUP_FILE, "--nope"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage: \.\/setup\.sh/);
});

test("links into the old mods/ at the repo's top go, even when they resolve; someone else's links stay", () => {
  const home = makeHome();
  const elsewhere = join(home.root, "their-mod");
  mkdirSync(elsewhere);
  symlinkSync(join(REPO, "mods", "auto-title"), join(home.appHome, "mods", "auto-title"));
  symlinkSync(elsewhere, join(home.appHome, "mods", "their-mod"));
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.throws(() => lstatSync(join(home.appHome, "mods", "auto-title")));
  assert.ok(lstatSync(join(home.appHome, "mods", "their-mod")).isSymbolicLink());
  rmSync(home.root, { recursive: true, force: true });
});

// Claude's SessionStart hooks in a settings file: the command of every hook, group by group.
/** @param {string} file */
const sessionStartCommands = (file) => (readJson(file).hooks?.SessionStart ?? []).map((group) => group.hooks.map((hook) => hook.command));

const THEIR_HOOK = { hooks: [{ type: "command", command: "their-hook", async: true }] };

test("setup adds the rules hook to Claude's settings once, keeps every other hook and backs the settings up", () => {
  const home = makeHome();
  const settings = join(home.root, ".claude", "settings.json");
  mkdirSync(join(home.root, ".claude"));
  writeFileSync(settings, JSON.stringify({ model: "opus", hooks: { SessionStart: [THEIR_HOOK], Stop: [THEIR_HOOK] } }));
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  const ours = `"${join(home.root, ".local", "share", "gh44-omnia", "bin", "omnia-rules")}"`;
  assert.deepEqual(sessionStartCommands(settings), [["their-hook"], [ours]]);
  const after = readJson(settings);
  assert.equal(after.model, "opus");
  assert.deepEqual(after.hooks.Stop, [THEIR_HOOK]);
  const backups = readdirSync(join(home.root, ".claude")).filter((name) => name.startsWith("settings.json.bak-"));
  assert.equal(backups.length, 1, "only the run that changed the settings backs them up");
  assert.deepEqual(readJson(join(home.root, ".claude", backups[0])).hooks.SessionStart, [THEIR_HOOK]);
  rmSync(home.root, { recursive: true, force: true });
});

test("a rules hook from another checkout is pointed at this one, not added again", () => {
  const home = makeHome();
  const settings = join(home.root, ".claude", "settings.json");
  mkdirSync(join(home.root, ".claude"));
  const old = { hooks: [{ type: "command", command: '"/old/gh44-omnia/bin/omnia-rules"', timeout: 5 }] };
  writeFileSync(settings, JSON.stringify({ hooks: { SessionStart: [THEIR_HOOK, old] } }));
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.deepEqual(sessionStartCommands(settings), [["their-hook"], [`"${join(home.root, ".local", "share", "gh44-omnia", "bin", "omnia-rules")}"`]]);
  rmSync(home.root, { recursive: true, force: true });
});

test("setup removes the rule link earlier setups made into a gh44-omnia checkout; other rules stay", () => {
  const home = makeHome();
  const rules = join(home.root, ".claude", "rules");
  mkdirSync(rules, { recursive: true });
  symlinkSync(join(REPO, "gh44-omnia", "rules", "omnia-agents.md"), join(rules, "omnia-agents.md"));
  writeFileSync(join(rules, "omnia-mine.md"), "# Omnia notes of mine");
  symlinkSync(join(home.root, "elsewhere.md"), join(rules, "omnia-other.md"));
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.deepEqual(readdirSync(rules).sort(), ["omnia-mine.md", "omnia-other.md"]);
  rmSync(home.root, { recursive: true, force: true });
});

test("uninstall removes the rules hook and keeps every other hook", () => {
  const home = makeHome();
  const settings = join(home.root, ".claude", "settings.json");
  mkdirSync(join(home.root, ".claude"));
  writeFileSync(settings, JSON.stringify({ hooks: { SessionStart: [THEIR_HOOK] } }));
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  const env = { ...process.env, HOME: home.root, HERDR_APP_HOME: home.appHome, STUB_STATE: join(home.root, "state.json"), PATH: `${home.bin}:${process.env.PATH}` };
  const r = spawnSync("bash", [UNINSTALL_FILE], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(sessionStartCommands(settings), [["their-hook"]]);
  rmSync(home.root, { recursive: true, force: true });
});

/** @param {ReturnType<typeof makeHome>} home */
const readClaudeLog = (home) => readFileSync(join(home.root, "claude.log"), "utf8").trim().split("\n");

test("setup adds Omnia's Claude marketplace from its copy once and installs no mod, so the terminal stays stock; uninstall removes both", () => {
  const home = makeHome();
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 0);
  const copy = join(home.root, ".local", "share", "gh44-omnia", "claude-mods");
  assert.ok(existsSync(join(copy, "gh44-agent-session", "hooks", "register.tsx")), "the mod stays available to turn on by hand");
  assert.ok(readClaudeLog(home).includes(`plugin marketplace add ${copy}`));
  assert.ok(!readClaudeLog(home).some((line) => line.startsWith("plugin install")), "no mod is installed");
  assert.match(r.stdout, /claude plugin install gh44-agent-session@gh44-omnia --scope user/, "the summary says how to turn it on");
  assert.ok(readClaudeLog(home).includes("plugin uninstall gh44-conversation@gh44-omnia"), "the mod's former id is uninstalled");
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.equal(readClaudeLog(home).filter((line) => line.startsWith("plugin marketplace add")).length, 1, "the same folder is not added again");
  assert.equal(runUninstall(home).status, 0);
  assert.ok(readClaudeLog(home).includes("plugin uninstall gh44-agent-session@gh44-omnia"));
  assert.ok(readClaudeLog(home).includes("plugin marketplace remove gh44-omnia"));
  rmSync(home.root, { recursive: true, force: true });
});

test("a gh44-omnia marketplace from another folder is replaced by this one", () => {
  const home = makeHome();
  writeFileSync(join(home.root, "marketplace.json"), JSON.stringify([{ name: "gh44-omnia", source: "directory", path: "/old/claude-mods" }]));
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  const log = readClaudeLog(home);
  assert.ok(log.indexOf("plugin marketplace remove gh44-omnia") < log.findIndex((line) => line.startsWith("plugin marketplace add")));
  rmSync(home.root, { recursive: true, force: true });
});

/** @param {ReturnType<typeof makeHome>} home */
const runUninstall = (home) => spawnSync("bash", [UNINSTALL_FILE], {
  encoding: "utf8", env: { ...process.env, HOME: home.root, HERDR_APP_HOME: home.appHome, STUB_STATE: join(home.root, "state.json"), PATH: `${home.bin}:${process.env.PATH}` },
});

test("uninstall restores the keys from before Omnia, not a later run's backup", () => {
  const original = { global: { "cmd-t": "my.tab" } };
  const home = makeHome({ keys: original });
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.deepEqual(readJson(join(home.appHome, "keys.json.bak-pre-omnia")), original);
  // A later setup run kept an Omnia-era copy: newer, but not the original.
  writeFileSync(join(home.appHome, "keys.json.bak-29991231-000000"), JSON.stringify({ global: { "cmd-t": "omnia.era" } }));
  const r = runUninstall(home);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readJson(join(home.appHome, "keys.json")), original);
  assert.match(r.stdout, /keys.json: restored keys.json.bak-pre-omnia/);
  rmSync(home.root, { recursive: true, force: true });
});

test("uninstall after an older setup restores the oldest keys backup", () => {
  const home = makeHome({ keys: { global: { "cmd-t": "omnia.now" } } });
  writeFileSync(join(home.appHome, "keys.json.bak-20250101-000000"), JSON.stringify({ global: { "cmd-t": "my.tab" } }));
  writeFileSync(join(home.appHome, "keys.json.bak-20260101-000000"), JSON.stringify({ global: { "cmd-t": "omnia.era" } }));
  const r = runUninstall(home);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readJson(join(home.appHome, "keys.json")), { global: { "cmd-t": "my.tab" } });
  rmSync(home.root, { recursive: true, force: true });
});

test("a setup over an older one keeps its oldest keys backup as the original", () => {
  const home = makeHome({ keys: { global: { "cmd-t": "omnia.now" } } });
  writeFileSync(join(home.appHome, "keys.json.bak-20250101-000000"), JSON.stringify({ global: { "cmd-t": "my.tab" } }));
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.deepEqual(readJson(join(home.appHome, "keys.json.bak-pre-omnia")), { global: { "cmd-t": "my.tab" } });
  rmSync(home.root, { recursive: true, force: true });
});

// Omnia Desk: a second layout beside gh44-omnia, with its own key sections and omnia-task.
const DESK_KEYS = readJson(join(REPO, "gh44-omnia", "layouts", "gh44-desk.keys.json"));
/** A shipped layout as setup places it: $HOME filled in. @param {{ name: string, home: string }} params */
const readShippedLayout = ({ name, home }) => JSON.parse(readFileSync(join(REPO, "gh44-omnia", "layouts", `${name}.json`), "utf8").split("$HOME").join(home));
/** @param {string} appHome */
const readSwitches = (appHome) => readFileSync(join(appHome, "switches.log"), "utf8").trim().split("\n").map((line) => JSON.parse(line).name);

test("--yes installs Omnia Desk beside gh44-omnia and leaves gh44-omnia as it ships", () => {
  const home = makeHome({ keys: { global: { "cmd-t": "tab.new" } } });
  const r = runSetup({ home, args: ["--yes"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(readJson(join(home.appHome, "layouts", "gh44-desk.json")), readShippedLayout({ name: "gh44-desk", home: home.root }));
  assert.deepEqual(readJson(join(home.appHome, "layouts", "gh44-omnia.json")), readShippedLayout({ name: "gh44-omnia", home: home.root }));
  assert.deepEqual(readSwitches(home.appHome), ["gh44-omnia"], "the window shows gh44-omnia, never Desk");
  const keys = readJson(join(home.appHome, "keys.json"));
  assert.deepEqual(keys.global, { "cmd-t": "tab.new" });
  assert.deepEqual(keys["layout:gh44-omnia"], readJson(join(REPO, "gh44-omnia", "keys.json"))["layout:gh44-omnia"]);
  assert.deepEqual(keys["layout:gh44-desk"], DESK_KEYS["layout:gh44-desk"]);
  assert.deepEqual(keys["mod:gh44-desk"], DESK_KEYS["mod:gh44-desk"]);
  assert.ok(existsSync(join(home.appHome, "mods", "gh44-desk", ".gh44-omnia")), "the Desk mod is copied with the others");
  assert.ok(existsSync(join(home.root, ".local", "bin", "omnia-task")), "omnia-task is linked");
  assert.match(r.stdout, /Omnia Desk.*gh44-desk/);
  const backups = () => readdirSync(home.appHome).filter((name) => name.startsWith("keys.json.bak-")).sort();
  const before = backups();
  assert.equal(before.filter((name) => /bak-\d/.test(name)).length, 1, "one run keeps one keys backup");
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  assert.deepEqual(backups(), before, "a second run changes no keys, so it keeps no backup");
  rmSync(home.root, { recursive: true, force: true });
});

test("--dev links gh44-desk and puts Desk's key sections over the full keys", () => {
  const home = makeHome();
  const r = runSetup({ home, args: ["--dev", "--yes"] });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(readlinkSync(join(home.appHome, "mods", "gh44-desk")), join(REPO, "gh44-omnia", "mods", "gh44-desk"));
  assert.equal(readlinkSync(join(home.root, ".local", "bin", "omnia-task")), join(REPO, "gh44-omnia", "bin", "omnia-task"));
  const keys = readJson(join(home.appHome, "keys.json"));
  assert.deepEqual(keys["layout:gh44-desk"], DESK_KEYS["layout:gh44-desk"]);
  assert.deepEqual(keys["mod:gh44-desk"], DESK_KEYS["mod:gh44-desk"]);
  const full = JSON.parse(readFileSync(join(REPO, "keys.json"), "utf8").split("$HOME").join(home.root));
  assert.deepEqual(keys.global, full.global, "the full keys stay as they are");
  assert.ok(existsSync(join(home.appHome, "layouts", "gh44-desk.json")));
  rmSync(home.root, { recursive: true, force: true });
});

test("Desk's own keys are set again on each run; a key someone added to its sections stays", () => {
  const home = makeHome({ keys: { "mod:gh44-desk": { "alt-left": "mine.prev", "ctrl-q": "mine.quit" } } });
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  const keys = readJson(join(home.appHome, "keys.json"));
  assert.equal(keys["mod:gh44-desk"]["alt-left"], "gh44-desk.memberPrev");
  assert.equal(keys["mod:gh44-desk"]["ctrl-q"], "mine.quit");
  rmSync(home.root, { recursive: true, force: true });
});

test("a mod check that runs out of time once is tried again; one that keeps failing stops the setup", () => {
  const home = makeHome();
  const r = runSetup({ home, args: ["--yes"], flaky: "once" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(existsSync(join(home.appHome, "checked-gh44-desk")), "the Desk check failed once");
  const failed = runSetup({ home, args: ["--yes"], flaky: "always" });
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /herdr-app check failed/);
  rmSync(home.root, { recursive: true, force: true });
});

test("uninstall removes Desk's layout, its key sections, omnia-task and a gh44-desk link from a worktree", () => {
  const home = makeHome({ keys: { global: { "cmd-t": "my.tab" } } });
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  // As desk-try.sh leaves things: the mod linked from a worktree, its keys in the backup, its marker file.
  const desk = join(home.appHome, "mods", "gh44-desk");
  rmSync(desk, { recursive: true, force: true });
  symlinkSync(join(home.root, "worktrees", "omnia-v2", "gh44-omnia", "mods", "gh44-desk"), desk);
  writeFileSync(join(home.appHome, "keys.json.bak-pre-omnia"), JSON.stringify({ global: { "cmd-t": "my.tab" }, ...DESK_KEYS }));
  writeFileSync(join(home.appHome, ".desk-try-previous"), "gh44-omnia\n");
  const elsewhere = join(home.root, "their-desk");
  mkdirSync(elsewhere);
  const r = runUninstall(home);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(join(home.appHome, "layouts", "gh44-desk.json")));
  assert.ok(!existsSync(join(home.appHome, ".desk-try-previous")));
  assert.throws(() => lstatSync(desk), "the worktree link is gone");
  assert.throws(() => lstatSync(join(home.root, ".local", "bin", "omnia-task")), "omnia-task is gone");
  assert.deepEqual(readJson(join(home.appHome, "keys.json")), { global: { "cmd-t": "my.tab" } });
  assert.match(r.stdout, /Desk's sections removed/);
  rmSync(home.root, { recursive: true, force: true });
});

test("uninstall keeps a gh44-desk link that is not into a gh44-omnia checkout", () => {
  const home = makeHome();
  assert.equal(runSetup({ home, args: ["--yes"] }).status, 0);
  const desk = join(home.appHome, "mods", "gh44-desk");
  rmSync(desk, { recursive: true, force: true });
  const theirs = join(home.root, "their-desk");
  mkdirSync(theirs);
  symlinkSync(theirs, desk);
  assert.equal(runUninstall(home).status, 0);
  assert.ok(lstatSync(desk).isSymbolicLink());
  rmSync(home.root, { recursive: true, force: true });
});
