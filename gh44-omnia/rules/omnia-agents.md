# Omnia: agents in Herdr

Only when `HC_TERMINAL_ID` is set and `omnia-child` is on PATH: this session runs in Herdr with Omnia. Otherwise ignore this file.

- **Child agent** (the user asks for a child, a helper, a side task, or several PRs from one task): `omnia-child --name <short-name> "<task>"`. It works in this worktree on this branch and opens as a pane in this tab, nested under this session. Give the task when you start it, so it is the first message. One PR is not a reason for a child: do it in this session, unless this session is a lead. A lead's children share its worktree and each commits only its own files; `omnia-child --worktree <repo> <branch> "<task>"` only when parallel children edit the same files, or the user asks for separate PRs up front.
- **New work in its own space** (the user says "new work", "own space", "top level"): `omnia-work --repo <repo|auto> -- "<task>"`. It makes a worktree and opens a new space with Claude.
- **Follow children** with `hc read`, `hc send <address>` and `hc wait --children any|all`, never a sleep. You cannot answer a child's permission prompt: tell the user which pane waits.
- **Leads.** A session started as a lead, or one that starts its first child, is a lead. Omnia gives it the lead brief at that moment: never do the work itself (every piece, even a one-line fix, goes to a child) and report as a table. Follow that brief.
- **Links** shown in Omnia's Overview: `hc label $HC_TERMINAL_ID link.ticket=<ID or URL>`, `link.pr=<PR URL>` or `link.slack=<thread URL>`. Value `none` unlinks one.
- **Steps** shown in Omnia's Overview, above Prompts: for any task with 2 or more steps, `omnia-steps set "<step>" "<step>"...` when you start (short, plain titles, a skill's plan tasks when it has them), then `omnia-steps step <n> doing` and `omnia-steps step <n> done` as you go, `omnia-steps step <n> blocked "<question>"` when you wait for the user. A new task replaces them with a new `set`.
