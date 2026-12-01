// The Slack tab's view of the watcher's Slack items: which ones a view and search show, the groups
// they sit in, the ones that need you for Home and the tab's badge, and what a row's actions and ▾ menu run.
// Pure, so tests/ can load it without Herdr.
import { fence, DATA_RULE } from "../brain/service/verdict.mjs";

/** @typedef {import("../brain/service/watch-slack.mjs").SlackItem} SlackItem */
/** @typedef {import("../brain/service/slack-verdict.mjs").SlackIntent} SlackIntent */
/** @typedef {import("../brain/alerts.js").Dismissal} Dismissal */
/** @typedef {"mine" | "mentions" | "all"} SlackViewId */

/** @type {{ id: SlackViewId, label: string }[]} */
export const SLACK_VIEWS = [
  { id: "mine", label: "My work" },
  { id: "mentions", label: "Mentions" },
  { id: "all", label: "All" },
];
/** @type {{ id: SlackIntent, label: string }[]} */
const SLACK_GROUPS = [
  { id: "aboutWork", label: "About your work" },
  { id: "asksYou", label: "Asks you" },
  { id: "problem", label: "Reports a problem" },
  { id: "decided", label: "Decided" },
  { id: "fyi", label: "FYI" },
];

/** @param {unknown} value @returns {SlackViewId} */
export const readSlackView = (value) => SLACK_VIEWS.find((v) => v.id === value)?.id ?? "mine";

/** @param {SlackItem} item */
const isToMe = (item) => item.why === "mention" || item.why === "dm";

/** @param {{ item: SlackItem, dismissed: Dismissal[] }} params */
const isDismissed = ({ item, dismissed }) => dismissed.some((d) => d.id === item.id && d.version === item.version);

/** @param {{ item: SlackItem, view: SlackViewId }} params */
const isInView = ({ item, view }) => {
  switch (view) {
    // Your work and what asks you; FYI only shows under All.
    case "mine": return (item.links.length > 0 || isToMe(item)) && item.verdict?.intent !== "fyi";
    case "mentions": return isToMe(item);
    case "all": return true;
    default: {
      /** @type {never} */
      const unknownView = view;
      return unknownView;
    }
  }
};

/** @param {{ item: SlackItem, search: string }} params */
const isFound = ({ item, search }) => {
  const words = search.trim().toLowerCase();
  if (!words) return true;
  const haystack = [item.text, item.author, `#${item.channelName}`, ...item.links.map((l) => l.ref), item.verdict?.reason ?? ""].join(" ").toLowerCase();
  return haystack.includes(words);
};

/** @param {SlackItem[]} items */
const newestFirst = (items) => [...items].sort((a, b) => Number(b.ts) - Number(a.ts));

// The items a view shows, matching the search and not closed with × (until a new version), newest first.
/** @param {{ items: SlackItem[], view: SlackViewId, search: string, dismissed: Dismissal[] }} params @returns {SlackItem[]} */
export const filterSlackItems = ({ items, view, search, dismissed }) => newestFirst(items
  .filter((item) => isInView({ item, view }) && isFound({ item, search }) && !isDismissed({ item, dismissed })));

// An item's group: the model's intent; before a verdict, a mention or DM asks you, else it is about your work.
/** @param {SlackItem} item @returns {SlackIntent} */
const getSlackIntent = (item) => item.verdict?.intent ?? (item.why === "linked" ? "aboutWork" : "asksYou");

// The groups with any items, in SLACK_GROUPS order, each keeping the order given.
/** @param {SlackItem[]} items */
export const groupSlackItems = (items) => SLACK_GROUPS
  .map((group) => ({ ...group, items: items.filter((item) => getSlackIntent(item) === group.id) }))
  .filter((group) => group.items.length > 0);

// What Home shows of Slack and the tab's badge counts: needs-you items, not dismissed, newest first.
/** @param {{ items: SlackItem[], dismissed: Dismissal[] }} params @returns {{ now: SlackItem[], today: SlackItem[] }} */
export function getSlackNeedsYou({ items, dismissed }) {
  const shown = newestFirst(items.filter((item) => item.verdict?.needsYou && !isDismissed({ item, dismissed })));
  return { now: shown.filter((i) => i.verdict?.urgency === "now"), today: shown.filter((i) => i.verdict?.urgency === "today") };
}

// ---------- actions ----------

// The thread as a new Claude tab reads it (a reply to draft, a skill to run): where, who, the
// messages before and the newest, and the link. Other people's names and text are fenced as data.
/** @param {SlackItem} item */
export const getThreadText = (item) => [
  `A Slack thread${item.permalink ? ` (${item.permalink})` : ""}. ${DATA_RULE}`,
  `Where: ${fence(item.isDm ? "DM" : `#${item.channelName}`)}`,
  ...item.context.map((text) => `Earlier: ${fence(text)}`),
  `Newest, from ${fence(item.author)}: ${fence(item.text)}`,
].join("\n");

/** @typedef {import("../brain/service/watch-slack.mjs").SlackLink} SlackLink */
/** @typedef {import("../brain/service/verdict.mjs").SkillLists} SkillLists */

/** @param {{ link: SlackLink, skills: SkillLists }} params */
const tabNames = ({ link, skills }) => (link.kind === "issue" ? skills.linear : skills.github).names;

// The linked item a skill runs on: the first whose tab has the skill; else the first linked one.
/** @param {{ links: SlackLink[], skill: string, skills: SkillLists }} params @returns {SlackLink | null} */
export const pickLinkForSkill = ({ links, skill, skills }) => links.find((link) => tabNames({ link, skills }).includes(skill)) ?? links[0] ?? null;

// What a ▾ menu entry runs, as the menu hands it back to the row: "skill|<skill>|<item url>",
// "reply", "tellAgent|<item url>".
/** @typedef {{ kind: "skill", skill: string, url: string } | { kind: "reply" } | { kind: "tellAgent", url: string }} SlackEntry */
const ENTRY_SEPARATOR = "|";

/** @param {SlackEntry} entry */
export const toSlackEntry = (entry) => {
  switch (entry.kind) {
    case "skill": return ["skill", entry.skill, entry.url].join(ENTRY_SEPARATOR);
    case "reply": return "reply";
    case "tellAgent": return ["tellAgent", entry.url].join(ENTRY_SEPARATOR);
    default: {
      /** @type {never} */
      const unknownKind = entry;
      return unknownKind;
    }
  }
};

/** @param {string} text @returns {SlackEntry | null} */
export const readSlackEntry = (text) => {
  const [kind, first = "", ...rest] = text.split(ENTRY_SEPARATOR);
  if (kind === "reply") return { kind: "reply" };
  if (kind === "tellAgent" && first) return { kind: "tellAgent", url: [first, ...rest].join(ENTRY_SEPARATOR) };
  if (kind === "skill" && first && rest.length > 0) return { kind: "skill", skill: first, url: rest.join(ENTRY_SEPARATOR) };
  return null;
};

// A Slack row's ▾ menu: each linked item's skills (labeled with the item), then reply, tell the
// agent on each linked item that has one, and open in Slack.
/**
 * @param {{ item: SlackItem, skills: SkillLists, agentUrls: string[] }} params
 * @returns {import("../row-action.js").RowMenuSection[]}
 */
export function getSlackMenu({ item, skills, agentUrls }) {
  /** @param {{ entry: string, label: string, icon: string, url?: string | null }} params @returns {import("../row-action.js").RowMenuItem} */
  const toItem = ({ entry, label, icon, url = null }) => ({ kind: "linkEntry", entry, label, icon, tip: label, url, key: null, reason: null });
  const skillItems = item.links.flatMap((link) => tabNames({ link, skills })
    .map((skill) => toItem({ entry: toSlackEntry({ kind: "skill", skill, url: link.url }), label: `${skill} · ${link.ref}`, icon: "play" })));
  const actions = [
    toItem({ entry: toSlackEntry({ kind: "reply" }), label: "Draft a reply", icon: "play" }),
    ...item.links.filter((link) => agentUrls.includes(link.url))
      .map((link) => toItem({ entry: toSlackEntry({ kind: "tellAgent", url: link.url }), label: `Tell the agent on ${link.ref}`, icon: "resume" })),
    ...(item.permalink ? [toItem({ entry: "open", label: "Open in Slack", icon: "link", url: item.permalink })] : []),
  ];
  return [
    ...(skillItems.length > 0 ? [{ id: /** @type {const} */ ("suggested"), title: null, items: skillItems }] : []),
    { id: /** @type {const} */ ("links"), title: null, items: actions },
  ];
}
