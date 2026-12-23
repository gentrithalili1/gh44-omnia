Method: dual-agent (A: design review · B: browser + detector), both read-only. 1440/1280, dark/light, Sections/Merged. Nothing edited.

**Verdict:** 29/40 (Good). Feels made for Omnia, not a generic dashboard. The size system holds: every row is 28, every head is 40. The 3 must-fix items are in clean mode and the diff review. Dark theme is almost clean; light theme fails contrast on small text.

**Round 3 items**
1. Errors as icon only: done.
2. Attention box gone: done.
3. Sections / Merged switch: done, and the choice survives a reload.
4. Review comments: they work, but half-finished (rows 2, 3, 9, 10).
5. Lead mark and guide lines: done.
6. Icons from A: mostly done. The rail still uses 2-letter tiles, not the dot tile.
7. Folded space shows its most urgent state: done, except the Spaces section rows (row 7).
8. Indentation from A: done.

**Findings**

| # | Sev | Where | What | Fix |
|---|---|---|---|---|
| 1 | must | Clean mode lists, `shared/clean.css:30` | `li { display:grid; 2ch 1fr }` makes every text, `<strong>` and `<code>` piece its own grid cell. Lists render one word per line in clean mode, the main reading mode. The CSS is shared, so A probably has the same bug. | `li { display:block; padding-left:2ch; position:relative }`, `li::before { position:absolute; left:0 }` |
| 2 | must | Diff island head and review bar, `b/desk.js:735,739,1868` | Two "Discard" buttons: one throws away the file's changes, the other your comments. The file Discard's Undo does nothing (`function(){}`). | Bar button: "Discard comments". Head: an icon or "Discard file…" with a real Undo. |
| 3 | must | Diff, `desk.js:718-724` | No line numbers, yet comments and the sent message say "line 3". You can't check what you commented on. | Old/new number gutter, mono, fg-subtle, 4ch each. Put the `+` over the gutter. |
| 4 | should | Light theme, small text | Contrast below 4.5:1. fg-subtle on dialog surface: 4.18 (dialog subtitles, settings descriptions, "line n"). Ochre wait time: 4.23. Permission/Question chip: 3.53. Lead tag: 3.91. Space chip on selected row: 3.19. Counts on selected row: 3.43. Dark only misses on kbd and selected-row counts (3.97 to 4.43). | Darker ochre for text in light theme. fg-muted instead of fg-subtle on `surface` and `surface-active`. fg for the Lead tag text. |
| 5 | should | Default view, `desk.js:67` (`lens:"week"`) | The first screen is "This week": 4-hue space chips on every lead, next to colored section dots. That is the noisiest sidebar state, and `r3-sectioned-view.png` shows By space. | Default to By space. Neutral chips (fg-muted, no tint) or the 14px space tile. |
| 6 | should | Small controls and heads | Off the 28/24 scale: 20px (filter button, comment delete, layout switch buttons, tab ×, row ⋯), 22 (Terminal/Clean switch), 18 (switches). Dialog head is 48, not 40. | All small controls 24, dialog head 40. Add to the 4.17 table. |
| 7 | should | Spaces section rows, `desk.js:410` | The count sits at the far right after the glyph ("✕ ↓3 3"). Group heads put it next to the name (decision 7). | Count after the name; the right side keeps glyph and ↓n. |
| 8 | should | Selection bar, `desk.css:256` | Overflows the sidebar (283 vs 271px). The × is clipped. | Drop the icons on Move/Pin/Close, or drop the × (Esc clears). |
| 9 | should | Review comments, `desk.css:500-509` | Each comment is a full-width bordered card. The composer is a bordered box inside a bordered card. "You" on every comment is redundant. The heaviest element on the desk. | Left rule or tint, no border; borderless textarea; keep only "line n". |
| 10 | should | Changes list, `desk.js:938-958` | No sign of which files hold pending comments. Comments for another author are invisible until you open their file. | Comment count on the file row; "n pending" on the author's group head. |
| 11 | should | Settings nav | Clicking a section moves focus to `<body>`, because `openSettings()` rewrites innerHTML. Keyboard users lose their place in the modal. | Re-render only the pane, or restore focus to the active nav item. |
| 12 | should | Undo toast | For 5.2s it covers the needs-you tile's Allow once / Deny (after rename or tab close). | Anchor the toast bottom-left over the status bar, clear of the tiles. |
| 13 | should | Tab row icons | Badges overlap their icons. Changes "6" reads as "+6"; the ochre "1" sits on Overview. The Factory placeholder makes a 7th icon. | 6px dot or count after the icon. Hide Factory until it ships. |
| 14 | nit | Leftover noise | New work subtitle and hint row; "Select a file to open its diff on the desk."; "Synthetic data" in the status bar; quick view repeats the team name 3 times; the review reply shows raw `**…**`. | Remove the copy; render markdown in the reply. |
| 15 | nit | `morph()`, `desk.js:255` | Fast tile click then layout change: unhandled "Transition was skipped" rejection. Otherwise 0 console errors and 0 failed requests in every run. | Skip the running transition before a new one, plus `.finished.catch(()=>{})`. |

Left out (low impact):
- The sidebar tree is about 25 Tab stops; a `role="tree"` should be one, with arrow keys inside.
- Chevrons draw about 25% thinner than toolbar icons (one 1.5 stroke, scaled down).
- Hovering a group head swaps its urgent glyph for ⋯, so the state hides while you point at it.
- Grid at 1280 with the right island open stacks 5 islands of about 140px.
- The detector's 2 hover-shift findings are false positives; its 6 tiny-text findings are the 11px metadata.

**4.18 decisions** (the table has 8 rows, not 7)
1. Errors icon only, needs-you keeps its reason line: agree. The reason is actionable; the error text can wait until you open the agent.
2. Box and rail count gone, ⌘⇧A kept: agree.
3. Views, Quick view and Save as view only in Sections: agree. Merged stays plain.
4. Comments per author, bar only once one exists, Undo on Discard: agree, with row 2's rename.
5. Lead tag, guide lines only with the lead on stage: agree. Grid and diff states would be noise.
6. Icons from A: agree. Either use the dot tile on the rail too, or write down letters as the rail variant.
7. Urgent state on every group, count next to the name: agree. Apply it to the Spaces rows (row 7).
8. 18px indent: agree. The twisty lines up under the tile (x 72 vs 73).

Screenshots:
- `/private/tmp/claude-501/s/051243708449/scratchpad/a/shots/detail-dark-clean.png` (row 1)
- `/private/tmp/claude-501/s/051243708449/scratchpad/a/shots/detail-dark-diff-comments.png` (rows 2, 3, 9)
- `/private/tmp/claude-501/s/051243708449/scratchpad/b/shots/` has the other 205

I didn't save the impeccable snapshot because you asked for read-only, and I skipped its closing questions because you asked for the table.

Next: fix rows 1 to 3 (about 30 min), then the light-theme contrast tokens in row 4.
