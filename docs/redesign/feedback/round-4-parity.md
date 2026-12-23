# Round 4: native parity inventory

Round 4 items 1, 2, 3 and 8. What stock Herdr (`main`) and today's `gh44-omnia` layout do that `gh44-desk` lost, and the fix for each. Sources: `~/.config/herdr-app/AGENTS.md`, `layouts/main.json`, `gh44-omnia/layouts/gh44-omnia.json`, `keys.json`, the shipped `sheet-side`, `sheet-pane` and `workspace-status` mods, and a scratch-window test (below).

Direction: Desk adds on top of Herdr. Every stock key, pane and setting keeps working; Desk's tab row, tiles, clean view and right island sit around the stock terminal, not in place of it.

## Root cause

The stage showed `{agent:"focused"}`: one terminal at full size, outside any tab. Herdr treats it like a layout terminal block, so pane commands (split, close, zoom, go, swap) act on the hidden model tab or fail, there are no pane frames, headers, veil or pane menu items, and a new tab or space never shows. Desk's keys also took four stock keys (`⌘⇧D`, `⌘⇧L`, `⌘,`, and the `⌘1`–`⌘9` meaning). The layout dropped Herdr's terminal padding, layout options, sidebar footer and the status bar's palette hint.

## Inventory

| # | Feature | Stock behavior | Desk today | Fix |
|---|---|---|---|---|
| 1 | Split right / down (`⌘D`, `⌘⇧D`, pane menu, header buttons) | New terminal beside or under the focused pane, shown at once | `⌘D` splits the hidden model tab: nothing shows. `⌘⇧D` opens Changes | Stage body shows the stock tab block `{tab:"active"}` with pane frames. `⌘⇧D` goes back to `pane.split:down`; Changes moves to `⌘⇧G` |
| 2 | Pane close, zoom, focus, swap (`⌘⇧W`, `⌘⇧↵`, `⌘⌥←→↑↓`, `⌘⌥⇧←→↑↓`, drag grip) | Act on the panes on screen | Act on the hidden tab or fail | Tab block (row 1) |
| 3 | Terminal pane look | Pane frame, `sheet-pane` header (title, folder, status, Zoomed badge), veil on unfocused panes, scrollbar, terminal padding `[6, 18]` | Bare agent block, Herdr's default padding, no frame or header | Tab block with the stock frame (1 px lines between panes, accent focus line, veil 0.15) and `sheet-pane` headers on hover; root `terminal_padding: [6, 18]` |
| 4 | Stage member among its team's panes | (gh44-omnia) the lead's tab shows the lead and its children's panes | One member at full size, the rest as tiles | Desk zooms the stage member's pane (`pane.zoom`, per screen) when its tab has other panes, so the stage still shows one member. A split unzooms, as in stock |
| 5 | Terminal right-click menu | Full menu with pane items | Pane items left out (no pane) | Tab block (row 1) |
| 6 | Search, copy, paste, select all (`⌘F`, `⌘C`, `⌘V`, `⌘A`, `⌃V`) | `terminal` key section on the focused terminal | Worked on the agent block | Kept; now on the real pane |
| 7 | Scroll and scrollbar | Wheel, trackpad, `pane_scrollbars` thumb | Wheel only on the agent block | Tab block (row 1) |
| 8 | Open a tab (`⌘T`, `⌘⇧T`, + menu) | New tab in the space, shown at once | Tab made in the model, the stage keeps the old member | Desk follows Herdr's focus: a new focused terminal opens its Desk tab (team tab for an agent, shell tab for a plain terminal) |
| 9 | Open a space (`⌘N`, `⌘⇧N`, sidebar +) | New space, shown at once | Not shown | Follow focus (row 8) |
| 10 | Switch tab, space, agent (`⌃⇥`, `⌘⇧[ ]`, `⌘⌥[ ]`, `⌃1`–`⌃9`, `⌘[ ]`) | Shows that tab, space or agent | Model changes, stage does not | Follow focus (row 8) |
| 11 | Pane focus by click or `⌘⌥←→` inside a team tab | Focus moves, nothing else changes | (no panes) | Follow focus sets the tab's stage member without re-zooming |
| 12 | `⌘1`–`⌘9` | `tab.select` (gh44-omnia: sidebar, Files, Changes, Work) | Desk tabs | Kept: the Desk tab row is the tab bar here |
| 13 | Settings (`⌘,`) | Herdr Settings (Look, Machines, Alerts, Updates, Privacy, Keyboard) | Desk's own dialog | `⌘,` back to `app.settings`; Desk settings on `⌘⌥,` and the tab row button |
| 14 | Settings › Look layout options | main: Pane gaps, Sidebar button, Space marks, Helpers. gh44-omnia: Pane gap, Pane style, Sidebar button | No options: the layout card is empty | Options for the terminal panes: Pane gaps (off, 4, 8) and Pane headers (on hover, always) |
| 15 | Switch layout (`⌘⇧L`) | `layout.switch`, the way out of any layout | Cycles Desk's Stage, Grid, Focus | `⌘⇧L` back to `layout.switch`; Desk's cycle moves to `⌘⌥L` |
| 16 | Sidebar footer | Machine picker and Settings button with the update dot (`sheet-side` foot, 32 px) | Gone | Stock `sheet-side` foot under the sidebar and the rail |
| 17 | Status bar | (gh44-omnia) `workspace-status`: machine, branch, agent count, "n need you", palette hint | Desk status: machine, branch, counts; no needs-you, no palette hint | Desk status gains "n need you" and the clickable `⌘⇧P commands` hint, 32 px like gh44-omnia |
| 18 | Notifications | Shipped toast (gh44-omnia: `gh44-toasts`) | Shipped toast for `notify()`, Desk toast for its own | Kept (stock) |
| 19 | Cmd-click an address in a terminal | Peek (stock) | Peek | Kept |
| 20 | Files panel | main: Files and Changes beside the panes | Changes in the right island, no Files | Files opens as a stock mod pane (palette, picker), now visible through the tab block. A Files tab in the right island is left for later |
| 21 | Clean mode vs terminal mode | (Desk only) | Terminal mode was a bare agent block, so it read like the mono clean view | Terminal mode is the stock pane (rows 1, 3): frame, header, scrollbar, padding, raw output. Clean stays mono (round 1: terminal look with highlighted prompt and reply, never a chat) and shows only the cleaned transcript |
| 22 | Grid layout | (Desk only) | Each island is a layout terminal block | Unchanged: Herdr refuses pane commands on layout terminal blocks. Split in Stage or Focus |
| 23 | Paneless sub-agent on the stage | `terminal.peek` | Agent block | Kept: the stage falls back to `{agent:"focused"}` for an agent without a pane |
| 24 | Rename tab or space (`F2`, `⇧F2`), help (`⌘/`), palette (`⌘⇧P`), picker (`⌘P`), zoom (`⌘=`, `⌘-`, `⌘0`), sounds, reset (`⌃⌥⇧⎋`) | Global keys and settings | Work (not overridden) | Kept |

## Scratch-window test (Herdr facts used above)

In a scratch home with a tab block layout and two probe panes:

- `pane.zoom` on one pane draws that pane alone with its frame and the `sheet-pane` "Zoomed · 2 panes" badge.
- `pane.split` from a zoomed pane ends the zoom and shows all panes with the new one focused, the same as stock.
- `herdr-app status` reports `agent` from the agent block's fallback even with no agent block; render checks read `tab` instead.

## Done

Commits `baf74e7` (render-check guard), `1c8102d` (rows 1 to 5, 7, 21, 23), `fea06fe` (rows 8 to 11), `b3369e7` (rows 13 to 17). Plan changes: `06-spike-results.md` R4-N1 to R4-N10.
