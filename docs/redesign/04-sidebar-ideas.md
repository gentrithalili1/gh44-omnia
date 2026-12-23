# 04. Sidebar: gaps and ideas

Round 2 research for the B foundation (`feedback/round-2.md`). Input: the B comp at `localhost:4444/direction-b.html`, A's sidebar, today's mods (`gh44-agents`, `gh44-spaces`, `gh44-running`, `RECIPE.md`), `ref-sidebar-sections.png`, daintree.org and orca.dev. No comp changes here; the direction-b child picks what to build.

Ranks go by value for daily work with 5+ spaces and 20+ agents. Cost: **S** under 1 hour in the comp, **M** half a day, **L** more. ★ marks the 5 recommended items.

## 0. Align B with the reference first

These come from round 2 directly and are not ranked:

- Three foldable sections: **Spaces**, **Agents · <view>** (with the ☰ view menu on the header), **Terminals · By space**. B today has one "Spaces ⌄" lens with terminals inside each space.
- Agent rows are one line: glyph, name, then on the right the elapsed time (ochre or red, only on attention rows) and a space chip in mixed views. B's second line (reason badge plus message) moves to the tooltip and the pane head.
- Space headers show the worst-state glyph and a count, not the words "1 need you".
- **Unsorted** and a folded **Recently closed** sit inside Agents, not in the sidebar footer.

## 1. Gaps and fixes

| # | Gap in daily use | Fix | Value | Cost |
|---|---|---|---|---|
| ★1 | Needs-you rows are spread across spaces; in By space or a custom view you scan the whole tree to find them | An **attention line** pinned under the search box in every view: "3 need you · oldest 11m". Click or `⌘⇧A` jumps to the oldest; it expands to a list of up to 5 rows | High | S |
| ★2 | No row actions. Today's mods have Rename, Move to section, Pin, New agent beside a lead, Copy session id, Stop, Close and Close all | A `⋯` button on hover plus right-click, with today's items. `⇧F10` opens it from the keyboard | High | S |
| ★3 | No way to tell what changed while you were away: a done agent you never looked at looks like one you reviewed | An **unseen** dot on rows that finished or replied since you last opened them. By status gets a "Done, not seen" group. Opening the agent clears the dot | High | M |
| ★4 | No keyboard tree. Mouse only below the search box | Tree keys: `↑` `↓` move, `←` `→` fold and unfold, `↵` opens, `⌥↑` `⌥↓` move the row (same as drag), type-ahead jumps to a name | High | S |
| ★5 | Done and idle agents pile up; cleaning up means many single closes | **Multi-select** (`⌘`-click, `⇧`-click) with a small bar: Close, Move to section, Pin. Each group menu gets "Close done (3)" | High | M |
| 6 | Pinned is gone (today's By status has a Pinned group) | Pin from the row menu (`⇧⌘P` stays Herdr's search); a Pinned group on top in every view | Medium | S |
| 7 | Search only matches names; no way to narrow by state, space or machine | Filter tokens in the search box: `is:needs`, `is:done`, `space:theme`, `lead:"State tokens"`, `on:mini`. Tokens show as chips. Daintree and Orca both put a filter button next to search | Medium | M |
| 8 | Terminals show a port but you can't act on it | Click the port to open `localhost:<port>`. Hover actions: Restart, Stop (`ctrl+c`). Terminals `+` opens today's Run script picker (package.json scripts) | Medium | S |
| 9 | You can't see which agents are open as tabs on the desk | A faint left rule on rows whose team is an open tab; the active tab's rows get the selected fill | Medium | S |
| 10 | The Spaces section has no worktree actions. Today's mod has New, Open and Remove worktree, plus a behind count | A space row menu with today's worktree items; show `↓3` when the base moved | Medium | S |
| 11 | A remote machine that drops its connection looks like a quiet one | The machine row turns muted with "Disconnected" and a Connect button (today's `machineHeader.js`); its agents dim | Medium | S |
| 12 | Search misses closed agents and commands | Results add Recently closed ("Reopen") and commands (New view, Settings, Toggle clean) in their own groups | Low | S |
| 13 | The collapsed rail shows spaces but not the attention count | The rail's top button shows the needs-you count and jumps like the attention line | Low | S |

## 2. Nicer ways to create custom views

The edit sheet stays for fine edits. These five make the first step cheaper.

| # | Idea | Value (one line) | Cost |
|---|---|---|---|
| ★V1 | **Rules (smart sections).** A section can hold rules instead of, or as well as, dropped agents: `space is gh44-theme`, `status is needs you`, `lead is State tokens`, `machine is mini`, `name contains review`. Matching agents appear on their own and leave when they stop matching | Views keep themselves up to date; no filing as agents come and go | M |
| ★V2 | **Save the filter as a view.** While a search or filter (gap 7) is active, the results header shows "Save as view". It becomes a one-section view with those rules | Turns what you already typed into a view in one click | S, after gap 7 |
| V3 | **Quick view from a lead or space.** Row menu: "New view from this team" or "from this space". It opens a temporary view named after it (a dashed header) with Keep and Discard | One click to focus on one effort among many | S |
| V4 | **Drag onto +.** Dragging a row over the Agents header shows a "New view" drop target; dropping creates a view with one section holding that agent, its name field focused in place | Starts a view from the agent you're already holding | S |
| V5 | **From a selection.** With several rows selected (gap 5), the bar offers "New view from 4 agents" | Builds a hand-picked view in one step | S, after gap 5 |

Also worth keeping from today's editor: inline rename (double-click a section header), `⌥↑` `⌥↓` to reorder, and `⌘]` `⌘[` to nest.

Storage: views stay in the hc doc `omnia.views`; a rule is `{ field, op, value }` on the section, and membership by rule is computed, not labelled, so it costs no `hc label` writes.

## 3. Build order for the comp

1. Section 0 (layout match with the reference).
2. ★1 attention line, ★2 row menu, ★4 tree keys: small, and they change how the sidebar feels in use.
3. ★V1 rules with ★V2 save filter (needs gap 7's tokens), then V3.
4. ★3 unseen and ★5 multi-select.

## 4. Note for the platform checks

`RECIPE.md` already lists a **Pane style: Islands** option in the gh44-omnia layout (sidebar, panel and each pane as cards, with gap and corner settings). That answers most of check C7 in `03-directions.md`: islands exist in Herdr today.
