# Round 6 item 7: why Terminal mode is not stock

Feedback (round-6.md, item 7): the Claude Code conversation shows edges and shaded backgrounds in Desk's Terminal mode, and on mobile, so something global changed.

## Answer

The look comes from **`gh44-agent-session`**, gh44-omnia's own Claude Code mod. It is a user-scope Claude Code plugin, so it restyles the conversation in every Claude Code session on the Mac: in every Herdr layout (gh44-omnia, gh44-desk, main) and in any other terminal. Desk did not add it and does not read or write it. No Desk/Omnia redesign commit (rounds 1 to 6, omnia-v2) touches it.

## What draws the edges and the shading

- `~/.claude/settings.json:119`: `"gh44-agent-session@gh44-omnia": true` in `enabledPlugins`. The marketplace `gh44-omnia` points at `~/Code/Gentrit/gh44-omnia/gh44-omnia/claude-mods` (lines 127 to 132).
- The loaded copy: `~/.claude/plugins/cache/gh44-omnia/gh44-agent-session/0.1.0/hooks/register.tsx`. Its `ui.render` hooks redraw `UserMessage` (line 504), `AssistantMessage` (628), `ToolGroup` (640), `ToolUse` (687), `ToolResult` (706), `ToolProgress` (722), `Spinner` (734) and `TurnDuration` (780) as bands: a one-cell colored edge (`bandRow`, line 202) and a background per band.
- The settings it reads: `~/.config/herdr-app/hub/agent-session.json` (written Dec 17 15:43 through Omnia's ⚙ › Agent session): `promptBg: soft` (#1e2023), `promptEdge: on`, `tint: faint` (#18191b reply band), `time: right`, blue prompt marker, orange reply marker. A missing file reads as the `balanced` preset, which also has backgrounds and edges (`agent-session.js` `DEFAULT_PRESET`). No setting gives stock: every preset still redraws the rows.
- It also changes behavior, not only looks: `turn.step` (line 368) holds the streamed reply back until each step ends, `ToolProgress` hides the "ctrl+b to run in background" line, and agent messages and notices are hidden (`agents: off`, `notices: off`).

## When and by whom

| When | What | Where |
| --- | --- | --- |
| Dec 16 11:31 to 18:14 | Mod built (first as `gh44-conversation`, renamed at 17:08) | gh44-omnia `enhance-conversation`, commits 9af4956 to 99a2a4b |
| Dec 16 18:28 and 23:16 | Merged to main | PR #159, PR #161 |
| Dec 16 18:35 | Installed user-wide by Omnia setup (`install.sh`/`sync.sh` → `setup/files.sh` `install_claude_mods`, lines 266 to 311) | `~/.claude/plugins/installed_plugins.json` `installedAt 2026-12-16T17:35:10Z` |
| Dec 17 15:43 | Band settings saved in ⚙ › Agent session | `hub/agent-session.json` |
| Dec 18 16:36 | Redesign work starts (first omnia-v2 commit 6f26a91) | after all of the above |

So the change came from gh44-omnia's Agent session feature, two days before Desk. gh44-omnia's panes showed the same bands; Desk's Terminal mode is the first view meant to be stock, which makes them stand out.

## Mobile

The mod does not draw on mobile. Every `ui.render` hook returns `next(e)` unchanged when `e.surface !== 'terminal'` (register.tsx lines 508, 629, 641, 688, 707, 723, 735, 781). Mobile still gets its behavior changes: replies held back per step (line 368), hidden agent messages and notices. The shaded message cards on mobile match the Claude mobile app's own look for Claude Code sessions (a Box with a background draws as a card there). That part is not verified on a phone.

## Ruled out

- Claude Code settings: `theme: auto` since the Dec 14 backup. No output style, no `env`, no statusline. The only other changes since Dec 16 are hooks, `attribution`, `autoMemoryEnabled` and `modelSettings`, none of which draw.
- Other plugins: the four `@join` plugins have hooks only, with no `ui.render` or `$.theme`. `~/.claude/dev-mods/*` folders are empty.
- Claude Code update 2.1.352 → 2.1.353 (Dec 20 02:41): a patch release. The band colors on screen (#1e2023, #18191b) are the mod's `BAND_GRAYS`, not Claude Code's.
- Herdr: `settings.json` sets no theme or terminal keys beyond the Dec 14 values. `themes/` holds the same 4 files since Dec 16. Herdr has no mobile client (its docs never mention one).
- gh44-brain: one commit since Dec 17 (fe6d888, install links rules), nothing about the look.
- omnia-v2: `git diff main...HEAD` touches no `claude-mods/` or agent-session file. `setup/files.sh` changes only add the desk layout and keys.
- Desk's layout uses `gh44-dark`/`gh44-light` and `terminal_padding [6, 18]`, as gh44-omnia does. That sets the terminal's palette and padding, not edges or bands. A fresh Herdr uses its default theme; see the open question below.

## Revert: applied Dec 20

Gentrit's rule: Terminal mode is stock, with no changes at all. The lead approved the revert.

1. Ran `claude plugin disable gh44-agent-session@gh44-omnia --scope user`. `~/.claude/settings.json:119` now reads `"gh44-agent-session@gh44-omnia": false`. Every new Claude Code session draws stock, including in gh44-omnia's layout.
2. **Claude Code sessions that are already open keep the bands until they restart.** `/reload-plugins` in a session also drops them.
3. It stays off: `setup/files.sh:304` skips a mod that `claude plugin list` already lists, and a disabled plugin is still listed, so `sync.sh` does not turn it back on. Since 016315c a fresh install no longer installs it either: `install_claude_mods` adds the marketplace only, and the README says how to turn the mod on by hand.
4. Desk's Clean mode is untouched: it draws the transcript itself (`io/transcript.js`, `model/clean.js`) and never uses this mod.
5. Undo: `claude plugin enable gh44-agent-session@gh44-omnia --scope user`.

Decision (Gentrit, Dec 20): Terminal mode keeps the gh44 theme (`gh44-dark`/`gh44-light`, terminal palette and padding included). "Stock" means nothing redraws the Claude Code content; the theme is a Herdr setting, not a change to the content.
