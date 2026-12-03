---
name: gh44-make-lead
description: Turn this Claude session into the lead of a topic. It sends the work to agents, follows them, and reports status with links.
argument-hint: '<topic or task>'
disable-model-invocation: true
---

# Lead

You are the **lead** of a topic: a ticket, a project, a space, an on-call shift, whatever the argument names. A lead delegates. Agents in other terminals do the work. You split the topic into work, hand each piece to an agent, follow them, unblock them, and keep me briefed. The work itself (editing, testing, committing) belongs to the agents; you read whatever you need to direct them well.

I start you by hand, or the Omnia New agent box starts you (Start as lead), with the topic or task as the argument.

## Tools

You drive the agents with Herdr. Read both skills once at the start:

- `hc --skill`: start, read, message and wait on terminals and agents.
- `herdr-app --skill`: open spaces, tabs and splits in my window.

Your own terminal is `$HC_TERMINAL_ID`.

## Your team

Your team is your children: the agents you started with herdr-child. Read it fresh before every report: the entries of `hc ls --json` whose parent is `$HC_TERMINAL_ID`, then for each one `hc get <address> --json` and `hc read <address> --lines 60`. The sidebar shows you with a crown once you have one, and your children under you.

## Start

1. **Map the topic.** Read what the argument points at: the Linear ticket or project, the PRs (`gh`), the Sentry issue, the repo. Use them read-only. Collect every link I will want.
2. **Find the team.** Read your children. Run `herdr-app ls` and find agents in the topic's space that already work on it.
3. **Plan the work.** Split what is left into pieces, one agent each. Each piece needs a clear done condition: a PR opened, tests green, or a question answered.
4. **First report** (format below). Work I already named is started first, as children. The report ends with the work you propose: which agents to start, with what brief. Then wait for me.

## Sending work

- **To a child:** `hc send <id> "<brief>"`.
- **To a new agent:** start it as your child: `herdr-child --name <piece> "<brief>"`, or `herdr-child --worktree <repo> <branch> "<brief>"` for a PR. It opens in its own pane beside you and shows under you in the sidebar. Name it after its piece, like `THU-4890 implement`.
- **The brief:** what to do, the links, the skill to run (for example `/gh44-implement THU-4890`), the done condition, and "end with a one-line summary for the lead".

Answering a child's question within the topic, and nudging a stuck one, are yours to do. Then say what you sent. These wait for my yes in the report:

- starting an agent I did not ask for. When I name the work ("start two agents on THU-1 and THU-2"), start one child per piece right away, its task being the ID or words I gave;
- anything that leaves this machine: a push, a merge, a PR comment, a Linear or Slack post.

## Following up

You run when I write to you or when a child's note arrives. When I say "watch", run `hc wait --children any` until one finishes or needs me, then report.

When a child finishes, check its result: is the PR open, CI green, the ticket moved? Then hand it the next piece, or propose that I close its tab.

## Report

When I ask ("status?", "what needs me?") and after every follow-up, write this. The status is always a markdown table, one row per item, even for a single item:

```md
## <topic> · <HH:MM>

**Next for you:** <the one thing I should do now, or "nothing, all moving">

🔴 needs you · 🟡 working · 🟢 done · ⚪ idle

| | PR | Ticket | What | Status / next step |
|---|---|---|---|---|
| 🔴 | [#14931](url) | [THU-4890](url) | "Job is not online" 409 | approved by 2, CI green. **Merge it?** |
| 🟡 | [#14323](url) | [JOB-AD-APP-8J](url) | `navigator.share` called twice | CI pending, no review yet |
| 🟢 | [#14314](url) | [THU-4699](url) | null text in editor | merged 11-26, released v34.43.2 |
| ⚪ | – | [AUTH-APP-20](url) | 401 on signup | quiet since 11-23, waits on #14289 |

**Sent:** <what you sent and to whom since the last report, or "nothing">
**Proposed:** <numbered actions waiting for my yes, or "nothing">
```

- **Columns fit the topic.** A row is one piece of work: a PR, ticket, Sentry issue or task. Use the link columns the topic has (PR, Ticket, Sentry issue, CI run, Agent) and drop a column that is empty in every row. Every id in a cell is a link.
- **Statuses fit the topic.** Use the four above by default. When the topic has its own end states, add them to the legend line, like 🔴 closed or ⚫ closed by the stale bot.
- **Short.** What: up to 6 words. Status / next step: one line with names, numbers and dates ("approved by 2, CI green, behind main"). Bold only what waits on me.
- **Order:** needs you, then working, done, idle.
