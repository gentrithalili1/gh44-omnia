// Pure, so tests/ can load it.
// The task doc (03 §2.2): one hc doc per task, omnia.task.<id>, that changes at milestones only.
// The lead writes it with bin/omnia-task; Overview (slice 5.2) reads it. Shape:
// { id, title, objective, space, lead, steps: [{ title, state, owner, at? }],
//   decisions: [{ q, state: "open" | "answered", answer?, from?, by?, at }],
//   blockers: [{ what, from, at }], next, activity: [{ at, who, what, step, state }],
//   updated, updatedBy }
// Times are ISO strings in UTC; owners are addresses (t44) or "you". This file also holds the
// omnia-task CLI's argument parsing and its compare-and-set loop, so both are tested here.
import { getTaskDocName, DOC_NAME_MAX, DOCS } from "../store.js";

export const STEP_STATES = ["todo", "working", "needs", "done", "blocked"];
export const DECISION_STATES = ["open", "answered"];
// The lead's label that names its task: omnia.task=<id>.
export const TASK_LABEL = "omnia.task";
export const OWNER_YOU = "you";
export const OWNER_ME = "me";
// Activity keeps the newest step changes only; Overview folds it anyway.
export const ACTIVITY_MAX = 50;
// doc.set retries after a version conflict (03 §2.2: compare-and-set).
export const CONFLICT_RETRIES = 3;
const LEAD_NONE = "none";
const ADDRESS = /^(?:[a-z0-9_-]+\/)?t[0-9a-z]+$/;
const CHILD_NUMBER = /^[1-9][0-9]*$/;
const ID_PART = /[^a-z0-9_-]+/g;
const TASK_ID_MAX = DOC_NAME_MAX - DOCS.taskPrefix.length;

// What a step change says in the activity list ("finished: Audit the current system").
const STEP_VERBS = { todo: "reopened", working: "started", needs: "needs you on", done: "finished", blocked: "blocked on" };

/**
 * @typedef {"todo" | "working" | "needs" | "done" | "blocked"} StepState
 * @typedef {{ title: string, state: StepState, owner: string | null, at?: string }} TaskStep
 * @typedef {{ q: string, state: "open" | "answered", answer?: string, from?: string, by?: string, at: string }} TaskDecision
 * @typedef {{ what: string, from: string, at: string }} TaskBlocker
 * @typedef {{ at: string, who: string, what: string, step: number, state: StepState }} TaskActivity
 * @typedef {{ id: string, title: string, objective: string, space: string | null, lead: string, steps: TaskStep[], decisions: TaskDecision[], blockers: TaskBlocker[], next: string, activity: TaskActivity[], updated: string, updatedBy: string }} TaskDoc
 * @typedef {{ kind: "init", title: string, objective?: string, id?: string, lead?: string, space?: string | null }
 *   | { kind: "stepAdd", title: string, owner?: string | null, state?: StepState }
 *   | { kind: "stepSet", n: number, state?: StepState, owner?: string | null }
 *   | { kind: "next", text: string }
 *   | { kind: "decide", q: string, answer?: string }
 *   | { kind: "block", what: string, from?: string }
 *   | { kind: "unblock", n: number }} TaskOp
 * @typedef {{ address: string, parent?: string | null, labels?: Record<string, string> }} TerminalFacts
 */

/** @param {unknown} value */
const text = (value) => (typeof value === "string" ? value.trim() : "");

/** @param {{ value: unknown, what: string }} params */
const needText = ({ value, what }) => {
  const result = text(value);
  if (!result) throw new Error(`${what} is missing`);
  return result;
};

// An owner is an address (t44, or machine/t44), "you", or none.
/** @param {unknown} owner */
export const isOwner = (owner) => owner === null || owner === OWNER_YOU || (typeof owner === "string" && ADDRESS.test(owner));

/** @param {unknown} owner @returns {string | null} */
const needOwner = (owner) => {
  if (owner === undefined || owner === null || owner === "") return null;
  if (!isOwner(owner)) throw new Error(`owner "${owner}" is not an address (t44) or "you"`);
  return /** @type {string} */ (owner);
};

/** @param {unknown} state @returns {StepState} */
const needState = (state) => {
  if (!STEP_STATES.includes(/** @type {string} */ (state))) throw new Error(`state "${state}" is not one of ${STEP_STATES.join(", ")}`);
  return /** @type {StepState} */ (state);
};

/** @param {{ n: unknown, count: number, what: string }} params */
const needIndex = ({ n, count, what }) => {
  if (!Number.isInteger(n) || /** @type {number} */ (n) < 1 || /** @type {number} */ (n) > count) {
    throw new Error(count === 0 ? `there is no ${what} yet` : `${what} ${n} does not exist: pick 1 to ${count}`);
  }
  return /** @type {number} */ (n) - 1;
};

// A new task's id: its lead's address and the time, short enough for an hc doc name.
/** @param {{ terminal: string, now: number }} params */
export const makeTaskId = ({ terminal, now }) => {
  const who = String(terminal).toLowerCase().split("/").pop()?.replace(ID_PART, "-") || "task";
  const id = `${who}-${now.toString(36)}`.slice(0, TASK_ID_MAX);
  getTaskDocName(id);
  return id;
};

/** @param {{ id: string, lead: string, space?: string | null, at: string }} params @returns {TaskDoc} */
export const createTaskDoc = ({ id, lead, space = null, at }) => ({
  id, title: "", objective: "", space, lead, steps: [], decisions: [], blockers: [], next: "", activity: [], updated: at, updatedBy: lead,
});

// The doc as read from hc, with every list present (a doc another writer left partial still reads).
/** @param {unknown} value @returns {TaskDoc | null} */
export const readTaskDoc = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const doc = /** @type {Partial<TaskDoc>} */ (value);
  return {
    id: text(doc.id), title: text(doc.title), objective: text(doc.objective), space: doc.space ?? null, lead: text(doc.lead),
    steps: Array.isArray(doc.steps) ? doc.steps : [], decisions: Array.isArray(doc.decisions) ? doc.decisions : [],
    blockers: Array.isArray(doc.blockers) ? doc.blockers : [], next: text(doc.next),
    activity: Array.isArray(doc.activity) ? doc.activity : [], updated: text(doc.updated), updatedBy: text(doc.updatedBy),
  };
};

/** @param {{ doc: TaskDoc, entry: TaskActivity }} params */
const withActivity = ({ doc, entry }) => [...doc.activity, entry].slice(-ACTIVITY_MAX);

// One step: a state change records `at` when done and an activity line; an owner change alone does not.
/** @param {{ doc: TaskDoc, op: { n: number, state?: StepState, owner?: string | null }, at: string, actor: string }} params @returns {TaskDoc} */
const setStep = ({ doc, op, at, actor }) => {
  const index = needIndex({ n: op.n, count: doc.steps.length, what: "step" });
  const hasState = op.state !== undefined;
  const hasOwner = op.owner !== undefined;
  if (!hasState && !hasOwner) throw new Error("say a state or an owner for the step");
  const step = doc.steps[index];
  const state = hasState ? needState(op.state) : step.state;
  const owner = hasOwner ? needOwner(op.owner) : step.owner;
  /** @type {TaskStep} */
  const next = { title: step.title, state, owner };
  if (state === "done") next.at = state === step.state && step.at ? step.at : at;
  const steps = doc.steps.map((s, i) => (i === index ? next : s));
  if (state === step.state) return { ...doc, steps };
  const who = owner && owner !== OWNER_YOU ? owner : actor;
  const entry = { at, who, what: `${STEP_VERBS[state]}: ${step.title}`, step: op.n, state };
  return { ...doc, steps, activity: withActivity({ doc, entry }) };
};

// A decision: answering an open one with the same question closes it; a new one is open until answered.
/** @param {{ doc: TaskDoc, op: { q: string, answer?: string }, at: string, actor: string }} params @returns {TaskDoc} */
const decide = ({ doc, op, at, actor }) => {
  const q = needText({ value: op.q, what: "the question" });
  const answer = text(op.answer);
  const key = q.toLowerCase();
  const index = doc.decisions.findIndex((d) => d.state === "open" && text(d.q).toLowerCase() === key);
  if (index >= 0) {
    if (!answer) throw new Error(`"${q}" is already open: give its answer`);
    const decisions = doc.decisions.map((d, i) => (i === index ? { ...d, state: /** @type {const} */ ("answered"), answer, by: actor, at } : d));
    return { ...doc, decisions };
  }
  /** @type {TaskDecision} */
  const decision = answer ? { q, state: "answered", answer, by: actor, at } : { q, state: "open", from: actor, at };
  return { ...doc, decisions: [...doc.decisions, decision] };
};

/** @param {{ doc: TaskDoc | null, op: TaskOp, at: string, actor: string }} params @returns {TaskDoc} */
const applyOp = ({ doc, op, at, actor }) => {
  if (op.kind === "init") {
    const title = needText({ value: op.title, what: "the task's title" });
    const base = doc ?? createTaskDoc({ id: needText({ value: op.id, what: "the task's id" }), lead: text(op.lead) || actor, space: op.space ?? null, at });
    return { ...base, title, objective: op.objective === undefined ? base.objective : text(op.objective) };
  }
  if (!doc) throw new Error('there is no task yet: start one with omnia-task init "<title>"');
  switch (op.kind) {
    case "stepAdd": {
      /** @type {TaskStep} */
      const step = { title: needText({ value: op.title, what: "the step's title" }), state: op.state === undefined ? "todo" : needState(op.state), owner: needOwner(op.owner) };
      if (step.state === "done") step.at = at;
      return { ...doc, steps: [...doc.steps, step] };
    }
    case "stepSet":
      return setStep({ doc, op, at, actor });
    case "next":
      return { ...doc, next: text(op.text) };
    case "decide":
      return decide({ doc, op, at, actor });
    case "block": {
      const from = op.from === undefined ? actor : needOwner(op.from) ?? actor;
      return { ...doc, blockers: [...doc.blockers, { what: needText({ value: op.what, what: "the blocker" }), from, at }] };
    }
    case "unblock": {
      const index = needIndex({ n: op.n, count: doc.blockers.length, what: "blocker" });
      return { ...doc, blockers: doc.blockers.filter((_, i) => i !== index) };
    }
    default:
      throw new Error(`unknown task change: ${/** @type {{ kind?: unknown }} */ (op)?.kind}`);
  }
};

// Apply one change to a task doc (null: none yet, only init works) and stamp who and when.
/** @param {{ doc: unknown, op: TaskOp, at: string, actor: string }} params @returns {TaskDoc} */
export const applyTaskOp = ({ doc, op, at, actor }) => {
  if (!op || typeof op !== "object") throw new Error("no task change given");
  const next = applyOp({ doc: readTaskDoc(doc), op, at, actor: needText({ value: actor, what: "who changes the task" }) });
  return { ...next, updated: at, updatedBy: actor };
};

/** @param {unknown} error */
export const isConflict = (error) => {
  const e = /** @type {{ kind?: unknown, message?: unknown }} */ (error);
  return e?.kind === "conflict" || /is at version/.test(String(e?.message ?? ""));
};

// Read, apply, write with compare-and-set; on a version conflict read again and re-apply, up to
// CONFLICT_RETRIES times. `rpc(method, params)` is hc's JSON-RPC (bin/omnia-task, or a fake in tests);
// `pause(attempt)` waits before a retry, so writers that collided spread out (the caller owns timers).
/**
 * @param {{ rpc: (method: string, params: Record<string, unknown>) => Promise<any>, name: string, op: TaskOp, at: string, actor: string, retries?: number, pause?: (attempt: number) => Promise<void> }} params
 * @returns {Promise<{ doc: TaskDoc, version: number, isNew: boolean }>}
 */
export const updateTaskDoc = async ({ rpc, name, op, at, actor, retries = CONFLICT_RETRIES, pause = async () => {} }) => {
  for (let attempt = 0; ; attempt += 1) {
    if (attempt > 0) await pause(attempt);
    const current = await rpc("doc.get", { name });
    const version = Number(current?.version ?? 0);
    const doc = applyTaskOp({ doc: current?.value ?? null, op, at, actor });
    try {
      const written = await rpc("doc.set", { name, value: doc, version });
      return { doc, version: Number(written?.version ?? version + 1), isNew: !current?.value };
    } catch (error) {
      if (!isConflict(error) || attempt >= retries) throw error;
    }
  }
};

// The lead whose task an agent works on: itself when it carries a task, else the lead it was
// dragged to (omnia.lead, "none" means out of its hc parent), else its hc parent.
/** @param {TerminalFacts} self @returns {string | null} */
export const getLeadAddress = (self) => {
  const labels = self.labels ?? {};
  if (labels[TASK_LABEL]) return self.address;
  const dragged = text(labels["omnia.lead"]);
  if (dragged === LEAD_NONE) return null;
  return dragged || self.parent || null;
};

// The task id to work on: --task, the agent's own omnia.task label, else its lead's.
/** @param {{ explicit?: string | null, self?: TerminalFacts | null, lead?: TerminalFacts | null }} params @returns {string | null} */
export const getTaskId = ({ explicit = null, self = null, lead = null }) =>
  text(explicit) || text(self?.labels?.[TASK_LABEL]) || text(lead?.labels?.[TASK_LABEL]) || null;

// An owner as typed: "you", "me" (the agent running omnia-task), an address, or a child's number
// under the lead ("3" for 3 · task-doc), looked up in `terminals`.
/** @param {{ owner: string | null | undefined, actor: string, lead: string | null, terminals?: TerminalFacts[] }} params @returns {string | null | undefined} */
export const resolveOwner = ({ owner, actor, lead, terminals = [] }) => {
  if (owner === undefined || owner === null) return owner;
  const typed = text(owner).toLowerCase();
  if (typed === "" || typed === "none") return null;
  if (typed === OWNER_ME) return actor;
  if (!CHILD_NUMBER.test(typed)) return typed;
  const child = terminals.find((t) => t.labels?.["omnia.n"] === typed && (text(t.labels?.["omnia.lead"]) || t.parent) === lead);
  if (!child) throw new Error(`no child ${typed} under ${lead ?? "this agent"}`);
  return child.address;
};

// Whether an owner needs the terminal list to resolve (a child's number).
/** @param {string | null | undefined} owner */
export const isChildNumber = (owner) => typeof owner === "string" && CHILD_NUMBER.test(owner.trim());

/** @param {{ args: string[], name: string }} params */
const takeValue = ({ args, name }) => {
  const index = args.indexOf(name);
  if (index < 0) return { args, value: undefined };
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} takes a value`);
  return { args: [...args.slice(0, index), ...args.slice(index + 2)], value };
};

/** @param {string} value */
const toNumber = (value) => (CHILD_NUMBER.test(String(value ?? "")) ? Number(value) : Number.NaN);

/** @param {string[]} rest */
const noUnknownOptions = (rest) => {
  const option = rest.find((a) => a.startsWith("--"));
  if (option) throw new Error(`unknown option ${option} (see --help)`);
};

/**
 * @typedef {{ command: "help" } | { command: "show", task: string | null, isJson: boolean } | { command: "update", task: string | null, op: TaskOp }} TaskCommand
 */

// omnia-task's arguments → what to do. Throws with a message for the person on a bad call.
/** @param {string[]} argv @returns {TaskCommand} */
export const parseTaskArgs = (argv) => {
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) return { command: "help" };
  const taskOption = takeValue({ args: argv, name: "--task" });
  const task = taskOption.value ?? null;
  const [command, ...after] = taskOption.args;
  switch (command) {
    case "show": {
      const isJson = after.includes("--json");
      const rest = after.filter((a) => a !== "--json");
      noUnknownOptions(rest);
      if (rest.length > 0) throw new Error("show takes no arguments besides --json");
      return { command: "show", task, isJson };
    }
    case "init": {
      const objective = takeValue({ args: after, name: "--objective" });
      noUnknownOptions(objective.args);
      const [title, positional] = objective.args;
      if (!text(title)) throw new Error('init needs a title: omnia-task init "<title>" ["<objective>"]');
      if (objective.args.length > 2) throw new Error("init takes a title and an objective: quote each");
      const goal = objective.value ?? positional;
      return { command: "update", task, op: goal === undefined ? { kind: "init", title } : { kind: "init", title, objective: goal } };
    }
    case "step": {
      const owner = takeValue({ args: after, name: "--owner" });
      const state = takeValue({ args: owner.args, name: "--state" });
      noUnknownOptions(state.args);
      const [first, second, ...extra] = state.args;
      if (first === "add") {
        if (!text(second)) throw new Error('step add needs a title: omnia-task step add "<title>" [--owner <who>]');
        if (extra.length > 0) throw new Error("step add takes one title: quote it");
        /** @type {TaskOp} */
        const op = { kind: "stepAdd", title: second };
        if (owner.value !== undefined) op.owner = owner.value;
        if (state.value !== undefined) op.state = needState(state.value);
        return { command: "update", task, op };
      }
      const n = toNumber(first);
      if (Number.isNaN(n)) throw new Error(`step needs a number or "add", not "${first ?? ""}"`);
      const stateWord = second ?? state.value;
      if (extra.length > 0 || (second !== undefined && state.value !== undefined)) throw new Error("step <n> takes one state");
      if (stateWord === undefined && owner.value === undefined) throw new Error(`step ${n} needs a state (${STEP_STATES.join(", ")}) or --owner`);
      /** @type {TaskOp} */
      const op = { kind: "stepSet", n };
      if (stateWord !== undefined) op.state = needState(stateWord);
      if (owner.value !== undefined) op.owner = owner.value;
      return { command: "update", task, op };
    }
    case "next": {
      noUnknownOptions(after);
      return { command: "update", task, op: { kind: "next", text: after.join(" ") } };
    }
    case "decide": {
      noUnknownOptions(after);
      const [q, answer, ...extra] = after;
      if (!text(q)) throw new Error('decide needs a question: omnia-task decide "<question>" ["<answer>"]');
      if (extra.length > 0) throw new Error("decide takes a question and an answer: quote each");
      return { command: "update", task, op: answer === undefined ? { kind: "decide", q } : { kind: "decide", q, answer } };
    }
    case "block": {
      const from = takeValue({ args: after, name: "--from" });
      noUnknownOptions(from.args);
      const [what, ...extra] = from.args;
      if (!text(what)) throw new Error('block needs what blocks: omnia-task block "<what>" [--from <who>]');
      if (extra.length > 0) throw new Error("block takes one text: quote it");
      return { command: "update", task, op: from.value === undefined ? { kind: "block", what } : { kind: "block", what, from: from.value } };
    }
    case "unblock": {
      noUnknownOptions(after);
      const n = toNumber(after[0]);
      if (Number.isNaN(n) || after.length > 1) throw new Error("unblock needs the blocker's number: omnia-task unblock <n>");
      return { command: "update", task, op: { kind: "unblock", n } };
    }
    default:
      throw new Error(`unknown command "${command ?? ""}" (see --help)`);
  }
};

// The owner the op names, for the CLI to resolve before applying (a child's number, "me").
/** @param {TaskOp} op @returns {string | null | undefined} */
export const getOpOwner = (op) => {
  switch (op.kind) {
    case "stepAdd":
    case "stepSet":
      return op.owner;
    case "block":
      return op.from;
    case "init":
    case "next":
    case "decide":
    case "unblock":
      return undefined;
    default:
      throw new Error(`unknown task change: ${/** @type {{ kind?: unknown }} */ (op)?.kind}`);
  }
};

/** @param {{ op: TaskOp, owner: string | null | undefined }} params @returns {TaskOp} */
export const withOpOwner = ({ op, owner }) => {
  if (owner === undefined) return op;
  if (op.kind === "stepAdd" || op.kind === "stepSet") return { ...op, owner };
  if (op.kind === "block") return { ...op, from: owner ?? undefined };
  return op;
};

const STEP_MARKS = { todo: "[ ]", working: "[~]", needs: "[?]", done: "[x]", blocked: "[!]" };

// `omnia-task show`: the plan as plain text for a terminal.
/** @param {{ doc: unknown, name: string, version: number }} params */
export const formatTaskDoc = ({ doc, name, version }) => {
  const task = readTaskDoc(doc);
  if (!task) return `${name}: no task yet (v${version})`;
  const lines = [`${task.title || "(untitled)"}  ${name} v${version}`];
  if (task.objective) lines.push(task.objective);
  lines.push(`Plan updated ${task.updated} by ${task.updatedBy || task.lead}`, "", "Plan");
  if (task.steps.length === 0) lines.push('  no steps yet: omnia-task step add "<title>"');
  task.steps.forEach((s, i) => {
    const mark = STEP_MARKS[/** @type {StepState} */ (s.state)] ?? "[ ]";
    lines.push(`  ${i + 1}. ${mark} ${s.title}${s.owner ? ` · ${s.owner}` : ""}${s.at ? ` · ${s.at}` : ""}`);
  });
  const open = task.decisions.filter((d) => d.state === "open");
  const answered = task.decisions.filter((d) => d.state === "answered");
  if (open.length > 0) lines.push("", "Open questions", ...open.map((d) => `  - ${d.q}${d.from ? ` (from ${d.from})` : ""}`));
  if (task.blockers.length > 0) lines.push("", "Blockers", ...task.blockers.map((b, i) => `  ${i + 1}. ${b.what} (from ${b.from})`));
  if (task.next) lines.push("", `Next: ${task.next}`);
  if (answered.length > 0) lines.push("", "Decided", ...answered.map((d) => `  - ${d.q}: ${d.answer}`));
  return lines.join("\n");
};
