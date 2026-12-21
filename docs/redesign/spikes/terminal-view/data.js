// Values read from the installed gh44-desk layout, settings.json and themes (Dec 21), the
// suggestions, and sample terminal content. Markup in a line: [[code|text]], code = an ANSI name
// (r g y b m c w, d for bright black), plus ! for bold. A line may start with "+|" or "-|" (diff).

export const THEMES = {
  dark: {
    background: "#101114", foreground: "#DFE1E5", selection: "#2B2D33", cursor: "#C59172",
    r: "#FD5D62", g: "#9EBF7A", y: "#D4B25E", b: "#75ADDB", m: "#C1A0F4", c: "#5CB8A2", w: "#DFE1E5", d: "#868A92",
    chrome: "#17181C", add: "#4C7B1D4D", del: "#D30A154D",
  },
  light: {
    background: "#FAF7F3", foreground: "#2B2D30", selection: "#D9CDC0", cursor: "#B64309",
    r: "#D30A15", g: "#4C7B1D", y: "#916913", b: "#0A6BA3", m: "#744DB8", c: "#157E77", w: "#2B2D30", d: "#6E6A66",
    chrome: "#F2ECE5", add: "#4C7B1D26", del: "#D30A1526",
  },
};

export const CURRENT = {
  font: "Lilex", size: 12, weight: 400, bold: 700, line: 1, cell: 1, padX: 6, padY: 18,
  surface: "theme", contrast: 1, ligatures: false, opacity: 1,
  gap: 8, radius: 8, focusLone: true, veil: 0.15, header: "top", headerH: 40, scrollbar: true,
  // The header (keys starting with hd or bt).
  hdStyle: "current", hdPath: "off", hdTree: false, hdBranch: true, hdSame: true, hdStatus: true, hdLead: true, hdTeam: true, hdCtx: true,
  btMenu: true, btZoom: true, btClose: true,
};

const CLEAN = { hdPath: "full", hdTree: true, hdTeam: false, hdCtx: false };
export const HEADER_PICKS = [
  { id: "current", name: "Current", note: "Name, branch and context size. No path or worktree.", set: {} },
  { id: "line", name: "1. One line", tag: "Recommended", note: "Name, then the path with the worktree lit, then the branch.", set: { ...CLEAN, hdStyle: "line" } },
  { id: "two", name: "2. Two lines", note: "Name on top, location under it. Fits long paths, costs 16px.", set: { ...CLEAN, hdStyle: "two" } },
  { id: "place", name: "3. Location only", note: "The tab above already has the name. In a team each pane keeps its own.", set: { ...CLEAN, hdStyle: "place" } },
  { id: "right", name: "4. Location at the right", note: "Name at the left, worktree and branch beside the buttons.", set: { ...CLEAN, hdStyle: "right", hdPath: "short" } },
];

// Where the pane works. `parent` is the path before its last folder, `short` the same in brief.
export const PLACES = {
  same: { name: "Same branch name", parent: "~/.herdr/worktrees/gh44-omnia/", short: "gh44-omnia/", folder: "omnia-v2", branch: "omnia-v2", isWorktree: true },
  other: { name: "Other branch name", parent: "~/.herdr/worktrees/frontend/", short: "frontend/", folder: "THU-5439", branch: "feature/THU-5439-job-ad-preview-on-mobile", isWorktree: true },
  main: { name: "Main checkout", parent: "~/Code/Gentrit/", short: "", folder: "gh44-omnia", branch: "main", isWorktree: false },
};

export const SUGGESTIONS = [
  { id: "current", name: "Current", note: "What Desk shows today", set: {} },
  { id: "aligned", name: "A. Aligned", tag: "Recommended", note: "Text lines up with the header icon. A little more air between rows.",
    set: { padX: 16, padY: 12, line: 1.15, focusLone: false } },
  { id: "reading", name: "B. Reading", note: "Larger text for long agent replies. Fewest rows on screen.",
    set: { size: 13, padX: 24, padY: 16, line: 1.3, bold: 600, contrast: 3, focusLone: false } },
  { id: "dense", name: "C. Dense team", note: "Most rows per pane, for a lead with sub agents. Headers show on hover.",
    set: { size: 11, weight: 500, padX: 12, padY: 8, gap: 4, veil: 0.35, header: "hover", focusLone: false } },
  { id: "surface", name: "D. One surface", note: "The terminal shares the sidebar's grey. Hairlines replace cards.",
    set: { surface: "chrome", gap: 1, radius: 0, padX: 16, padY: 12, line: 1.15, focusLone: false, veil: 0.3, headerH: 32 } },
  { id: "glass", name: "E. Glass", tag: "Experiment", note: "The blurred desktop shows through. Text contrast depends on the wallpaper.",
    set: { opacity: 0.78, padX: 16, padY: 12, line: 1.15, weight: 500, contrast: 4.5, focusLone: false } },
];

const LOG_FILES = ["app.js", "style.css", "sidebar.js", "desk/model/rules.js", "data.js", "desk/model/states.js", "desk/model/world.js", "desk/model/sidebar.js", "desk/model/tokens.js", "desk/model/views.js", "desk/lib/agents/names.js", "desk/lib/spaces/stores.js", "desk/icons.js", "desk/plex.ttf"];
const logLine = (file, i) => `127.0.0.1 - - [21/Dec/2026 22:52:${String(10 + i).padStart(2, "0")}] "GET /${file} HTTP/1.1" ${i % 9 === 4 ? "404" : "304"} -`;

export const SCENES = {
  agent: {
    name: "Claude Code", title: "Terminal view options", isAgent: true,
    info: { team: "2 sub agents", ctx: "84k" },
    lines: [
      "[[d|>]] the text in a pane starts too close to the edge, can you check why", "",
      "[[w|⏺]] I'll read the layout and compare it with the pane header.", "",
      "[[g|⏺]] [[w!|Read]](gh44-omnia/layouts/gh44-desk.json)", "  [[d|⎿  Read 214 lines]]", "",
      "[[g|⏺]] [[w!|Bash]](jq '.terminal_padding' gh44-omnia/layouts/gh44-desk.json)", "  [[d|⎿  [6, 18]]]", "",
      "[[w|⏺]] The first number is the side padding. The header starts its icon",
      "  at 16px and the terminal starts its text at 6px, so the two left",
      "  edges miss each other by 10px.", "",
      "  [[w!|What changes]]", "  - Side padding goes from 6 to 16, which matches the header.",
      "  - Top padding goes from 18 to 12, closer to the header.", "",
      "[[g|⏺]] [[w!|Update]](gh44-omnia/layouts/gh44-desk.json)", "  [[d|⎿  Updated with 1 addition and 1 removal]]",
      "     [[d|13]]    \"background\": \"chrome\",", "-|     [[d|14]]  - \"terminal_padding\": [6, 18],", "+|     [[d|14]]  + \"terminal_padding\": [16, 12],", "     [[d|15]]    \"divider\": {", "",
      "[[r|⏺]] [[w!|Bash]](node --test tests/desk-layout.test.js)", "  [[d|⎿]]  [[r|Error: expected [6, 18], got [16, 12]]]", "     [[d|at tests/desk-layout.test.js:41:10]]", "",
      "[[w|⏺]] One test pins the old value. I'll update it and run the suite again.", "",
      "[[y|✻ Working… (12s · ↓ 1.4k tokens · esc to interrupt)]]", "",
      "[[d|────────────────────────────────────────────────────────────]]", "> ▮", "[[d|────────────────────────────────────────────────────────────]]", "  [[m|⏵⏵ accept edits on]] [[d|(shift+tab to cycle)]]",
    ],
  },
  log: {
    name: "Server log", title: "sidebar-design-web", isAgent: false, isShellTab: true,
    info: { port: ":4417" },
    lines: [...Array.from({ length: 48 }, (_, i) => logLine(LOG_FILES[i % LOG_FILES.length], i)), "▮"],
  },
  tests: {
    name: "Tests and diff", title: "zsh", isAgent: false,
    info: {},
    lines: [
      "[[c!|omnia-v2]] [[m|omnia-v2*]] [[g|❯]] node --test tests/", "[[g|✔]] the tree keeps a worktree under its repo [[d|(1.8ms)]]", "[[g|✔]] a lead shows its team's most urgent state [[d|(0.6ms)]]",
      "[[g|✔]] a closed space drops its agents [[d|(0.9ms)]]", "[[r|✖]] the rail keeps the sidebar's order [[d|(2.1ms)]]", "  [[r|AssertionError: values are not strictly equal]]", "  [[g|+ 'newWork']]", "  [[r|- 'search']]", "[[b|ℹ]] tests 4", "[[b|ℹ]] pass 3", "[[b|ℹ]] fail 1", "",
      "[[c!|omnia-v2]] [[m|omnia-v2*]] [[r|❯]] git diff --stat", " gh44-omnia/layouts/gh44-desk.json     | 12 [[g|++++++++]][[r|----]]", " gh44-omnia/mods/gh44-desk/parts/rail.js | 48 [[g|++++++++++++++++++++]][[r|------]]", " 2 files changed, 41 insertions(+), 19 deletions(-)", "",
      "[[c!|omnia-v2]] [[m|omnia-v2*]] [[g|❯]] git diff gh44-omnia/mods/gh44-desk/parts/rail.js", "[[w!|diff --git a/parts/rail.js b/parts/rail.js]]", "[[c|@@ -12,7 +12,7 @@]] export const render = ({ view, ui }) => {",
      "   const rows = getRailRows({ world, lens });", "[[r|-  if (rows.length != 0 && a >= b) return search(ui);]]", "[[g|+  if (rows.length !== 0 && a >= b) return newWork(ui);]]", "   return rows.map((row) => railRow({ row, ui }));", " };", "",
      "[[c!|omnia-v2]] [[m|omnia-v2*]] [[g|❯]] ▮",
    ],
  },
};

export const KIDS = [
  { title: "1 · layout", info: { ctx: "31k" }, lines: ["[[g|⏺]] [[w!|Read]](layouts/gh44-desk.json)", "  [[d|⎿  Read 214 lines]]", "", "[[w|⏺]] The padding sits on the root, so every", "  pane takes it.", "", "[[y|✻ Working… (8s)]]"] },
  { title: "2 · tests", info: { ctx: "18k" }, lines: ["[[g|⏺]] [[w!|Bash]](node --test tests/)", "  [[d|⎿  ℹ pass 212]]", "     [[d|ℹ fail 0]]", "", "[[w|⏺]] All 212 tests pass.", "", "> ▮"] },
];

// effort: setting (a value in a file), desk (code in the gh44-desk mod), no (Herdr does not allow it).
export const RESEARCH = [
  ["Settings only", "A value in the layout, theme file or settings.json. Applies live.", [
    ["Side and top padding", "terminal_padding", "Now 6 at the sides and 18 above. The header starts at 16."],
    ["Row height and column width", "terminal_line_height, terminal_cell_width", "Both from 0.8 to 2. Now 1 and 1."],
    ["Font, size and weights", "font, font_size, font_weight, font_weight_bold", "Any installed font. Bold weight is unset, so it is 700."],
    ["Ligatures", "font_ligatures", "Off now. Needs a font that has them; Lilex does."],
    ["Colors", "themes/<name>.json", "Background, text, cursor color, selection and 16 ANSI colors, for dark and light."],
    ["Minimum contrast", "minimum_contrast", "1 to 21. Text under the ratio turns near-white or near-black."],
    ["Pane frame", "pane: gap, radius, border, focus, shadow, veil", "Veil fades the panes without the keyboard. Now 0.15."],
    ["Pane header", "header: height, position, reveal", "Top or bottom, always or on hover. Hover draws over the terminal."],
    ["See-through terminal", "terminal_opacity, window_blur", "Shows the pane fill or the blurred desktop behind the text."],
    ["Scrollbar and scroll speed", "pane_scrollbars, terminal_scroll_speed", "The scrollbar never shows in full-screen programs."],
    ["Density switch in Settings", "options on the layout", "Compact, Comfortable and Reading as one choice in Settings > Look. No mod code."],
  ]],
  ["Needs Desk code", "Herdr has the command or the data. The gh44-desk mod has to draw it.", [
    ["Path, worktree and branch in the header", "panes().cwd, panes().branch, git worktree list", "Desk already reads all three. The header has to draw them."],
    ["Filtered view of a session", "a mod block in place of the terminal", "Desk draws the lines you choose from the same session. Shell output arrives as plain text, so its colors are lost. Desk's Clean view did part of this until you removed it."],
    ["Jump to latest", "panes().scroll, terminal.scroll", "A header button that shows only while you read history."],
    ["Find button", "terminal.search", "Opens Herdr's own find bar, screen and scrollback."],
    ["Actions on selected text", "terminals().selection, terminalRows", "Copy, or send the selection to an agent."],
    ["Right-click menu", "terminal_menu", "Desk already owns this menu, so new items fit there."],
    ["Link clicks", "link_handlers", "Desk already handles Cmd-click, so file paths and tickets can open in place."],
    ["Header that matches the program", "program_background", "The header takes the color of a full-screen program such as vim."],
    ["Pop-out terminal", "openOverlay with a terminal block", "A floating terminal inside the Herdr window."],
  ]],
  ["Not possible today", "Herdr's docs rule these out, or say they are still to come.", [
    ["Hiding lines in a live terminal", "the program owns its screen", "Herdr shows every line the program prints. Only a filtered view can leave lines out."],
    ["A font or theme per pane", "root look only", "Herdr's docs say a block's own look is coming."],
    ["Drawing between terminal rows", "mods draw outside the terminal", "So no command blocks, inline buttons or row stripes as in Warp."],
    ["Restyling what Claude Code prints", "outside Herdr", "Needs a Claude Code mod. You turned that off on Dec 20 to keep Terminal mode stock."],
    ["A second desktop window", "overlays stay in the window", "Pop-outs float inside Herdr."],
  ]],
];
