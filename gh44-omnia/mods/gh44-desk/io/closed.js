// Recently closed for the sidebar (lib/agents/closed.js, as gh44-agents reads it): finished Claude
// terminals from `hc ls --all`, each read once with `hc get` (a finished terminal never changes),
// and Reopen, which resumes the session with `claude --resume` where it was: a lead brings its
// team back under it. Thin: the model is lib/agents/closed.js.
import { hc, terminals, checking, exec } from "herdr";
import {
  getClosedModel, readClosedCandidates, getReopenPlan, getReopenArgs, readReopenedAddress, formatClosedAgo, getUntitledSessions, readSessionTitles,
} from "../lib/agents/closed.js";
import { getClosedRows } from "../model/sidebar.js";
import { readStore } from "./shared.js";

// How often the sidebar looks for newly closed agents.
export const CLOSED_EVERY_MS = 15_000;

/** @typedef {ReturnType<typeof getClosedModel>} ClosedModel */
/** @typedef {{ status: "done", count: number } | { status: "gone" } | { status: "failed", name: string, reason: string }} ReopenOutcome */

const TITLE_TIMEOUT_MS = 5_000;
// Prints "<session>\t<line>" per session given: its transcript's last /rename, else its last
// ai-title. A closed session's title stays, so each is read once.
const READ_TITLES = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
for s in "$@"; do
  f=$(ls "$dir"/projects/*/"$s".jsonl 2>/dev/null | head -1)
  [ -n "$f" ] || continue
  line=$(grep -h '"type":"custom-title"' "$f" | tail -1)
  [ -n "$line" ] || line=$(grep -h '"type":"ai-title"' "$f" | tail -1)
  [ -n "$line" ] && printf '%s\\t%s\\n' "$s" "$line"
done
exit 0`;

/** @type {Map<string, string>} session → title ("" when it has none) */
const titles = new Map();

// Round 8 item 7: the session titles of closed agents with no name, as the live list shows a
// lead by its session's title.
/** @param {string[]} sessions */
const readTitles = async (sessions) => {
  const wanted = sessions.filter((s) => !titles.has(s) && /^[A-Za-z0-9-]+$/.test(s));
  if (wanted.length === 0) return;
  try {
    const r = await exec("sh", ["-c", READ_TITLES, "sh", ...wanted], { timeout: TITLE_TIMEOUT_MS });
    const read = (r.code ?? 0) === 0 ? readSessionTitles(String(r.stdout ?? "")) : {};
    for (const s of wanted) titles.set(s, read[s] ?? "");
  } catch (error) {
    console.log(`gh44-desk: closed titles could not be read: ${error}`);
  }
};

const readLive = () => /** @type {any[]} */ (terminals() ?? []).filter((t) => (t.state ?? "live") === "live");

/**
 * The closed model and its rows. records: finished terminals already read, by address; kept
 * across calls and pruned to what hc still lists.
 * @param {{ records: Map<string, any> }} params
 * @returns {Promise<{ model: ClosedModel, rows: import("../model/sidebar.js").ClosedRow[] }>}
 */
export const readClosed = async ({ records }) => {
  const empty = { model: { agents: [], leads: [] }, rows: [] };
  if (checking()) return empty;
  const listed = await hc(["ls", "--all", "--json"]);
  if (listed.code !== 0) return empty;
  const wanted = readClosedCandidates(String(listed.stdout ?? ""));
  const keep = new Set(wanted);
  for (const address of [...records.keys()]) if (!keep.has(address)) records.delete(address);
  for (const address of wanted) {
    if (records.has(address)) continue;
    const got = await hc(["get", address, "--json"]);
    if (got.code === 0) records.set(address, JSON.parse(String(got.stdout ?? "{}")));
  }
  const now = Date.now();
  // Remove from list (round 6, a row's menu) hides a session here.
  const hiddenStore = readStore("closedHidden");
  const hidden = Array.isArray(hiddenStore) ? hiddenStore.filter((k) => typeof k === "string") : [];
  const all = [...readLive(), ...records.values()];
  await readTitles(getUntitledSessions(getClosedModel({ terminals: all, now, hidden })));
  const model = getClosedModel({ terminals: all, now, hidden, titles: Object.fromEntries(titles) });
  return { model, rows: getClosedRows(model, { now, formatAgo: formatClosedAgo }) };
};

/**
 * Reopen a closed agent and, for a lead, its team (scope all; one: only the lead, its row menu's
 * Reopen only the lead): each step resumes its session where it was, a child under its reopened lead.
 * @param {{ model: ClosedModel, address: string, scope?: "all" | "one" }} params @returns {Promise<ReopenOutcome>}
 */
export const reopenClosed = async ({ model, address, scope = "all" }) => {
  if (checking()) return { status: "gone" };
  const liveNames = readLive().map((t) => t.name).filter(Boolean);
  const plan = getReopenPlan({ model, address, scope, liveNames });
  if (plan.length === 0) return { status: "gone" };
  /** @type {Map<string, string>} old address → new one */
  const started = new Map();
  for (const step of plan) {
    const parent = step.parent ? started.get(step.parent) ?? null : null;
    const opened = await hc(getReopenArgs({ step, placement: { space: step.space, tab: step.tab }, parent }));
    const next = readReopenedAddress(String(opened.stdout ?? ""));
    if (opened.code !== 0 || !next) {
      const name = model.agents.find((a) => a.address === step.address)?.name ?? step.address;
      return { status: "failed", name, reason: String(opened.stderr || opened.stdout || "hc run failed.").trim().split("\n", 1)[0] };
    }
    started.set(step.address, next);
  }
  return { status: "done", count: started.size };
};
