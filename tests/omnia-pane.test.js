import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PANE = fileURLToPath(new URL("../gh44-omnia/bin/omnia-pane", import.meta.url));

// A fake hc in $HOME/.local/bin (omnia-lib.sh puts it first on PATH): `connect` serves doc.get and
// doc.set of herdr-app from doc.json with versions like hc core; keep, label and each doc.set are
// written to calls.log in the order they come, so a test can check what runs before the swap.
const FAKE_HC = `#!/usr/bin/env bash
dir=$(dirname "$0")
case $1 in
  keep | label) echo "$*" >> "$dir/calls.log" ;;
  connect)
    request=$(cat)
    case $(jq -r .method <<< "$request") in
      doc.get) jq -c '{id: 1, result: .}' "$dir/doc.json" ;;
      doc.set)
        echo "doc.set" >> "$dir/calls.log"
        jq -c '{version: (.params.version + 1), value: .params.value}' <<< "$request" > "$dir/doc.json"
        jq -c '{id: 1, result: {version}}' "$dir/doc.json" ;;
    esac ;;
esac
`;

const term = (t, extra = {}) => ({ id: `p-${t}`, type: "block", content: { terminal: t }, ...extra });
/** @param {string} member */
const slot = (member, extra = {}) => ({ id: `omnia-slot:${member}`, type: "block", content: { mod: "gh44-desk", props: { part: "clean", member, slot: true } }, ...extra });

/** @param {{ tabs: { id: string, root: unknown }[] }} params */
const setup = ({ tabs }) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "omnia-pane-")));
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "hc"), FAKE_HC);
  chmodSync(join(bin, "hc"), 0o755);
  writeFileSync(join(bin, "doc.json"), JSON.stringify({ version: 3, value: { spaces: [{ id: "s1", tabs }] } }));
  writeFileSync(join(bin, "calls.log"), "");
  return {
    run: (/** @type {string[]} */ args) => spawnSync("bash", [PANE, ...args], { encoding: "utf8", env: { ...process.env, HOME: home } }),
    tabs: () => JSON.parse(readFileSync(join(bin, "doc.json"), "utf8")).value.spaces[0].tabs,
    calls: () => readFileSync(join(bin, "calls.log"), "utf8").trim().split("\n").filter(Boolean),
  };
};

test("omnia-pane clean: the pane becomes its slot in place, after keep and the tab labels go", () => {
  const h = setup({ tabs: [{ id: "tb1", root: { id: "r", type: "row", children: [term("t1"), term("t2", { size: { weight: 2 } })] } }] });
  const r = h.run(["clean", "t2"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(h.tabs()[0].root.children[1], slot("t2", { size: { weight: 2 } }));
  assert.deepEqual(h.calls(), ["keep t2 --off", "label t2 herdr.space= herdr.tab=", "doc.set"]);
  // Again: nothing to do.
  assert.equal(h.run(["clean", "t2"]).status, 0);
  assert.equal(h.calls().length, 3);
});

test("omnia-pane term: the slot shows its terminal again, labels and keep after the swap", () => {
  const h = setup({ tabs: [{ id: "tb1", root: { id: "r", type: "row", children: [term("t1"), slot("t2", { size: { weight: 2 } })] } }] });
  const r = h.run(["term", "t2"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(h.tabs()[0].root.children[1], { id: "adopt:p:t2", type: "block", content: { terminal: "t2" }, size: { weight: 2 } });
  assert.deepEqual(h.calls(), ["doc.set", "label t2 herdr.space=s1 herdr.tab=tb1", "keep t2"]);
});

test("round 8: omnia-pane clean and term keep an adopted pane's block id, so its pane keeps the keyboard", () => {
  const adopted = { id: "adopt:p:t2", type: "block", content: { terminal: "t2" }, size: { weight: 2 } };
  const h = setup({ tabs: [{ id: "tb1", root: { id: "r", type: "row", children: [term("t1"), adopted] } }] });
  assert.equal(h.run(["clean", "t2"]).status, 0);
  assert.deepEqual(h.tabs()[0].root.children[1], { ...slot("t2", { size: { weight: 2 } }), id: "adopt:p:t2" });
  // That slot is the member's: Clean again does nothing, Terminal brings the terminal back in it.
  assert.equal(h.run(["clean", "t2"]).status, 0);
  assert.equal(h.calls().filter((c) => c === "doc.set").length, 1);
  assert.equal(h.run(["term", "t2"]).status, 0);
  assert.deepEqual(h.tabs()[0].root.children[1], adopted);
  // The needs outline knows it as t2's.
  h.run(["clean", "t2"]);
  h.run(["outline", "#d4b25e", "t2"]);
  assert.deepEqual(h.tabs()[0].root.children[1].border, { width: 1, color: "#d4b25e" });
});

test("omnia-pane term: a terminal with a pane in another tab moves into the slot, relabelled first", () => {
  const h = setup({ tabs: [
    { id: "tb1", root: { id: "r", type: "row", children: [term("t1"), slot("t2")] } },
    { id: "tb2", root: { id: "r2", type: "column", children: [term("t9"), term("t2")] } },
  ] });
  const r = h.run(["term", "t2"]);
  assert.equal(r.status, 0, r.stderr);
  const [tb1, tb2] = h.tabs();
  assert.deepEqual(tb1.root.children[1], { id: "adopt:p:t2", type: "block", content: { terminal: "t2" } });
  assert.deepEqual(tb2.root.children, [term("t9")]);
  assert.deepEqual(h.calls(), ["label t2 herdr.space=s1 herdr.tab=tb1", "doc.set", "keep t2"]);
});

test("omnia-pane: a terminal with no pane or slot fails without writing", () => {
  const h = setup({ tabs: [{ id: "tb1", root: { id: "r", type: "row", children: [term("t1")] } }] });
  assert.match(h.run(["clean", "t7"]).stderr, /t7 has no pane/);
  assert.match(h.run(["term", "t7"]).stderr, /t7 has no slot/);
  assert.deepEqual(h.calls(), []);
});

test("omnia-pane outline: the waiting panes and slots get the border, the others keep it unseen in its place", () => {
  const other = { width: 1, color: "#123456" };
  const h = setup({ tabs: [{ id: "tb1", root: { id: "r", type: "row", children: [
    term("t1", { border: { width: 1, color: "#d4b25e" } }), term("t2"), slot("t3"), term("t4", { border: { width: 1, color: "#916913" } }), term("t5", { border: other }),
  ] } }] });
  const r = h.run(["outline", "--clear", "#916913", "#d4b25e", "t2", "t3"]);
  assert.equal(r.status, 0, r.stderr);
  const kids = h.tabs()[0].root.children;
  // Round 8: an outline coming or going never resizes a pane, so every other pane has it unseen.
  const unseen = { width: 1, color: "#00000000" };
  assert.deepEqual(kids.map((k) => k.border ?? null), [unseen, { width: 1, color: "#d4b25e" }, { width: 1, color: "#d4b25e" }, unseen, other]);
  // The same ask again writes nothing.
  h.run(["outline", "--clear", "#916913", "#d4b25e", "t2", "t3"]);
  assert.deepEqual(h.calls(), ["doc.set"]);
});

