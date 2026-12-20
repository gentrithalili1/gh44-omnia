// Recently closed for the sidebar (lib/agents/closed.js, as gh44-agents reads it): finished Claude
// terminals from `hc ls --all`, each read once with `hc get` (a finished terminal never changes),
// and Restore, which resumes each session with `claude --resume`: a lead in a new tab of its space
// with its whole team under it (round 9, model/restore.js), then shown. Thin: the model is
// lib/agents/closed.js.
import { hc, terminals, checking, exec, panes, spaces } from "herdr";
import {
  getClosedModel, readClosedCandidates, getReopenPlan, getReopenArgs, getRejoinPlan, readReopenedAddress, formatClosedAgo, getUntitledSessions, readSessionTitles,
  getLiveSession, isReopenBusy,
} from "../lib/agents/closed.js";
import { getClosedRows } from "../model/sidebar.js";
import { getRestorePlacement, getShownPlacement } from "../model/restore.js";
import { getSlotMember } from "../model/paneHead.js";
import { readStore } from "./shared.js";
import { putOnStage } from "./stage.js";

// How often the sidebar looks for newly closed agents.
export const CLOSED_EVERY_MS = 15_000;

/** @typedef {ReturnType<typeof getClosedModel>} ClosedModel */
/** @typedef {{ status: "done", count: number } | { status: "gone" } | { status: "busy", name: string } | { status: "failed", name: string, reason: string }} ReopenOutcome */

// A restored lead goes on the stage once the world lists it: this often, this many times.
const STAGE_WAIT = { everyMs: 250, tries: 40 };
const LEAD_LABEL = "omnia.lead";
// Herdr's space and tab ids: a prefix and 32 hex digits.
const ID_HEX = 32;
const HEX = 16;
/** @param {"sp" | "tb"} prefix */
const newId = (prefix) => `${prefix}${Array.from({ length: ID_HEX }, () => Math.floor(Math.random() * HEX).toString(HEX)).join("")}`;
/** @type {Map<string, number>} session → when a Restore started it, so a second click does not start it twice */
const startedAt = new Map();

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

// Where a live agent shows now (its pane's or its slot's tab), for a sub agent restored under it.
/** @param {string} address */
const readShownPlacement = (address) => getShownPlacement({
  address, panes: /** @type {any[]} */ (panes() ?? []), spaces: /** @type {any[]} */ (spaces() ?? []), slotMemberOf: (p) => getSlotMember(/** @type {any} */ (p)),
});

/**
 * Restore a closed agent and, for a lead, its team (scope all; one: only the lead, its row menu's
 * Reopen only the lead). Each step resumes its own session (revive.session, revive.cwd,
 * revive.flags): the lead in a new tab of its space, each sub agent under its restored lead (hc
 * parent, its number) in the lead's tab, and the sub agents that run again on their own go back
 * under it (omnia.lead). A sub agent restored alone opens under its lead when that one runs. With
 * cx, the restored lead goes on the stage, so its team is laid out in its tab.
 * @param {{ model: ClosedModel, address: string, scope?: "all" | "one", cx?: any }} params @returns {Promise<ReopenOutcome>}
 */
export const reopenClosed = async ({ model, address, scope = "all", cx = null }) => {
  if (checking()) return { status: "gone" };
  const live = readLive();
  const plan = getReopenPlan({ model, address, scope, liveNames: live.map((t) => t.name).filter(Boolean) });
  if (plan.length === 0) return { status: "gone" };
  /** @param {string} old */
  const nameOf = (old) => model.agents.find((a) => a.address === old)?.name ?? old;
  const finishedAt = (/** @type {string} */ old) => model.agents.find((a) => a.address === old)?.finishedAt ?? 0;
  const steps = plan.map((step) => ({ session: step.session, finishedAt: finishedAt(step.address) }));
  const liveSessions = new Set(/** @type {string[]} */ (live.map(getLiveSession).filter((x) => x !== null)));
  if (isReopenBusy({ steps, liveSessions, startedAt })) return { status: "busy", name: nameOf(address) };
  const spaceIds = /** @type {any[]} */ (spaces() ?? []).map((s) => s.id);
  /** @type {Map<string, string>} old address → new one */
  const started = new Map();
  /** @type {Map<string, import("../model/restore.js").Placement>} old address → where it opened */
  const placed = new Map();
  for (const step of plan) {
    const parent = step.parent ? started.get(step.parent) ?? null : step.liveLead;
    const lead = step.parent ? placed.get(step.parent) ?? null : step.liveLead ? readShownPlacement(step.liveLead) : null;
    const placement = getRestorePlacement({ space: step.space, lead, spaceIds, newId });
    startedAt.set(step.session, Date.now());
    const opened = await hc(getReopenArgs({ step, placement, parent }));
    const next = readReopenedAddress(String(opened.stdout ?? ""));
    if (opened.code !== 0 || !next) {
      startedAt.delete(step.session);
      return { status: "failed", name: nameOf(step.address), reason: String(opened.stderr || opened.stdout || "hc run failed.").trim().split("\n", 1)[0] };
    }
    started.set(step.address, next);
    placed.set(step.address, placement);
  }
  for (const r of getRejoinPlan({ model, address, scope })) {
    const lead = started.get(r.lead);
    if (!lead) continue;
    const labeled = await hc(["label", r.address, `${LEAD_LABEL}=${lead}`, ...r.labels]);
    if (labeled.code !== 0) console.log(`gh44-desk: could not put ${r.address} back under ${lead}: ${String(labeled.stderr ?? "").trim()}`);
  }
  const top = started.get(plan[0].address) ?? null;
  if (top && cx) await stageWhenListed({ id: top, cx });
  return { status: "done", count: started.size };
};

// The restored lead on the stage, once the world lists it: Desk opens its team's tab and lays the
// team out there.
/** @param {{ id: string, cx: any }} params */
const stageWhenListed = async ({ id, cx }) => {
  for (let i = 0; i < STAGE_WAIT.tries; i += 1) {
    if (putOnStage({ id }).status === "shown") return;
    await cx.sleep(STAGE_WAIT.everyMs);
  }
  console.log(`gh44-desk: restored ${id} did not show up to go on the stage`);
};
