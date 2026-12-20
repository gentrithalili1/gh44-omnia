// Answer in Clean: four variants over five cases. Static spike, no Desk code. Each answer is logged
// as the hc call Desk would make on the agent's terminal (Claude Code's own keys, as the terminal).

const VARIANTS = [
  {
    id: "card", name: "A · Ask card",
    lead: "Today's ochre block, finished: everything Claude asks is drawn in the transcript where it happened, with every option, its description and the Other field in the card.",
    points: [
      "Closest to today: the block you know, without the Open in terminal fallback.",
      "Reads well when you scroll back: the question sits in the story of the session.",
      "The input below stays a plain message box; the card takes the keyboard while it waits.",
      "A long diff or 4 options make the card tall, and it can scroll out of view.",
    ],
  },
  {
    id: "dock", name: "B · Answer dock", isPick: true,
    lead: "Clean's input becomes the answer while the agent waits: the question, its options and the command sit where your hands already are, and what you type is your own answer.",
    points: [
      "The keyboard is already in Clean's input: digits answer, typing is the Other answer or the reason for a deny. No focus to move, no mode.",
      "The transcript stays as it was, with one ochre line where the agent stopped.",
      "Scales: a diff scrolls inside the dock, several questions get tabs in it.",
      "Recommended: the fewest steps for the common case (one key) and the rare one (type a sentence).",
    ],
  },
  {
    id: "sheet", name: "C · Pane sheet",
    lead: "A sheet rises over the transcript in this pane only. Room for a full diff and for several questions as steps, with a review before Submit.",
    points: [
      "The most room: big diffs and multi-question forms read like a form, not a menu.",
      "esc hides the sheet to read the transcript; a bar brings it back. Deny is its own key.",
      "Covers the transcript you may want to read before you answer.",
      "Feels heavy for a one-key Allow.",
    ],
  },
  {
    id: "strip", name: "D · Strip",
    lead: "One line over the input: what waits and its answers as chips. Details and the diff open on demand.",
    points: [
      "Densest: the transcript keeps almost all its room.",
      "Fast for Allow and short options; long options and descriptions get cut.",
      "Several questions and diffs need the details row, one more step.",
      "Easy to miss when you only glance at the pane.",
    ],
  },
];

const CASES = [
  { id: "bash", name: "Bash permission" },
  { id: "edit", name: "Edit permission" },
  { id: "question", name: "Question" },
  { id: "multi", name: "Multi-select" },
  { id: "several", name: "Several questions" },
];

const AGENTS = {
  t43: { name: "2 · clean-view", meta: "6m · 61k ctx" },
  t45: { name: "4 · directions", meta: "1m · 48k ctx" },
  t44: { name: "3 · task-doc", meta: "2m · 37k ctx" },
  t41: { name: "Omnia redesign", meta: "lead · 4 sub agents · 92k ctx" },
};

const DATA = {
  bash: {
    kind: "permission", t: "t43", tool: "Bash",
    title: "Bash command",
    desc: "Run the read-view parser on a large transcript",
    command: "python3 ~/Code/Gentrit/gh44-omnia-spikes/read-view/readview.py \\\n  --session 7f3e2c1a --blocks prompt,reply",
    why: "This command reads a file outside the worktree",
    session: "Allow python3 for this session",
    say: "I'll time the parser on a 2 MB transcript before wiring it into Clean.",
  },
  edit: {
    kind: "permission", t: "t45", tool: "Edit",
    title: "Edit file",
    desc: "docs/redesign/03-directions.md",
    diff: [
      ["file", "docs/redesign/03-directions.md", "+2 −1"],
      ["ctx", "## 4. Clean view"],
      ["ctx", ""],
      ["del", "A question or a permission sends you to the terminal."],
      ["add", "A question or a permission is answered in Clean: its options,"],
      ["add", "keys 1–9, ↵ and esc, and your own words in the input."],
      ["ctx", ""],
    ],
    why: null,
    session: "Allow all edits this session",
    say: "Updating the Clean section of the directions doc to match the new answer flow.",
  },
  question: {
    kind: "question", t: "t44", header: "Task doc",
    question: "Where should omnia-task keep the task doc?",
    options: [
      { label: "hc doc", desc: "omnia.task.<id>, read live by Desk" },
      { label: "JSON file", desc: "In the worktree, next to the code" },
    ],
    say: "Plan: one doc per task, written with compare-and-set so a lead and the UI never overwrite each other.",
  },
  multi: {
    kind: "multi", t: "t44", header: "Checks",
    question: "Which checks should run before the PR opens?",
    options: [
      { label: "Typecheck", desc: "herdr-app check on the mod" },
      { label: "Unit tests", desc: "node --test tests/*.test.js" },
      { label: "Render shots", desc: "The clean-* scenes, dark and light" },
      { label: "Live try", desc: "./desk-try.sh --reload in your window" },
    ],
    say: "The helpers are written. Before I open the PR I want to know which checks you care about.",
  },
  several: {
    kind: "several", t: "t41",
    say: "Three things to settle before I split the work into sub agents.",
    questions: [
      { kind: "question", header: "Scope", question: "What should the first PR cover?", options: [
        { label: "Answer in Clean only", desc: "Permissions and questions, nothing else" },
        { label: "Answer in Clean and the peek", desc: "Also answer from the sidebar's peek" },
      ] },
      { kind: "multi", header: "Checks", question: "Which checks run before it opens?", options: [
        { label: "Unit tests", desc: null },
        { label: "Render shots", desc: null },
        { label: "Live try", desc: null },
      ] },
      { kind: "question", header: "Branch", question: "Which branch name?", options: [
        { label: "clean-answer", desc: null },
        { label: "desk-clean-answer", desc: null },
      ] },
    ],
  },
};

// ── State ──

const state = {
  variant: "dock", caseId: "bash",
  sel: 0, picked: new Set(), other: "", qi: 0, answers: [], done: null,
  amend: false, hidden: false, expanded: false, focusField: false, log: [],
};

const resetAsk = () => Object.assign(state, {
  sel: 0, picked: new Set(), other: "", qi: 0, answers: [], done: null, amend: false, hidden: false, expanded: false, focusField: false,
});

const caseData = () => DATA[state.caseId];
const agentOf = () => AGENTS[caseData().t];
// The question shown now: the case itself, or the current one of several.
const currentQ = () => (caseData().kind === "several" ? caseData().questions[state.qi] ?? null : caseData());
const isReview = () => caseData().kind === "several" && state.qi === caseData().questions.length;
// The Other option's key: one past the listed options (Claude Code's "Type something else").
const otherKeyOf = (q) => String(q.options.length + 1);

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const quote = (s) => `"${String(s).replace(/"/g, '\\"')}"`;

const ICON = {
  check: '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>',
  warn: '<svg viewBox="0 0 16 16"><path d="M8 2.5l6 11H2z"/><path d="M8 7v3M8 12h0"/></svg>',
  down: '<svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>',
  up: '<svg viewBox="0 0 16 16"><path d="M4 10l4-4 4 4"/></svg>',
  file: '<svg viewBox="0 0 16 16"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>',
};

// ── Answers (what Desk would send) ──

const send = (lines, doneText) => {
  state.log.push(...lines);
  state.done = doneText;
  state.focusField = false;
  render();
};

const answerPermission = (choice) => {
  const d = caseData();
  const key = { once: "1", session: "2", deny: "3" }[choice];
  const label = { once: "Allowed once", session: d.session, deny: "Denied" }[choice];
  send([`hc keys ${d.t} ${key}`], label);
};

const denyWithReason = (text) => {
  const d = caseData();
  if (!text.trim()) return;
  send([`hc keys ${d.t} esc`, `hc send ${d.t} ${quote(text.trim())}`], `Denied: ${text.trim()}`);
};

const cancelQuestion = () => {
  const d = caseData();
  send([`hc keys ${d.t} esc`], "Question dismissed");
};

const answerSingle = (i) => {
  const d = caseData();
  send([`hc keys ${d.t} ${i + 1}`], `Answered: ${d.options[i].label}`);
};

const answerOther = (text) => {
  const d = caseData();
  if (!text.trim()) return;
  send([`hc keys ${d.t} ${otherKeyOf(d)}`, `hc send ${d.t} ${quote(text.trim())}`], `Answered: ${text.trim()}`);
};

const submitMulti = () => {
  const d = caseData();
  const keys = [...state.picked].sort().map((i) => i + 1);
  if (keys.length === 0 && !state.other.trim()) return;
  const lines = keys.length ? [`hc keys ${d.t} ${keys.join(" ")}`] : [];
  if (state.other.trim()) lines.push(`hc keys ${d.t} ${otherKeyOf(d)}`, `hc send ${d.t} ${quote(state.other.trim())}`);
  lines.push(`hc keys ${d.t} enter`);
  const labels = [...state.picked].sort().map((i) => d.options[i].label).concat(state.other.trim() ? [state.other.trim()] : []);
  send(lines, `Answered: ${labels.join(", ")}`);
};

// Several questions: each answer is kept, then Submit sends them in order.
const keepAnswer = (answer) => {
  state.answers[state.qi] = answer;
  state.qi += 1;
  state.sel = 0;
  state.picked = new Set();
  state.other = "";
  state.focusField = false;
  render();
};

const pickInSeveral = (i) => {
  const q = currentQ();
  if (q.kind === "multi") {
    togglePick(i);
    return;
  }
  keepAnswer({ keys: [String(i + 1)], labels: [q.options[i].label] });
};

const otherInSeveral = (text) => {
  const q = currentQ();
  if (!text.trim()) return;
  const picked = q.kind === "multi" ? [...state.picked].sort() : [];
  keepAnswer({ keys: picked.map((i) => String(i + 1)), labels: picked.map((i) => q.options[i].label).concat([text.trim()]), text: text.trim(), otherKey: otherKeyOf(q) });
};

const nextInSeveral = () => {
  const q = currentQ();
  if (q.kind !== "multi" || state.picked.size === 0) return;
  const picked = [...state.picked].sort();
  keepAnswer({ keys: picked.map((i) => String(i + 1)), labels: picked.map((i) => q.options[i].label) });
};

const submitSeveral = () => {
  const d = caseData();
  if (d.questions.some((_, i) => !state.answers[i])) return;
  const lines = [];
  d.questions.forEach((q, i) => {
    const a = state.answers[i];
    if (a.keys.length) lines.push(`hc keys ${d.t} ${a.keys.join(" ")}${q.kind === "multi" ? " right" : ""}`);
    if (a.text) lines.push(`hc keys ${d.t} ${a.otherKey}`, `hc send ${d.t} ${quote(a.text)}`);
  });
  lines.push(`hc keys ${d.t} enter`);
  send(lines, `Answered ${d.questions.length} questions`);
};

const togglePick = (i) => {
  if (state.picked.has(i)) state.picked.delete(i);
  else state.picked.add(i);
  state.sel = i;
  render();
};

// What a digit does in the case shown.
const handleDigit = (n) => {
  const d = caseData();
  if (state.done) return false;
  if (d.kind === "permission") {
    const choice = { 1: "once", 2: "session", 3: "deny" }[n];
    if (!choice) return false;
    answerPermission(choice);
    return true;
  }
  if (isReview()) return false;
  const q = currentQ();
  const i = n - 1;
  if (i === q.options.length) {
    state.focusField = true;
    state.sel = i;
    render();
    return true;
  }
  if (i < 0 || i >= q.options.length) return false;
  if (d.kind === "several") pickInSeveral(i);
  else if (q.kind === "multi") togglePick(i);
  else answerSingle(i);
  return true;
};

const optionCount = () => {
  const d = caseData();
  if (d.kind === "permission") return 3;
  if (isReview()) return 0;
  return currentQ().options.length + 1;
};

const handleEnter = () => {
  const d = caseData();
  if (state.done) return;
  if (d.kind === "permission") {
    answerPermission(["once", "session", "deny"][state.sel] ?? "once");
    return;
  }
  if (isReview()) {
    submitSeveral();
    return;
  }
  const q = currentQ();
  if (state.sel === q.options.length) {
    state.focusField = true;
    render();
    return;
  }
  if (q.kind === "multi") {
    if (d.kind === "several") nextInSeveral();
    else submitMulti();
    return;
  }
  if (d.kind === "several") pickInSeveral(state.sel);
  else answerSingle(state.sel);
};

const handleEscape = () => {
  const d = caseData();
  if (state.done) return;
  // The sheet: esc hides it (the answer waits); hidden, esc does nothing.
  if (state.variant === "sheet") {
    if (!state.hidden) {
      state.hidden = true;
      render();
    }
    return;
  }
  if (state.amend) {
    state.amend = false;
    render();
    return;
  }
  if (d.kind === "permission") answerPermission("deny");
  else cancelQuestion();
};

// A field's ↵: the reason for a deny, or the Other answer.
const handleFieldEnter = (text) => {
  const d = caseData();
  if (d.kind === "permission") {
    denyWithReason(text);
    return;
  }
  if (d.kind === "several") {
    otherInSeveral(text);
    return;
  }
  if (d.kind === "multi") {
    state.other = text;
    submitMulti();
    return;
  }
  answerOther(text);
};

// ── Pieces ──

const keyBadge = (k, isPrimary = false) => `<span class="key${isPrimary ? " primary" : ""}">${esc(k)}</span>`;

const permButtons = ({ cls = "btn", quiet = "btn quiet" } = {}) => {
  const d = caseData();
  const items = [["once", "1", "Allow once", true], ["session", "2", d.session, false], ["deny", "3", "Deny", false]];
  return items.map(([choice, k, label, isPrimary], i) => `<button type="button" class="${cls}${isPrimary ? " primary" : ""}${state.sel === i ? " is-sel" : ""}" data-act="perm" data-choice="${choice}">${keyBadge(k, isPrimary)}${esc(label)}</button>`).join("")
    + (state.variant === "dock" ? "" : `<button type="button" class="${quiet}" data-act="amend"><span class="kbd">tab</span>Deny and say why</button>`);
};

const permDetail = () => {
  const d = caseData();
  const what = d.diff
    ? `<div class="diff">${d.diff.map(([k, a, b]) => (k === "file"
      ? `<div class="file">${ICON.file}<b>${esc(a)}</b><span>${esc(b)}</span></div>`
      : `<div class="${k}"><i>${k === "add" ? "+" : k === "del" ? "−" : " "}</i>${esc(a)}</div>`)).join("")}</div>`
    : `<div class="code">${esc(d.command)}</div>`;
  const why = d.why ? `<div class="why">${ICON.warn}<span>${esc(d.why)}</span></div>` : "";
  return { what, why };
};

const optionRows = (q) => {
  const isMulti = q.kind === "multi";
  return q.options.map((o, i) => {
    const isOn = state.picked.has(i);
    const lead = isMulti ? `<span class="opt-lead">${keyBadge(i + 1)}<span class="box">${isOn ? ICON.check : ""}</span></span>` : keyBadge(i + 1, i === 0);
    return `<button type="button" class="opt${state.sel === i ? " is-sel" : ""}${isOn ? " is-on" : ""}" data-act="opt" data-i="${i}" role="${isMulti ? "checkbox" : "option"}" aria-checked="${isMulti ? isOn : state.sel === i}">${lead}<span class="label">${esc(o.label)}</span>${o.desc ? `<span class="desc">${esc(o.desc)}</span>` : ""}</button>`;
  }).join("");
};

const otherRow = (q, placeholder = "Type your own answer") => `<div class="opt${state.sel === q.options.length ? " is-sel" : ""}" data-act="other-row">${keyBadge(otherKeyOf(q))}<div class="other"><input class="field" data-field="other" placeholder="${esc(placeholder)}" value="${esc(state.other)}" aria-label="Your own answer"></div></div>`;

const severalTabs = () => {
  const d = caseData();
  return `<div class="tabs" role="tablist">${d.questions.map((q, i) => `<button type="button" class="tab${state.qi === i ? " is-on" : ""}" data-act="tab" data-i="${i}">${state.answers[i] ? `<span class="done">${ICON.check}</span>` : ""}${esc(q.header)}</button>`).join("")}<button type="button" class="tab${isReview() ? " is-on" : ""}" data-act="tab" data-i="${d.questions.length}">Submit</button></div>`;
};

const reviewList = () => {
  const d = caseData();
  return `<dl class="review">${d.questions.map((q, i) => `<dt>${esc(q.header)}</dt><dd>${state.answers[i] ? esc(state.answers[i].labels.join(", ")) : '<span class="subtle">Not answered</span>'}</dd>`).join("")}</dl>`;
};

const hints = (items) => `<div class="hint">${items.map(([k, t]) => `<span><span class="kbd">${esc(k)}</span>${esc(t)}</span>`).join("")}</div>`;

const hintsFor = () => {
  const d = caseData();
  if (d.kind === "permission") return [["1–3", "answer"], ["↵", "highlighted"], ["esc", "deny"], ...(state.variant === "dock" ? [["type", "deny and say why"]] : [["tab", "deny and say why"]])];
  if (isReview()) return [["↵", "submit all"], ["← →", "questions"], ["esc", "dismiss"]];
  const q = currentQ();
  const last = q.options.length + 1;
  const base = q.kind === "multi"
    ? [[`1–${last - 1}`, "toggle"], [String(last), "your own"], ["↵", d.kind === "several" ? "next" : "submit"]]
    : [[`1–${last - 1}`, "answer"], [String(last), "your own"], ["↵", "highlighted"]];
  if (d.kind === "several") base.push(["← →", "questions"]);
  base.push([state.variant === "sheet" ? "esc" : "esc", state.variant === "sheet" ? "hide" : "dismiss"]);
  return base;
};

const transcript = (extra = "") => {
  const d = caseData();
  const prompt = { t43: "Spike clean mode: render the transcript in a mod pane", t45: "Write 03-directions.md and comps", t44: "Write bin/omnia-task over hc docs", t41: "Lead the Omnia redesign phase 2" }[d.t];
  const tool = d.kind === "permission"
    ? `<div class="t-tool">● <b>${esc(d.tool)}</b>(${esc(d.command ? d.command.split("\n")[0].slice(0, 54) + "…" : d.desc)})</div>`
    : "";
  const done = state.done ? `<div class="t-sent">${esc(state.done)}</div><div class="t-say">${d.kind === "permission" ? "Running it now." : "Got it, carrying on."}</div>` : "";
  return `<div class="transcript" id="transcript"><div class="t-prompt">${esc(prompt)}</div><div class="t-say">${esc(d.say)}</div>${tool}${extra}${done}</div>`;
};

const plainInput = () => `<div class="input">Message ${esc(agentOf().name)}</div>`;

// ── Variants ──

const renderCard = () => {
  const d = caseData();
  if (state.done) return transcript() + plainInput();
  let inner = "";
  if (d.kind === "permission") {
    const { what, why } = permDetail();
    inner = `<div class="head"><span class="glyph needs"></span>${esc(agentOf().name)} wants to ${d.tool === "Edit" ? "edit a file" : "run Bash"}<span class="chip">${esc(d.tool)}</span></div>
      <div class="sub">${esc(d.desc)}</div>${what}${why ? `<div style="margin-top:8px">${why}</div>` : ""}
      <div class="row">${permButtons()}</div>
      ${state.amend ? `<div class="row"><input class="field" data-field="amend" placeholder="Tell ${esc(agentOf().name)} what to do instead, ↵ denies with it" aria-label="Reason"></div>` : ""}`;
  } else {
    const q = currentQ();
    const top = `<div class="head"><span class="glyph needs"></span>${esc(agentOf().name)} asks${d.kind === "several" ? "" : `<span class="chip">${esc(q.header)}</span>`}</div>`;
    if (d.kind === "several") {
      inner = top + `<div style="margin-top:10px">${severalTabs()}</div>` + (isReview()
        ? `<div class="q">Send these answers?</div>${reviewList()}<div class="row"><button type="button" class="btn primary" data-act="submit"><span class="key primary">↵</span>Submit</button></div>`
        : `<div class="q">${esc(q.question)}</div><div class="opts">${optionRows(q)}${otherRow(q)}</div>${q.kind === "multi" ? `<div class="row"><button type="button" class="btn primary" data-act="next"><span class="key primary">↵</span>Next</button></div>` : ""}`);
    } else {
      inner = top + `<div class="q">${esc(q.question)}</div><div class="opts">${optionRows(q)}${otherRow(q)}</div>`
        + (q.kind === "multi" ? `<div class="row"><button type="button" class="btn primary" data-act="submit"><span class="key primary">↵</span>Submit ${state.picked.size || ""}</button></div>` : "");
    }
  }
  return transcript(`<div class="va-card">${inner}${hints(hintsFor())}</div>`) + plainInput();
};

const renderDock = () => {
  const d = caseData();
  if (state.done) return transcript() + plainInput();
  const marker = `<div class="vb-marker">${esc(agentOf().name)} waits on you below</div>`;
  let head = "";
  let body = "";
  let acts = "";
  let placeholder = "";
  if (d.kind === "permission") {
    const { what, why } = permDetail();
    head = `<div class="top-row"><span class="glyph needs"></span>${d.tool === "Edit" ? "Edit a file" : "Run Bash"} · ${esc(d.desc)}</div>`;
    body = what + why;
    acts = `<div class="acts">${permButtons()}</div>`;
    placeholder = `Or tell ${agentOf().name} what to do instead, ↵ denies with it`;
  } else if (isReview()) {
    head = `<div class="top-row"><span class="glyph needs"></span>${esc(agentOf().name)} asks · ${d.questions.length} questions</div>${severalTabs()}<div class="q">Send these answers?</div>`;
    body = reviewList();
    acts = `<div class="acts"><button type="button" class="btn primary" data-act="submit"><span class="key primary">↵</span>Submit</button></div>`;
    placeholder = "↵ sends the answers";
  } else {
    const q = currentQ();
    head = (d.kind === "several" ? `<div class="top-row"><span class="glyph needs"></span>${esc(agentOf().name)} asks · ${d.questions.length} questions</div>${severalTabs()}` : `<div class="top-row"><span class="glyph needs"></span>${esc(agentOf().name)} asks · ${esc(q.header)}</div>`)
      + `<div class="q">${esc(q.question)}</div>`;
    body = optionRows(q);
    if (q.kind === "multi") acts = `<div class="acts"><button type="button" class="btn primary" data-act="${d.kind === "several" ? "next" : "submit"}"><span class="key primary">↵</span>${d.kind === "several" ? "Next" : `Submit ${state.picked.size || ""}`}</button></div>`;
    placeholder = `Or type your own answer (${otherKeyOf(q)}), ↵ sends it`;
  }
  const write = `<label class="write"><input data-field="dock" placeholder="${esc(placeholder)}" value="${esc(state.other)}" aria-label="Your answer">${hints(hintsFor().filter(([k]) => k !== "type"))}</label>`;
  return transcript(marker) + `<div class="vb-dock" role="group" aria-label="${esc(agentOf().name)} waits on you">${head}<div class="body">${body}</div>${acts}${write}</div>`;
};

const renderSheet = () => {
  const d = caseData();
  if (state.done) return transcript() + plainInput();
  const what = d.kind === "permission" ? `${d.tool === "Edit" ? "Edit a file" : "Run Bash"}` : (d.kind === "several" ? `${d.questions.length} questions` : currentQ().header);
  if (state.hidden) {
    return transcript() + plainInput()
      + `<div class="vc-bar"><span class="glyph needs"></span><b>${esc(agentOf().name)}</b><span class="subtle">waits on you · ${esc(what)}</span><span class="spacer"></span><button type="button" class="btn" data-act="show">${ICON.up}Show</button></div>`;
  }
  let content = "";
  let foot = "";
  if (d.kind === "permission") {
    const { what: w, why } = permDetail();
    content = `<div class="content single"><div class="main"><div class="q">${esc(d.desc)}</div>${w}${why}
      ${state.amend ? `<input class="field" data-field="amend" placeholder="Tell ${esc(agentOf().name)} what to do instead, ↵ denies with it" aria-label="Reason">` : ""}</div></div>`;
    foot = permButtons();
  } else {
    const steps = d.kind === "several"
      ? `<div class="steps">${d.questions.map((q, i) => `<button type="button" class="step${state.qi === i ? " is-on" : ""}" data-act="tab" data-i="${i}"><span class="n">${i + 1}</span>${esc(q.header)}${state.answers[i] ? `<span class="ok">${ICON.check}</span>` : ""}</button>`).join("")}<button type="button" class="step${isReview() ? " is-on" : ""}" data-act="tab" data-i="${d.questions.length}"><span class="n">${ICON.check}</span>Review</button></div>`
      : "";
    const main = isReview()
      ? `<div class="q">Send these answers?</div>${reviewList()}`
      : `<div class="q">${esc(currentQ().question)}</div><div>${optionRows(currentQ())}${otherRow(currentQ())}</div>`;
    content = `<div class="content${steps ? "" : " single"}">${steps}<div class="main">${main}</div></div>`;
    const multi = !isReview() && currentQ().kind === "multi";
    foot = isReview() ? `<button type="button" class="btn primary" data-act="submit"><span class="key primary">↵</span>Submit</button>`
      : multi ? `<button type="button" class="btn primary" data-act="${d.kind === "several" ? "next" : "submit"}"><span class="key primary">↵</span>${d.kind === "several" ? "Next" : `Submit ${state.picked.size || ""}`}</button>` : "";
    foot += `<button type="button" class="btn quiet" data-act="dismiss"><span class="kbd">⌘⌫</span>Dismiss the question</button>`;
  }
  return transcript() + plainInput() + `<div class="vc-scrim" data-act="hide"></div><div class="vc-sheet" role="dialog" aria-label="${esc(agentOf().name)} waits on you">
    <div class="grab"><span class="glyph needs"></span><span class="title">${esc(agentOf().name)}</span><span class="subtle">${esc(what)}</span><span class="spacer"></span><button type="button" class="btn quiet" data-act="hide"><span class="kbd">esc</span>Hide</button></div>
    ${content}<div class="foot">${foot}<span class="spacer"></span>${hints(hintsFor().filter(([k]) => k !== "esc"))}</div></div>`;
};

const renderStrip = () => {
  const d = caseData();
  if (state.done) return transcript() + plainInput();
  const chip = (act, k, label, { isPrimary = false, isOn = false, isSel = false, extra = "" } = {}) => `<button type="button" class="chip${isPrimary ? " primary" : ""}${isOn ? " is-on" : ""}${isSel ? " is-sel" : ""}" data-act="${act}" ${extra}><span class="key">${esc(k)}</span>${esc(label)}</button>`;
  let what = "";
  let chips = "";
  let detail = "";
  if (d.kind === "permission") {
    const { what: w, why } = permDetail();
    what = `<b>${esc(d.tool)}</b><span class="mono">${esc(d.command ? d.command.replace(/\\\n\s*/g, "") : d.desc)}</span>`;
    chips = chip("perm", "1", "Allow", { isPrimary: true, extra: 'data-choice="once"' }) + chip("perm", "2", d.tool === "Edit" ? "All edits" : "Session", { extra: 'data-choice="session"' }) + chip("perm", "3", "Deny", { extra: 'data-choice="deny"' });
    detail = `${w}${why}${state.amend ? `<input class="field" data-field="amend" placeholder="Tell ${esc(agentOf().name)} what to do instead, ↵ denies with it" aria-label="Reason">` : `<div>${hints(hintsFor())}</div>`}`;
  } else if (isReview()) {
    what = `<b>Submit</b><span>${esc(state.answers.map((a) => a.labels.join(", ")).join(" · "))}</span>`;
    chips = `<button type="button" class="chip primary" data-act="submit"><span class="key">↵</span>Submit</button>`;
    detail = severalTabs() + reviewList();
  } else {
    const q = currentQ();
    what = `<b>${d.kind === "several" ? `${state.qi + 1}/${d.questions.length}` : esc(q.header)}</b><span>${esc(q.question)}</span>`;
    chips = q.options.map((o, i) => chip("opt", String(i + 1), o.label, { isOn: state.picked.has(i), isSel: state.sel === i, extra: `data-i="${i}"` })).join("")
      + chip("other-row", otherKeyOf(q), "Other…", { isSel: state.sel === q.options.length })
      + (q.kind === "multi" ? `<button type="button" class="chip primary" data-act="${d.kind === "several" ? "next" : "submit"}"><span class="key">↵</span>${d.kind === "several" ? "Next" : "Submit"}</button>` : "");
    detail = (d.kind === "several" ? severalTabs() : "") + `<div>${optionRows(q)}</div>${hints(hintsFor())}`;
  }
  const isOpen = state.expanded || state.amend;
  const other = state.focusField && d.kind !== "permission" ? `<div class="other">${keyBadge(otherKeyOf(currentQ()))}<input class="field" data-field="other" placeholder="Type your own answer, ↵ sends it" value="${esc(state.other)}" aria-label="Your own answer"></div>` : "";
  return transcript() + `<div class="vd-strip"><div class="line"><span class="glyph needs"></span><div class="what">${what}</div><div class="chips">${chips}</div><button type="button" class="more" data-act="expand" aria-expanded="${isOpen}">${isOpen ? ICON.up : ICON.down}${isOpen ? "Less" : "More"}</button></div>${other}${isOpen ? `<div class="detail">${detail}</div>` : ""}</div>` + plainInput();
};

const RENDER = { card: renderCard, dock: renderDock, sheet: renderSheet, strip: renderStrip };

// ── Render ──

const $ = (id) => document.getElementById(id);

const KEY_NOTES = {
  permission: [["1 2 3", "Allow once, allow for the session, deny"], ["↑ ↓ ↵", "Move and choose"], ["esc", "Deny"], ["tab / type", "Deny and tell the agent why (esc, then the message)"]],
  question: [["1–9", "Pick an option at once"], ["last digit", "Your own answer (Type something else)"], ["↑ ↓ ↵", "Move and choose"], ["esc", "Dismiss the question"]],
  multi: [["1–9", "Toggle an option"], ["last digit", "Add your own answer"], ["↵", "Submit the picks"], ["esc", "Dismiss"]],
  several: [["1–9", "Answer the current question"], ["← →", "Previous or next question"], ["↵", "Next; on Submit, send all"], ["esc", "Dismiss"]],
};

const renderPickers = () => {
  $("variants").innerHTML = VARIANTS.map((v) => `<button type="button" role="tab" aria-selected="${state.variant === v.id}" data-variant="${v.id}">${esc(v.name)}${v.isPick ? '<span class="pick-tag">recommended</span>' : ""}</button>`).join("");
  $("cases").innerHTML = CASES.map((c) => `<button type="button" role="tab" aria-selected="${state.caseId === c.id}" data-case="${c.id}">${esc(c.name)}</button>`).join("");
};

const renderNotes = () => {
  const v = VARIANTS.find((x) => x.id === state.variant);
  $("note-title").textContent = v.name;
  $("note-lead").textContent = v.lead;
  $("note-points").innerHTML = v.points.map((p) => `<li>${esc(p)}</li>`).join("");
  const kind = caseData().kind;
  $("note-keys").innerHTML = (KEY_NOTES[kind === "edit" ? "permission" : kind] ?? KEY_NOTES.permission).map(([k, t]) => `<dt><span class="kbd">${esc(k)}</span></dt><dd>${esc(t)}</dd>`).join("")
    + (state.variant === "sheet" ? '<dt><span class="kbd">esc</span></dt><dd>Here: hide the sheet, the answer waits</dd>' : "");
  $("log").innerHTML = state.log.map((l) => `<li>${esc(l)}</li>`).join("");
};

function render() {
  renderPickers();
  $("agent-name").textContent = agentOf().name;
  $("agent-meta").textContent = agentOf().meta;
  $("pane-body").innerHTML = RENDER[state.variant]();
  renderNotes();
  const t = $("transcript");
  if (t) t.scrollTop = t.scrollHeight;
  const field = $("pane-body").querySelector(state.amend ? '[data-field="amend"]' : state.focusField ? '[data-field="other"], [data-field="dock"]' : null);
  if (field) {
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  } else if (state.variant === "dock" && !state.done) {
    $("pane-body").querySelector('[data-field="dock"]')?.focus();
  } else if (!document.activeElement || document.activeElement === document.body || !$("pane").contains(document.activeElement)) {
    $("pane").focus({ preventScroll: true });
  }
}

// ── Events ──

document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-variant]");
  if (v) {
    state.variant = v.dataset.variant;
    resetAsk();
    render();
    return;
  }
  const c = e.target.closest("[data-case]");
  if (c) {
    state.caseId = c.dataset.case;
    resetAsk();
    render();
    return;
  }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const d = caseData();
  switch (el.dataset.act) {
    case "perm": answerPermission(el.dataset.choice); break;
    case "amend": state.amend = true; render(); break;
    case "opt": {
      const i = Number(el.dataset.i);
      if (d.kind === "several") pickInSeveral(i);
      else if (currentQ().kind === "multi") togglePick(i);
      else answerSingle(i);
      break;
    }
    case "other-row": state.sel = currentQ().options.length; state.focusField = true; render(); break;
    case "submit": if (isReview()) submitSeveral(); else submitMulti(); break;
    case "next": nextInSeveral(); break;
    case "tab": state.qi = Number(el.dataset.i); state.sel = 0; state.picked = new Set(); render(); break;
    case "hide": state.hidden = true; render(); break;
    case "show": state.hidden = false; render(); break;
    case "dismiss": cancelQuestion(); break;
    case "expand": state.expanded = !(state.expanded || state.amend); state.amend = false; render(); break;
    default: break;
  }
});

$("reset").addEventListener("click", () => {
  resetAsk();
  render();
});

document.addEventListener("input", (e) => {
  if (e.target.dataset?.field === "other" || e.target.dataset?.field === "dock") state.other = e.target.value;
});

document.addEventListener("keydown", (e) => {
  if (!$("pane").contains(document.activeElement) && document.activeElement !== $("pane")) return;
  const field = e.target.closest?.("input");
  const d = caseData();
  if (field) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (field.value.trim()) handleFieldEnter(field.value);
      else if (field.dataset.field === "dock") handleEnter();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (field.value) {
        field.value = "";
        state.other = "";
        return;
      }
      if (field.dataset.field === "dock") handleEscape();
      else {
        state.amend = false;
        state.focusField = false;
        render();
      }
      return;
    }
    // The dock's input answers with a digit, arrows and tab only while it is empty.
    if (field.dataset.field !== "dock" || field.value !== "") return;
  }
  if (state.done) return;
  if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey) {
    if (handleDigit(Number(e.key))) e.preventDefault();
    return;
  }
  switch (e.key) {
    case "ArrowDown":
      e.preventDefault();
      state.sel = Math.min(optionCount() - 1, state.sel + 1);
      render();
      return;
    case "ArrowUp":
      e.preventDefault();
      state.sel = Math.max(0, state.sel - 1);
      render();
      return;
    case "ArrowRight":
    case "ArrowLeft":
      if (d.kind !== "several") return;
      e.preventDefault();
      state.qi = Math.max(0, Math.min(d.questions.length, state.qi + (e.key === "ArrowRight" ? 1 : -1)));
      state.sel = 0;
      state.picked = new Set();
      render();
      return;
    case "Enter":
      e.preventDefault();
      handleEnter();
      return;
    case "Escape":
      e.preventDefault();
      handleEscape();
      return;
    case "Tab":
      if (d.kind !== "permission" || state.variant === "dock") return;
      e.preventDefault();
      state.amend = true;
      render();
      return;
    default:
      if (e.key === "Backspace" && e.metaKey && state.variant === "sheet") {
        e.preventDefault();
        cancelQuestion();
      }
  }
});

// ?v=<variant>&c=<case> opens on that pair (for shots and links).
const params = new URLSearchParams(location.search);
if (VARIANTS.some((v) => v.id === params.get("v"))) state.variant = params.get("v");
if (DATA[params.get("c")]) state.caseId = params.get("c");
render();
