# Brain

The Home tab of the Omnia panel and the watcher behind it. It watches your GitHub PRs and Linear issues in the background, shows only what needs you, now or today, with the skill to run on it, and picks the skill for the rows of the GitHub and Linear tabs.

## Set up

1. Log in to GitHub with `gh auth login`.
2. For Linear, add a Linear API key in ⚙ settings › Linear. The watcher reads the same key file.
3. In the Omnia panel, open ⚙ settings › General › AI and switch **Watch my work** on.
4. Pick the **Model**: Haiku by default; Sonnet or Opus judge more carefully and cost more.

Checks run in the background, also with Herdr closed, until you switch it off.

## What it watches

- **GitHub:** your open PRs and the PRs that ask for your review, in every repo, up to 30 of each.
- **Linear:** the issues assigned to you that are not completed or canceled, the 50 updated last. One that drops out of those 50 stays watched until it is closed, reassigned or unseen for 7 days.

It checks every 3 minutes while checks run on a PR or a change waits for the AI, else every 15 minutes. **Check now** on Home checks at once.

The first check only remembers where things are. After that, each check compares with the last one and keeps these changes:

- GitHub: new comments and reviews, changes requested, an approval; checks failing or passing again, merge conflicts; merged or closed; a new review request.
- Linear: a new comment, a move to another state, a description edit, an issue someone else assigned to you since the last check.

Bots, your own comments, reviews, pushes, merges, closes, moves, edits and self-assignments, moves and edits by automations, and items that did not change make none. A run of checks counts once it ends: failing, then a run, then passing reads as checks passing again. A reply in a review thread counts as one comment.

## How a change is decided

1. **AI.** One short call per changed item, without tools: its facts (other people's text fenced as data), what changed, your role, and the tab's skills with each case's default. An issue's call also reads its description, state, priority, labels and last comments. It answers whether it needs you, now or today, the skill to run and a reason of a few words. A skill not in your list falls back to the case default.
2. **Quiet issues.** A Linear issue in Backlog or Todo is also asked for a skill once per version without any change (plan, clarify or implement), with the calls a check has left after the changed items.
3. **Cache.** The answer is kept per item version, so an unchanged item is never asked again. At most 5 calls per check in all; the rest wait for the next check.
4. **Rules.** When the AI can't answer (no claude, a timeout, no JSON), rules decide: changes requested, failing checks or conflicts on your PR need you now; comments, reviews, approvals, review requests and Linear changes today; merged or closed never.

## Home

A header with the date, how many need you now and today, **Check now** and the last check. Then **Now** and **Today**: each row shows the PR or issue, the AI's reason, what changed since when, and **GitHub ↗** or **Linear ↗**, which picks the item's row on its tab (or opens it). The main button runs the skill the way the item's tab does, when the item is loaded there; otherwise it opens it. **×** hides a row until the item changes again.

A new alert shows a notification once; with Herdr closed, a macOS one.

## GitHub and Linear rows

A row's main action: a case rule that fits, else the model's pick, else the case's default. The model's pick counts only when the case lets it (**Let the model pick** in the case editor: on for every case but My PR, approved; On-call cases have none), it judged the row's current version, and its skill is in the tab's list, installed and not hidden in the case. When the model names a skill not in the list, Home runs the case default but the row shows no pick. Then the button shows it with a violet dot, and the model's reason shows in violet under the row's title. The ▾ menu still lists every action.

A violet line over each list sums up, without another model call, what needs you there: the alerts on its rows, the PR waiting longest on your review, and the issues where the model's pick differs from the case default.

## Files

| Path          | What                                                                 |
| ------------- | -------------------------------------------------------------------- |
| `view.js`     | The Home tab: header, Now and Today, toasts, the skills it hands the watcher, the picks and alerts for the tabs |
| `alerts.js`   | What Home shows and toasts, the skills lists for the watcher, the picks file |
| `summary.js`  | The violet summary line of the GitHub and Linear lists               |
| `settings.js` | The AI bay in ⚙ General: Watch my work and Model                     |
| `config.js`   | The saved setup, read safely by the panel and the watcher            |
| `client.js`   | The panel's I/O: watcher start and stop, its files                   |
| `service/`    | The watcher: GitHub through gh and Linear (`main.mjs`), PR changes (`watch.mjs`), issue changes (`watch-linear.mjs`), the AI's verdict and picks (`verdict.mjs`) |
| `../ai/`      | Shared with On-call: headless claude, finding node, claude and gh, requests, heartbeat, models |

Data lives in the Omnia data folder under `hub/brain/`: `config.json`, `snapshot.json`, `linear-snapshot.json`, `alerts.json`, `verdicts.json`, `picks.json`, `skills.json` and `status.json`.

Tests: `node --test tests/brain.test.js`.
