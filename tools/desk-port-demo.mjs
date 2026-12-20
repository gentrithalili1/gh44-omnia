// Copies the prototype's synthetic world (comps/shared/data.js, comps/b/desk-data.js) into
// gh44-omnia/mods/gh44-desk/model/demoData.js, the data of Desk's demo mode (slice 1.2).
//   node tools/desk-port-demo.mjs
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
const root = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const out = `${root}/gh44-omnia/mods/gh44-desk/model/demoData.js`;
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(readFileSync(`${root}/docs/redesign/comps/shared/data.js`, "utf8"), ctx);
vm.runInContext(readFileSync(`${root}/docs/redesign/comps/b/desk-data.js`, "utf8"), ctx);
const shared = ctx.window.OMNIA_DATA;
const b = { ...ctx.window.B_DATA };
delete b.genericDiff;
const body = `// Pure, so tests/ can load it.
// The prototype's synthetic world, copied from docs/redesign/comps/shared/data.js (DEMO_SHARED) and
// comps/b/desk-data.js (DEMO_B) by a script, so Desk's demo mode shows the comp's scene. model/demo.js
// turns it into Herdr's shapes. Nothing here is real usage data. Do not edit by hand: re-run
// tools/desk-port-demo.mjs when the comp changes.
/* eslint-disable */

export const DEMO_SHARED = ${JSON.stringify(shared, null, 2)};

export const DEMO_B = ${JSON.stringify(b, null, 2)};

// Synthetic diffs for files the shared data has no diff for (comps/b/desk-data.js genericDiff).
/** @param {{ path: string, add: number, del: number }} params @returns {string[][]} */
export const getGenericDiff = ({ path, add, del }) => {
  const lines = [["hunk", "@@ -" + (del ? "12," + del : "0,0") + " +" + (del ? "12," : "1,") + add + " @@"]];
  const file = path.split("/").pop() ?? path;
  if (/\\.md$/.test(path)) {
    lines.push(["add", "## " + file.replace(/\\.md$/, "")], ["add", ""],
      ["add", "Synthetic diff for the comp: the real Changes reads git in the agent's worktree."]);
  } else if (/\\.json$/.test(path)) {
    lines.push(["ctx", "  \\"roles\\": {"], ["add", "  \\"states\\": {"], ["add", "    \\"working\\": \\"sky\\","],
      ["add", "    \\"needs-you\\": \\"ochre\\","], ["add", "    \\"blocked\\": \\"red\\","], ["add", "  },"]);
  } else {
    if (del) lines.push(["del", "const STATE_WORKING = \\"ochre\\";"]);
    lines.push(["add", "// " + file + ": synthetic diff for the comp"],
      ["add", "export function read(states) {"], ["add", "  return states.map((s) => s.trim());"], ["add", "}"]);
  }
  return lines;
};
`;
writeFileSync(out, body);
