// Images in Clean: how a prompt's pasted images show, and the viewer a click opens. Static spike, no
// Desk code. The pictures are Desk's own feedback screenshots, standing in for pasted PNGs.

const FOLDER = "/var/folders/hr/5j0yp6q93xq7s29km863v2r80000gn/T/omnia-images.eJVjHK8720";
const IMAGES = [
  { file: "image-1.png", src: "../../feedback/r7-clean-input.png", w: 2472, h: 1810 },
  { file: "image-2.png", src: "../../feedback/ref-clean-mode.png", w: 1461, h: 265 },
  { file: "image-3.png", src: "../../feedback/r7-layout-toasts.png", w: 1038, h: 864 },
];
const NOTE = "Each [Image #n: path] is an image I pasted: open it with Read.";

const VARIANTS = [
  {
    id: "today", name: "Today",
    lead: "What Clean shows now: the path of each image and the line that asks Claude to open it. Nothing to click.",
    points: ["Long temp paths push the words apart.", "You can't tell which screenshot you sent without Terminal or Finder."],
  },
  {
    id: "thumbs", name: "A · Thumbnails", isPick: true,
    lead: "The words keep an [Image #n] chip where each image sat; the pictures sit under them as a row of thumbnails, 88px high. A click on either opens the viewer.",
    points: [
      "You see what you sent at a glance, and the prompt stays short: 88px, whatever the screenshot.",
      "Same chip as the input, so the number in the words points at the thumbnail.",
      "Three images fit one row in a narrow team pane; more wrap.",
      "Recommended: the most recognition for the least room, and one click to full screen.",
    ],
  },
  {
    id: "chips", name: "B · Chips and peek",
    lead: "Only the chips, inline in the words, as in the input. Hover one for a peek; click opens the viewer.",
    points: [
      "Densest: the prompt is as tall as its words.",
      "You don't see the picture until you hover, so scrolling back you can't spot it.",
      "Matches the input one to one.",
    ],
  },
  {
    id: "large", name: "C · Large inline",
    lead: "Each image at the prompt's width (up to 300px high), like a chat app. Click opens the viewer.",
    points: [
      "Readable without a click for big screenshots.",
      "Three screenshots take most of the pane: the transcript turns into a gallery.",
      "A wide strip (image 2) ends up tiny either way.",
    ],
  },
];

const CASES = [
  { id: "one", name: "One image" },
  { id: "three", name: "Three images" },
  { id: "input", name: "In the input" },
  { id: "gone", name: "Gone from disk" },
];

const SCOPES = [
  { id: "window", name: "Full window", isPick: true },
  { id: "pane", name: "This pane" },
];

const PROMPTS = {
  one: { text: "The input loses its border when it wraps. Fix it like the frame in [Image #1].", images: [0] },
  three: { text: "Compare [Image #1] with [Image #2]: the head should read the same. The toast in [Image #3] covers the input.", images: [0, 1, 2] },
};

const state = { variant: "thumbs", caseId: "one", scope: "window", open: null, isActual: false, opener: null };

const ICON = {
  image: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><circle cx="6" cy="6" r="1.2"/><path d="m13.5 10-3-3L4 13.5"/></svg>',
  gone: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 2.5l11 11"/></svg>',
  close: '<svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
  copy: '<svg viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5"/></svg>',
  finder: '<svg viewBox="0 0 16 16"><path d="M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z"/></svg>',
  external: '<svg viewBox="0 0 16 16"><path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 9.5V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V4.5A.5.5 0 0 1 3 4h3.5"/></svg>',
  prev: '<svg viewBox="0 0 16 16"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>',
  next: '<svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg>',
  plus: '<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const isGone = () => state.caseId === "gone";

// ── Pickers ──
function picker(el, items, key) {
  el.innerHTML = items.map((x) => `<button role="tab" type="button" data-id="${x.id}" aria-selected="${state[key] === x.id}">${esc(x.name)}${x.isPick ? '<span class="pick-tag">pick</span>' : ""}</button>`).join("");
  el.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    state[key] = b.dataset.id;
    closeViewer(true);
    render();
  };
}

// ── The prompt's pieces ──
const chip = (i, n, where) => isGone() && where === "tx"
  ? `<span class="chip gone" title="${IMAGES[i].file} is gone: pasted images live a day">${ICON.image}[Image #${n}]</span>`
  : `<button type="button" class="chip" data-img="${i}" data-where="${where}" aria-label="Open image ${n}">${ICON.image}[Image #${n}]</button>`;

const thumbWidth = (img) => Math.round(Math.min(Math.max((img.w / img.h) * 88, 72), 264));

function thumb(i, n) {
  const img = IMAGES[i];
  if (isGone()) return `<div class="thumb gone" style="width:160px">${ICON.gone}<span>${img.file} is gone</span></div>`;
  return `<button type="button" class="thumb" data-img="${i}" style="width:${thumbWidth(img)}px" aria-label="Open image ${n}, ${img.file}"><img src="${img.src}" alt="" loading="lazy"><span class="n">#${n}</span></button>`;
}

function big(i, n) {
  const img = IMAGES[i];
  if (isGone()) return `<div class="big gone">${ICON.gone}<span>${img.file} is gone</span></div>`;
  return `<button type="button" class="big" data-img="${i}" aria-label="Open image ${n}, ${img.file}"><img src="${img.src}" alt=""><span class="n">#${n}</span></button>`;
}

function words(p) {
  return esc(p.text).replace(/\[Image #(\d+)\]/g, (_m, n) => chip(p.images[Number(n) - 1], Number(n), "tx"));
}

function promptBlock(p) {
  if (state.variant === "today") {
    const raw = esc(p.text).replace(/\[Image #(\d+)\]/g, (_m, n) => `[Image #${n}: <span class="path">${FOLDER}/image-${n}.png</span>]`);
    return `<div class="today">${raw}\n\n${esc(NOTE)}</div>`;
  }
  const media = state.variant === "thumbs"
    ? `<div class="thumbs">${p.images.map((i, k) => thumb(i, k + 1)).join("")}</div>`
    : state.variant === "large"
      ? `<div class="bigs${p.images.length > 1 ? " two" : ""}">${p.images.map((i, k) => big(i, k + 1)).join("")}</div>`
      : "";
  return `<div class="prompt"><div class="words">${words(p)}</div>${media}</div>`;
}

const REPLY_ONE = `<div class="say"><span class="dot">●</span><span>Read <code>image-1.png</code>. The frame drops its border at the second line because <code>inputRow</code> sets it on the first line only. Moving it to the frame.</span></div>`;
const REPLY_THREE = `<div class="say"><span class="dot">●</span><span>Read the three images. The head in 1 is 40px and in 2 is 32px; the toast in 3 sits at <code>bottom: 12</code>, over the input. Fixing both.</span></div>`;
const EARLIER = `<div class="say"><span class="dot">●</span><span>Clean's input now takes chips. Tests pass (38).</span></div>`;

function renderTranscript() {
  const p = state.caseId === "three" ? PROMPTS.three : PROMPTS.one;
  const reply = state.caseId === "three" ? REPLY_THREE : REPLY_ONE;
  const gone = isGone() ? '<p class="label-before">Yesterday · 14:02</p>' : "";
  $("tx").innerHTML = `${EARLIER}${gone}${promptBlock(p)}${reply}`;
}

function renderInput() {
  const isWriting = state.caseId === "input";
  const text = isWriting
    ? `Same bug in the peek: see ${chip(0, 1, "in")} and ${chip(2, 2, "in")}<span class="caret"></span>`
    : '<span class="ph">Message 2 · clean-view</span>';
  $("in").innerHTML = `<div class="frame${isWriting ? " focus" : ""}"><span class="mark">❯</span><div class="field">${text}</div><span class="plus" aria-hidden="true">${ICON.plus}</span></div>`;
}

function renderNotes() {
  const v = VARIANTS.find((x) => x.id === state.variant);
  $("note-title").textContent = v.name;
  $("note-lead").textContent = v.lead;
  $("note-points").innerHTML = v.points.map((x) => `<li>${esc(x)}</li>`).join("");
}

function render() {
  picker($("variants"), VARIANTS, "variant");
  picker($("cases"), CASES, "caseId");
  picker($("scopes"), SCOPES, "scope");
  renderTranscript();
  renderInput();
  renderNotes();
}

// ── Peek: hovering an image chip (B in the transcript, every variant in the input) ──
let peekEl = null;
function showPeek(chipEl) {
  hidePeek();
  const i = Number(chipEl.dataset.img);
  const img = IMAGES[i];
  const pane = $("pane").getBoundingClientRect();
  const r = chipEl.getBoundingClientRect();
  peekEl = document.createElement("div");
  peekEl.className = "peek";
  peekEl.innerHTML = `<img src="${img.src}" alt=""><div class="cap"><span>${img.file}</span><span>${img.w} × ${img.h}</span></div>`;
  $("pane").appendChild(peekEl);
  const h = peekEl.offsetHeight;
  const left = Math.min(Math.max(r.left - pane.left, 8), pane.width - peekEl.offsetWidth - 8);
  const above = r.top - pane.top - h - 6;
  peekEl.style.left = `${left}px`;
  peekEl.style.top = `${above > 48 ? above : r.bottom - pane.top + 6}px`;
  chipEl.classList.add("peeking");
}
function hidePeek() {
  document.querySelectorAll(".peeking").forEach((x) => x.classList.remove("peeking"));
  peekEl?.remove();
  peekEl = null;
}
document.addEventListener("mouseover", (e) => {
  const c = e.target.closest?.(".chip[data-img]");
  if (!c) return;
  if (c.dataset.where === "in" || state.variant === "chips") showPeek(c);
});
document.addEventListener("mouseout", (e) => {
  if (e.target.closest?.(".chip[data-img]")) hidePeek();
});

// ── The viewer ──
// The images of the place the click came from: the prompt's, or the input's chips.
function setOf(el) {
  const box = el.closest(".prompt, .field");
  const all = [...(box?.querySelectorAll("[data-img]") ?? [])].map((x) => Number(x.dataset.img));
  return [...new Set(all)];
}

function openViewer(el) {
  hidePeek();
  const list = setOf(el);
  state.open = { list, at: list.indexOf(Number(el.dataset.img)), from: el.closest(".field") ? "input" : "prompt" };
  state.isActual = false;
  state.opener = el;
  const v = $("viewer");
  v.classList.remove("closing");
  placeViewer();
  v.hidden = false;
  drawViewer(el.getBoundingClientRect());
  v.querySelector("[data-act=close]").focus();
}

function placeViewer() {
  const v = $("viewer");
  if (state.scope === "window") {
    v.style.inset = "0";
    return;
  }
  const desk = $("desk").getBoundingClientRect();
  const pane = $("pane").getBoundingClientRect();
  v.style.inset = `${pane.top - desk.top}px ${desk.right - pane.right}px ${desk.bottom - pane.bottom}px ${pane.left - desk.left}px`;
  v.style.borderRadius = "8px";
}

function drawViewer(fromRect) {
  const { list, at, from } = state.open;
  const img = IMAGES[list[at]];
  const n = at + 1;
  const many = list.length > 1;
  const v = $("viewer");
  v.innerHTML = `
    <div class="v-bar">
      <div class="ttl"><b id="v-title">Image ${n}${many ? ` of ${list.length}` : ""}</b><span>${img.file} · ${img.w} × ${img.h}</span></div>
      <span class="from">${from === "input" ? "· in your message, not sent yet" : "· your prompt to 2 · clean-view, 14:02"}</span>
      <span class="spacer"></span>
      <span class="zoom" id="zoom"></span>
      <span class="sep"></span>
      <button class="ibtn" type="button" data-act="copy" aria-label="Copy image" data-tip="Copy image  ⌘C">${ICON.copy}</button>
      <button class="ibtn" type="button" data-act="finder" aria-label="Show in Finder" data-tip="Show in Finder">${ICON.finder}</button>
      <button class="ibtn" type="button" data-act="preview" aria-label="Open in Preview" data-tip="Open in Preview  ⌘O">${ICON.external}</button>
      <span class="sep"></span>
      <button class="ibtn" type="button" data-act="close" aria-label="Close" data-tip="Close  esc">${ICON.close}</button>
    </div>
    <div class="v-main${state.isActual ? " actual" : ""}" id="v-main">
      <img id="v-img" src="${img.src}" alt="Image ${n}, ${img.file}" width="${img.w}" height="${img.h}">
      <button class="nav prev" type="button" data-act="prev" aria-label="Previous image" ${at === 0 ? "disabled" : ""}>${ICON.prev}</button>
      <button class="nav next" type="button" data-act="next" aria-label="Next image" ${at === list.length - 1 ? "disabled" : ""}>${ICON.next}</button>
    </div>
    <div class="v-foot">
      ${many ? `<div class="strip">${list.map((i, k) => `<button type="button" data-go="${k}" aria-label="Image ${k + 1}" aria-current="${k === at}"><img src="${IMAGES[i].src}" alt=""></button>`).join("")}</div>` : ""}
      <div class="hint">${many ? "<span><kbd>←</kbd><kbd>→</kbd> images</span>" : ""}<span><kbd>space</kbd> ${state.isActual ? "fit" : "actual size"}</span><span><kbd>esc</kbd> close</span></div>
    </div>`;
  const el = $("v-img");
  const settle = () => {
    $("zoom").textContent = state.isActual ? "100%" : `${Math.round((el.clientWidth / img.w) * 100)}%`;
    if (!fromRect) return;
    // Grow from the thumbnail or chip that opened it.
    const to = el.getBoundingClientRect();
    el.style.setProperty("--dx", `${fromRect.left + fromRect.width / 2 - (to.left + to.width / 2)}px`);
    el.style.setProperty("--dy", `${fromRect.top + fromRect.height / 2 - (to.top + to.height / 2)}px`);
    el.style.setProperty("--s", String(Math.max(fromRect.width / to.width, 0.05)));
    el.classList.add("enter");
  };
  if (el.complete) settle(); else el.onload = settle;
}

function closeViewer(isQuiet = false) {
  const v = $("viewer");
  if (v.hidden) return;
  const back = state.opener;
  state.open = null;
  if (isQuiet) {
    v.hidden = true;
    return;
  }
  v.classList.add("closing");
  setTimeout(() => { v.hidden = true; v.classList.remove("closing"); }, 140);
  if (back?.isConnected) back.focus();
}

function go(k) {
  const { list } = state.open;
  if (k < 0 || k >= list.length) return;
  state.open.at = k;
  state.isActual = false;
  drawViewer(null);
}

function toggleActual() {
  state.isActual = !state.isActual;
  drawViewer(null);
}

let toastTimer = 0;
function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 1800);
}

function act(name) {
  const img = IMAGES[state.open.list[state.open.at]];
  switch (name) {
    case "copy": return toast(`Copied ${img.file}`);
    case "finder": return toast(`Shows ${img.file} in Finder`);
    case "preview": return toast(`Opens ${img.file} in Preview`);
    case "close": return closeViewer();
    case "prev": return go(state.open.at - 1);
    case "next": return go(state.open.at + 1);
    default: return undefined;
  }
}

document.addEventListener("click", (e) => {
  const opener = e.target.closest("button[data-img]");
  if (opener) return openViewer(opener);
  if (!state.open) return undefined;
  const a = e.target.closest("[data-act]");
  if (a) return act(a.dataset.act);
  const g = e.target.closest("[data-go]");
  if (g) return go(Number(g.dataset.go));
  if (e.target.id === "v-img") return toggleActual();
  if (e.target.id === "v-main") return state.isActual ? toggleActual() : closeViewer();
  return undefined;
});

document.addEventListener("keydown", (e) => {
  if (!state.open) return;
  const isCmd = e.metaKey || e.ctrlKey;
  if (e.key === "Escape") { e.preventDefault(); closeViewer(); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); go(state.open.at - 1); }
  else if (e.key === "ArrowRight") { e.preventDefault(); go(state.open.at + 1); }
  else if (e.key === " " && !e.target.closest?.("button")) { e.preventDefault(); toggleActual(); }
  else if (isCmd && e.key === "c") { e.preventDefault(); act("copy"); }
  else if (isCmd && e.key === "o") { e.preventDefault(); act("preview"); }
  else if (e.key === "Tab") {
    // Keep focus inside the viewer while it is open.
    const items = [...$("viewer").querySelectorAll("button:not([disabled])")];
    const i = items.indexOf(document.activeElement);
    const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1);
    e.preventDefault();
    items[next]?.focus();
  }
});

window.addEventListener("resize", () => { if (state.open) { placeViewer(); drawViewer(null); } });

// A link can pick the state: #v=thumbs&c=three&s=pane&open=2 (open: the image number to show).
const linked = new URLSearchParams(location.hash.slice(1));
if (VARIANTS.some((x) => x.id === linked.get("v"))) state.variant = linked.get("v");
if (CASES.some((x) => x.id === linked.get("c"))) state.caseId = linked.get("c");
if (SCOPES.some((x) => x.id === linked.get("s"))) state.scope = linked.get("s");
if (linked.has("still")) document.documentElement.classList.add("still");
render();
if (linked.has("open")) {
  const k = Number(linked.get("open")) - 1;
  const el = document.querySelectorAll(`${state.caseId === "input" ? ".field" : ".prompt"} button[data-img]`)[k];
  if (el) openViewer(el);
}
