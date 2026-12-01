// What Slack said about a PR or Linear issue: the model's one-sentence facts from messages linked to
// it, the last few per item (brain/knowledge.json), for the row's details and the agent on it.
// Pure, so tests/ and the Node service can load it without Herdr.

// permalink: the message in Slack; channel: its name ("DM" for a direct message).
/** @typedef {{ fact: string, author: string, channel: string, permalink: string | null, at: string }} SlackFact */
// Facts per item url, oldest first.
/** @typedef {Record<string, SlackFact[]>} Knowledge */

const MAX_FACTS = 5;

// A fact from a message, added to every item it links to; the same fact from the same message once.
/** @param {{ knowledge: Knowledge, item: import("./service/watch-slack.mjs").SlackItem, fact: string }} params @returns {Knowledge} */
export function addKnowledge({ knowledge, item, fact }) {
  /** @type {SlackFact} */
  const entry = { fact, author: item.author, channel: item.isDm ? "DM" : item.channelName, permalink: item.permalink, at: item.at };
  const next = { ...knowledge };
  for (const link of item.links) {
    const facts = (next[link.url] ?? []).filter((f) => !(f.fact === fact && f.permalink === item.permalink));
    next[link.url] = [...facts, entry].slice(-MAX_FACTS);
  }
  return next;
}

// The facts kept on write: only those about work still in flight (the watcher's PRs and issues).
/** @param {{ knowledge: Knowledge, urls: string[] }} params @returns {Knowledge} */
export const pruneKnowledge = ({ knowledge, urls }) => Object.fromEntries(Object.entries(knowledge).filter(([url]) => urls.includes(url)));

/** @param {unknown} f @returns {f is SlackFact} */
const isFact = (f) => {
  const r = /** @type {Record<string, unknown>} */ (f && typeof f === "object" ? f : {});
  return typeof r.fact === "string" && typeof r.author === "string" && typeof r.channel === "string" && typeof r.at === "string"
    && (typeof r.permalink === "string" || r.permalink === null);
};

// knowledge.json read back safely: broken facts and items are dropped.
/** @param {unknown} saved @returns {Knowledge} */
export function readKnowledgeFile(saved) {
  const s = /** @type {Record<string, unknown>} */ (saved && typeof saved === "object" ? saved : {});
  const items = s.items && typeof s.items === "object" ? Object.entries(s.items) : [];
  return Object.fromEntries(items.filter(([, facts]) => Array.isArray(facts))
    .map(([url, facts]) => [url, /** @type {unknown[]} */ (facts).filter(isFact)])
    .filter(([, facts]) => facts.length > 0));
}
