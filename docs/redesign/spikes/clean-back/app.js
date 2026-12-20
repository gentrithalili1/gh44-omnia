// Back to where you came from: three variants of the Clean head, one history model.
// The history is the one Desk would keep (store `nav`): every jump through putOnStage pushes the
// agent that was on the stage, with its full-screen state; back and forward move without pushing.

const HISTORY_MAX = 20;
const TOAST_MS = 1400;

const ICON = {
  back: '<path d="M10 3.5L5.5 8l4.5 4.5"/>',
  fwd: '<path d="M6 3.5L10.5 8 6 12.5"/>',
  up: '<path d="M8 13V3.5M4 7.5l4-4 4 4"/>',
  down: '<path d="M4.5 6.5L8 10l3.5-3.5"/>',
  term: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M5 7l2 1.5L5 10M8.5 10.5H11"/>',
  clean: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>',
  more: '<path d="M4 8h.01M8 8h.01M12 8h.01" stroke-width="2.2"/>',
  collapse: '<path d="M9.5 3v3.5H13M6.5 13V9.5H3M9.5 6.5L13.5 2.5M6.5 9.5l-4 4"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>',
};
const svg = (name) => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${ICON[name]}</svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// ── The world ──
const TEAMS = { omnia: "Omnia redesign", billing: "Billing API" };
const AGENTS = {
  omnia: { label: "Omnia redesign", team: "omnia", lead: null, state: "done", meta: "3 sub agents · omnia-v2 · 88k ctx" },
  dnd: { label: "1 · sidebar-dnd", team: "omnia", lead: "omnia", state: "done", meta: "12m · 41k ctx" },
  confirm: { label: "2 · close-confirm", team: "omnia", lead: "omnia", state: "done", meta: "9m · 23k ctx" },
  polish: { label: "3 · polish", team: "omnia", lead: "omnia", state: "working", meta: "working 4m · 57k ctx" },
  billing: { label: "Billing API", team: "billing", lead: null, state: "done", meta: "2 sub agents · main · 64k ctx" },
  invoice: { label: "2 · invoice-pdf", team: "billing", lead: "billing", state: "done", meta: "1h · 30k ctx" },
};
const a = (id) => `<a data-go="${id}">${esc(AGENTS[id].label)}</a>`;
const card = (id, word, text) => `<div class="card"><div class="row"><span class="glyph ${AGENTS[id].state === "working" ? "working" : ""}"></span><button class="who" data-go="${id}" title="Show ${esc(AGENTS[id].label)}">${esc(AGENTS[id].label)}</button><span class="word">${word}</span><span class="tag">Sub agent</span></div><p>${text}</p></div>`;
const TRANSCRIPTS = {
  omnia: () => `
    <div class="t-prompt">where are we on round 8?</div>
    <div class="t-say"><div>Two of three sub agents reported. Drag and drop and the close confirm are done; ${a("polish")} is still on the head spacing.</div></div>
    ${card("dnd", "done", "Drag to move and reorder spaces, agents and terminals, with gh44-omnia's rules. 14 tests added.")}
    ${card("confirm", "done", "Close asks first, for one agent and for several. Undo stays.")}
    ${card("polish", "working", "Head gaps between the lead and its row: 2 of 4 panes done.")}
    <div class="t-say"><div>The token rename also touches ${a("invoice")} in Billing API: its PDF header reads <code>--crown</code>. Worth a look before you merge.</div></div>
    <div class="t-done">* Crunched for 6s · done 5:51 PM</div>`,
  dnd: () => `
    <div class="t-prompt">Drag and drop as in gh44-omnia: spaces, agents, terminals.</div>
    <div class="t-say"><div>Done. Agents drop onto a space or between rows; a lead carries its sub agents. Terminals stay in their space.</div></div>
    <div class="t-done">* Sautéed for 3s · done 5:40 PM</div>`,
  confirm: () => `
    <div class="t-prompt">Confirm before closing an agent, and before closing several.</div>
    <div class="t-say"><div>Done. One dialog for both cases; it names the agents. I left the reorder in the sidebar to ${a("dnd")}.</div></div>
    <div class="t-done">* Cogitated for 4s · done 5:44 PM</div>`,
  polish: () => `
    <div class="t-prompt">Gaps around every terminal, actions on every pane.</div>
    <div class="t-say"><div>Lead pane and the first two sub agent panes have their 6px gap and their own head. The close confirm from ${a("confirm")} needs the pane's × to call it: waiting on its commit.</div></div>
    <div class="t-say"><div>Working on the guide lines now.</div></div>`,
  billing: () => `
    <div class="t-prompt">Invoices as PDF, then the email.</div>
    ${card("invoice", "done", "PDF renders from the invoice view, 2 pages max.")}
    <div class="t-done">* Brewed for 5s · done 4:12 PM</div>`,
  invoice: () => `
    <div class="t-prompt">Render the invoice as a PDF.</div>
    <div class="t-say"><div>Done. The header reads the crown color from the shared tokens, so a rename there changes the PDF too.</div></div>
    <div class="t-done">* Churned for 4s · done 4:10 PM</div>`,
};

// ── History (what store nav would hold) ──
const START = { id: "omnia", zoomed: true };
const state = { variant: "B", stack: [START], idx: 0, menu: false, toast: null, log: [] };
const cur = () => state.stack[state.idx];
const prev = () => (state.idx > 0 ? state.stack[state.idx - 1] : null);
const next = () => (state.idx < state.stack.length - 1 ? state.stack[state.idx + 1] : null);

const log = (line) => { state.log.unshift(line); state.log = state.log.slice(0, 12); };
const logMove = (id, isPush) => {
  log(`putOnStage({ id: "${AGENTS[id].label}" })${isPush ? "" : "  <span>// back or forward: no push</span>"}`);
  log(`pane.zoom  <span>// the entry was full screen</span>`);
};

const go = (id) => {
  if (id === cur().id) return;
  state.stack = state.stack.slice(0, state.idx + 1).concat({ id, zoomed: true }).slice(-HISTORY_MAX);
  state.idx = state.stack.length - 1;
  state.menu = false;
  log(`nav.back.push("${AGENTS[state.stack[state.idx - 1].id].label}")  <span>// forward cleared</span>`);
  logMove(id, true);
  render(true);
};
const step = (by, fromKey = false) => {
  const target = state.stack[state.idx + by];
  if (!target) return;
  state.idx += by;
  state.menu = false;
  logMove(target.id, false);
  if (fromKey) state.toast = `${by < 0 ? "Back to" : "Forward to"} ${AGENTS[target.id].label}`;
  render(true);
};
const jump = (i) => { if (i !== state.idx) step(i - state.idx); };

// ── Heads ──
const tail = (id) => {
  const m = AGENTS[id];
  return `${m.lead ? "" : '<span class="lead-pill">Lead</span>'}`;
};
const rightSide = `<span class="spacer"></span>
  <div class="switch" aria-hidden="true"><span>${svg("term")}Terminal</span><span class="on">${svg("clean")}Clean</span></div>
  <button class="ib" title="Pane menu">${svg("more")}</button>
  <button class="ib pressed" title="Leave full screen">${svg("collapse")}</button>
  <button class="ib" title="Close">${svg("x")}</button>`;
const glyph = (m) => `<span class="glyph ${m.state === "working" ? "working" : ""}"></span>`;
const backBtn = (entry) => `<button class="back" data-step="-1" title="Back to ${esc(AGENTS[entry.id].label)} (⌘[)">${svg("back")}<span>${esc(AGENTS[entry.id].label)}</span></button><span class="head-sep"></span>`;

const HEADS = {
  // A: the lead's recommendation. A named back when there is history, an "up to lead" on every sub agent.
  A: (id) => {
    const m = AGENTS[id];
    const p = prev();
    return `${p ? backBtn(p) : ""}${glyph(m)}<span class="name">${esc(m.label)}</span>${tail(id)}
      ${m.lead ? `<button class="up" data-go="${m.lead}" title="Up to ${esc(AGENTS[m.lead].label)}, its lead">${svg("up")}Lead</button>` : ""}
      <span class="meta">${m.meta}</span>${rightSide}`;
  },
  // B: the lead's name is part of a sub agent's title; back shows only when it goes somewhere else.
  B: (id) => {
    const m = AGENTS[id];
    const p = prev();
    const isBackUp = p !== null && m.lead !== null && p.id === m.lead;
    return `${p && !isBackUp ? backBtn(p) : ""}${glyph(m)}
      ${m.lead ? `<button class="crumb" data-go="${m.lead}" title="Up to ${esc(AGENTS[m.lead].label)}, its lead (⌘[ goes back too)">${esc(AGENTS[m.lead].label)}</button><span class="crumb-sep">/</span>` : ""}
      <span class="name">${esc(m.label)}</span>${tail(id)}<span class="meta">${m.meta}</span>${rightSide}`;
  },
  // C: browser arrows always there, the name opens the recent agents.
  C: (id) => {
    const m = AGENTS[id];
    const p = prev();
    const n = next();
    return `<button class="ib" data-step="-1" ${p ? "" : "disabled"} title="${p ? `Back to ${esc(AGENTS[p.id].label)} (⌘[)` : "Nothing to go back to"}">${svg("back")}</button>
      <button class="ib" data-step="1" ${n ? "" : "disabled"} title="${n ? `Forward to ${esc(AGENTS[n.id].label)} (⌘])` : "Nothing to go forward to"}">${svg("fwd")}</button>
      <span class="head-sep"></span>${glyph(m)}
      <button class="name-btn" data-menu title="Recent agents" aria-expanded="${state.menu}"><span class="name">${esc(m.label)}</span>${svg("down")}</button>${tail(id)}
      ${m.lead ? `<button class="of-lead" data-go="${m.lead}" title="Show its lead">of <b>${esc(AGENTS[m.lead].label)}</b></button>` : ""}
      <span class="meta">${m.meta}</span>${rightSide}`;
  },
};

const recentMenu = () => {
  const seen = new Set();
  const rows = state.stack.map((e, i) => ({ ...e, i })).reverse().filter((e) => (seen.has(e.id) ? false : seen.add(e.id)));
  return `<div class="menu" role="menu"><h3>Recent in this window</h3>${rows.map((e) => `<button role="menuitem" class="${e.i === state.idx ? "cur" : ""}" data-jump="${e.i}">${glyph(AGENTS[e.id])}<span>${esc(AGENTS[e.id].label)}</span><span class="where">${e.i === state.idx ? "here" : TEAMS[AGENTS[e.id].team]}</span></button>`).join("")}</div>`;
};

// ── Notes per variant ──
const NOTES = {
  A: {
    title: "A · Named back and Up (the lead's recommendation)",
    lead: "A back button that names its target, shown only after a jump. Every sub agent's head also has Lead, which goes up to its lead.",
    points: [
      "<b>Clear target:</b> the button says where it goes, so you never guess.",
      "<b>Two buttons for one place:</b> after lead → sub agent, Back and Lead both go to Omnia redesign. That is the common case.",
      "Lead is an extra control on every sub agent head, also on narrow panes in the team row, where the lead is already above.",
    ],
  },
  B: {
    title: "B · Path (pick)",
    lead: "A sub agent's title reads lead / sub agent, and the lead's name is the way up. The named back appears only when back goes somewhere the path does not: a sibling or another team.",
    points: [
      "<b>One control per place:</b> lead → 3 · polish shows the path only. 3 · polish → 2 · close-confirm adds ‹ 3 · polish.",
      "The path also answers whose sub agent this is, which the head does not say today.",
      "On narrow sub agent panes the lead's name drops out with the meta (fit tight / mini): the lead is right above.",
      "⌘[ / ⌘] keep the full history, so a keyboard user never needs the button.",
    ],
  },
  C: {
    title: "C · Arrows and Recent",
    lead: "Browser arrows on every head, always there and greyed when empty. A click on the name opens the agents recently shown in this window.",
    points: [
      "<b>Most power:</b> forward has a button, and Recent jumps several steps at once.",
      "Two greyed arrows on every pane, most of the time doing nothing: noise on a head that is already full.",
      "Arrows do not say where they go until you hover. The name turning into a menu hides that it is a name.",
    ],
  },
};

// ── Render ──
const $ = (id) => document.getElementById(id);
let toastTimer = 0;
const render = (isSwap = false) => {
  const entry = cur();
  const m = AGENTS[entry.id];
  $("variants").innerHTML = Object.keys(HEADS).map((v) => `<button role="tab" aria-selected="${v === state.variant}" data-variant="${v}">${NOTES[v].title.split(" (")[0]}${v === "B" ? '<span class="pick-tag">pick</span>' : ""}</button>`).join("");
  const openTeams = [...new Set(state.stack.map((e) => AGENTS[e.id].team))];
  $("tabrow").innerHTML = openTeams.map((t) => `<span class="t ${t === m.team ? "on" : ""}"><span class="dot"></span>${TEAMS[t]}</span>`).join("")
    + `<span class="zoom-note">${svg("collapse")}full screen</span>`;
  $("head").innerHTML = HEADS[state.variant](entry.id);
  const body = $("body");
  body.innerHTML = TRANSCRIPTS[entry.id]();
  if (isSwap) { body.classList.remove("swap"); void body.offsetWidth; body.classList.add("swap"); body.scrollTop = 0; }
  $("input-name").textContent = `Message ${m.label}`;
  $("overlay").innerHTML = (state.variant === "C" && state.menu ? recentMenu() : "") + (state.toast ? `<div class="toast" role="status">${esc(state.toast)}</div>` : "");
  if (state.toast) { clearTimeout(toastTimer); toastTimer = setTimeout(() => { state.toast = null; render(); }, TOAST_MS); }
  const n = NOTES[state.variant];
  $("note-title").textContent = n.title;
  $("note-lead").textContent = n.lead;
  $("note-points").innerHTML = n.points.map((p) => `<li>${p}</li>`).join("");
  $("history").innerHTML = state.stack.map((e, i) => `<li class="${i === state.idx ? "cur" : ""}">${esc(AGENTS[e.id].label)}<span class="z">${i === state.idx ? "shown" : i < state.idx ? "back" : "forward"}</span></li>`).join("");
  $("log").innerHTML = state.log.map((l) => `<li>${l}</li>`).join("") || '<li><span>Nothing yet: click a name.</span></li>';
};

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-go],[data-step],[data-variant],[data-menu],[data-jump],#reset");
  if (!t) { if (state.menu) { state.menu = false; render(); } return; }
  if (t.dataset.variant) { state.variant = t.dataset.variant; state.menu = false; render(); return; }
  if (t.id === "reset") { state.stack = [START]; state.idx = 0; state.log = []; state.menu = false; render(true); return; }
  if (t.dataset.go) { go(t.dataset.go); return; }
  if (t.dataset.step) { step(Number(t.dataset.step)); return; }
  if (t.dataset.jump) { jump(Number(t.dataset.jump)); return; }
  if ("menu" in t.dataset) { state.menu = !state.menu; render(); }
});
document.addEventListener("keydown", (e) => {
  const isMod = e.metaKey || e.altKey;
  if (isMod && (e.code === "BracketLeft" || e.code === "BracketRight")) {
    e.preventDefault();
    step(e.code === "BracketLeft" ? -1 : 1, true);
  } else if (e.key === "Escape" && state.menu) { state.menu = false; render(); }
});

// A state to open on, for links and render checks: #v=B&path=omnia,polish,confirm&i=2&menu=1
const readHash = () => {
  const q = new URLSearchParams(location.hash.slice(1));
  if (HEADS[q.get("v")]) state.variant = q.get("v");
  const path = (q.get("path") ?? "").split(",").filter((id) => AGENTS[id]);
  if (path.length > 0) {
    state.stack = path.map((id) => ({ id, zoomed: true }));
    state.idx = Math.min(Math.max(Number(q.get("i") ?? path.length - 1), 0), path.length - 1);
  }
  state.menu = q.get("menu") === "1";
};
readHash();
render();
