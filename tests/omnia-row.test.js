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

test("omnia-row gives the children in the row below the lead equal weights", () => {
  // Herdr's halving: the first child takes half the row, each next one half of the last.
  const root = {
    id: "tb1", type: "column", children: [
      block({ terminal: "t1" }),
      { id: "row", type: "row", size: { weight: 0.4 }, children: [
        block({ terminal: "t2" }), block({ terminal: "t3", weight: 0.5 }), block({ terminal: "t4", weight: 0.5 }),
      ] },
    ],
  };
  const { home, docFile } = setup({ root, terminals: KIDS });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  const doc = JSON.parse(readFileSync(docFile, "utf8"));
  assert.equal(doc.version, 8);
  const w = weights(doc.value.spaces[0].tabs[0].root);
  assert.equal(w.t2, w.t3);
  assert.equal(w.t3, w.t4);
  assert.equal(doc.value.spaces[0].tabs[0].root.children[1].size.weight, 0.4, "the row keeps its height");
});

test("omnia-row keeps the lead's share when it shares the row with its children", () => {
  const root = { id: "tb1", type: "row", children: [
    block({ terminal: "t1", weight: 0.5 }), block({ terminal: "t2", weight: 0.25 }),
    block({ terminal: "t3", weight: 0.125 }), block({ terminal: "t9", weight: 0.125 }),
  ] };
  const { home, docFile } = setup({ root, terminals: [...KIDS.slice(0, 3), { address: "t9", parent: null }] });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  const w = weights(JSON.parse(readFileSync(docFile, "utf8")).value.spaces[0].tabs[0].root);
  assert.deepEqual(w, { t1: 0.5, t2: 0.1875, t3: 0.1875, t9: 0.125 });
});

test("omnia-row leaves an even row as it is", () => {
  const root = { id: "tb1", type: "row", children: [block({ terminal: "t2" }), block({ terminal: "t3" })] };
  const { home, docFile } = setup({ root, terminals: KIDS.slice(0, 3) });
  const r = runRow({ home, args: ["t1"] });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(readFileSync(docFile, "utf8")).version, 7);
});
