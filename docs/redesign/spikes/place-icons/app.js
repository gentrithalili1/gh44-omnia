// Desk's place icons side by side, in the sidebar and the dialogs that show them. Colors are the mod's own tokens.
import { getTokens, getSpaceColors } from "../../../../gh44-omnia/mods/gh44-desk/model/tokens.js";
import { KINDS, SETS, SERVER, PLUS, TRASH } from "./icons.js";

const params = new URLSearchParams(location.search);
const state = { theme: params.get("theme") === "light" ? "light" : "dark", pick: { ...(SETS.find((s) => s.id === params.get("set")) ?? SETS[0]).pick } };

// Synthetic: no real names or tickets.
const SPACES = [
  { name: "~", hue: "seafoam", count: 2 },
  { name: "storefront", hue: "sky", count: 3, checkouts: ["main", "cart-steps", "search-filters"] },
  { name: "design-docs", hue: "clay", count: 1, checkouts: ["main", "color-review"] },
];

const optionOf = ({ kind, pick }) => {
  const option = KINDS.find((k) => k.id === kind).options.find((o) => o.id === pick[kind]);
  return option.isSame ? optionOf({ kind: "worktree", pick }) : option;
};
const hueOf = (hue) => getSpaceColors({ hue, appearance: state.theme }).color;
const place = ({ kind, pick, hue = null }) => `<span class="ico"${hue ? ` style="color:${hueOf(hue)}"` : ""}>${optionOf({ kind, pick }).svg}</span>`;
const raw = (svg) => `<span class="ico">${svg}</span>`;
const chevron = '<svg class="chev" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="m2.5 4.5 3.5 3.5 3.5-3.5"/></svg>';

const checkoutRow = ({ pick, name }) => `<div class="node"><div class="row leaf">${place({ kind: name === "main" ? "main" : "worktree", pick })}<span class="mono name">${name}</span></div></div>`;
const sidebar = (pick) => `<div class="side"><div class="row head">${chevron}${place({ kind: "machine", pick })}<span class="name on">Macbook Pro</span><i class="online"></i></div>
  <div class="kids">${SPACES.map((s) => `<div class="node"><div class="row${s.checkouts ? "" : " leaf"}">${s.checkouts ? chevron : ""}${place({ kind: "space", pick, hue: s.hue })}<span class="name on">${s.name}</span><span class="n">${s.count}</span></div>
    ${s.checkouts ? `<div class="kids">${s.checkouts.map((name) => checkoutRow({ pick, name })).join("")}</div>` : ""}</div>`).join("")}</div></div>`;

const setCard = (set) => {
  const isCurrent = Object.entries(set.pick).every(([k, v]) => state.pick[k] === v);
  return `<article><button class="use" data-set="${set.id}" aria-pressed="${isCurrent}"><span class="big">${KINDS.map((k) => place({ kind: k.id, pick: set.pick, hue: k.isHued ? "sky" : null })).join("")}</span>
    <b>${set.name}</b><small>${set.why}</small></button>${sidebar(set.pick)}</article>`;
};

const picks = () => KINDS.map((k) => `<fieldset><legend>${k.name}</legend>${k.options.map((o) => {
  const pick = { ...state.pick, [k.id]: o.id };
  return `<button class="opt" data-kind="${k.id}" data-option="${o.id}" aria-pressed="${state.pick[k.id] === o.id}">${place({ kind: k.id, pick, hue: k.isHued ? "sky" : null })}<span>${o.name}</span></button>`;
}).join("")}</fieldset>`).join("");

const item = ({ ico, name, hint = "", isMono = false, isOn = false }) => `<div class="item${isOn ? " cur" : ""}">${ico}<span class="${isMono ? "mono " : ""}name on">${name}</span><span class="hint">${hint}</span></div>`;
const pop = ({ title, body }) => `<section><h3>${title}</h3><div class="pop">${body}</div></section>`;
const label = (text) => `<div class="label">${text}</div>`;

const views = () => {
  const { pick } = state;
  const at = (kind, hue) => place({ kind, pick, hue });
  return `<section><h3>Sidebar</h3>${sidebar(pick)}</section>
  ${pop({ title: "New work, where", body: label("Open spaces") + SPACES.map((s, i) => item({ ico: at("space", s.hue), name: s.name, hint: s.checkouts ? "main" : "", isOn: i === 1 })).join("")
    + item({ ico: at("worktree"), name: "cart-steps", hint: "storefront" }) + label("build-server") + item({ ico: raw(SERVER), name: "nightly", hint: "main" }) })}
  ${pop({ title: "New work, checkout", body: item({ ico: raw(PLUS), name: "New worktree" }) + item({ ico: at("main"), name: "Main checkout", isOn: true })
    + item({ ico: at("worktree"), name: "cart-steps", hint: "open" }) + item({ ico: at("worktree"), name: "search-filters" }) })}
  ${pop({ title: "Worktrees dialog", body: `<div class="dhead">${at("space", "sky")}<b>storefront</b></div><div class="tabs"><span class="cur">${at("worktree")}Worktrees</span><span>${at("branch")}Branches</span></div>`
    + item({ ico: at("main"), name: "main", hint: "2h", isMono: true, isOn: true }) + item({ ico: at("worktree"), name: "cart-steps", hint: "14m", isMono: true }) + item({ ico: at("branch"), name: "old-checkout", hint: "3w", isMono: true }) })}
  ${pop({ title: "Space menu", body: item({ ico: raw(PLUS), name: "New agent…" }) + item({ ico: at("worktree"), name: "Manage worktrees…" }) + item({ ico: raw(TRASH), name: "Remove worktree…" }) })}
  ${pop({ title: "Group agents, status bar", body: item({ ico: at("space"), name: "By space", hint: "⌥1", isOn: true }) + `<div class="status">${at("space", "sky")}storefront${at("branch")}<span class="mono">cart-steps</span></div>` })}`;
};

const render = () => {
  const { color } = getTokens({ appearance: state.theme });
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  for (const [role, value] of Object.entries(color)) if (typeof value === "string") root.style.setProperty(`--${role}`, value);
  for (const el of document.querySelectorAll("[data-theme-id]")) el.setAttribute("aria-pressed", String(el.dataset.themeId === state.theme));
  document.getElementById("sets").innerHTML = SETS.map(setCard).join("");
  document.getElementById("picks").innerHTML = picks();
  document.getElementById("views").innerHTML = views();
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el) return;
  const { set, kind, option, themeId } = el.dataset;
  if (themeId) state.theme = themeId;
  if (set) state.pick = { ...SETS.find((s) => s.id === set).pick };
  if (kind) state.pick[kind] = option;
  render();
  document.querySelector(set ? `[data-set="${set}"]` : kind ? `[data-kind="${kind}"][data-option="${option}"]` : `[data-theme-id="${themeId}"]`)?.focus({ preventScroll: true });
});
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "t" || e.metaKey || e.ctrlKey) return;
  state.theme = state.theme === "dark" ? "light" : "dark";
  render();
});
render();
