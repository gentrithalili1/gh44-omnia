// Starting a new agent from the New agent box's request: omnia-work or omnia-child, then its name,
// lead label and section. Mixed into the Agents view (main.js).

import { run, notify, shared, exec } from "herdr";
import { listAgents, listTerminals, listPanes, listSpaces } from "./live.js";
import { getNewAgentSectionLabels } from "./views.js";
import { getLeadPrompt, LEAD_ROLE_LABEL } from "./leads.js";
import { getNameArgs, readNameReply, getWorkPromptArgs } from "./newAgent.js";
import { findStartAgent, readRowMatch, getLeadWaitMs, NEW_AGENT_WAIT_MS } from "./startMatch.js";
import { SHARED_KEYS } from "./stores.js";
import { OPEN_WORK, isLocal, toLabeledTerminals, applyLabels } from "./common.js";

// omnia-child (bin/) starts a child of the terminal in HC_TERMINAL_ID: a pane in that lead's tab,
// working in the lead's folder unless its options (getChildArgs) name another.
const START_CHILD = 'lead=$1 cwd=$2; shift 2; cd "$cwd" || exit 1; export HC_TERMINAL_ID=$lead; exec omnia-child --notify-lead "$@"';
const START_CHILD_MS = 120_000;
// How long omnia-work gets to open the work, and Haiku to name a new tab (ms).
const OPEN_WORK_MS = 180_000;
const NAME_MS = 60_000;
// How often a start looks for its new agent (ms).
const WAIT_EVERY_MS = 400;

/** @typedef {import("./common.js").NewAgentPlace} NewAgentPlace */

/** @typedef {import("./startMatch.js").StartMatch} StartMatch */

// The agent a start made (findStartAgent), from Herdr's live agents and spaces.
/** @param {{ known: string[], match: StartMatch }} params */
const findNewAgent = ({ known, match }) => findStartAgent({
  known, match, spaces: match.kind === "space" ? listSpaces() : [],
  agents: listAgents().map((a) => ({
    address: a.address, space: a.space ?? null, tab: a.tab ?? null, cwd: listPanes().find((p) => p.terminal === a.address)?.cwd ?? null, isLocal: isLocal(a.address),
  })),
});

export class StartsMethods {
  // A new agent: a Claude tab in its space, a new space on a machine, or a new space (a worktree,
  // or the repo's main checkout) that omnia-work opens; or a lead's child. The box worked out the
  // plan. task: your words, which name the agent and its branch; prompt: what Claude gets (the task
  // with its pasted images named by path). A lead's first message is the lead brief with the
  // prompt, so it leads from the start. A tab starts with the task's first words as its name; Haiku
  // names it a moment later. place: the custom view's section it lands in (placeNewAgent).
  /** @param {{ plan?: import("./newAgent.js").StartPlan | null, asLead?: boolean, lead?: string | null, childArgs?: string[], name: string, isNamed?: boolean, task?: string, prompt?: string, place?: NewAgentPlace | null }} params @param {import("gpui-kit").Context} cx */
  startNewAgent({ plan = null, asLead = false, lead = null, childArgs = [], name, isNamed = true, task = "", prompt = task, place = null }, cx) {
    const known = listAgents().map((a) => a.address);
    if (lead) {
      void this.startChild({ lead, name, task: prompt, childArgs }).then((address) => {
        if (address && place) void this.placeAgent({ address, place });
      }).catch((error) => this.reportStartError({ name, error }));
      return;
    }
    if (!plan) return;
    const first = asLead ? getLeadPrompt({ task: prompt, brief: this.leadBrief }) : prompt;
    switch (plan.kind) {
      case "machine": {
        const knownSpaces = listSpaces().map((x) => x.id);
        run("space.new", { name, machine: plan.machine, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        if (place) this.placeNewAgent({ known, match: { kind: "space", machine: plan.machine, name, knownSpaces }, place, cx });
        return;
      }
      case "tab": {
        const knownTabs = listSpaces().find((x) => x.id === plan.space)?.tabs.map((x) => x.id) ?? [];
        run("tab.new", { space: plan.space, name, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        /** @type {StartMatch} */
        const match = { kind: "tab", space: plan.space, knownTabs };
        if (asLead) this.labelNewLead({ known, match, rowId: null, cx });
        if (place) this.placeNewAgent({ known, match, place, cx });
        if (!isNamed && task) void this.autoName({ space: plan.space, knownTabs, from: name, task });
        return;
      }
      case "work":
        notify({ title: `Starting ${name}`, body: `${plan.what} · ${plan.how}`, level: "info" });
        // omnia-work gets your own words, for its repo pick and branch name: a lead's brief or the
        // images' paths would name the branch, so they go in --prompt.
        void this.openWork({
          name, args: [...plan.args, ...(asLead ? ["--lead"] : []), ...getWorkPromptArgs({ first, task })],
        }).then((folder) => {
          if (folder && place) this.placeNewAgent({ known, match: { kind: "folder", folder }, place, cx });
        }).catch((error) => this.reportStartError({ name, error }));
        return;
      default: {
        /** @type {never} */
        const unknownPlan = plan;
        return unknownPlan;
      }
    }
  }

  // A start that threw after it began: it says so.
  /** @param {{ name: string, error: unknown }} params */
  reportStartError({ name, error }) {
    notify({ title: `${name} may not have started`, body: error instanceof Error ? error.message : String(error), level: "error" });
  }

  // A lead just started (a tab, an Omnia row): its agent, matched exactly (match, or a row's folder
  // under rowId: waitForNewAgent), gets omnia.role=lead, so it wears the crown and is in the type
  // menu before it has agents. Herdr's start commands take no labels.
  /** @param {{ known: string[], match: StartMatch | null, rowId: string | null, cx: import("gpui-kit").Context }} params */
  labelNewLead({ known, match, rowId, cx }) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const address = await this.waitForNewAgent({ known, match, rowId, forMs: getLeadWaitMs({ rowId }), cx });
      if (!address) return;
      const r = await applyLabels([{ terminal: address, labels: [LEAD_ROLE_LABEL] }]);
      if (r.status === "failed") notify({ title: "Could not mark the new lead", body: `hc label failed for ${address}`, level: "warning" });
      cx.notify();
    });
  }

  // New agent… from a custom view's section: the start's agent, matched exactly (waitForNewAgent),
  // goes last in that section (views.js getNewAgentSectionLabels).
  /** @param {{ known: string[], match: StartMatch, place: NewAgentPlace, cx: import("gpui-kit").Context }} params */
  placeNewAgent({ known, match, place, cx }) {
    if (place.sectionId === null) return;
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      const address = await this.waitForNewAgent({ known, match, rowId: null, forMs: NEW_AGENT_WAIT_MS.watch, cx });
      if (!address) return;
      await this.placeAgent({ address, place });
      cx.notify();
    });
  }

  /** @param {{ address: string, place: NewAgentPlace }} params */
  async placeAgent({ address, place }) {
    const r = await applyLabels(getNewAgentSectionLabels({ terminal: address, ...place, terminals: toLabeledTerminals(listTerminals()) }));
    if (r.status === "failed") notify({ title: "Could not put the new agent in its section", body: `hc label failed for ${address}`, level: "warning" });
  }

  // The start's new agent (findStartAgent), looked for until forMs; null when it never shows or its
  // start failed. A row's match comes from gh44-omnia once it started the row.
  /** @param {{ known: string[], match: StartMatch | null, rowId: string | null, forMs: number, cx: import("gpui-kit").AsyncContext }} params */
  async waitForNewAgent({ known, match, rowId, forMs, cx }) {
    const until = Date.now() + forMs;
    let target = match;
    while (Date.now() < until) {
      if (!target && rowId) {
        const row = readRowMatch({ rowId, started: shared(SHARED_KEYS.rowStarted) });
        if (row.status === "failed") return null;
        if (row.status === "found") target = row.match;
      }
      if (!target && !rowId) return null;
      const address = target ? findNewAgent({ known, match: target }) : null;
      if (address) return address;
      await cx.sleep(WAIT_EVERY_MS);
    }
    return null;
  }

  // A child of a lead: omnia-child, run as if from the lead's terminal. Its pane opens in the lead's
  // tab; childArgs say where it works (the lead's folder, another repo's checkout, a worktree).
  // Resolves with the child's address (omnia-child prints it last), or null when it did not start.
  /** @param {{ lead: string, name: string, task: string, childArgs: string[] }} params @returns {Promise<string | null>} */
  async startChild({ lead, name, task, childArgs }) {
    const cwd = listPanes().find((p) => p.terminal === lead)?.cwd;
    if (!cwd) {
      notify({ title: `Could not start ${name}`, body: "Its lead's folder is unknown.", level: "error" });
      return null;
    }
    const args = [lead, cwd, ...childArgs, "--name", name, ...(task ? ["--", task] : [])];
    const r = await exec("zsh", ["-lc", START_CHILD, "omnia-child", ...args], { timeout: START_CHILD_MS }).catch(() => /** @type {null} */ (null));
    if (r?.code === 0) return r.stdout.trim().split("\n").pop()?.trim() || null;
    notify({ title: `Could not start ${name}`, body: r?.stderr?.trim() || "omnia-child is not on your PATH: run ./setup.sh", level: "error" });
    return null;
  }

  // Runs omnia-work in a login shell (for its PATH). It opens the space and Claude itself. Resolves
  // with the folder it printed; null when it failed.
  /** @param {{ name: string, args: string[] }} params @returns {Promise<string | null>} */
  async openWork({ name, args }) {
    const r = await exec("zsh", ["-lc", `${OPEN_WORK} "$@"`, OPEN_WORK, ...args], { timeout: OPEN_WORK_MS }).catch(() => null);
    if (r?.code === 0) return r.stdout.trim().split("\n")[0]?.trim() || null;
    notify({ title: `Could not start ${name}`, body: r?.stderr?.trim() || `${OPEN_WORK} is not on your PATH: run ./setup.sh`, level: "error" });
    return null;
  }

  // Haiku names a new tab from its task: the new tab in its space still called `from` (not one
  // that was there before, nor one someone renamed meanwhile) gets the name, and its agent too.
  async autoName({ space, knownTabs, from, task }) {
    const r = await exec("zsh", ["-lc", 'claude "$@" </dev/null', "claude", ...getNameArgs(task)], { timeout: NAME_MS }).catch(() => null);
    const name = r?.code === 0 ? readNameReply(r.stdout) : null;
    if (!name || name === from) return;
    const tab = listSpaces().find((x) => x.id === space)?.tabs.find((x) => !knownTabs.includes(x.id) && x.name === from);
    if (!tab) return;
    const agent = listAgents().find((a) => a.tab === tab.id);
    if (agent) await this.renameAgent({ address: agent.address, name });
    else run("tab.rename", { id: tab.id, name });
  }
}
