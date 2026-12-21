// Three ways to add a space with no extra button. Plain DOM: one state, one render.
import { HUES, REPOS, REPOS_FOLDER, makeSpaces } from "./data.js";

const TOAST_MS = 5000;
const REPO_ROWS = 4;
const AUTO = "auto";
const VARIANTS = {
  A: { name: "One picker", line: "<b>The button becomes New.</b> It opens one list: write a task, or pick a repo. ↵ on a repo opens it as an empty space, Tab writes a task there. Type a sentence and it becomes the task." },
  B: { name: "Task optional", line: "<b>New work asks where first, and the task is optional.</b> Leave it empty and the button says Open space. Write something and it says Start agent." },
  C: { name: "Repos in the tree", line: "<b>No button for spaces.</b> Repos you have not opened sit at the end of the tree. Click one and it moves up as a space. Search finds them too. New work stays for agents only." },
};

const $ = (selector) => document.querySelector(selector);
const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#i-${id}"/></svg>`;

const freshState = () => ({
  spaces: makeSpaces(), stage: { space: "storefront", item: "a1" }, search: "", fold: {}, isAllRepos: false,
  picker: null, dialog: null, toast: null, arrived: null, ran: "",
});
const [startVariant] = location.hash.slice(1);
const state = { variant: VARIANTS[startVariant] ? startVariant : "A", side: "merged", ...freshState() };
let toastTimer = 0;

const glyph = (kind) => {
  switch (kind) {
    case "working": return '<svg class="g" viewBox="0 0 14 14" role="img" aria-label="Working"><circle cx="7" cy="7" r="5.2" fill="none" stroke="var(--sky)" stroke-opacity=".3" stroke-width="1.6"/><path class="spin" d="M7 1.8A5.2 5.2 0 0 1 12.2 7" fill="none" stroke="var(--sky)" stroke-width="1.6" stroke-linecap="round"/></svg>';
    case "done": return '<svg class="g" viewBox="0 0 14 14" role="img" aria-label="Done"><circle cx="7" cy="7" r="6" fill="var(--sage)"/><path d="M4.4 7.2l1.8 1.8 3.4-3.8" fill="none" stroke="var(--chrome)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    case "needs": return '<svg class="g" viewBox="0 0 14 14" role="img" aria-label="Needs you"><circle cx="7" cy="7" r="6" fill="var(--ochre)"/><path d="M7 3.9v3.5M7 9.9v.1" stroke="var(--chrome)" stroke-width="1.7" stroke-linecap="round"/></svg>';
    case "idle": return '<svg class="g" viewBox="0 0 14 14" role="img" aria-label="Idle"><circle cx="7" cy="7" r="5.2" fill="none" stroke="var(--faint)" stroke-width="1.6"/></svg>';
    default: throw new Error(`unknown state ${kind}`);
  }
};

// ── Data ──
const isOpen = (name) => state.spaces.some((s) => s.id === name);
const closedRepos = () => REPOS.filter((r) => !isOpen(r.name));
const has = ({ text, query }) => text.toLowerCase().includes(query.trim().toLowerCase());

const openRepo = ({ name, task = "" }) => {
  state.picker = null;
  state.dialog = null;
  state.search = "";
  const existing = state.spaces.find((s) => s.id === name);
  if (existing && !task) {
    state.stage = { space: name, item: existing.agents[0]?.id ?? existing.terms[0]?.id };
    state.ran = `Shows ${name}, already open`;
    render();
    return;
  }
  const repo = REPOS.find((r) => r.name === name);
  const isNew = !existing;
  const space = existing ?? { id: name, name, branch: "main", hue: HUES[state.spaces.length % HUES.length], folder: `${REPOS_FOLDER}/${repo.group}/${name}`, agents: [], terms: [] };
  if (isNew) state.spaces.push(space);
  if (task) {
    const agent = { id: `n${Date.now()}`, name: task.length > 34 ? `${task.slice(0, 33)}…` : task, state: "working", kids: [], task };
    space.agents.push(agent);
    state.stage = { space: name, item: agent.id };
    state.ran = `Runs: omnia-work --repo ${name} -- "${task}"`;
    showToast({ text: `Agent started in ${name}`, undo: null });
  } else {
    const term = { id: `sh-${name}`, name: "zsh", isShell: true };
    space.terms.push(term);
    state.stage = { space: name, item: term.id };
    state.ran = `Runs: space.new { folder: "${space.folder}", focus: true }`;
    showToast({ text: `${name} is open`, undo: name });
  }
  state.arrived = state.stage.item && (isNew ? `space:${name}` : state.stage.item);
  render();
  state.arrived = null;
  $(".arrive")?.scrollIntoView({ block: "nearest" });
};

const showToast = (toast) => {
  clearTimeout(toastTimer);
  state.toast = toast;
  toastTimer = setTimeout(() => { state.toast = null; $(".toast")?.remove(); }, TOAST_MS);
};

const undoOpen = (name) => {
  state.spaces = state.spaces.filter((s) => s.id !== name);
  state.stage = { space: "storefront", item: "a1" };
  state.toast = null;
  state.ran = `Closes ${name} again`;
  render();
};

// ── Tree ──
const row = ({ d = 0, cls = "", act = "", lead, name, end = "", isOn = false, isMono = false }) =>
  `<button class="row ${cls} ${isOn ? "on" : ""}" style="--d:${d}" ${act} ${isOn ? 'aria-current="true"' : ""}>${lead}<span class="name ${isMono ? "mono" : ""}">${esc(name)}</span>${end}</button>`;
const endText = (text) => (text ? `<span class="end">${esc(text)}</span>` : "");
const tile = (hue) => `<span class="tile" style="--h:var(--${hue})"></span>`;
const caret = (key) => icon(state.fold[key] ? "right" : "down");
const arriveClass = (key) => (state.arrived === key ? "arrive" : "");

const itemRow = ({ space, item, d, lead, isMono = false, end = "" }) => row({
  d, lead, isMono, end, name: item.name, cls: arriveClass(item.id), isOn: state.stage.item === item.id, act: `data-stage="${space.id}|${item.id}"` });
const agentRows = ({ space, d }) => space.agents.flatMap((a) => [
  itemRow({ space, item: a, d, lead: glyph(a.state) }),
  ...a.kids.map((k) => itemRow({ space, item: k, d: d + 1, lead: glyph(k.state), end: endText(k.ago) }))]);
const termRows = ({ space, d }) => space.terms.map((t) => itemRow({ space, item: t, d, lead: icon("term"), isMono: true, end: endText(t.port) }));

const spaceGroup = ({ space, prefix, body }) => {
  const key = `${prefix}:${space.id}`;
  return [row({ cls: `space ${arriveClass(key)}`, act: `data-fold="${key}" aria-expanded="${!state.fold[key]}"`, lead: `${caret(key)}${tile(space.hue)}`, name: space.name }),
    ...(state.fold[key] ? [] : body)];
};
const section = ({ key, name, rows }) => [row({ cls: "sec", act: `data-fold="${key}" aria-expanded="${!state.fold[key]}"`, lead: caret(key), name }), ...(state.fold[key] ? [] : rows)];

const repoRow = (r) => row({ d: 1, cls: "repo", act: `data-open="${r.name}" title="Open ${REPOS_FOLDER}/${r.group}/${r.name} as a space"`, lead: icon("folder"), name: r.name,
  end: `<span class="when">${r.when}</span><span class="open">Open</span>` });
const reposGroup = () => {
  const repos = closedRepos();
  const key = "repos";
  const shown = state.isAllRepos ? repos : repos.slice(0, REPO_ROWS);
  const rest = repos.length - shown.length;
  return [row({ cls: "sec", act: `data-fold="${key}" aria-expanded="${!state.fold[key]}"`, lead: caret(key), name: "Not open", end: endText(state.fold[key] ? repos.length : REPOS_FOLDER) }),
    ...(state.fold[key] ? [] : [
      ...shown.map(repoRow),
      ...(rest > 0 ? [row({ d: 1, act: 'data-all="1"', lead: icon("down"), name: `${rest} more` })] : []),
      ...(repos.length === 0 ? ['<div class="row empty" style="--d:1">Every repo is open.</div>'] : [])])];
};

const searchTree = () => {
  const query = state.search;
  const items = state.spaces.flatMap((space) => [
    ...space.agents.flatMap((a) => [a, ...a.kids]).map((item) => ({ space, item, lead: glyph(item.state) })),
    ...space.terms.map((item) => ({ space, item, lead: icon("term") }))]).filter((x) => has({ text: `${x.item.name} ${x.space.name}`, query }));
  const repos = state.variant === "C" ? closedRepos().filter((r) => has({ text: r.name, query })) : [];
  const rows = [...items.map((x) => itemRow({ ...x, d: 0, end: endText(x.space.name) })), ...(repos.length ? ['<div class="row sec">Not open</div>', ...repos.map(repoRow)] : [])];
  return rows.length ? rows : ['<div class="row empty">Nothing matches.</div>'];
};

const treeRows = () => {
  if (state.search.trim()) return searchTree();
  const repos = state.variant === "C" ? reposGroup() : [];
  if (state.side === "merged") return [...state.spaces.flatMap((space) => spaceGroup({ space, prefix: "space", body: [...agentRows({ space, d: 1 }), ...termRows({ space, d: 1 })] })), ...repos];
  return [
    ...section({ key: "spaces", name: "Spaces", rows: state.spaces.map((s) => row({ d: 1, cls: `space ${arriveClass(`space:${s.id}`)}`, act: `data-stage="${s.id}|"`, lead: tile(s.hue), name: s.name })) }),
    ...repos,
    ...section({ key: "agents", name: "Agents", rows: state.spaces.filter((s) => s.agents.length).flatMap((space) => spaceGroup({ space, prefix: "ag", body: agentRows({ space, d: 1 }) })) }),
    ...section({ key: "terms", name: "Terminals", rows: state.spaces.filter((s) => s.terms.length).flatMap((space) => spaceGroup({ space, prefix: "tm", body: termRows({ space, d: 1 }) })) }),
  ];
};

// ── Stage ──
const stageHtml = () => {
  const space = state.spaces.find((s) => s.id === state.stage.space);
  const agents = space.agents.flatMap((a) => [a, ...a.kids]);
  const agent = agents.find((a) => a.id === state.stage.item);
  const term = space.terms.find((t) => t.id === state.stage.item);
  const mark = agent ? glyph(agent.state) : icon("term");
  const title = agent ? agent.name : space.name;
  const body = agent
    ? `<span class="dim">${esc(space.folder)}</span>\n&gt; ${esc(agent.task ?? agent.name)}\n\n<span class="dim">${agent.state === "working" ? "Working…" : "Ready."}</span>`
    : term && !term.isShell ? `<span class="dim">${esc(space.folder)} $</span> pnpm dev\nready on localhost${esc(term.port ?? "")}` : `<span class="dim">${esc(space.folder)} (${space.branch}) $</span> <span class="cursor"></span>`;
  return `<section class="stage"><div class="tabs"><div class="tab">${mark}${esc(title)}</div></div>
    <div class="pane"><div class="phead">${tile(space.hue)}<b>${esc(title)}</b><span class="mono">${title === space.name ? "" : `${esc(space.name)} · `}${space.branch}</span></div><pre>${body}</pre></div></section>`;
};

// ── Pickers: A's list under the button, B's list in the dialog ──
const repoGroups = (query) => {
  const match = (r) => has({ text: `${r.name} ${r.group}`, query });
  const toOption = (r) => ({ kind: "repo", name: r.name, isOpen: isOpen(r.name) });
  const groups = [...new Set(REPOS.map((r) => r.group))].map((g) => ({ title: g, options: closedRepos().filter((r) => r.group === g && match(r)).map(toOption) }));
  const other = { title: null, options: state.picker && !query.trim() ? [{ kind: "folder" }] : [] };
  return [...groups, other, { title: "Already open", options: REPOS.filter((r) => isOpen(r.name) && match(r)).map(toOption) }].filter((g) => g.options.length);
};
const pickerGroups = () => {
  const { query } = state.picker;
  const typed = query.trim();
  if (!typed) return [{ title: null, options: [{ kind: "task", text: "" }] }, ...repoGroups("")];
  return [...repoGroups(query), { title: null, options: [{ kind: "task", text: typed }] }];
};
const dialogGroups = () => [...(state.dialog.query.trim() ? [] : [{ title: null, options: [{ kind: "auto" }] }]), ...repoGroups(state.dialog.query)];
const flat = (groups) => groups.flatMap((g) => g.options);

const optionHtml = ({ option, i, isOn }) => {
  const base = `class="opt" role="option" id="opt-${i}" data-opt="${i}" aria-selected="${isOn}"`;
  switch (option.kind) {
    case "task": return `<div ${base}>${icon("pen")}<span class="name">${option.text ? `Start work: “${esc(option.text)}”` : "Write a task"}</span><span class="hint">${option.text ? "" : "Claude picks the repo"}</span></div>`;
    case "folder": return `<div ${base}>${icon("folder")}<span class="name">Another folder…</span></div>`;
    case "auto": return `<div ${base}>${icon("search")}<span class="name">Auto</span><span class="hint">Claude picks</span></div>`;
    case "repo": {
      const space = state.spaces.find((s) => s.id === option.name);
      const end = state.picker && isOn ? `<button class="task" data-task="${option.name}" tabindex="-1">Write a task <kbd>tab</kbd></button>` : "";
      return `<div ${base}>${space ? tile(space.hue) : icon("folder")}<span class="name">${esc(option.name)}</span>${end}</div>`;
    }
    default: throw new Error(`unknown option ${option.kind}`);
  }
};
const listHtml = ({ groups, idx }) => {
  let i = -1;
  const html = groups.map((g) => `${g.title ? `<div class="gh">${esc(g.title)}</div>` : ""}${g.options.map((option) => { i += 1; return optionHtml({ option, i, isOn: i === idx }); }).join("")}`).join("");
  return `<div class="list" role="listbox" id="list" aria-label="Repos in ${REPOS_FOLDER}">${html || '<div class="gh">No repo matches.</div>'}</div>`;
};
const queryField = ({ value, idx, placeholder }) => `<div class="field">${icon("search")}<input data-field="query" value="${esc(value)}" placeholder="${placeholder}" aria-label="${placeholder}" role="combobox" aria-expanded="true" aria-controls="list" aria-activedescendant="opt-${idx}" autocomplete="off" spellcheck="false"></div>`;

const keyHints = (option) => {
  switch (option?.kind) {
    case "repo": return `<span><kbd>↵</kbd>${option.isOpen ? "go to space" : "open space"}</span><span><kbd>tab</kbd>write a task there</span>`;
    case "folder": return "<span><kbd>↵</kbd>choose a folder</span>";
    default: return "<span><kbd>↵</kbd>write a task</span>";
  }
};
const pickerHtml = () => {
  const { query, idx } = state.picker;
  return `<div class="pop" role="dialog" aria-label="New">${queryField({ value: query, idx, placeholder: "Find a repo, or type a task" })}${listHtml({ groups: pickerGroups(), idx })}
    <div class="keys">${keyHints(flat(pickerGroups())[idx])}<span><kbd>esc</kbd>close</span></div></div>`;
};

const head = (title) => `<div class="dhead"><span>${title}</span><button class="x" data-close="1" aria-label="Close">${icon("x")}</button></div>`;
const taskDialogHtml = () => {
  const { place, text } = state.dialog;
  const options = [AUTO, ...REPOS.map((r) => r.name)].map((v) => `<option value="${v}" ${v === place ? "selected" : ""}>${v === AUTO ? "Auto (Claude picks)" : v}</option>`).join("");
  return `<div class="veil"><div class="dialog" role="dialog" aria-modal="true" aria-label="New work">${head("New work")}
    <textarea data-field="text" rows="4" placeholder="What should Claude do?" aria-label="Task">${esc(text)}</textarea>
    <div class="dfoot"><select data-place aria-label="Where">${options}</select><select aria-label="Checkout"><option>new worktree</option><option>main checkout</option></select><select aria-label="Type"><option>Agent</option><option>Lead agent</option></select>
    <span class="grow"></span><button class="btn" data-close="1">Cancel</button><button class="btn primary" data-start="1" ${text.trim() ? "" : "disabled"}>Start<kbd>↵</kbd></button></div></div></div>`;
};
const placeDialogHtml = () => {
  const { place, text, query } = state.dialog;
  const options = flat(dialogGroups());
  const idx = options.findIndex((o) => (o.kind === "auto" ? AUTO : o.name) === place);
  const hasText = Boolean(text.trim());
  const isAuto = place === AUTO;
  const note = hasText ? (isAuto ? "Claude picks the repo and starts there" : `New worktree of ${place}, one agent`) : isAuto ? "Pick a repo, or write a task" : isOpen(place) ? `${place} is already open` : `Opens ${place} with a shell, no agent`;
  const verb = hasText ? "Start agent" : isOpen(place) ? "Go to space" : "Open space";
  return `<div class="veil"><div class="dialog" role="dialog" aria-modal="true" aria-label="New work">${head("New work")}
    <div class="two"><div class="where">${queryField({ value: query, idx, placeholder: "Find a repo" })}${listHtml({ groups: dialogGroups(), idx })}</div>
    <div class="what"><label for="task">Task (optional)</label><textarea id="task" data-field="text" placeholder="Leave empty to only open the space">${esc(text)}</textarea></div></div>
    <div class="dfoot"><span>${esc(note)}</span><span class="grow"></span><button class="btn" data-close="1">Cancel</button><button class="btn primary" data-start="1" ${!hasText && isAuto ? "disabled" : ""}>${verb}<kbd>↵</kbd></button></div></div></div>`;
};

// ── Render: keeps the focused field, its caret and the scroll ──
const render = ({ focus = null } = {}) => {
  const win = $("#win");
  const active = document.activeElement;
  const field = focus ?? active?.dataset?.field ?? null;
  const caretAt = !focus && active?.dataset?.field ? active.selectionStart : null;
  const scroll = { tree: $(".tree")?.scrollTop ?? 0, list: $(".list")?.scrollTop ?? 0 };
  win.classList.toggle("still", Boolean($(".pop, .dialog")));
  const label = state.variant === "A" ? "New" : "New work";
  const sideButton = ({ value, name, id }) => `<button data-side="${value}" aria-label="${name}" title="${name}" aria-pressed="${state.side === value}">${icon(id)}</button>`;
  win.innerHTML = `<aside class="side"><div class="head"><span class="lights" aria-hidden="true"><i></i><i></i><i></i></span><div class="set" role="group" aria-label="Sidebar layout">${sideButton({ value: "sections", name: "Sections", id: "sections" })}${sideButton({ value: "merged", name: "Merged", id: "tree" })}</div></div>
    <button class="main-btn" data-new="1" ${state.variant === "A" ? `aria-haspopup="dialog" aria-expanded="${Boolean(state.picker)}"` : ""}>${icon("plus")}<span class="grow">${label}</span><kbd>⌘⇧N</kbd></button>
    <div class="field">${icon("search")}<input data-field="search" value="${esc(state.search)}" placeholder="${state.variant === "C" ? "Search agents and repos" : "Search"}" aria-label="Search" autocomplete="off" spellcheck="false"><kbd>⌘K</kbd></div>
    <nav class="tree" aria-label="Spaces">${treeRows().join("")}</nav></aside>${stageHtml()}
    ${state.picker ? pickerHtml() : ""}${state.dialog ? (state.variant === "B" ? placeDialogHtml() : taskDialogHtml()) : ""}
    ${state.toast ? `<div class="toast" role="status">${esc(state.toast.text)}${state.toast.undo ? `<button class="btn" data-undo="${state.toast.undo}">Undo</button>` : '<span></span>'}</div>` : ""}`;
  $("#variants").innerHTML = Object.entries(VARIANTS).map(([k, v]) => `<button data-variant="${k}" aria-pressed="${k === state.variant}">${k} · ${v.name}</button>`).join("");
  $("#line").innerHTML = VARIANTS[state.variant].line;
  $("#ran").textContent = state.ran;
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeSet === document.documentElement.dataset.theme)));
  $(".tree").scrollTop = scroll.tree;
  if ($(".list")) $(".list").scrollTop = scroll.list;
  const next = field ? $(`[data-field="${field}"]`) : null;
  if (next) {
    next.focus();
    const at = caretAt ?? next.value.length;
    next.setSelectionRange(at, at);
  }
};

// ── Actions ──
const openMain = () => {
  state.toast = null;
  if (state.variant === "A") { state.picker = state.picker ? null : { query: "", idx: 0 }; render({ focus: "query" }); return; }
  if (state.variant === "B") { state.dialog = { place: AUTO, text: "", query: "" }; render({ focus: "query" }); return; }
  openTask({ place: AUTO });
};
const openTask = ({ place, text = "" }) => { state.picker = null; state.dialog = { place, text, query: "" }; render({ focus: "text" }); };
const closeAll = () => { state.picker = null; state.dialog = null; render(); $("[data-new]").focus(); };

const chooseOption = (option) => {
  switch (option.kind) {
    case "task": openTask({ place: AUTO, text: option.text }); return;
    case "folder": state.picker = null; state.ran = "Opens the macOS folder picker, then space.new there"; render(); return;
    case "repo": openRepo({ name: option.name }); return;
    default: throw new Error(`unknown pick ${option.kind}`);
  }
};
const start = () => {
  const { place, text } = state.dialog;
  const task = text.trim();
  if (!task && (state.variant !== "B" || place === AUTO)) return;
  openRepo({ name: place === AUTO ? "storefront" : place, task });
};
const placeOf = (option) => (option.kind === "auto" ? AUTO : option.name);
const move = (step) => {
  const options = flat(state.picker ? pickerGroups() : dialogGroups());
  if (!options.length) return;
  const now = state.picker ? state.picker.idx : options.findIndex((o) => placeOf(o) === state.dialog.place);
  const idx = (now + step + options.length) % options.length;
  if (state.picker) state.picker.idx = idx;
  else state.dialog.place = placeOf(options[idx]);
  render();
  $(`#opt-${idx}`)?.scrollIntoView({ block: "nearest" });
};
const setVariant = (variant) => { clearTimeout(toastTimer); Object.assign(state, freshState(), { variant }); history.replaceState(null, "", `#${variant}`); render(); };
const setTheme = (theme) => { document.documentElement.dataset.theme = theme; render(); };

document.addEventListener("click", (event) => {
  const el = event.target.closest("button, .opt");
  if (!el) {
    if (state.picker && !event.target.closest(".pop")) closeAll();
    else if (event.target.classList.contains("veil") && !state.dialog.text.trim()) closeAll();
    return;
  }
  const d = el.dataset;
  if (d.variant) setVariant(d.variant);
  else if (d.themeSet) setTheme(d.themeSet);
  else if (el.id === "reset") setVariant(state.variant);
  else if (d.task) openTask({ place: d.task });
  else if (d.opt) {
    const option = flat(state.picker ? pickerGroups() : dialogGroups())[Number(d.opt)];
    if (state.picker) chooseOption(option);
    else { state.dialog.place = placeOf(option); render({ focus: "text" }); }
  } else if (d.new) openMain();
  else if (d.close) closeAll();
  else if (d.start) start();
  else if (d.undo) undoOpen(d.undo);
  else if (d.side) { state.side = d.side; render(); }
  else if (d.open) openRepo({ name: d.open });
  else if (d.all) { state.isAllRepos = true; render(); }
  else if (d.fold) { state.fold[d.fold] = !state.fold[d.fold]; render(); $(`[data-fold="${d.fold}"]`)?.focus({ preventScroll: true }); }
  else if (d.stage) {
    const [space, item] = d.stage.split("|");
    const s = state.spaces.find((x) => x.id === space);
    state.stage = { space, item: item || (s.agents[0] ?? s.terms[0]).id };
    state.picker = null;
    render();
  }
});
document.addEventListener("mousemove", (event) => {
  const opt = event.target.closest(".pop .opt");
  if (!opt || Number(opt.dataset.opt) === state.picker.idx) return;
  state.picker.idx = Number(opt.dataset.opt);
  render();
});
document.addEventListener("input", (event) => {
  const { field } = event.target.dataset;
  if (field === "search") state.search = event.target.value;
  else if (field === "text") state.dialog.text = event.target.value;
  else if (field === "query" && state.picker) state.picker = { query: event.target.value, idx: 0 };
  else if (field === "query") {
    state.dialog.query = event.target.value;
    const options = flat(dialogGroups());
    if (options.length && !options.some((o) => placeOf(o) === state.dialog.place)) state.dialog.place = placeOf(options[0]);
  } else return;
  render();
});
document.addEventListener("change", (event) => { if ("place" in event.target.dataset) state.dialog.place = event.target.value; });
document.addEventListener("keydown", (event) => {
  const { field } = event.target.dataset ?? {};
  const isOverlay = Boolean(state.picker || state.dialog);
  if (event.key === "Escape") {
    if (isOverlay) closeAll();
    else if (state.search) { state.search = ""; render(); }
    return;
  }
  if (event.isComposing) return;
  if (field === "query" && (event.key === "ArrowDown" || event.key === "ArrowUp")) { event.preventDefault(); move(event.key === "ArrowDown" ? 1 : -1); return; }
  if (field === "query" && event.key === "Tab" && !event.shiftKey) {
    event.preventDefault();
    if (!state.picker) { $('[data-field="text"]').focus(); return; }
    const option = flat(pickerGroups())[state.picker.idx];
    openTask({ place: option?.kind === "repo" ? option.name : AUTO, text: option?.kind === "task" ? option.text : "" });
    return;
  }
  if (event.key === "Enter" && !event.shiftKey && (field === "query" || field === "text")) {
    event.preventDefault();
    if (!state.picker) { start(); return; }
    const option = flat(pickerGroups())[state.picker.idx];
    if (option) chooseOption(option);
    return;
  }
  if (event.key === "Enter" && field === "search") { $(".tree button.row")?.click(); return; }
  if (event.key === "Tab" && state.dialog) {
    const items = [...document.querySelectorAll(".dialog :is(input, textarea, select, button):not([disabled])")];
    const edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement === edge) { event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0]).focus(); }
    return;
  }
  if (field || isOverlay || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key.toLowerCase() === "n") { event.preventDefault(); openMain(); }
  const variant = Object.keys(VARIANTS)[Number(event.key) - 1];
  if (variant) setVariant(variant);
});

document.documentElement.dataset.theme = "dark";
render();
