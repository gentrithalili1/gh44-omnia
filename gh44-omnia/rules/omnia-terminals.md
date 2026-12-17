# Omnia: terminals in Herdr

This session runs in Herdr with Omnia: Omnia's SessionStart hook adds this rule only when `HC_TERMINAL_ID` is set.

- **Program that must keep running** (a dev server, a watcher, a database, a tail): `hc run --bg --name <short-name> "<command>"`. It gets its own terminal in Herdr, listed under Terminals with its ports. It is this session's child: it ends when this session ends unless `--outlive-parent`, and its exit types a note here unless `--no-notify`. Use the Bash tool for a command that ends (tests, git, a build you wait for).
- **Read a terminal**: `hc read <t>` prints its screen, `--lines <n>` adds history. Wait with `hc wait <t> --output "<text>"` until a line prints, or `hc wait <t>` until it stops working. Never sleep or poll.
- **Talk to a program**: `hc send <t> "<text>"` pastes the text and presses enter. `hc keys <t> <keys...>` presses keys: `ctrl+c`, `esc`, `up`.
- **Stop**: `hc interrupt <t>` first (ctrl+c, and it reports what happened); `hc kill <t>` only when it ignores that. Stop only the terminals you started, unless the user names one.
- **Name**: call a terminal by its name in text, never by its bare address (`t4n`). `hc ls` lists live terminals, `hc ls --all` the finished ones too; `hc rm <t>` removes a finished one.
