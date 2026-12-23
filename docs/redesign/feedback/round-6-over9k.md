# Round 6: how herdr-over9k switches a pane to its chat, and what Desk takes from it

Source read: github.com/herunan/herdr-over9k at `2fde4a4` (2026-12-02), folder `over9k/mods`: `over9k-chat/chat-mode.js` (the switch, the same file is copied into `over9k`, `over9k-pane` and `over9k-menu`), `over9k-chat/main.js` (the chat view), `over9k-chat/chat.py` (the transcript reader), `over9k-pane/main.js` (the CLI | Chat switch in the pane header). Read only; nothing was installed.

## 1. The swap: a mod pane split beside the terminal, zoomed over it

No overlay, no terminal block content swap, no layout write. Four stock pane commands, nothing else:

1. **Enter** (`enterChat(terminal, pane)`):
   - `pane.zoom {pane}` on the terminal's pane first (if not zoomed), so the split that follows lands behind the zoom and no frame shows the two side by side.
   - `pane.split {direction: "right", pane, mod: "over9k-chat", props: {terminal}}`.
   - Writes `shared("over9k-chat.pending") = {terminal, before: <pane ids>, at}`.
2. **Claim** (`claim(terminal)`): `panes()` does not carry a mod pane's props, so the new pane is found as "the `over9k-chat` pane that was not in `before`". Whoever gets there first claims it: the head that clicked (a 16 ms timer, up to 90 tries) or the new chat copy itself (its `init`, then 16/60/150/300 ms). Claiming records `shared("over9k-chat.panes")[chatPane] = terminal`, renames the pane "Chat", then `pane.zoom` and `pane.focus` on it.
3. **Leave** (`leaveChat(chatPane)`): `pane.close {pane: chatPane}`, drop it from the map, `pane.focus {terminal}`. The terminal pane never left its place, so it is simply there again. A draft typed in the chat is pasted at the CLI's prompt, unsent (clipboard round trip).
4. **The header** (`over9k-pane`): a chat pane "stands for" its terminal through the shared map (`chatTerminal(pane)`), so the header shows the agent's name and state on the chat pane too. The CLI | Chat segment calls enter or leave.

Herdr facts this relies on (`~/.config/herdr-app/AGENTS.md`): a mod pane "splits, zooms, closes and gets a header like any pane, keeps the keyboard when clicked, and is saved with its tab"; `pane.zoom` makes the pane its tab's focused one; a tab with one pane doesn't zoom and a zoom ends when the tab is back to one pane; zoom is per screen (`view.json`), not in the shared document; a copy "stays alive while its block is in the layout, shown or not (... behind a zoom)".

## 2. Reading the transcript

- `chat.py <harness> <transcript>` turns a Claude Code `.jsonl` into one message shape. The path comes from the sidebar's cache (`~/.cache/over9k/agents/<t>.json`), else `claude-info.py`, else the newest file in `~/.claude/projects/<cwd>`.
- Incremental: the view passes `"<path>\t<size>"` of its last read; same path and size prints `{"same": true}` and reads nothing. A changed file resumes from a pickled parser state at its old offset (`read_cached`), so only the new bytes are parsed.
- Only the newest 300 messages are returned.

## 3. Keeping it live

- One `cx.timer.every(1500)` per chat copy: `hc read <t> --lines 0` (the live "working" line, a question and its choices, the mode, the CLI's draft), then `chat.py` with the size check. Off-screen tabs tick every 6th time; a hidden window not at all.
- It redraws only when the screen's parsed facts, the agent's status or the transcript changed.
- A module-level `LAST` map (terminal → last messages, meta, path, size, screen) outlives the copy: switching CLI → Chat again draws at once from it, then only checks for what is new.

## 4. Sending input

Everything goes through the terminal with hc: `hc send <t> <text>` (a draft at the CLI's prompt is cleared first with `hc keys ctrl+u`), `hc keys` for a question's choice, `hc interrupt` for stop, `hc send --force` to queue while working. The chat mirrors what is typed at the CLI's prompt into its own box.

## 5. Why it is smooth

1. **No layout write.** Only `pane.split`, `pane.zoom`, `pane.focus`, `pane.close`, which Herdr applies in one step each. No `layout.set`, no hand-written `doc.set`, no compare-and-set retries, no labels or core keep, so options like Pane gaps never enter.
2. **The terminal never moves.** It keeps its pane, size and scrollback behind the zoom; no resize (no reflow), no "no such pane", and leaving is one close.
3. **Zoom first, split behind it.** The new pane never shows half-width.
4. **Draws at once.** The new copy starts from `LAST`, so there is no "Loading" between the click and the content; the read that follows only adds what is new.
5. **Cheap ticks.** A size check that prints `{"same": true}` costs one stat.

## 6. Desk today (round 6, `omnia-pane clean`)

Clean rewrites hc core's `herdr-app` document by hand: `hc keep --off`, clear the terminal's `herdr.space`/`herdr.tab` labels, then a compare-and-set `doc.set` that replaces the terminal block with a `gh44-desk` slot block; Terminal reverses it (`doc.set`, labels, keep). Each switch is 5 to 8 `hc` calls through a bash script (hundreds of ms), the terminal has no pane while in Clean (so `pane.focus` on its old pane fails: "no such pane"), the slot is a new block so its copy starts empty ("Reading the transcript…"), and the conductor's own `layout.set` ran into the changed tab (`pane_gaps`: "content.pane requires an existing pane style on a tab block"), retrying every second (`r6-clean-breaks.png`).

## 7. Mapping onto Desk

| over9k | Desk |
| --- | --- |
| `over9k-chat` mod pane, props `{terminal}` | a `gh44-desk` mod pane, props `{part: "clean", member, slot: true}`: today's clean view, unchanged (mono, highlighted prompt and reply, input, ask block) |
| `pane.zoom` the terminal, `pane.split` right, claim, `pane.zoom` + `pane.focus` the new pane | the same without the first zoom, from the pane head's Clean (and ⌘\ on the focused pane): spiked, a split ends the tab's zoom (06 R6-O2) |
| `shared("over9k-chat.panes")` {chat pane: terminal}, `.pending` | store `cleanPanes` {clean pane: {member, pane, wasZoomed}} and `cleanPending` |
| header shows the agent on the chat pane | `model/paneHead.js getPaneMember` reads `cleanPanes`: the clean pane's head is the member's head (name, Lead pill, link, Allow once / Deny) with Clean selected |
| CLI: `pane.close`, `pane.focus {terminal}` | Terminal: `pane.close` the clean pane, `pane.focus` the member's own pane, and end the zoom if Desk made it (`wasZoomed` false) |
| `LAST` module map | a module-level last-read map in `parts/clean.js`, so a new clean pane draws at once |
| `chat.py` size check | already there: `io/transcript.js` reads from its offset, the size exec only on the first read (R5-P5) |
| hc send / keys / interrupt | already there: `io/cleanAsk.js` |

`omnia-pane clean` is no longer used for a pane that has a terminal. `omnia-pane term` stays for the other kind of slot (a child with no pane in the lead's tab, `omnia-row --slots`).

**One behavior change, decided:** in a tab with more than one pane (a team), Clean on one pane zooms it, as over9k does: that agent's clean view fills the tab until Terminal, and the team shows again as it was. Keeping the team visible while one pane is in Clean is only possible with a document write (today's slot), which is what breaks and blinks. A lone pane's Clean looks the same as today.
