// The page: which view, theme and options show; one state drives both columns, so they stay in step.
import { makeDrawer, LENSES } from "./sidebar.js";
import { takeTokens, flipToken } from "./desk/model/rules.js";
import { WORLD } from "./data.js";

const params = new URLSearchParams(location.search);
const state = {
  lens: params.get("view") ?? "spaces", appearance: params.get("theme") ?? "dark", newWork: params.get("new") ?? "solid", isGrid: params.has("grid"),
  menu: params.get("menu"), query: params.get("q") ?? "", tokens: [], fold: { "sec:spaces": true }, current: "a1",
};
if (params.has("filter")) state.tokens = takeTokens({ text: params.get("filter"), tokens: [], isAll: true, world: WORLD }).tokens;
if (params.has("open")) state.fold["sec:spaces"] = false;

const $ = (sel, root = document) => root.querySelector(sel);

const act = (action) => {
  let focus = action.focus ?? null;
  switch (action.kind) {
    case "fold": state.fold = { ...state.fold, [action.key]: !state.fold[action.key] }; break;
    case "open": state.current = action.id; break;
    case "menu": state.menu = state.menu === action.menu ? null : action.menu; break;
    case "query": {
      const taken = takeTokens({ text: action.query, tokens: state.tokens, isAll: false, world: WORLD });
      state.query = taken.text;
      state.tokens = taken.tokens;
      break;
    }
    case "flip": state.tokens = flipToken({ tokens: state.tokens, index: action.index }); break;
    case "drop": state.tokens = state.tokens.filter((_t, i) => i !== action.index); break;
    case "pick": {
      const a = action.action;
      state.menu = null;
      if (a.kind === "setLens") state.lens = a.lens;
      if (a.kind === "ruleField") state.menu = `filter:${a.field}`;
      if (a.kind === "addFilter") state.tokens = [...state.tokens.filter((r) => r.field !== a.rule.field || r.value !== a.rule.value), a.rule];
      break;
    }
    default: throw new Error(`unknown action ${action.kind}`);
  }
  render({ focus });
};

// The grid measures what is drawn: the center of every icon that carries data-col, per column.
const COLS = [["head", "Head icons"], ["fold", "Chevrons"], ["mark", "Tree icons"], ["trail", "Row end"]];
const measure = (frame) => {
  const box = frame.getBoundingClientRect();
  const found = Object.fromEntries(COLS.map(([k]) => [k, new Set()]));
  for (const node of frame.querySelectorAll("[data-col]")) {
    if (node.closest(".menu")) continue;
    const r = node.getBoundingClientRect();
    if (r.width) found[node.dataset.col].add(Math.round((r.left + r.width / 2 - box.left - 1) * 10) / 10);
  }
  return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]));
};

const placeMenu = (frame) => {
  const menu = $(".menu", frame);
  if (!menu) return;
  const f = frame.getBoundingClientRect();
  const a = $(`#${menu.dataset.anchor}`, frame).getBoundingClientRect();
  menu.style.top = `${a.bottom - f.top - 1 + 4}px`;
  // Current: left edge under the button's (getMenuSpot). Proposed: right edge on the sidebar's.
  if (frame.classList.contains("current")) menu.style.left = `${a.left - f.left - 1}px`;
  else menu.style.left = `${264 - menu.offsetWidth}px`;
};

const render = ({ focus = null } = {}) => {
  const main = $("#pairs");
  const active = focus ?? document.activeElement?.id ?? null;
  const caret = document.activeElement?.selectionStart ?? null;
  const scrolls = [...main.querySelectorAll(".pbody")].map((n) => n.scrollTop);
  document.documentElement.dataset.theme = state.appearance;
  const lenses = state.lens === "all" ? LENSES : LENSES.filter((l) => l.id === state.lens);
  main.replaceChildren(...lenses.map((lens) => {
    const pair = document.createElement("section");
    pair.className = "pair";
    pair.setAttribute("aria-label", lens.label);
    for (const variant of ["current", "proposed"]) {
      const col = document.createElement("div");
      col.className = "col";
      const h = document.createElement("h2");
      h.textContent = `${variant === "current" ? "Current" : "Proposed"}${state.lens === "all" ? `, ${lens.label}` : ""}`;
      const frame = makeDrawer({ variant, appearance: state.appearance, state, lens: lens.id, act, newWork: state.newWork }).draw();
      const read = document.createElement("p");
      read.className = "read";
      col.append(h, frame, read);
      pair.append(col);
    }
    return pair;
  }));
  main.querySelectorAll(".pbody").forEach((n, i) => { n.scrollTop = scrolls[i] ?? 0; });
  for (const frame of main.querySelectorAll(".frame")) {
    placeMenu(frame);
    const found = measure(frame);
    const read = frame.nextElementSibling;
    read.hidden = !state.isGrid;
    if (!state.isGrid) continue;
    read.textContent = COLS.map(([k, label]) => `${label} ${found[k].join(", ") || "none"}`).join("  ·  ");
    for (const [k] of COLS) for (const x of found[k]) {
      const line = document.createElement("i");
      line.className = `gl ${k}`;
      line.style.left = `${x - 0.5}px`;
      frame.append(line);
    }
  }
  for (const b of document.querySelectorAll("[data-set]")) {
    const [k, v] = b.dataset.set.split("=");
    b.setAttribute("aria-pressed", String(k === "isGrid" ? state.isGrid : state[k] === v));
  }
  const target = active && document.getElementById(active);
  if (target) {
    target.focus({ preventScroll: true });
    if (target.tagName === "INPUT") target.setSelectionRange(caret ?? target.value.length, caret ?? target.value.length);
  }
  window.measured = [...main.querySelectorAll(".frame")].map((f) => ({ variant: f.classList[1], ...measure(f) }));
};

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-set]");
  if (b) {
    const [k, v] = b.dataset.set.split("=");
    if (k === "isGrid") state.isGrid = !state.isGrid;
    else state[k] = v;
    render();
    return;
  }
  const d = e.target.closest("[data-demo]");
  if (d) {
    state.menu = null; state.query = ""; state.tokens = [];
    if (d.dataset.demo === "filter") state.menu = "filter";
    if (d.dataset.demo === "view") state.menu = "view";
    if (d.dataset.demo === "filtered") state.tokens = [{ field: "status", op: "is", value: "needs" }, { field: "status", op: "is", value: "working" }, { field: "space", op: "not", value: "infra" }];
    if (d.dataset.demo === "closed") state.tokens = [{ field: "status", op: "is", value: "closed" }];
    render();
    return;
  }
  // A click handled inside a frame replaced its nodes: only a live target outside a menu closes it.
  if (state.menu && document.contains(e.target) && !e.target.closest(".menu")) { state.menu = null; render(); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { state.menu = null; render(); return; }
  if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || e.altKey) return;
  if ((e.key === "Enter" || e.key === " ") && e.target.getAttribute("role")) { e.preventDefault(); e.target.click(); return; }
  if (e.key === "g") { state.isGrid = !state.isGrid; render(); }
  if (e.key === "t") { state.appearance = state.appearance === "dark" ? "light" : "dark"; render(); }
  if (LENSES[Number(e.key) - 1]) { state.lens = LENSES[Number(e.key) - 1].id; render(); }
});
render();
document.fonts.ready.then(() => render());
