// The page: which view, theme and options show; one state drives both columns, so they stay in step.
import { makeDrawer, LENSES } from "./sidebar.js";
import { takeTokens, flipToken } from "../sidebar-distill/desk/model/rules.js";
import { WORLD } from "./data.js";

const COLUMNS = [
  ["current", "Current", "state is the icon"],
  ["stock", "A. Stock marks", "Herdr's own marks, Desk colors"],
  ["dots", "B. Dots only", "one shape, color says it"],
  ["left", "C. Both left", "crown on the agent icon, right side free"],
];

const params = new URLSearchParams(location.search);
const state = {
  lens: params.get("view") ?? "spaces", appearance: params.get("theme") ?? "dark", newWork: params.get("new") ?? "solid",
  menu: params.get("menu"), query: params.get("q") ?? "", tokens: [], fold: { "sec:spaces": true }, current: "a1",
};
if (params.has("filter")) state.tokens = takeTokens({ text: params.get("filter"), tokens: [], isAll: true, world: WORLD }).tokens;
if (params.has("folded")) state.fold = { ...state.fold, a1: true };
if (params.has("open")) state.fold["sec:spaces"] = false;

// Four columns need 1760px; under that Current starts hidden, so C is on screen.
const shown = new Set(COLUMNS.map(([id]) => id).filter((id) => id !== "current" || innerWidth >= 1760));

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

const placeMenu = (frame) => {
  const menu = $(".menu", frame);
  if (!menu) return;
  const f = frame.getBoundingClientRect();
  const a = $(`#${menu.dataset.anchor}`, frame).getBoundingClientRect();
  menu.style.top = `${a.bottom - f.top - 1 + 4}px`;
  menu.style.left = `${Math.min(a.left - f.left - 1, f.width - menu.offsetWidth - 8)}px`;
};

const render = ({ focus = null } = {}) => {
  const main = $("#pairs");
  const active = focus ?? document.activeElement?.id ?? null;
  const caret = document.activeElement?.selectionStart ?? null;
  const scrolls = [...main.querySelectorAll(".pbody")].map((n) => n.scrollTop);
  document.documentElement.dataset.theme = state.appearance;
  const lenses = LENSES.filter((l) => l.id === state.lens);
  main.replaceChildren(...lenses.map((lens) => {
    const pair = document.createElement("section");
    pair.className = "pair";
    pair.setAttribute("aria-label", lens.label);
    for (const [variant, title, note] of COLUMNS.filter(([id]) => shown.has(id))) {
      const col = document.createElement("div");
      col.className = "col";
      const h = document.createElement("h2");
      const small = document.createElement("small");
      small.textContent = note;
      h.append(title, small);
      const drawer = makeDrawer({ variant, appearance: state.appearance, state, lens: lens.id, act, newWork: state.newWork });
      col.append(h, drawer.draw(), drawer.legend());
      pair.append(col);
    }
    return pair;
  }));
  main.querySelectorAll(".pbody").forEach((n, i) => { n.scrollTop = scrolls[i] ?? 0; });
  for (const frame of main.querySelectorAll(".frame")) placeMenu(frame);
  for (const b of document.querySelectorAll("[data-col-id]")) b.setAttribute("aria-pressed", String(shown.has(b.dataset.colId)));
  for (const b of document.querySelectorAll("[data-set]")) {
    const [k, v] = b.dataset.set.split("=");
    b.setAttribute("aria-pressed", String(state[k] === v));
  }
  const target = active && document.getElementById(active);
  if (target) {
    target.focus({ preventScroll: true });
    if (target.tagName === "INPUT") target.setSelectionRange(caret ?? target.value.length, caret ?? target.value.length);
  }
};

document.addEventListener("click", (e) => {
  const col = e.target.closest("[data-col-id]")?.dataset.colId;
  if (col) {
    if (!shown.has(col)) shown.add(col);
    else if (shown.size > 1) shown.delete(col);
    render();
    return;
  }
  const b = e.target.closest("[data-set]");
  if (b) {
    const [k, v] = b.dataset.set.split("=");
    state[k] = v;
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
  if (e.key === "t") { state.appearance = state.appearance === "dark" ? "light" : "dark"; render(); }
  if (LENSES[Number(e.key) - 1]) { state.lens = LENSES[Number(e.key) - 1].id; render(); }
});
render();
document.fonts.ready.then(() => render());
