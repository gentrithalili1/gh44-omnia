import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BIN = fileURLToPath(new URL("../gh44-omnia/bin/", import.meta.url));

// hc stub: `get` prints the lead with the labels in $HOME/labels/<t>, `label` writes them and logs
// the call, `run` logs its arguments and starts t9, `ls` shows no live terminals, `connect` answers
// a core call with the layout document in $HOME/doc.json (none: an error).
const HC_STUB = `#!/usr/bin/env bash
case $1 in
  ls) echo '{"terminals":[]}' ;;
  get)
    f="$HOME/labels/$2"; [ -f "$f" ] || echo '{}' > "$f"
    jq -c --arg a "$2" '{address: $a, labels: .}' "$f" ;;
  label)
    t=$2; shift 2; f="$HOME/labels/$t"; [ -f "$f" ] || echo '{}' > "$f"
    for kv in "$@"; do
      jq -c --arg k "\${kv%%=*}" --arg v "\${kv#*=}" '.[$k] = $v' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
      printf 'label\\t%s\\t%s\\n' "$t" "$kv" >> "$HOME/calls.log"
    done ;;
  run) shift; printf 'run\\t%s\\n' "$*" >> "$HOME/calls.log"; echo '{"address":"t9"}' ;;
  send) printf 'send\\t%s\\t%s\\n' "$2" "$3" >> "$HOME/calls.log" ;;
  connect)
    cat > /dev/null
    if [ -f "$HOME/doc.json" ]; then jq -c '{jsonrpc: "2.0", id: 1, result: {version: 1, value: .}}' "$HOME/doc.json"
    else echo '{"jsonrpc":"2.0","id":1,"error":{"message":"no doc"}}'; fi ;;
esac
`;

// herdr-app stub: the lead t1 and child t9 share one tab; `do` logs the command. PANE_RENAME_FAILS
// makes pane.rename fail. LEAD_IN_CLEAN: t1 shows its Clean view, so its terminal is not listed.
// ALL_IN_SLOTS: Desk shows both in slots, so the tab lists no terminal.
const HERDR_STUB = `#!/usr/bin/env bash
case $1 in
  ls)
    if [ -n "\${ALL_IN_SLOTS:-}" ]; then echo '{"spaces":[{"id":"sp1","tabs":[{"id":"tb1","terminals":[]}]}]}'
    elif [ -n "\${LEAD_IN_CLEAN:-}" ]; then echo '{"spaces":[{"id":"sp1","tabs":[{"id":"tb1","terminals":[{"terminal":"t9","pane":"adopt:p:t9"}]}]}]}'
    else echo '{"spaces":[{"id":"sp1","tabs":[{"id":"tb1","terminals":[{"terminal":"t1","pane":"adopt:p:t1"},{"terminal":"t9","pane":"adopt:p:t9"}]}]}]}'; fi ;;
  do)
    shift; printf 'do\\t%s\\n' "$*" >> "$HOME/calls.log"
    [ "$1" = pane.rename ] && [ -n "\${PANE_RENAME_FAILS:-}" ] && exit 1
    echo '{"ok":true}' ;;
esac
`;

const NOOP = "#!/usr/bin/env bash\nexit 0\n";

const writeExe = ({ path, text }) => {
  writeFileSync(path, text);
  chmodSync(path, 0o755);
};

// A home with the stubs, and omnia-child beside a no-op omnia-row (it lays out the real tab).
const makeHome = () => {
  const home = mkdtempSync(join(tmpdir(), "omnia-child-"));
  const localBin = join(home, ".local", "bin");
  const bin = join(home, "omnia-bin");
  mkdirSync(localBin, { recursive: true });
  mkdirSync(bin);
  mkdirSync(join(home, "labels"));
  mkdirSync(join(home, "app", "mods", "gh44-agents"), { recursive: true });
  writeFileSync(join(home, "app", "mods", "gh44-agents", "lead-brief.md"), "BRIEF");
  writeExe({ path: join(localBin, "hc"), text: HC_STUB });
  writeExe({ path: join(localBin, "herdr-app"), text: HERDR_STUB });
  for (const file of ["omnia-child", "omnia-lib.sh"]) copyFileSync(join(BIN, file), join(bin, file));
  chmodSync(join(bin, "omnia-child"), 0o755);
  writeExe({ path: join(bin, "omnia-row"), text: NOOP });
  writeExe({ path: join(bin, "omnia-alert"), text: NOOP });
  return home;
};

const runChild = ({ home, args, env = {} }) => {
  const r = spawnSync("bash", [join(home, "omnia-bin", "omnia-child"), ...args], {
    cwd: home,
    encoding: "utf8",
    env: { ...process.env, HOME: home, HERDR_APP_HOME: join(home, "app"), HC_TERMINAL_ID: "t1", ...env },
  });
  const log = join(home, "calls.log");
  const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  return { ...r, calls };
};

const readLabels = ({ home, terminal }) => JSON.parse(readFileSync(join(home, "labels", terminal), "utf8"));

test("the first child is 1: labeled omnia.n=1 and its pane titled '1 · <name>'", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--name", "native-stack", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "t9\n");
  assert.match(r.stderr, /Sub agent 1 · native-stack \(t9\)/);
  assert.ok(r.calls.some((c) => c.startsWith("run\t") && c.includes("--label omnia.n=1")), r.calls.join("\n"));
  assert.ok(r.calls.includes("do\tpane.rename --pane adopt:p:t9 --name 1 · native-stack"), r.calls.join("\n"));
  assert.equal(readLabels({ home, terminal: "t1" })["omnia.children"], "1");
});

test("each next child of the lead gets the next number, never a reused one", () => {
  const home = makeHome();
  writeFileSync(join(home, "labels", "t1"), JSON.stringify({ "omnia.role": "lead", "omnia.children": "3" }));
  const r = runChild({ home, args: ["--name", "commit-editor", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Sub agent 4 · commit-editor \(t9\)/);
  assert.ok(r.calls.includes("do\tpane.rename --pane adopt:p:t9 --name 4 · commit-editor"), r.calls.join("\n"));
  assert.equal(readLabels({ home, terminal: "t1" })["omnia.children"], "4");
});

test("a pane title that fails still starts the child and says so", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--name", "x", "do it"], env: { PANE_RENAME_FAILS: "1" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "t9\n");
  assert.match(r.stderr, /Could not title the pane of t9/);
});

test("--notify-lead sends a new lead its brief naming the child by number and name", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--notify-lead", "--name", "native-stack", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  const log = r.calls.join("\n");
  assert.ok(log.includes("send\tt1\tBRIEF"), log);
  assert.ok(log.includes("Omnia just started your first sub agent, 1 · native-stack (t9)."), log);
});

test("--label puts each label on the child's terminal", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--name", "x", "--label", "omnia.start=n1", "--label", "omnia.name=Fix the recipe", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  const run = r.calls.find((c) => c.startsWith("run\t")) ?? "";
  assert.ok(run.includes("--label omnia.n=1 --name x --label omnia.start=n1 --label omnia.name=Fix the recipe --"), run);
});

test("--label without key=value fails with its message", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--label", "=x", "do it"] });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "omnia-child: --label takes key=value, not =x\n");
});

test("--help names the --label option, so Desk can tell an install that has it", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--help"] });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /--label <k=v>/);
});

// The layout document while t1 shows Clean in tab tb2 of space sp2 (omnia-pane clean: its block id
// kept, a gh44-desk slot in its terminal's place); another tab holds a plain terminal.
const CLEAN_DOC = {
  spaces: [
    { id: "sp1", tabs: [{ id: "tb1", root: { id: "adopt:p:t5", type: "block", content: { terminal: "t5" } } }] },
    { id: "sp2", tabs: [{ id: "tb2", root: { type: "column", children: [
      { id: "adopt:p:t1", type: "block", content: { mod: "gh44-desk", props: { part: "clean", member: "t1", slot: true } } },
    ] } }] },
  ],
};

test("a lead shown in Clean is found by its slot: the child opens in the lead's space and tab", () => {
  const home = makeHome();
  writeFileSync(join(home, "doc.json"), JSON.stringify(CLEAN_DOC));
  const r = runChild({ home, args: ["--name", "x", "do it"], env: { LEAD_IN_CLEAN: "1" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "t9\n");
  const run = r.calls.find((c) => c.startsWith("run\t")) ?? "";
  assert.ok(run.includes("--label herdr.space=sp2 --label herdr.tab=tb2"), run);
});

test("a lead with no pane and no slot is not in the Herdr window", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--name", "x", "do it"], env: { LEAD_IN_CLEAN: "1" } });
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "omnia-child: t1 is not in the Herdr window\n");
});

// Desk's tab: the lead and its child each in a slot (omnia-slot:<address>), no terminal pane.
const SLOT_DOC = {
  spaces: [{ id: "sp1", tabs: [{ id: "tb1", root: { type: "column", children: [
    { id: "omnia-slot:t1", type: "block", content: { mod: "gh44-desk", props: { part: "clean", member: "t1", slot: true } } },
    { id: "omnia-slot:t9", type: "block", content: { mod: "gh44-desk", props: { part: "clean", member: "t9", slot: true } } },
  ] } }] }],
};

test("a lead in a Desk slot is placed by its herdr.space and herdr.tab labels, and its child's slot gets the title", () => {
  const home = makeHome();
  writeFileSync(join(home, "doc.json"), JSON.stringify(SLOT_DOC));
  writeFileSync(join(home, "labels", "t1"), JSON.stringify({ "herdr.space": "sp1", "herdr.tab": "tb1" }));
  const r = runChild({ home, args: ["--name", "keys", "do it"], env: { ALL_IN_SLOTS: "1" } });
  assert.equal(r.status, 0, r.stderr);
  const run = r.calls.find((c) => c.startsWith("run\t")) ?? "";
  assert.ok(run.includes("--label herdr.space=sp1 --label herdr.tab=tb1"), run);
  assert.ok(r.calls.includes("do\tpane.rename --pane omnia-slot:t9 --name 1 · keys"), r.calls.join("\n"));
  assert.doesNotMatch(r.stderr, /Could not title/);
});

test("labels naming a tab the window does not have fall back to where herdr-app ls shows the lead", () => {
  const home = makeHome();
  writeFileSync(join(home, "labels", "t1"), JSON.stringify({ "herdr.space": "spGone", "herdr.tab": "tbGone" }));
  const r = runChild({ home, args: ["--name", "x", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  const run = r.calls.find((c) => c.startsWith("run\t")) ?? "";
  assert.ok(run.includes("--label herdr.space=sp1 --label herdr.tab=tb1"), run);
});

test("a child that comes up without its space and tab labels gets them again", () => {
  const home = makeHome();
  const r = runChild({ home, args: ["--name", "x", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  const child = readLabels({ home, terminal: "t9" });
  assert.equal(child["herdr.space"], "sp1");
  assert.equal(child["herdr.tab"], "tb1");
});

test("--dry-run prints where the child would start and starts nothing", () => {
  const home = makeHome();
  writeFileSync(join(home, "labels", "t1"), JSON.stringify({ "omnia.children": "2" }));
  const r = runChild({ home, args: ["--dry-run", "--name", "x", "do it"] });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /Dry run: sub agent 3 · x of t1 in space sp1, tab tb1/);
  assert.match(r.stdout, /^hc run .*herdr\.space=sp1/);
  assert.ok(!r.calls.some((c) => c.startsWith("run\t") || c.startsWith("label\t")), r.calls.join("\n"));
});
