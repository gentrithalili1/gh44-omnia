// Today's rail beside three options, on one synthetic world. Colors and marks follow gh44-desk.
const team = (name, state, time, opt = {}) => ({ name, state, time, kids: [], logo: "claude", ...opt });
const BASE = [
  { id: "play", name: "playbook-docs", hue: "ochre", teams: [team("Rewrite the intro", "idle", "3h")] },
  { id: "front", name: "frontend", hue: "seafoam", teams: [] },
  { id: "ticket", name: "ABC-5439", hue: "sage", teams: [team("Filter panel", "done", "12m", { kids: ["idle"], isUnseen: true })] },
  { id: "omnia", name: "gh44-omnia", hue: "sky", teams: [] },
  { id: "v2", name: "omnia-v2", hue: "rose", isCurrent: true, teams: [
    team("Collapsed rail", "working", "2m", { isCurrent: true }),
    team("Secondary menu", "working", "14m", { kids: ["idle", "idle", "idle"] }),
    team("Distill the sidebar", "working", "31m", { kids: ["working"] }),
    team("Remove old mods", "idle", "2h", { logo: "codex" }),
  ] },
];
const clone = () => structuredClone(BASE);
const SCENES = {
  now: clone,
  needs: () => {
    const w = clone();
    w[2].teams[0] = team("Filter panel", "needs", "6m", { kids: ["working"] });
    w[0].teams[0] = team("Rewrite the intro", "blocked", "4m");
    return w;
  },
  many: () => [...clone(),
    { id: "s6", name: "billing-api", hue: "clay", teams: [team("Invoice export", "working", "9m")] },
    { id: "s7", name: "ABC-5502", hue: "sage", teams: [team("Date picker", "needs", "1m")] },
    { id: "s8", name: "ABC-5517", hue: "sage", teams: [] },
    { id: "s9", name: "theme", hue: "lavender", teams: [team("Contrast pass", "idle", "1d")] },
    { id: "s10", name: "brain", hue: "sky", teams: [] },
    { id: "s11", name: "build-cache", hue: "ochre", teams: [team("Warm the cache", "working", "3m", { logo: "codex" })] },
    { id: "s12", name: "candidate-page", hue: "red", teams: [] }],
};

const I = (d, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  side: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M6 3v10"/>', plus: '<path d="M8 3v10M3 8h10"/>', search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/>',
  screen: '<rect x="2" y="3" width="12" height="8" rx="1.5"/><path d="M8 11v2.5M5.5 13.5h5"/>', down: '<path d="M4 6l4 4 4-4"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.8M8 12.4v1.8M1.8 8h1.8M12.4 8h1.8M3.6 3.6l1.3 1.3M11.1 11.1l1.3 1.3M3.6 12.4l1.3-1.3M11.1 4.9l1.3-1.3"/>',
};
const WORD = { working: "working", needs: "need you", blocked: "blocked", done: "done", idle: "idle" };
const MARK = {
  working: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><circle cx="12" cy="12" r="9.4" stroke-opacity=".24"/><path d="M12 2.6a9.4 9.4 0 0 1 9.4 9.4"/></svg>',
  needs: '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5 2.4v2.9M5 7.6v.01"/></svg>', blocked: I('<path d="M4 4l8 8M12 4l-8 8"/>', 8), done: "", idle: "",
};
const mark = (s) => `<span class="m ${s}" role="img" aria-label="${WORD[s]}">${MARK[s]}</span>`;
const short = (n) => n.replace(/^gh44-/, "");
const states = (sp) => sp.teams.flatMap((t) => [t.state, ...t.kids]);
// The rule of model/urgent.js: needs you, blocked, working, then done until seen.
const urgent = (sp) => {
  for (const s of ["needs", "blocked", "working"]) { const n = states(sp).filter((x) => x === s).length; if (n) return { s, n }; }
  const n = sp.teams.filter((t) => t.state === "done" && t.isUnseen).length;
  return n ? { s: "done", n } : null;
};
// A: initials that differ. A ticket gives its last two digits, a name with parts one letter each.
const initials = (n) => { const s = short(n); const ticket = /^[A-Z]+-\d*(\d\d)$/.exec(s); if (ticket) return ticket[1]; const p = s.split("-"); return p.length > 1 ? (/^v\d/.test(p[1]) ? p[1] : p[0][0] + p[1][0]) : s.slice(0, 2); };
const CROWN = '<svg width="10" height="6" viewBox="0 0 10 6"><path d="M.9 6 0 1.3 2.7 3 5 0l2.3 3L10 1.3 9.1 6z" fill="currentColor"/></svg>';
const logo = (t) => `<span class="logo"><img src="../status-dots/icons/${t.logo}.svg" alt="">${t.kids.length ? CROWN : ""}</span>`;
const shown = (t) => (t.state === "done" && !t.isUnseen ? "idle" : t.state);

const oldTile = (sp) => { const u = urgent(sp); return `<button class="tile${sp.isCurrent ? " cur" : ""}" title="${sp.name}" style="background:var(--${sp.hue}T);color:color-mix(in srgb,var(--${sp.hue}) 82%,var(--text))">${short(sp.name).slice(0, 2)}${u ? `<span class="b">${mark(u.s)}</span>` : ""}</button>`; };
const newTile = (sp) => { const u = urgent(sp); return `<button class="tile${sp.isCurrent ? " cur" : ""}" title="${sp.name}">${initials(sp.name)}${u ? `<span class="b">${mark(u.s)}</span>` : ""}</button>`; };
const cell = (sp) => { const u = urgent(sp); return `<button class="cell${sp.isCurrent ? " cur" : ""}" data-space="${sp.id}" aria-label="${sp.name}${u ? `, ${u.n} ${WORD[u.s]}` : ""}"><span class="top"><i class="sq" style="background:var(--${sp.hue})"></i>${u ? `${mark(u.s)}${u.n > 1 ? `<span class="n-${u.s}">${u.n}</span>` : ""}` : ""}</span><span class="lb">${short(sp.name)}</span></button>`; };
const MAX = 4;
const group = (sp) => `<div class="grp"><button class="gh" title="${sp.name}"><span class="lb">${short(sp.name)}</span></button>${sp.teams.slice(0, MAX).map((t) => `<button class="tm${t.isCurrent ? " cur" : ""}" title="${t.name}">${logo(t)}${mark(shown(t))}</button>`).join("")}</div>`;
const card = (sp) => `<div class="chead"><i class="sq" style="background:var(--${sp.hue})"></i>${sp.name}<span class="sub">${states(sp).length ? `${states(sp).length} agents` : ""}</span></div>${sp.teams.map((t) => `<button class="crow">${logo(t)}${mark(shown(t))}<span class="nm">${t.name}</span><span class="t">${t.time}</span></button>`).join("") || '<div class="crow sub">No agents</div>'}`;

const COLS = [
  { id: "now", title: "Today", text: "Two tiles say om. Color is the loudest thing and means nothing urgent.", w: 170, list: "tiles", draw: oldTile },
  { id: "a", title: "A. Quiet tiles", text: "Unique initials, no fills. Color is left to state. Smallest change.", w: 170, list: "tiles a", draw: newTile },
  { id: "b", title: "B. Names (recommended)", text: "The name replaces the initials. Above it: the space's color, its most urgent state and how many agents are in it. Hover a space to see its teams and jump to one.", w: 370, list: "names", draw: cell },
  { id: "c", title: "C. Teams", text: "Every team is a button, one click away. Teams look alike until hovered.", w: 170, list: "crew", draw: group },
];
let scene = "now";
let open = "v2";

const ib = (d, label) => `<button class="ib" aria-label="${label}" title="${label}">${I(d)}</button>`;
const placeCard = () => {
  const frame = document.querySelector("#col-b .frame");
  frame.querySelector(".card")?.remove();
  frame.querySelectorAll(".cell").forEach((x) => x.classList.toggle("open", x.dataset.space === open));
  const at = frame.querySelector(`[data-space="${open}"]`);
  const sp = SCENES[scene]().find((s) => s.id === open);
  if (!at || !sp) return;
  const el = document.createElement("div");
  el.className = "card";
  el.innerHTML = card(sp);
  frame.append(el);
  const top = at.getBoundingClientRect().top - frame.getBoundingClientRect().top;
  el.style.top = `${Math.max(8, Math.min(top, frame.clientHeight - el.offsetHeight - 8))}px`;
};
const render = () => {
  const world = SCENES[scene]();
  document.getElementById("cols").innerHTML = COLS.map((c) => `<section class="col" id="col-${c.id}" style="width:${c.w}px"><h2>${c.title}</h2><p>${c.text}</p><div class="frame"><div class="rail"><div class="lights"><i></i><i></i><i></i></div><div class="acts">${ib(ICON.side, "Expand sidebar")}${ib(ICON.plus, "New work")}${ib(ICON.search, "Search")}</div><div class="rule"></div><div class="list ${c.list}">${world.map(c.draw).join("")}</div>${c.id === "now" ? `<div class="foot old">${I(ICON.screen, 14)}<span class="gear">${I(ICON.gear, 14)}${I(ICON.down, 10)}</span></div>` : `<div class="foot">${ib(ICON.screen, "Machines")}${ib(ICON.gear, "Settings")}</div>`}</div><div class="stage"></div></div></section>`).join("");
  document.querySelectorAll("[data-scene]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.scene === scene));
  document.querySelectorAll("[data-theme-to]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.themeTo === document.documentElement.dataset.theme));
  placeCard();
};
const show = (e) => { const x = e.target.closest?.(".cell"); if (x && x.dataset.space !== open) { open = x.dataset.space; placeCard(); } };
document.addEventListener("mouseover", show);
document.addEventListener("focusin", show);
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-scene],[data-theme-to]");
  if (!b) return;
  if (b.dataset.scene) { scene = b.dataset.scene; open = scene === "needs" ? "ticket" : "v2"; }
  if (b.dataset.themeTo) document.documentElement.dataset.theme = b.dataset.themeTo;
  render();
});
const q = new URLSearchParams(location.search);
if (SCENES[q.get("scene")]) { scene = q.get("scene"); open = scene === "needs" ? "ticket" : "v2"; }
if (q.get("theme") === "light") document.documentElement.dataset.theme = "light";
render();
document.fonts.ready.then(placeCard);
