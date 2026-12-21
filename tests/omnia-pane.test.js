import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PANE = fileURLToPath(new URL("../gh44-omnia/bin/omnia-pane", import.meta.url));

// A fake hc in $HOME/.local/bin (omnia-lib.sh puts it first on PATH): `connect` serves doc.get and
// doc.set of herdr-app from doc.json with versions like hc core; each doc.set is written to
// calls.log, so a test can check what was written.
const FAKE_HC = `#!/usr/bin/env bash
dir=$(dirname "$0")
case $1 in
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

test("omnia-pane outline: the waiting panes and slots get the border, the others the resting frame in its place", () => {
  const other = { width: 1, color: "#123456" };
  const h = setup({ tabs: [{ id: "tb1", root: { id: "r", type: "row", children: [
    term("t1", { border: { width: 1, color: "#d4b25e" } }), term("t2"), slot("t3"), term("t4", { border: { width: 1, color: "#916913" } }), term("t5", { border: other }),
    // A slot that kept its terminal's adopted block id (Desk's Clean, round 8) is t6's too.
    { ...slot("t6"), id: "adopt:p:t6" },
  ] } }] });
  const r = h.run(["outline", "--clear", "#916913", "#d4b25e", "t2", "t3", "t6"]);
  assert.equal(r.status, 0, r.stderr);
  const kids = h.tabs()[0].root.children;
  // Round 8: an outline coming or going never resizes a pane, so every other pane keeps a frame:
  // the resting one in the theme's hover color, rounded as Desk's islands.
  const rest = { width: 1, color: "hover" };
  assert.deepEqual(kids.map((k) => k.border ?? null), [rest, { width: 1, color: "#d4b25e" }, { width: 1, color: "#d4b25e" }, rest, other, { width: 1, color: "#d4b25e" }]);
  assert.deepEqual(kids.map((k) => k.radius ?? null), [8, 8, 8, 8, null, 8]);
  // The same ask again writes nothing.
  h.run(["outline", "--clear", "#916913", "#d4b25e", "t2", "t3", "t6"]);
  assert.deepEqual(h.calls(), ["doc.set"]);
});

