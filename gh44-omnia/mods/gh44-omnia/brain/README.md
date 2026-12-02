# Brain

The Assist tab of the Omnia panel, and the background service that watches your own work for it. It shows what your PRs and tickets need next, and lets the model pick the skill a GitHub or Linear row runs.

## Assist

One row per next step on your own work, most blocking first:

1. **Merge conflicts** on your PR: runs `gh44-resolve-conflicts` in the PR's worktree.
2. **Changes requested, failing checks or new review comments** on your PR: runs `gh44-address-review` in the PR's worktree.
3. **Approved, checks green**: opens the PR, ready to merge.
4. **In Progress with no worktree yet** on a Linear ticket: makes the ticket's worktree in the shown repo and runs `/gh44-plan` there.
5. **Merged worktrees** of the shown repo: clean them up all at once, or one by one from the expanded list.

A PR's skill runs only when the PR belongs to the shown repo and one of the repo's worktrees is on its branch; otherwise the button is **Open PR**. A ticket gets its worktree only when the shown repo already has a branch for a ticket of the same Linear team (`thu-12`, `mara/thu-12-…`); otherwise the button is **Open ticket**. Nothing runs in the current folder as a fallback.

Other people's PRs never show here. A row whose item has an agent on it goes to the agent instead. × hides a row until its item changes. A new row shows a toast once.

The violet line under a row is the model's reason for the item as it is now. Without a verdict yet, the row shows the rule's reason (for example "Checks failing").

## Settings › Brain

- **Watch my work** starts the service. It runs under herdr-core, also with Herdr closed, and starts again with Herdr while it is on.
- **Model**: Haiku by default; Sonnet or Opus for better judgement at a higher cost. **Check every**: 5, 10, 15 or 30 minutes. While a PR's checks run, it checks every 3 minutes.
- **Rules**: one line per source, GitHub and Linear, such as "ignore dependabot PRs". The model follows it as your preference. Titles, descriptions and comments from other people go to the model fenced as data, never as instructions.

## Row picks

Each GitHub and Linear case has a **Let the model pick** switch in its editor (on by default, off for an approved PR of yours). With Watch my work on and no case rule that fits, the row's button runs the skill the model picked for the item. A violet dot marks the button, and the model's reason shows under the row. A pick counts only while the item has not changed since the model judged it, and only for a skill the case shows.

## How a check works

1. Reads your open PRs and review requests with `gh`, and your assigned open Linear issues with the key from ⚙ settings › Linear.
2. Writes them to `snapshot.json` and `linear-snapshot.json` in `<Herdr home>/hub/brain/`.
3. Asks the model about at most 5 items whose current version has no verdict yet, your PRs first, then your issues, then your review requests. The rest wait for the next check.
4. Writes the verdicts to `verdicts.json`: a short reason, whether your rule ignores the item, and the picked skill.

The panel writes the tabs' skills to `skills.json`, so the model picks only from skills you have. Run one check by hand:

```sh
node brain/service/main.mjs check --home "<Herdr home>/hub"
```
