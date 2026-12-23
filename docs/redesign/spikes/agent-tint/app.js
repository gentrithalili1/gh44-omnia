// Agent rows at rest wear the selected fill at a low strength. Colors come from Desk's own tokens.
import { getTokens, getSpaceColors, mixColors } from "../sidebar-distill/desk/model/tokens.js";
import { ICONS } from "../sidebar-distill/desk/icons.js";

const COLUMNS = [
  { name: "Now", strength: 0 },
  { name: "Whisper", strength: 0.2 },
  { name: "Light", strength: 0.3 },
  { name: "Clear", strength: 0.4 },
];

// Synthetic: no real names or tickets.
const TREE = [
  { id: "store", name: "storefront", hue: "sky", kids: [
    { id: "cart", name: "cart-steps", kids: [
      { id: "a1", name: "Checkout redesign", state: "working", since: "14m", isLead: true, kids: [
        { id: "a2", name: "1 · cart-summary", state: "done", since: "1h" },
        { id: "a3", name: "2 · payment-form", state: "needs", since: "6m" },
        { id: "a4", name: "3 · address-step", state: "working", since: "4m" },
      ] },
    ] },
    { id: "search", name: "search-filters", kids: [
      { id: "b1", name: "Facet list keyboard support", state: "blocked", since: "11m" },
    ] },
  ] },
  { id: "omnia", name: "gh44-omnia", hue: "sage", kids: [
    { id: "v2", name: "omnia-v2", kids: [
      { id: "c1", name: "Terminal view options review", state: "idle", since: "58m" },
      { id: "c2", name: "Collapsed node design improvements", state: "idle", since: "1h" },
      { id: "c3", name: "Worktree prefill autofill fix", state: "working", since: "1m" },
    ] },
  ] },
  { id: "docs", name: "design-docs", hue: "clay", kids: [
    { id: "main", name: "main", kids: [
      { id: "d1", name: "Review color tokens", state: "done", since: "18m" },
    ] },
  ] },
];

const CLAUDE = '<path fill="#D97757" fill-rule="evenodd" d="M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z"/>';
const CROWN = '<svg class="crown" viewBox="0 0 10 6" fill="currentColor"><path d="M.9 6 0 1.3 2.7 3 5 0l2.3 3L10 1.3 9.1 6z"/></svg>';
const MARKS = {
  idle: '<circle cx="5" cy="5" r="4.25" fill="none" stroke="var(--idle)" stroke-width="1.5"/>',
  working: '<g fill="none" stroke="var(--working)" stroke-width="1.5" stroke-linecap="round"><circle cx="5" cy="5" r="4.25" opacity=".3"/><path class="spin" d="M5 .75A4.25 4.25 0 0 1 9.25 5"/></g>',
  done: '<circle cx="5" cy="5" r="5" fill="var(--doneSubtle)"/><circle cx="5" cy="5" r="3" fill="var(--done)"/>',
  needs: '<rect width="10" height="10" rx="3" fill="var(--needsSubtle)"/><path d="M5 2.2v3.2M5 7.7v.1" stroke="var(--needsText)" stroke-width="1.5" stroke-linecap="round"/>',
  blocked: '<rect width="10" height="10" rx="3" fill="var(--blockedSubtle)"/><path d="m3.2 3.2 3.6 3.6m0-3.6L3.2 6.8" stroke="var(--blockedText)" stroke-width="1.3" stroke-linecap="round"/>',
};

const params = new URLSearchParams(location.search);
const state = { theme: params.get("theme") === "light" ? "light" : "dark", current: "c2", folded: new Set() };

const chevron = (isOpen) => `<svg class="chev${isOpen ? " open" : ""}" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg>`;

const agentRow = ({ item, isSub }) => {
  const isCurrent = state.current === item.id;
  return `<button class="row agent${isSub ? " sub" : ""}" data-agent="${item.id}" aria-current="${isCurrent}">
    ${item.kids ? chevron(true) : ""}<span class="logo${item.isLead ? " lead" : ""}"><svg viewBox="0 0 24 24">${CLAUDE}</svg>${item.isLead ? CROWN : ""}</span>
    <svg class="state" viewBox="0 0 10 10" role="img" aria-label="${item.state}">${MARKS[item.state]}</svg>
    <span class="name">${item.name}</span><span class="since ${item.state}">${item.since}</span></button>`;
};

const nodes = ({ items, isSub = false }) => `<div class="kids">${items.map((item) => {
  if (item.state) return `<div class="node">${agentRow({ item, isSub })}${item.kids ? nodes({ items: item.kids, isSub: true }) : ""}</div>`;
  const isOpen = !state.folded.has(item.id);
  return `<div class="node"><button class="row tree" data-fold="${item.id}" aria-expanded="${isOpen}">${chevron(isOpen)}<span class="ico">${ICONS.branch}</span><span class="name">${item.name}</span></button>${isOpen ? nodes({ items: item.kids }) : ""}</div>`;
}).join("")}</div>`;

const sidebar = () => TREE.map((group) => {
  const isOpen = !state.folded.has(group.id);
  const { color } = getSpaceColors({ hue: group.hue, appearance: state.theme });
  return `<section><button class="row head" data-fold="${group.id}" aria-expanded="${isOpen}">${chevron(isOpen)}<span class="tile" style="background:${color}"></span><span class="name">${group.name}</span></button>${isOpen ? nodes({ items: group.kids }) : ""}</section>`;
}).join("");

const render = () => {
  const { color } = getTokens({ appearance: state.theme });
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  for (const [role, value] of Object.entries(color)) if (typeof value === "string") root.style.setProperty(`--${role}`, value);
  for (const el of document.querySelectorAll("[data-theme-id]")) el.setAttribute("aria-pressed", String(el.dataset.themeId === state.theme));
  document.getElementById("cols").innerHTML = COLUMNS.map(({ name, strength }) => {
    const fill = mixColors({ a: color.selected, b: color.chrome, amount: strength });
    const note = strength ? `${strength * 100}% of selected · ${fill}` : "no fill";
    return `<article><h2>${name}<small>${note}</small></h2><div class="side" style="--rest:${strength ? fill : "transparent"}">${sidebar()}</div></article>`;
  }).join("");
};

const setTheme = (theme) => { state.theme = theme; render(); };

document.addEventListener("click", (e) => {
  const el = e.target.closest("button");
  if (!el) return;
  const { agent, fold, themeId } = el.dataset;
  const col = [...document.querySelectorAll("article")].indexOf(el.closest("article"));
  if (themeId) return setTheme(themeId);
  if (agent) state.current = agent;
  if (fold && !state.folded.delete(fold)) state.folded.add(fold);
  render();
  const key = agent ? `[data-agent="${agent}"]` : `[data-fold="${fold}"]`;
  document.querySelectorAll("article")[col]?.querySelector(key)?.focus({ preventScroll: true });
});
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() === "t" && !e.metaKey && !e.ctrlKey) setTheme(state.theme === "dark" ? "light" : "dark");
});
render();
