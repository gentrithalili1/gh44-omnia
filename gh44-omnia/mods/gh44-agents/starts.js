// Starting a new agent from the New agent box's request: omnia-work or omnia-child, then its name,
// lead label, section and pasted images. Mixed into the Agents view (main.js).

import { agents, terminals, panes, spaces, run, hc, notify, shared, exec } from "herdr";
import { getNewAgentSectionLabels } from "./views.js";
import { getLeadPrompt, LEAD_ROLE_LABEL } from "./leads.js";
import { getNameArgs, readNameReply, getWorkPromptArgs } from "./newAgent.js";
import { getMissedImages } from "./handover.js";
import { findStartAgent, readRowMatch, getLeadWaitMs, NEW_AGENT_WAIT_MS } from "./startMatch.js";
import { SHARED_KEYS } from "./stores.js";
import { OPEN_WORK, isLocal, toLabeledTerminals, applyLabels } from "./common.js";
import { removeImageFolder } from "./imageFolder.js";

// omnia-child (bin/) starts a child of the terminal in HC_TERMINAL_ID: a pane in that lead's tab,
// working in the lead's folder unless its options (getChildArgs) name another.
const START_CHILD = 'lead=$1 cwd=$2; shift 2; cd "$cwd" || exit 1; export HC_TERMINAL_ID=$lead; exec omnia-child --notify-lead "$@"';
const START_CHILD_MS = 120_000;
// How long omnia-work gets to open the work, and Haiku to name a new tab (ms).
const OPEN_WORK_MS = 180_000;
const NAME_MS = 60_000;
// The image on the macOS clipboard, from its file (argv 1).
const IMAGE_TO_CLIPBOARD = ["-e", "on run argv", "-e", "set the clipboard to (read (POSIX file (item 1 of argv)) as «class PNGf»)", "-e", "end run"];
// Handing images over: how long the new agent gets to show (a new worktree may install first) and
// to be idle at its prompt, how long each paste gets to show as [Image #n], how often it looks (ms),
// and how many ctrl+v presses an image gets.
const IMAGE_HANDOVER = { agentFor: NEW_AGENT_WAIT_MS.handover, idleSeconds: "120", pasteFor: 10_000, every: 400, pasteAttempts: 2 };

/** @typedef {import("./imageFolder.js").ImageDelivery} ImageDelivery */
/** @typedef {import("./common.js").NewAgentPlace} NewAgentPlace */

/** @typedef {import("./startMatch.js").StartMatch} StartMatch */

// The agent a start made (findStartAgent), from Herdr's live agents and spaces.
/** @param {{ known: string[], match: StartMatch }} params */
const findNewAgent = ({ known, match }) => findStartAgent({
  known, match, spaces: match.kind === "space" ? spaces() : [],
  agents: agents().map((a) => ({
    address: a.address, space: a.space ?? null, tab: a.tab ?? null, cwd: panes().find((p) => p.terminal === a.address)?.cwd ?? null, isLocal: isLocal(a.address),
  })),
});

export class StartsMethods {
  // A new agent: a Claude tab in its space, a new space on a machine, or a new space (a worktree,
  // or the repo's main checkout) that omnia-work opens; or a lead's child. The box worked out the
  // plan. A lead's first message is the lead brief with the task, so it leads from the start. A tab
  // starts with the task's first words as its name; Haiku names it a moment later. With pasted
  // images, it starts with no first message: deliverImages finds exactly that agent (the address
  // omnia-child prints, the tab's new tab, the folder omnia-work prints), pastes them, then sends it.
  // place: the custom view's section it lands in (placeNewAgent).
  /** @param {{ plan?: import("./newAgent.js").StartPlan | null, asLead?: boolean, lead?: string | null, childArgs?: string[], name: string, isNamed?: boolean, task?: string, images?: ImageDelivery | null, place?: NewAgentPlace | null }} params @param {import("gpui-kit").Context} cx */
  startNewAgent({ plan = null, asLead = false, lead = null, childArgs = [], name, isNamed = true, task = "", images = null, place = null }, cx) {
    const known = agents().map((a) => a.address);
    if (lead) {
      void this.startChild({ lead, name, task: images ? "" : task, childArgs }).then((address) => {
        if (images) this.deliverImages({ known, match: address ? { kind: "address", address } : null, rowId: null, images, cx });
        if (address && place) void this.placeAgent({ address, place });
      }).catch((error) => this.reportStartError({ name, error, images }));
      return;
    }
    if (!plan) return;
    const prompt = asLead ? getLeadPrompt({ task: images ? images.text : task, brief: this.leadBrief }) : images?.text ?? task;
    const first = images ? "" : prompt;
    switch (plan.kind) {
      case "machine": {
        const knownSpaces = spaces().map((x) => x.id);
        run("space.new", { name, machine: plan.machine, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        if (place) this.placeNewAgent({ known, match: { kind: "space", machine: plan.machine, name, knownSpaces }, place, cx });
        return;
      }
      case "tab": {
        const knownTabs = spaces().find((x) => x.id === plan.space)?.tabs.map((x) => x.id) ?? [];
        run("tab.new", { space: plan.space, name, argv: ["claude"], ...(first ? { task: first } : {}), focus: false });
        /** @type {StartMatch} */
        const match = { kind: "tab", space: plan.space, knownTabs };
        if (images) this.deliverImages({ known, match, rowId: null, images: { ...images, text: prompt }, cx });
        if (asLead) this.labelNewLead({ known, match, rowId: null, cx });
        if (place) this.placeNewAgent({ known, match, place, cx });
        if (!isNamed && task) void this.autoName({ space: plan.space, knownTabs, from: name, task });
        return;
      }
      case "work":
        notify({ title: `Starting ${name}`, body: `${plan.what} · ${plan.how}`, level: "info" });
        // omnia-work gets your own words, for its repo pick and branch name: a lead's brief would name
        // every lead's branch you-are-a-lead-now, so it goes in --prompt. With images Claude opens
        // without a message (--prompt-later); its note for Claude, if any, goes after the task.
        void this.openWork({
          name, args: [...plan.args, ...(asLead ? ["--lead"] : []), ...getWorkPromptArgs({ first, task, images: images ? images.text : null })],
        }).then((opened) => {
          /** @type {StartMatch | null} */
          const match = opened ? { kind: "folder", folder: opened.folder } : null;
          if (match && place) this.placeNewAgent({ known, match, place, cx });
          if (!images) return;
          const text = opened?.note ? `${prompt}\n\n${opened.note}` : prompt;
          this.deliverImages({ known, match, rowId: null, images: { ...images, text }, cx });
        }).catch((error) => this.reportStartError({ name, error, images }));
        return;
      default: {
        /** @type {never} */
        const unknownPlan = plan;
        return unknownPlan;
      }
    }
  }

  // A start that threw after it began: it says so, and its image folder goes.
  /** @param {{ name: string, error: unknown, images: ImageDelivery | null }} params */
  reportStartError({ name, error, images }) {
    notify({ title: `${name} may not have started`, body: error instanceof Error ? error.message : String(error), level: "error" });
    if (images) void removeImageFolder(images.dir);
  }

  // A lead just started (a tab, an Omnia row): its agent, matched exactly like a start's images
  // (match, or a row's folder under rowId: waitForNewAgent), gets omnia.role=lead, so it wears the
  // crown and is in the type menu before it has agents. Herdr's start commands take no labels.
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
    const r = await applyLabels(getNewAgentSectionLabels({ terminal: address, ...place, terminals: toLabeledTerminals(terminals()) }));
    if (r.status === "failed") notify({ title: "Could not put the new agent in its section", body: `hc label failed for ${address}`, level: "warning" });
  }

  // A start's pasted images reach its new agent, matched exactly (match; a row's from the folder
  // gh44-omnia reports in SHARED_KEYS.rowStarted under rowId): once it is idle at its prompt, each image
  // goes on the clipboard and is pasted (ctrl+v) until Claude shows it as [Image #n]; each file is
  // deleted once pasted, and the clipboard's text comes back. One delivery at a time holds the
  // clipboard (pasteQueue). Then the task is sent. Whatever happens, the folder goes, the task is
  // sent when the agent is there, and a warning names the images Claude did not get.
  /** @param {{ known: string[], match: import("./handover.js").AgentMatch | null, rowId: string | null, images: ImageDelivery, cx: import("gpui-kit").Context }} params */
  deliverImages({ known, match, rowId, images, cx }) {
    cx.spawn(async (/** @type {import("gpui-kit").AsyncContext} */ cx) => {
      let delivered = 0;
      /** @type {string | null} */
      let failure = null;
      try {
        const address = await this.waitForNewAgent({ known, match, rowId, cx });
        if (!address) {
          failure = "the new agent did not show up, so its task was not sent either.";
          return;
        }
        const idle = await hc(["wait", address, "--timeout", IMAGE_HANDOVER.idleSeconds]).catch(() => null);
        if (idle?.code !== 0) failure = "Claude was not ready in time.";
        else {
          const paste = async () => {
            const saved = cx.read_from_clipboard();
            try {
              for (const [i, image] of images.images.entries()) {
                const file = images.files[i];
                const copied = await exec("osascript", [...IMAGE_TO_CLIPBOARD, file]).catch(() => null);
                await exec("rm", ["-f", file]).catch(() => null);
                if (copied?.code !== 0) return "the image could not be put on the clipboard.";
                // Claude's input can lag behind its idle state: one more ctrl+v before giving up.
                let isShown = false;
                for (let attempt = 0; attempt < IMAGE_HANDOVER.pasteAttempts && !isShown; attempt += 1) {
                  const pasted = await hc(["keys", address, "ctrl+v"]).catch(() => null);
                  isShown = pasted?.code === 0 && await this.waitForOutput({ address, text: `[Image #${image.as}]`, cx });
                }
                if (!isShown) return "Claude did not show the pasted image.";
                delivered += 1;
              }
              return null;
            } finally {
              if (saved !== undefined) cx.write_to_clipboard(saved);
            }
          };
          /** @type {Promise<string | null>} */
          const turn = (this.pasteQueue ?? Promise.resolve()).then(paste);
          // The next delivery waits for this one, whatever its outcome.
          this.pasteQueue = turn.catch(() => null);
          failure = await turn.catch((error) => `the paste failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (images.text) {
          const sent = await hc(["send", address, images.text]).catch(() => null);
          if (sent?.code !== 0) notify({ title: "The task did not reach Claude", body: `hc send failed for ${address}`, level: "warning" });
        }
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      } finally {
        await removeImageFolder(images.dir);
        if (failure || delivered < images.images.length) {
          notify({
            title: "Pasted images did not reach Claude",
            body: `${getMissedImages({ images: images.images, delivered })}: ${failure ?? "not pasted."}`, level: "warning",
          });
        }
      }
    });
  }

  // The start's new agent (findStartAgent), looked for until IMAGE_HANDOVER.agentFor; null when it
  // never shows or its start failed. A row's match comes from gh44-omnia once it started the row.
  /** @param {{ known: string[], match: StartMatch | null, rowId: string | null, forMs?: number, cx: import("gpui-kit").AsyncContext }} params */
  async waitForNewAgent({ known, match, rowId, forMs = IMAGE_HANDOVER.agentFor, cx }) {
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
      await cx.sleep(IMAGE_HANDOVER.every);
    }
    return null;
  }

  // Whether an agent's screen shows text within IMAGE_HANDOVER.pasteFor (hc read, looked at every so often).
  /** @param {{ address: string, text: string, cx: import("gpui-kit").AsyncContext }} params */
  async waitForOutput({ address, text, cx }) {
    const until = Date.now() + IMAGE_HANDOVER.pasteFor;
    while (Date.now() < until) {
      const r = await hc(["read", address]).catch(() => null);
      if (r?.code === 0 && r.stdout.includes(text)) return true;
      await cx.sleep(IMAGE_HANDOVER.every);
    }
    return false;
  }

  // A child of a lead: omnia-child, run as if from the lead's terminal. Its pane opens in the lead's
  // tab; childArgs say where it works (the lead's folder, another repo's checkout, a worktree).
  // Resolves with the child's address (omnia-child prints it last), or null when it did not start.
  /** @param {{ lead: string, name: string, task: string, childArgs: string[] }} params @returns {Promise<string | null>} */
  async startChild({ lead, name, task, childArgs }) {
    const cwd = panes().find((p) => p.terminal === lead)?.cwd;
    if (!cwd) {
      notify({ title: `${name} did not start`, body: "Its lead's folder is unknown.", level: "error" });
      return null;
    }
    const args = [lead, cwd, ...childArgs, "--name", name, ...(task ? ["--", task] : [])];
    const r = await exec("zsh", ["-lc", START_CHILD, "omnia-child", ...args], { timeout: START_CHILD_MS }).catch(() => /** @type {null} */ (null));
    if (r?.code === 0) return r.stdout.trim().split("\n").pop()?.trim() || null;
    notify({ title: `${name} did not start`, body: r?.stderr?.trim() || "omnia-child is not on your PATH: run ./setup.sh", level: "error" });
    return null;
  }

  // Runs omnia-work in a login shell (for its PATH). It opens the space and Claude itself. Resolves
  // with the folder it printed and, with --prompt-later, its note for Claude (the lines after it);
  // null when it failed.
  /** @param {{ name: string, args: string[] }} params @returns {Promise<{ folder: string, note: string } | null>} */
  async openWork({ name, args }) {
    const r = await exec("zsh", ["-lc", `${OPEN_WORK} "$@"`, OPEN_WORK, ...args], { timeout: OPEN_WORK_MS }).catch(() => null);
    if (r?.code === 0) {
      const [folder = "", ...note] = r.stdout.trim().split("\n");
      return { folder: folder.trim(), note: note.join("\n").trim() };
    }
    notify({ title: `${name} did not start`, body: r?.stderr?.trim() || `${OPEN_WORK} is not on your PATH: run ./setup.sh`, level: "error" });
    return null;
  }

  // Haiku names a new tab from its task: the new tab in its space still called `from` (not one
  // that was there before, nor one someone renamed meanwhile) gets the name, and its agent too.
  async autoName({ space, knownTabs, from, task }) {
    const r = await exec("zsh", ["-lc", 'claude "$@" </dev/null', "claude", ...getNameArgs(task)], { timeout: NAME_MS }).catch(() => null);
    const name = r?.code === 0 ? readNameReply(r.stdout) : null;
    if (!name || name === from) return;
    const tab = spaces().find((x) => x.id === space)?.tabs.find((x) => !knownTabs.includes(x.id) && x.name === from);
    if (!tab) return;
    const agent = agents().find((a) => a.tab === tab.id);
    if (agent) await this.renameAgent({ address: agent.address, name });
    else run("tab.rename", { id: tab.id, name });
  }
}
