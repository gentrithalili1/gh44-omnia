// B-only synthetic data, on top of shared/data.js. Shaped like what Omnia stores today:
// custom views with nested sections (shared("agents.views") → hc doc omnia.views) and
// membership as omnia.section.<view> labels. A section may also hold rules ({ field, op, value },
// 04-sidebar-ideas V1): teams that match join it on their own, computed and never labelled.
// Nothing here is real usage data.

window.B_DATA = {
  views: [
    {
      id: "week",
      name: "This week",
      sections: [
        { id: "s-omnia", name: "Omnia v2", color: "seafoam", parentId: null },
        { id: "s-review", name: "Reviews", color: "sky", parentId: "s-omnia" },
        { id: "s-theme", name: "Theme", color: "rose", parentId: null, rules: [{ field: "space", op: "is", value: "theme" }] },
        { id: "s-chores", name: "Chores", color: "ochre", parentId: null },
      ],
    },
  ],

  // omnia.section.<view> label per root agent (a lead carries its children)
  membership: {
    week: { t41: "s-omnia", t46: "s-omnia", t62: "s-review", t61: "s-chores", t71: "s-chores" },
  },

  // Worktrees per space, as in direction A: the Spaces section lists them under a space that has more than one
  worktrees: {
    omnia: [{ b: "omnia-v2", cur: true }, { b: "main" }],
    theme: [{ b: "state-tokens", cur: true, behind: 3 }],
    brain: [{ b: "main", cur: true }],
    mods: [{ b: "pane-header-fix", cur: true }],
  },

  // Plain terminals: what their screen shows
  shells: {
    t80: [
      "$ python3 -m http.server 4444 --directory docs/redesign/comps",
      "Serving HTTP on :: port 4444 (http://[::]:4444/) ...",
      "::1 - - [18/Dec/2026 17:02:11] \"GET / HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:02:11] \"GET /gh44.css HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:02:11] \"GET /shared/base.css HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:02:12] \"GET /direction-a.html HTTP/1.1\" 200 -",
      "::1 - - [18/Dec/2026 17:04:40] \"GET /direction-b.html HTTP/1.1\" 200 -",
    ],
    t81: [
      "$ node scripts/build.mjs --watch",
      "watching palette/tokens.json",
      "built 14 integrations in 182ms",
      "change palette/tokens.json",
      "built 14 integrations in 176ms",
    ],
  },

  // Synthetic diffs for files the shared data has no diff for
  genericDiff: function (path, add, del) {
    const lines = [["hunk", "@@ -" + (del ? "12," + del : "0,0") + " +" + (del ? "12," : "1,") + add + " @@"]];
    if (/\.md$/.test(path)) {
      lines.push(["add", "## " + path.split("/").pop().replace(/\.md$/, "")], ["add", ""],
        ["add", "Synthetic diff for the comp: the real Changes reads git in the agent's worktree."]);
    } else if (/\.json$/.test(path)) {
      lines.push(["ctx", "  \"roles\": {"], ["add", "  \"states\": {"], ["add", "    \"working\": \"sky\","],
        ["add", "    \"needs-you\": \"ochre\","], ["add", "    \"blocked\": \"red\","], ["add", "  },"]);
    } else {
      if (del) lines.push(["del", "const STATE_WORKING = \"ochre\";"]);
      lines.push(["add", "// " + path.split("/").pop() + ": synthetic diff for the comp"],
        ["add", "export function read(states) {"], ["add", "  return states.map((s) => s.trim());"], ["add", "}"]);
    }
    return lines;
  },
};
