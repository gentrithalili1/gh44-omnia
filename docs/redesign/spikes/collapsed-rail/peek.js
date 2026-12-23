// The rail as the sidebar folded: its cells are the groups of the view in use, and the peek is one
// group unfolded. Four frames share one synthetic world, so an answer in one shows in all.
const kid = (n, name, state) => ({ n, name, state });
const makeWorld = () => ({
  current: "rail",
  spaces: [
    { id: "play", name: "playbook-docs", hue: "ochre", branch: "main" }, { id: "front", name: "frontend", hue: "seafoam", branch: "main", behind: 3 },
    { id: "ticket", name: "ABC-5439", hue: "sage", branch: "ABC-5439" }, { id: "omnia", name: "omnia", hue: "sky", branch: "main", term: { name: "dev-server", port: 5173 } },
    { id: "v2", name: "omnia-v2", hue: "rose", branch: "omnia-v2" },
  ],
  sections: [{ id: "ship", name: "Ship", hue: "seafoam" }, { id: "review", name: "Reviews", hue: "sky" }, { id: "fixes", name: "Fixes", hue: "rose" }],
  teams: [
    { id: "filter", name: "Filter panel", space: "ticket", section: "review", state: "needs", time: "6m", now: "Bash · pnpm test filter-panel", kids: [kid(1, "chip-list", "working")], tail: ["● Tests cover the empty state now.", "● Bash(pnpm test filter-panel)", "", "  Do you want to proceed?", "  ❯ 1. Yes"] },
    { id: "distill", name: "Distill the sidebar", space: "v2", section: "fixes", state: "working", time: "31m", now: "1 · sidebar-design is blocked", kids: [kid(1, "sidebar-design", "blocked")], tail: ["● Child 1 stopped: API error 529.", "● Restarting it with the same task", "  ⎿ omnia-child --name sidebar-design", "", "✻ Working… (31m · ↓ 18k tokens)"] },
    { id: "rail", name: "Collapsed rail", space: "v2", section: "ship", state: "working", time: "2m", now: "Writing peek.js", kids: [], tail: ["● Write(collapsed-rail/peek.js)", "  ⎿ Wrote 140 lines", "● Rendering dark and light", "", "✻ Working… (2m 10s · ↓ 6k tokens)"] },
    { id: "menu", name: "Secondary menu", space: "v2", section: "ship", state: "working", time: "14m", now: "Waiting for 3 · desk-inputs", kids: [kid(1, "view-editing", "done"), kid(2, "sidebar-tree", "done"), kid(3, "desk-inputs", "working")], tail: ["● 2 of 3 children are done.", "● Bash(hc wait --children all)", "  ⎿ desk-inputs still working", "", "✻ Working… (14m · ↓ 22k tokens)"] },
    { id: "mods", name: "Remove old mods", space: "v2", section: null, state: "done", isUnseen: true, time: "9m", logo: "codex", now: "Removed 3 mods, tests pass", kids: [], tail: ["• Removed 3 mods and their layouts.", "• 212 tests pass.", "", "› "] },
    { id: "intro", name: "Rewrite the intro", space: "play", section: null, state: "idle", time: "3h", now: "Draft is in intro.md", kids: [], tail: ["● The draft is in intro.md.", "", "❯ "] },
  ],
});
let world = makeWorld();

const I = (d, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  side: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M6 3v10"/>', plus: '<path d="M8 3v10M3 8h10"/>', search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/>',
  screen: '<rect x="2" y="3" width="12" height="8" rx="1.5"/><path d="M8 11v2.5M5.5 13.5h5"/>', terminal: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M5 6.8 7 8.3 5 9.8M8.5 10h2.5"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>',
  space: '<path d="M2 4.5V12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3.5H3a1 1 0 0 0-1 1z"/>', status: '<path d="M2 9h3.5l1 2h3l1-2H14M2 9l2-6h8l2 6v4H2z"/>', lead: '<path d="M3 12.5 2 5l3.5 3L8 3.5 10.5 8 14 5l-1 7.5z"/>', section: '<path d="M2 4h12M2 8h12M2 12h7"/>',
};
const WORD = { working: "Working", needs: "Needs you", blocked: "Blocked", done: "Done, not seen", idle: "Idle" };
const ART = {
  working: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><circle cx="12" cy="12" r="9.4" stroke-opacity=".24"/><path d="M12 2.6a9.4 9.4 0 0 1 9.4 9.4"/></svg>',
  needs: '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5 2.4v2.9M5 7.6v.01"/></svg>', blocked: I('<path d="M4 4l8 8M12 4l-8 8"/>', 8), done: "", idle: "",
};
const RANK = ["needs", "blocked", "working", "done", "idle"];
const mark = (s) => `<span class="m ${s}" role="img" aria-label="${WORD[s]}">${ART[s]}</span>`;
const loud = (list) => RANK.find((s) => list.includes(s)) ?? "idle";
const seenState = (t) => (t.state === "done" && !t.isUnseen ? "idle" : t.state);
// A child's done belongs to its lead, so it never lifts the team to Done, not seen.
const teamState = (t) => loud([seenState(t), ...t.kids.map((k) => k.state).filter((s) => s !== "done")]);
const segs = (list) => (list.length ? `<span class="segs" aria-hidden="true">${list.map((s) => `<i class="seg-${s}"></i>`).join("")}</span>` : "");
const CROWN = '<svg width="10" height="6" viewBox="0 0 10 6"><path d="M.9 6 0 1.3 2.7 3 5 0l2.3 3L10 1.3 9.1 6z" fill="currentColor"/></svg>';
const logo = (t) => `<span class="logo"><img src="../status-dots/icons/${t.logo ?? "claude"}.svg" alt="">${t.kids?.length ? CROWN : ""}</span>`;
const sq = (hue) => `<i class="sq" style="background:var(--${hue})"></i>`;
const dot = (hue) => `<i class="dotc" style="background:var(--${hue})"></i>`;
const spaceOf = (t) => world.spaces.find((s) => s.id === t.space);
const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

// Each view's groups: { id, name, sub, lead (the mark), teams, act }.
const VIEWS = {
  space: { title: "By space", text: "A cell per space. One segment per team, colored by state.", start: "v2",
    groups: () => world.spaces.map((s) => ({ id: s.id, name: s.name, lead: sq(s.hue), sub: [s.branch === s.name ? count(world.teams.filter((t) => t.space === s.id).length, "team") : s.branch, s.behind ? `↓${s.behind}` : ""].filter(Boolean).join(" "), term: s.term, teams: world.teams.filter((t) => t.space === s.id), act: `New work in ${s.name}` })) },
  status: { title: "By status", text: "A cell per state, with its count. Empty states drop out.", start: "needs", hasChip: true, isCount: true,
    groups: () => RANK.map((s) => ({ id: s, name: WORD[s], lead: mark(s), sub: "", teams: world.teams.filter((t) => teamState(t) === s) })).filter((g) => g.teams.length) },
  lead: { title: "By leader", text: "A cell per lead, its segments are its children. Lone agents share No lead.", start: "menu", isTwoLine: true, isTeam: true,
    groups: () => { const lone = world.teams.filter((t) => !t.kids.length); return [...world.teams.filter((t) => t.kids.length).map((t) => ({ id: t.id, name: t.name, lead: logo(t), sub: spaceOf(t).name, teams: [t], act: `New child of ${t.name}` })), { id: "none", name: "No lead", lead: sq("subtle"), sub: count(lone.length, "agent"), teams: lone, isLone: true }]; } },
  section: { title: "Release week (a custom view)", text: "A cell per section you made, in your order, then Unsorted.", start: "ship", hasChip: true,
    groups: () => [...world.sections.map((s) => ({ id: s.id, name: s.name, lead: dot(s.hue), sub: "", teams: world.teams.filter((t) => t.section === s.id) })), { id: "rest", name: "Unsorted", lead: dot("subtle"), sub: "", teams: world.teams.filter((t) => !t.section) }] },
};
const ui = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, { open: v.start, row: null, timer: 0 }]));

const cell = (v, g, open) => {
  const state = g.teams.length ? loud(g.teams.map(teamState)) : "idle";
  const same = g.teams.filter((t) => teamState(t) === state).length;
  const isCur = g.teams.some((t) => t.id === world.current);
  const top = v.isCount ? `${g.lead}<span class="big">${g.teams.length}</span>` : `${g.lead}${state === "idle" ? "" : `${mark(state)}${same > 1 ? `<span class="n-${state}">${same}</span>` : ""}`}`;
  const bar = v.isCount ? [] : v.isTeam && !g.isLone ? g.teams[0].kids.map((k) => k.state) : g.teams.map(teamState);
  return `<button class="cell${isCur ? " cur" : ""}${open === g.id ? " open" : ""}" data-group="${g.id}" aria-label="${g.name}, ${count(g.teams.length, "team")}, ${WORD[state]}"><span class="top">${top}</span><span class="lb${v.isTwoLine || v.isCount ? " two" : ""}">${v.isCount && g.id === "done" ? "Not seen" : g.name}</span>${segs(bar)}</button>`;
};
const row = (v, g, t, on) => {
  const isFull = v.isTeam && !g.isLone;
  const main = `<div class="row${t.id === on ? " on" : ""}${t.id === world.current ? " cur" : ""}" role="button" tabindex="0" data-team="${t.id}"><span class="pair">${logo(t)}${mark(seenState(t))}</span><span class="nm">${t.name}</span><span class="meta">${v.hasChip ? `<span class="chip">${spaceOf(t).name}</span>` : ""}${isFull ? "" : segs(t.kids.map((k) => k.state))}<span>${t.time}</span></span><span></span><span class="now">${t.now}</span>${t.state === "needs" ? '<span></span><span class="ask"><button class="yes" data-answer="yes">Allow once</button><button class="no" data-answer="no">Deny</button></span>' : ""}</div>`;
  return main + (isFull ? t.kids.map((k) => `<div class="row kid" role="button" tabindex="0" data-team="${t.id}"><span class="pair">${logo({})}${mark(k.state)}</span><span class="nm">${k.n} · ${k.name}</span></div>`).join("") : "");
};
const tailOf = (t) => t.tail.map((l) => (l.startsWith("✻") ? `<span class="live">${l}</span>` : l)).join("\n");
const peekHtml = (v, g, on) => {
  const t = g.teams.find((x) => x.id === on);
  return `<div class="ph">${g.lead}<b>${g.name}</b><span class="sub">${g.sub || count(g.teams.length, "team")}</span>${g.act ? `<button class="ib" title="${g.act}" aria-label="${g.act}">${I(ICON.plus, 14)}</button>` : ""}</div>`
    + `<div class="rows">${g.teams.map((x) => row(v, g, x, on)).join("") || '<div class="none">No agents here.</div>'}${g.term ? `<div class="term">${I(ICON.terminal, 14)}${g.term.name}<span class="port">:${g.term.port}</span></div>` : ""}</div>${t ? `<div class="tail" aria-label="Last lines of ${t.name}">${tailOf(t)}</div>` : ""}`;
};

const frameOf = (key) => document.querySelector(`[data-view="${key}"] .frame`);
const drawPeek = (key) => {
  const frame = frameOf(key);
  const s = ui[key];
  const g = VIEWS[key].groups().find((x) => x.id === s.open);
  frame.querySelectorAll(".cell").forEach((c) => c.classList.toggle("open", c.dataset.group === s.open));
  let el = frame.querySelector(".peek");
  if (!g) { el?.remove(); return; }
  if (!g.teams.some((t) => t.id === s.row)) s.row = [...g.teams].sort((a, b) => RANK.indexOf(teamState(a)) - RANK.indexOf(teamState(b)))[0]?.id ?? null;
  if (!el) { el = document.createElement("div"); el.className = "peek"; frame.append(el); }
  el.innerHTML = peekHtml(VIEWS[key], g, s.row);
  const at = frame.querySelector(`[data-group="${s.open}"]`).getBoundingClientRect().top - frame.getBoundingClientRect().top;
  el.style.top = `${Math.max(8, Math.min(at, frame.clientHeight - el.offsetHeight - 8))}px`;
};
const ib = (d, label, cls = "") => `<button class="ib ${cls}" aria-label="${label}" title="${label}">${I(d)}</button>`;
const drawRail = (key) => { frameOf(key).querySelector(".list").innerHTML = VIEWS[key].groups().map((g) => cell(VIEWS[key], g, ui[key].open)).join(""); };
const drawAll = () => Object.keys(VIEWS).forEach((k) => { drawRail(k); drawPeek(k); });
document.getElementById("views").innerHTML = Object.entries(VIEWS).map(([k, v]) => `<section class="view" data-view="${k}"><h2>${v.title}</h2><p>${v.text}</p><div class="frame"><div class="rail"><div class="lights"><i></i><i></i><i></i></div><div class="acts">${ib(ICON.side, "Expand sidebar")}${ib(ICON.plus, "New work")}${ib(ICON.search, "Search")}</div><div class="rule"></div>${ib(ICON[k], `View: ${v.title}`, "viewbtn")}<div class="list names"></div><div class="foot">${ib(ICON.screen, "Machines")}${ib(ICON.gear, "Settings")}</div></div><div class="stage"></div></div></section>`).join("");

// Hover: 250ms to open the first, at once from cell to cell, 180ms to cross into the peek.
const OPEN_MS = 250;
const CLOSE_MS = 180;
const setOpen = (key, id) => { ui[key].open = id; ui[key].row = null; drawPeek(key); };
document.addEventListener("mouseover", (e) => {
  const key = e.target.closest?.("[data-view]")?.dataset.view;
  if (!key) return;
  const s = ui[key];
  const c = e.target.closest(".cell");
  if (c) { clearTimeout(s.timer); if (c.dataset.group !== s.open) s.timer = setTimeout(() => setOpen(key, c.dataset.group), s.open ? 0 : OPEN_MS); return; }
  if (e.target.closest(".peek")) {
    clearTimeout(s.timer);
    const r = e.target.closest("[data-team]");
    if (r && r.dataset.team !== s.row) { s.row = r.dataset.team; const el = frameOf(key).querySelector(".peek"); el.querySelectorAll(".row").forEach((x) => x.classList.toggle("on", x.dataset.team === s.row && !x.classList.contains("kid"))); el.querySelector(".tail").innerHTML = tailOf(world.teams.find((t) => t.id === s.row)); }
    return;
  }
  clearTimeout(s.timer);
  if (s.open) s.timer = setTimeout(() => setOpen(key, null), CLOSE_MS);
});
document.addEventListener("focusin", (e) => { const c = e.target.closest?.(".cell"); if (c?.matches(":focus-visible")) setOpen(c.closest("[data-view]").dataset.view, c.dataset.group); });
const pressTheme = () => document.querySelectorAll("[data-theme-to]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.themeTo === document.documentElement.dataset.theme));
const goTo = (id) => { const t = world.teams.find((x) => x.id === id); t.isUnseen = false; world.current = id; drawAll(); };
document.addEventListener("click", (e) => {
  const theme = e.target.closest("[data-theme-to]");
  if (theme) { document.documentElement.dataset.theme = theme.dataset.themeTo; pressTheme(); return; }
  if (e.target.closest("[data-reset]")) { world = makeWorld(); Object.entries(VIEWS).forEach(([k, v]) => { ui[k].open = v.start; ui[k].row = null; }); drawAll(); return; }
  const answer = e.target.closest("[data-answer]");
  const r = e.target.closest("[data-team]");
  if (answer) {
    const t = world.teams.find((x) => x.id === r.dataset.team);
    const isYes = answer.dataset.answer === "yes";
    Object.assign(t, { state: "working", time: "now", now: isYes ? "Running pnpm test filter-panel" : "Looking for another way", tail: [...t.tail.slice(0, 2), isYes ? "  ⎿ Running…" : "  ⎿ Denied", "", "✻ Working… (1s)"] });
    drawAll();
    return;
  }
  if (r) goTo(r.dataset.team);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") Object.keys(VIEWS).forEach((k) => setOpen(k, null));
  if (e.key === "Enter" && e.target.matches?.(".row")) goTo(e.target.dataset.team);
});
if (new URLSearchParams(location.search).get("theme") === "light") document.documentElement.dataset.theme = "light";
pressTheme();
drawAll();
document.fonts.ready.then(drawAll);
