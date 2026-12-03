// Context I/O for the panel: the focused agent, the quick check (Linear's API, gh and git in the
// agent's repo), the AI gather (service/gather.mjs, one run per click) and sending to the agent.
import { spaces, panes, agents, exec, appHome, readTextFile, run } from "herdr";
import { request as requestLinear } from "../linear.js";
import { findProgram, getDataFolder, lastLine, parseJson, NODE_PROBE, CLAUDE_PROBE, NODE_FLAGS, NO_NODE } from "../find-program.js";
import { toLinearContext, toGithubContext, toTicketContext, readGather } from "./state.js";

// Linear's ticket with what the Context tab shows about it.
const TICKET_QUERY = `query($id: String!) {
  issue(id: $id) {
    identifier title url
    state { name type }
    parent { identifier title url state { name } }
    comments(first: 50) { nodes { id body createdAt url user { name } } }
    relations(first: 20) { nodes { type relatedIssue { identifier title url state { name } } } }
    inverseRelations(first: 20) { nodes { type issue { identifier title url state { name } } } }
    attachments(first: 20) { nodes { title url sourceType } }
  }
}`;
const GITHUB_LIMIT = "20";
const GH_TIMEOUT_MS = 30_000;
const PULL_REQUEST_FIELDS = "number,title,url,state,isDraft,headRefName";
const ISSUE_FIELDS = "number,title,url,state";
// Hash, subject and date, split by FIELD_SEPARATOR (state.js).
const COMMIT_FORMAT = "--format=%H%x1f%s%x1f%cI";

// The focused agent: the shown space's shown tab, its space's branch, and where its terminal runs.
// terminal: the agent's address (isAgent), else the tab's terminal.
/** @typedef {{ spaceId: string, tabId: string, tabName: string, branch: string | null, folder: string | null, terminal: string | null, isAgent: boolean }} FocusedTab */

/** @returns {FocusedTab | null} */
export function readFocusedTab() {
  const space = spaces().find((s) => s.active);
  const tab = space?.tabs.find((tb) => tb.active);
  if (!space || !tab) return null;
  const tabPanes = panes().filter((p) => p.tab === tab.id && p.terminal);
  const agent = agents().find((a) => a.tab === tab.id);
  const pane = tabPanes.find((p) => p.pane === agent?.pane) ?? tabPanes.find((p) => p.focused) ?? tabPanes[0];
  return {
    spaceId: space.id, tabId: tab.id, tabName: tab.name, branch: space.branch ?? pane?.branch ?? null,
    folder: pane?.cwd ?? (space.folder || null), terminal: agent?.address ?? pane?.terminal ?? null, isAgent: Boolean(agent),
  };
}

// One program's output in the agent's repo; null when it failed or could not start.
/** @param {{ program: string, args: string[], folder: string }} params @returns {Promise<string | null>} */
async function readOutput({ program, args, folder }) {
  try {
    const r = await exec(program, args, { cwd: folder, timeout: GH_TIMEOUT_MS });
    return r.code === 0 ? r.stdout : null;
  } catch {
    return null;
  }
}

// The free check of a ticket: Linear's API, and gh and git in the agent's repo (folder). No AI.
/** @param {{ id: string, folder: string | null }} params @returns {Promise<import("./state.js").TicketContext>} */
export async function loadQuickCheck({ id, folder }) {
  const linear = requestLinear({ query: TICKET_QUERY, variables: { id } });
  /** @type {Promise<import("./state.js").GithubContext | import("./state.js").SourceError>} */
  const github = folder
    ? Promise.all([
      readOutput({ program: "gh", args: ["pr", "list", "--search", id, "--state", "all", "--json", PULL_REQUEST_FIELDS, "--limit", GITHUB_LIMIT], folder }),
      readOutput({ program: "gh", args: ["issue", "list", "--search", id, "--state", "all", "--json", ISSUE_FIELDS, "--limit", GITHUB_LIMIT], folder }),
      readOutput({ program: "git", args: ["log", "--all", "-i", `--grep=${id}`, COMMIT_FORMAT, "-n", GITHUB_LIMIT], folder }),
      readOutput({ program: "git", args: ["branch", "-r", "--format=%(refname:short)"], folder }),
    ]).then(([pullRequests, issues, commits, branches]) => toGithubContext({ id, pullRequests, issues, commits: commits ?? "", branches: branches ?? "" }))
    : Promise.resolve({ status: "error", reason: "failed", message: "This agent runs in no repo folder." });
  const [linearResult, githubContext] = await Promise.all([linear, github]);
  return toTicketContext({ id, linear: toLinearContext(linearResult), github: githubContext, checkedAt: Date.now() });
}

// ---------- AI gather ----------

/** @param {string} id */
const getGatherFile = (id) => `${getDataFolder()}/context/${id}.json`;
const getGatherScript = () => `${appHome()}/mods/gh44-omnia/context/service/gather.mjs`;
// The script stops claude itself after 3 minutes; this only catches a script that hangs.
const GATHER_EXEC_TIMEOUT_MS = 4 * 60_000;
const NO_CLAUDE = "Claude Code (claude) was not found. Install it to gather.";

/** @typedef {{ status: "error", reason: "timeout" | "noAnswer" | "failed", message: string }} GatherError */

// The saved gather of a ticket, or null.
/** @param {string} id @returns {Promise<import("./state.js").Gather | null>} */
export async function loadGather(id) {
  return readGather(parseJson(await readTextFile(getGatherFile(id))));
}

// One gather of a ticket in the agent's folder: waits for service/gather.mjs, which saves a finished one.
/**
 * @param {{ context: import("./state.js").TicketContext, folder: string }} params
 * @returns {Promise<GatherError | { status: "success", gather: import("./state.js").Gather }>}
 */
export async function runGather({ context, folder }) {
  const [node, claude] = await Promise.all([findProgram({ saved: null, probe: NODE_PROBE }), findProgram({ saved: null, probe: CLAUDE_PROBE })]);
  if (!node) return { status: "error", reason: "failed", message: NO_NODE };
  if (!claude) return { status: "error", reason: "failed", message: NO_CLAUDE };
  const links = context.github.status === "success" ? context.github.pullRequests.map((p) => p.url) : [];
  const args = [
    ...NODE_FLAGS, getGatherScript(), "--id", context.id, "--cwd", folder, "--home", getDataFolder(), "--claude", claude,
    ...(context.title ? ["--title", context.title] : []), ...(context.url ? ["--url", context.url] : []),
    ...links.flatMap((link) => ["--link", link]),
    ...(context.counts.linear === null ? [] : ["--linear-count", String(context.counts.linear)]),
    ...(context.counts.github === null ? [] : ["--github-count", String(context.counts.github)]),
  ];
  try {
    const r = await exec(node, args, { cwd: folder, timeout: GATHER_EXEC_TIMEOUT_MS });
    const outcome = parseJson(lastLine(r.stdout));
    if (outcome?.status === "success") {
      const gather = readGather(outcome.gather);
      if (gather) return { status: "success", gather };
    }
    if (outcome?.status === "error") return { status: "error", reason: outcome.reason ?? "failed", message: String(outcome.message ?? "The gather failed") };
    return { status: "error", reason: "failed", message: lastLine(r.stderr) || `The gather exited with ${r.code}` };
  } catch (error) {
    return { status: "error", reason: "failed", message: error instanceof Error ? error.message : String(error) };
  }
}

// ---------- send to agent ----------

// Focuses the agent's terminal and pastes the clipboard there, without Enter: the person sends it.
// The caller has put the text on the clipboard.
/** @param {FocusedTab} focusedTab @returns {boolean} */
export function pasteIntoAgent(focusedTab) {
  if (!focusedTab.terminal) return false;
  run(focusedTab.isAgent ? "agent.focus" : "pane.focus", { terminal: focusedTab.terminal });
  run("terminal.paste");
  return true;
}
