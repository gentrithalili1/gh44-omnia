import { test } from "node:test";
import assert from "node:assert/strict";
import { getTermEntries, getSayLines } from "../gh44-omnia/mods/gh44-desk/model/term.js";

test("prompts and child reports print as prompt bands, reports muted", () => {
  assert.deepEqual(getTermEntries([{ k: "user", text: "Build it" }, { k: "report", text: "[omnia] child a (t2) done: ok" }]), [
    { kind: "user", text: "Build it", isReport: false },
    { kind: "user", text: "[omnia] child a (t2) done: ok", isReport: true },
  ]);
});

test("a reply drops bold and italic marks, keeps code in backticks and indents its later lines", () => {
  assert.deepEqual(getSayLines("**Done.** The `diff` is *small*.\n- one\n- two"), ["Done. The `diff` is small.", "  - one", "  - two"]);
});

test("a tool prints its call and its output under ⎿", () => {
  assert.deepEqual(getTermEntries([{ k: "tool", name: "Read", arg: "a.js", out: ["12 lines", "more"] }]), [
    { kind: "tool", name: "Read", arg: "a.js", out: ["  ⎿  12 lines", "     more"] },
  ]);
});

test("a permission ask names the command's program in option 2", () => {
  const [ask] = getTermEntries([{ k: "ask", tool: "Bash", cmd: "python3 run.py --x" }]);
  assert.deepEqual(ask, {
    kind: "ask", tool: "Bash", command: "python3 run.py --x",
    options: ["❯ 1. Yes", "  2. Yes, and don't ask again for python3 commands", "  3. No, and tell Claude what to do differently (esc)"],
  });
});

test("thinking and the status line print; kinds the terminal does not show drop out", () => {
  assert.deepEqual(getTermEntries([{ k: "think", text: "Hm" }, { k: "status", text: "Reading… (3s)" }, { k: "card" }]), [
    { kind: "think", text: "Hm" },
    { kind: "status", text: "Reading… (3s)" },
  ]);
});
