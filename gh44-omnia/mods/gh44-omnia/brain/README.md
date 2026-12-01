# Brain

The Home tab of the Omnia panel and the watcher behind it. It watches your GitHub PRs in the background and shows only what needs you, now or today, with the skill to run on it.

## Set up

1. Log in to GitHub with `gh auth login`.
2. In the Omnia panel, open ⚙ settings › General › AI and switch **Watch my work** on.
3. Pick the **Model**: Haiku by default; Sonnet or Opus judge more carefully and cost more.

Checks run in the background, also with Herdr closed, until you switch it off.

## What it watches

Your open PRs and the PRs that ask for your review, in every repo, up to 30 of each. It checks every 3 minutes while checks run on a PR or a change waits for the AI, else every 15 minutes. **Check now** on Home checks at once.

The first check only remembers where things are. After that, each check compares with the last one and keeps these changes:

- new comments and reviews, changes requested, an approval;
- checks failing or passing again, merge conflicts;
- merged or closed;
- a new review request.

Bots, your own comments, reviews, pushes, merges and closes, and PRs that did not change make none. A run of checks counts once it ends: failing, then a run, then passing reads as checks passing again. A reply in a review thread counts as one comment.

## How a change is decided

1. **AI.** One short call per changed PR, without tools: the PR's facts, what changed, your role, and your GitHub tab's skills with each case's default. It answers whether it needs you, now or today, the skill to run and a reason of a few words. A skill not in your list falls back to the case default.
2. **Cache.** The answer is kept per PR version, so an unchanged PR is never asked again. At most 5 calls per check; the rest wait for the next check.
3. **Rules.** When the AI can't answer (no claude, a timeout, no JSON), rules decide: changes requested, failing checks or conflicts on your PR need you now; comments, reviews, approvals and review requests today; merged or closed never.

## Home

A header with the date, how many need you now and today, **Check now** and the last check. Then **Now** and **Today**: each row shows the PR, the AI's reason, what changed since when, and **GitHub ↗**, which picks the PR's row on the GitHub tab (or opens it on GitHub). The main button runs the skill the way the GitHub tab does, when the PR is in the shown repo; otherwise it opens the PR. **×** hides a row until the PR changes again.

A new alert shows a notification once; with Herdr closed, a macOS one.

## Files

| Path          | What                                                                 |
| ------------- | -------------------------------------------------------------------- |
| `view.js`     | The Home tab: header, Now and Today, toasts, the skills it hands the watcher |
| `alerts.js`   | What Home shows and toasts, and the skills list for the watcher      |
| `settings.js` | The AI bay in ⚙ General: Watch my work and Model                     |
| `config.js`   | The saved setup, read safely by the panel and the watcher            |
| `client.js`   | The panel's I/O: watcher start and stop, its files                   |
| `service/`    | The watcher: GitHub through gh (`main.mjs`), changes (`watch.mjs`), the AI's verdict (`verdict.mjs`) |
| `../ai/`      | Shared with On-call: headless claude, finding node, claude and gh, requests, heartbeat, models |

Data lives in the Omnia data folder under `hub/brain/`: `config.json`, `snapshot.json`, `alerts.json`, `verdicts.json`, `skills.json` and `status.json`.

Tests: `node --test tests/brain.test.js`.
