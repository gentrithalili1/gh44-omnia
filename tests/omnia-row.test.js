import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROW = fileURLToPath(new URL("../gh44-omnia/bin/omnia-row", import.meta.url));

// A fake hc in $HOME/.local/bin (omnia-lib.sh puts it first on PATH): `ls` gives the terminals,
// `connect` serves doc.get and doc.set of herdr-app from doc.json, with versions like hc core.
const FAKE_HC = `#!/usr/bin/env bash
dir=$(dirname "$0")
case $1 in
  ls) cat "$dir/terminals.json" ;;
  connect)
    request=$(cat)
    case $(jq -r .method <<< "$request") in
      doc.get) jq -c '{id: 1, result: .}' "$dir/doc.json" ;;
      doc.set)
        if [ "$(jq .params.version <<< "$request")" != "$(jq .version "$dir/doc.json")" ]; then
          echo '{"id":1,"error":{"message":"conflict"}}'
        else
          jq -c '{version: (.params.version + 1), value: .params.value}' <<< "$request" > "$dir/doc.json"
          jq -c '{id: 1, result: {version}}' "$dir/doc.json"
        fi ;;
    esac ;;
esac
`;

const block = ({ terminal, weight }) => ({
  id: `p-${terminal}`, type: "block", content: { terminal }, ...(weight === undefined ? {} : { size: { weight } }),
});

/** @param {{ root: unknown, terminals: { address: string, parent: string | null }[] }} params */
const setup = ({ root, terminals }) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "omnia-row-")));
  const bin = join(home, ".local", "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "hc"), FAKE_HC);
  chmodSync(join(bin, "hc"), 0o755);
  writeFileSync(join(bin, "terminals.json"), JSON.stringify({ terminals: terminals.map((t) => ({ state: "live", ...t })) }));
  const doc = { version: 7, value: { spaces: [{ id: "s1", tabs: [{ id: "tb1", root }] }] } };
  writeFileSync(join(bin, "doc.json"), JSON.stringify(doc));
  return { home, docFile: join(bin, "doc.json") };
};

/** @param {{ home: string, args: string[] }} params */
const runRow = ({ home, args }) =>
  spawnSync("bash", [ROW, ...args], { encoding: "utf8", env: { ...process.env, HOME: home } });

/** @param {unknown} node @returns {Record<string, number>} */
const weights = (node) => {
  const n = /** @type {{ content?: { terminal: string }, size?: { weight: number }, children?: unknown[] }} */ (node);
  if (n.content) return { [n.content.terminal]: n.size?.weight ?? 1 };
  return Object.assign({}, ...(n.children ?? []).map(weights));
};

const KIDS = [
  { address: "t1", parent: null },
  { address: "t2", parent: "t1" },
  { address: "t3", parent: "t1" },
  { address: "t4", parent: "t1" },
];

/** @param {string} docFile */
const readRoot = (docFile) => JSON.parse(readFileSync(docFile, "utf8")).value.spaces[0].tabs[0].root;

/** @param {unknown} node @returns {unknown} The tree as types and terminals, with weights. */
const shape = (node) => {
  const n = /** @type {{ type: string, content?: { terminal: string }, size?: { weight: number }, children?: unknown[] }} */ (node);
  const w = n.size?.weight ?? 1;
  if (n.content) return `${n.content.terminal ?? `slot-${/** @type {any} */ (n.content).props?.member}`}:${w}`;
  return { [`${n.type}:${w}`]: (n.children ?? []).map(shape) };
};

/** @param {string} member */
const slot = (member) => ({ id: `omnia-slot:${member}`, type: "block", content: { mod: "gh44-desk", props: { part: "clean", member, slot: true } } });

test("omnia-row puts the lead on top and its children in one even row below it", () => {
  // Herdr's halving: each child takes half of the last pane; t9 is no child of t1.
  const root = { id: "tb1", type: "row", children: [
    block({ terminal: "t1", weight: 0.5 }), block({ terminal: "t2", weight: 0.25 }),
    block({ terminal: "t3", weight: 0.125 }), block({ terminal: "t9", weight: 0.125 }),
  ] };
  const { home, docFile } = setup({ root, terminals: [...KIDS.slice(0, 3), { address: "t9", parent: null }] });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(readRoot(docFile)), { "row:1": [
    { "column:0.5": ["t1:0.5", { "row:0.5": ["t2:1", "t3:1"] }] },
    "t9:0.125",
  ] });
});

test("omnia-row leaves a tab it already laid out as it is", () => {
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t1" }), block({ terminal: "t2" }), block({ terminal: "t3" })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  assert.equal(runRow({ home, args: ["t1"] }).status, 0);
  assert.equal(JSON.parse(readFileSync(docFile, "utf8")).version, 8);
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(docFile, "utf8")).version, 8, "no second write");
});

test("omnia-row keeps a dragged height and evens the row when a child opens", () => {
  const root = { id: "tb1", type: "row", children: [
    { id: "omnia-lead:t1", type: "column", children: [
      block({ terminal: "t1", weight: 0.7 }),
      { id: "omnia-kids:t1", type: "row", size: { weight: 0.3 }, children: [block({ terminal: "t2", weight: 1 }), block({ terminal: "t3", weight: 0.5 })] },
    ] },
    block({ terminal: "t4", weight: 0.5 }),
  ] };
  const { home, docFile } = setup({ root, terminals: KIDS });
  const r = runRow({ home, args: ["t1", "t4"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(readRoot(docFile)), { "row:1": [
    { "column:1": ["t1:0.7", { "row:0.3": ["t2:1", "t3:1", "t4:1"] }] },
  ] });
});

test("omnia-row gives the lead its place back when its last child ends", () => {
  const root = { id: "tb1", type: "row", children: [
    block({ terminal: "t9", weight: 0.4 }),
    { id: "omnia-lead:t1", type: "column", size: { weight: 0.6 }, children: [
      block({ terminal: "t1", weight: 0.5 }),
      { id: "omnia-kids:t1", type: "row", size: { weight: 0.5 }, children: [] },
    ] },
  ] };
  const { home, docFile } = setup({ root, terminals: [{ address: "t1", parent: null }, { address: "t9", parent: null }] });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(readRoot(docFile)), { "row:1": ["t9:0.4", "t1:0.6"] });
});

test("omnia-row keeps a pane in the lead group that is no live child", () => {
  const root = { id: "tb1", type: "row", children: [
    { id: "omnia-lead:t1", type: "column", children: [
      block({ terminal: "t1", weight: 0.5 }),
      { id: "omnia-kids:t1", type: "row", size: { weight: 0.5 }, children: [block({ terminal: "t2", weight: 1 }), block({ terminal: "t8", weight: 1 })] },
    ] },
  ] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 2) });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(Object.keys(weights(readRoot(docFile))).sort(), ["t1", "t2", "t8"]);
});

test("omnia-row --slots gives each child without a pane in the tab a slot in the row, after the others", () => {
  // t3 has no pane here (a sub-agent, or one in another tab); t2 does.
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t1", weight: 0.5 }), block({ terminal: "t2", weight: 0.5 })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  const r = runRow({ home, args: ["--slots", "t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(readRoot(docFile)), { "row:1": [{ "column:0.5": ["t1:0.5", { "row:0.5": ["t2:1", "slot-t3:1"] }] }] });
  const added = readRoot(docFile).children[0].children[1].children[1];
  assert.deepEqual(added, { ...slot("t3"), size: { weight: 1 } });
});

test("omnia-row keeps a live child's slot where it is, without --slots, and drops an ended child's", () => {
  const root = { id: "tb1", type: "row", children: [
    { id: "omnia-lead:t1", type: "column", children: [
      block({ terminal: "t1", weight: 0.5 }),
      { id: "omnia-kids:t1", type: "row", size: { weight: 0.5 }, children: [{ ...slot("t2"), size: { weight: 1 } }, block({ terminal: "t3", weight: 1 }), { ...slot("t4"), size: { weight: 1 } }] },
    ] },
  ] };
  // t4 ended: its slot goes; t2's slot stays first.
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(readRoot(docFile)), { "row:1": [{ "column:1": ["t1:0.5", { "row:0.5": ["slot-t2:1", "t3:1"] }] }] });
});

test("omnia-row --gap spaces the lead group, --links puts the links band between the lead and the row; a run without them keeps both", () => {
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t1" }), block({ terminal: "t2" }), block({ terminal: "t3" })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  assert.equal(runRow({ home, args: ["--gap", "8", "t1"] }).status, 0);
  assert.equal(readRoot(docFile).children[0].gap, 8);
  assert.equal(readRoot(docFile).children[0].children[1].gap, 8);
  // Round 8: the band is the gap between the lead and the row, so the group has none.
  assert.equal(runRow({ home, args: ["--gap", "8", "--links", "40", "t1"] }).status, 0);
  const band = { id: "omnia-links:t1", type: "block", size: { px: 40 }, content: { mod: "gh44-desk", props: { part: "links", lead: "t1" } } };
  const check = () => {
    const group = readRoot(docFile).children[0];
    assert.equal(group.gap, 0);
    assert.deepEqual(group.children[1], band);
    assert.equal(group.children[2].gap, 8);
    assert.deepEqual(shape({ ...group, children: [group.children[0], group.children[2]] }), { "column:1": ["t1:0.5", { "row:0.5": ["t2:1", "t3:1"] }] });
  };
  check();
  // The omnia-child watcher runs without them: the gaps and the band stay, one band.
  assert.equal(runRow({ home, args: ["t1"] }).status, 0);
  check();
  assert.equal(JSON.stringify(readRoot(docFile)).split("omnia-links:t1").length, 2);
  assert.notEqual(runRow({ home, args: ["--gap", "wide", "t1"] }).status, 0);
  assert.notEqual(runRow({ home, args: ["--links", "wide", "t1"] }).status, 0);
});

test("omnia-row --row-height fixes the row's height and gives the lead the rest; a run without it, or a dragged height, keeps the row's", () => {
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t1" }), block({ terminal: "t2" }), block({ terminal: "t3" })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  assert.equal(runRow({ home, args: ["--links", "40", "--row-height", "230", "t1"] }).status, 0);
  const group = () => readRoot(docFile).children[0];
  assert.deepEqual(group().children[0].size, { weight: 1 });
  // No min on the lead: a second window showing the tab drops a layout with one.
  assert.equal(group().children[0].min, undefined);
  assert.deepEqual(group().children[2].size, { px: 230 });
  // The omnia-child watcher runs without it: the row keeps its height.
  assert.equal(runRow({ home, args: ["t1"] }).status, 0);
  assert.deepEqual(group().children[2].size, { px: 230 });
  // The person dragged the row to 300px: Desk's next run keeps it.
  const dragged = readRoot(docFile);
  dragged.children[0].children[2].size = { px: 300 };
  const { home: home2, docFile: docFile2 } = setup({ root: dragged, terminals: KIDS.slice(0, 4) });
  assert.equal(runRow({ home: home2, args: ["--links", "40", "--row-height", "230", "t1"] }).status, 0);
  assert.deepEqual(readRoot(docFile2).children[0].children[2].size, { px: 300 });
  assert.notEqual(runRow({ home, args: ["--row-height", "tall", "t1"] }).status, 0);
});

test("omnia-row drops the links band with the lead group when no sub agent is left", () => {
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t1" }), block({ terminal: "t2" })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 2) });
  assert.equal(runRow({ home, args: ["--gap", "8", "--links", "40", "t1"] }).status, 0);
  assert.match(JSON.stringify(readRoot(docFile)), /omnia-links:t1/);
  // t2 ended: Herdr closed its pane, the row is empty.
  const left = readRoot(docFile);
  left.children[0].children[2].children = [];
  const { home: home2, docFile: docFile2 } = setup({ root: left, terminals: KIDS.slice(0, 1) });
  assert.equal(runRow({ home: home2, args: ["t1"] }).status, 0);
  assert.doesNotMatch(JSON.stringify(readRoot(docFile2)), /omnia-links:t1/);
});

test("omnia-row counts a clean pane Desk put in a sub agent's place as its pane: no slot, kept in the row", () => {
  const inPlace = { id: "p-clean", type: "block", content: { mod: "gh44-desk", props: { part: "clean", member: "t2", slot: true, isInPlace: true } } };
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t1" }), inPlace, block({ terminal: "t3" })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  const r = runRow({ home, args: ["--slots", "t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(shape(readRoot(docFile)), { "row:1": [{ "column:1": ["t1:0.5", { "row:0.5": ["slot-t2:1", "t3:1"] }] }] });
  assert.equal(readRoot(docFile).children[0].children[1].children[0].id, "p-clean");
});
