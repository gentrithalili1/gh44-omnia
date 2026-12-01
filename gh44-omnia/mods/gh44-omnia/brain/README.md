# Brain

The Home tab of the Omnia panel and the watcher behind it. It watches your GitHub PRs, Linear issues and, with a token, Slack in the background, shows only what needs you, now or today, with the skill to run on it, and picks the skill for the rows of the GitHub and Linear tabs. The Slack tab (`../slack/`) shows what it kept from Slack; with a calendar address, the Calendar tab (`../calendar/`) shows today and tomorrow.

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

## Slack

With a Slack token, each check also reads Slack, within the same 5 model calls (GitHub and Linear go first).

### Set up

1. Make a Slack app at [api.slack.com/apps](https://api.slack.com/apps) with these user token scopes: `search:read`, `channels:history`, `channels:read`, `groups:history`, `groups:read`, `im:history`, `im:read`, `users:read`. Install it to your workspace.
2. Paste its user token (`xoxp-…`, or a rotating `xoxe.xoxp-…`; bot and app tokens can't search) in ⚙ settings › Slack. Slack checks it (auth.test) before it is kept, in `slack-token` in the Omnia data folder, readable only by you. **Remove** deletes it, and the watcher forgets where it read up to.
3. Pick the **Watched channels** there: any channels you are in.

The Slack tab shows once a token is saved, after On-call, on key 5 (⚙ General › Panel › **Show the Slack tab** hides it).

### What it reads

Since the last check: messages that mention you and your DMs (both through search, from 10 minutes before the last check, since search can index late; what was seen already is not news again), and the watched channels: their new messages, and new replies in up to 5 threads each, also threads started up to 24 hours before. Each read goes up to 3 pages; past that, the rest is read next check. The first check of each only remembers where it is, and so does a source not read for 2 days; an unwatched channel is forgotten. A rate limit (429) leaves Slack alone until its Retry-After has passed (no names or links looked up meanwhile); a token Slack turns down stops only Slack, and the Slack tab says so. GitHub and Linear go on either way.

A message stays when it mentions you, is a DM to you (from a person), or links to your work in flight: a URL of one of your open PRs or review requests, `owner/repo#123`, a bare `#123` when the channel already linked that repo in full, or a DM or mention to you names the repo, a Linear id of your open issues, one of their branch names, or their exact title (20 characters or more). A bot's message counts only when it links (a deploy bot). Your own messages never do. A thread counts once, told by its newest message from someone else.

### How a message is decided

One call per 10 messages, without tools, the text fenced as data. Per message the model answers what it is (about your work, asks you, reports a problem, decided, FYI), whether it needs you now or today, a reason, an action, and one sentence of fact about the linked item. The action is a skill of the linked item's tab, **reply**, **tell agent** (only for a linked item) or **open**; another falls back by rule: a decision tells the agent when linked, else opens; a linked message runs the item's case default; a question gets a reply; a problem the GitHub tab's debug skill, else Ask. The answer is kept per message version (an edit or a new reply asks again). Without the model, a mention or DM needs you today and a linked message stays quiet. Mentions and DMs go first, ahead of quiet Linear picks; one waiting for a later check gets the rules' answer meanwhile, so it reaches Home at once, and the model's replaces it. A new reply keeps what the thread linked to before.

The facts go to `knowledge.json`, the last 5 per PR or issue, and show under **From Slack** in its row's details.

### The Slack tab

**My work** (linked messages, mentions and DMs, without FYI), **Mentions** (mentions and DMs) or **All**, and a search. A violet line sums up what needs you, then the groups: About your work, Asks you, Reports a problem, Decided, FYI (collapsed at first). Each row shows the author, the channel, the age, "no mention" when only a link kept it, the text, the linked items (each jumps to its row on GitHub or Linear) and the model's reason. Its button:

- a skill: runs on the linked item whose tab has it, the way Home does (or goes to the agent already on it); without a linked item, in a new Claude tab with the thread;
- **reply**: a new Claude tab with the thread, asked to draft a reply to paste in Slack. Nothing is sent;
- **tell agent**: Herdr has no call to type into another pane, so the fact and the message's link are copied and the agent on the linked item shows. With no agent on it, the button opens the message;
- **open**: the message in Slack.

The ▾ beside the button lists each linked item's skills, **Draft a reply**, **Tell the agent** on each linked item with one, and **Open in Slack**. The thread handed to a new Claude tab is fenced as data, like the model's prompt. **×** hides a message until it changes. The ones that need you now or today show on Home with **Slack ↗**, and toast once per version. The tab's count is how many need you. Facts are kept only for PRs and issues still in flight.

### Privacy

The kept messages, their thread and the names in them go to the Claude model you picked, like PR and issue text. Nothing is sent to Slack: the watcher only reads. The token never shows in a log or the process list.

## Calendar

With a calendar address, each check also reads your calendar for today and tomorrow (the machine's days). Failures stay in the Calendar: GitHub, Linear and Slack go on.

### Set up

1. Copy your calendar's secret address in iCal format: in Google Calendar, Settings › your calendar › Integrate calendar › **Secret address in iCal format**; in Outlook, a published calendar's ICS link. `webcal://` works too.
2. Paste it in ⚙ settings › Calendar. The watcher fetches it before it is kept and shows the calendar's name and how many events it has. **Remove** deletes it.
3. Optional: your email as your invites list you, so events you declined stay out.

The Calendar tab shows once an address is saved, after Slack, on key 6 (⚙ General › Panel › **Show the Calendar tab** hides it).

### What it reads

The feed at most every 15 minutes, asking for changes only (ETag, Last-Modified); between fetches, and when one fails (a bad address, 404, a timeout, no calendar in the answer), the last calendar read is used, and the tab says what went wrong; one that can't be read at all is dropped and fetched again. Only recurring events and the ones that end within the days read are kept between checks. Today and tomorrow are the machine's days, in its time zone at each check; a time a DST change skips moves forward, one it repeats is the first. It reads events with their start and end (UTC, a time zone, all-day), duration, title, description, location, link, attendee count and organizer; daily and weekly repeats (interval, weekdays, count, until), skipped and moved occurrences. Cancelled events and the ones you declined are left out. Other repeats (monthly, yearly) show their first occurrence only.

### What each event does

Rules first:

- **Standup:** a title with standup, daily or sync-up runs **standup**: a new Claude tab in the shown space, with what changed since the standup before (or a day): your PRs and issues the watcher saw change, Linear moves, the agent runs the panel saw (each Claude tab from when it started working to done or blocked, with the PR or issue it is named after, kept a week in `agent-runs.json`) and the agent tabs open now, fenced as data. Claude writes Yesterday, Today and Blockers to paste.
- **Your work:** a title or description that names your Linear issues or PRs (their id, URL, `owner/repo#n`, branch or title, as Slack links them) runs the first one's case default skill, the way Home runs it; ▾ lists each linked item's skills.
- **Notes or a call:** opens the notes link in the description, else the call (Meet, Zoom, Teams); ▾ also has **Join the call**.
- **Otherwise** its own link. When the rules can't place an event, the model picks (standup, prepare, open, or nothing) with the calls the check has left after GitHub, Linear and Slack, one call per 10 events, kept per event version (its uid, sequence and LAST-MODIFIED, else a hash of what it says; not DTSTAMP, which Google changes on every export). Dismissals use the same version.

**Free blocks:** gaps of an hour or more between today's busy events, from now on, within 09:00 to 18:00 on weekdays, show as Focus time with your top Todo or In Progress Linear issue by priority and its picked skill (the model's pick, else the case default).

### The Calendar tab

**Today** or **Tomorrow** and a search. A summary line ("Daily standup in 14 min. Refinement at 14:00 has WEB-431, WEB-433. Free 16:00-18:00."), then **Next**, **Later today** (with the free blocks) and **Tomorrow**. Each row shows its time and how soon, the title, its length, attendee count and place, the linked items (each jumps to its row), the reason in violet, the button and its ▾ (also **Prepare in a new tab**). **×** hides a row until it changes.

### Home and toasts

Meetings starting within 30 minutes lead Home › Now with **Calendar ↗** and their button. A toast reminds of each one 10 minutes before. While you are in a meeting (a timed event, not shown as free, with someone besides you invited; a block of your own such as lunch or focus time never counts, busy or not), new toasts from Home, Slack and agents wait, and show as one ("3 updates while you were in Standup") once it ends. With Herdr closed, macOS notifications wait the same way and go out at the first check after the meeting, one as it was or several as one summary.

### Privacy

The secret address gives read access to your whole calendar. It sits in `calendar-url` in the Omnia data folder, readable only by you (600), never in a log or the process list; its state files keep only a hash of it. Only event titles, descriptions, times and attendee counts go to the model, never who is invited.

## Files

| Path          | What                                                                 |
| ------------- | -------------------------------------------------------------------- |
| `view.js`     | The Home tab: header, Now and Today, toasts, the skills it hands the watcher, the picks and alerts for the tabs |
| `alerts.js`   | What Home shows and toasts, the skills lists for the watcher, the picks file |
| `summary.js`  | The violet summary line of the GitHub, Linear, Slack and Calendar lists |
| `settings.js` | The AI bay in ⚙ General: Watch my work and Model                     |
| `knowledge.js` | The facts Slack adds about a PR or issue, the last 5 each           |
| `agent-runs.js` | The agent runs the panel saw, a week of them, for the standup       |
| `config.js`   | The saved setup, read safely by the panel and the watcher            |
| `client.js`   | The panel's I/O: watcher start and stop, its files                   |
| `service/`    | The watcher: GitHub through gh and Linear (`main.mjs`), PR changes (`watch.mjs`), issue changes (`watch-linear.mjs`), the AI's verdict and picks (`verdict.mjs`), Slack reads (`slack.mjs`), what Slack messages link to and keep (`watch-slack.mjs`), their verdict (`slack-verdict.mjs`), the ICS parser (`ics.mjs`), the calendar fetch (`calendar.mjs`), the day's events, links, actions, free blocks and meetings (`watch-calendar.mjs`), the model for events the rules can't place (`calendar-verdict.mjs`) |
| `../slack/`   | The Slack tab (`view.js`), its groups and filters (`messages.js`), the ⚙ Slack section (`settings.js`) and its I/O: token, channels, files (`client.js`) |
| `../calendar/` | The Calendar tab (`view.js`), its groups, Home's meetings, reminders, standup prompt and ▾ (`events.js`), toasts held in meetings (`hold.js`), the ⚙ Calendar section (`settings.js`) and its I/O: address, email, files (`client.js`) |
| `../ai/`      | Shared with On-call: headless claude, finding node, claude and gh, requests, heartbeat, models |

Data lives in the Omnia data folder under `hub/brain/`: `config.json` (with the watched Slack channels), `snapshot.json`, `linear-snapshot.json`, `alerts.json`, `verdicts.json`, `picks.json`, `skills.json`, `status.json`, and for Slack `slack-state.json` (where each source reads from, names), `slack.json`, `slack-verdicts.json` and `knowledge.json`, and for the calendar `calendar-source.json` (the last calendar read), `calendar-state.json` (when it was fetched), `calendar.json`, `calendar-verdicts.json` and `held-meeting.json` (the meeting notifications wait for); the panel's `agent-runs.json`. The Slack token is `hub/slack-token`, the calendar address `hub/calendar-url`.

Tests: `node --test tests/brain.test.js tests/slack.test.js tests/calendar.test.js`.
