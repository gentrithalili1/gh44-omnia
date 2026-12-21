import { THEMES, CURRENT, HEADER_PICKS, PLACES, SUGGESTIONS, SCENES, KIDS, RESEARCH } from "./data.js";

const $ = (sel, el = document) => el.querySelector(sel);
const svg = (d) => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  terminal: svg('<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M5 6.8 7 8.3 5 9.8M8.5 10h2.5"/>'),
  ring: svg('<path d="M8 2.5a5.5 5.5 0 1 1-5.5 5.5"/>'),
  more: svg('<circle cx="3.5" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r=".9" fill="currentColor" stroke="none"/>'),
  expand: svg('<path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9"/>'),
  x: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  branch: svg('<circle cx="5" cy="3.8" r="1.4"/><circle cx="5" cy="12.2" r="1.4"/><circle cx="11" cy="5.2" r="1.4"/><path d="M5 5.2v5.6M11 6.6c0 3-6 1.8-6 4.2"/>'),
  folder: svg('<path d="M2 4.5h4l1.2 1.5H14v6.5H2z"/>'),
  worktree: svg('<path d="M4 2.5v9h4M4 7h4"/><circle cx="11" cy="7" r="1.5"/><circle cx="11" cy="11.5" r="1.5"/>'),
};

const KNOBS = [
  ["Text", [
    ["font", "Font", ["Lilex", "JetBrains Mono", "Geist Mono"]],
    ["size", "Size", [10, 16, 0.5]], ["weight", "Weight", [300, 600, 100]], ["bold", "Bold weight", [500, 700, 100]],
    ["line", "Row height", [0.8, 1.6, 0.05]], ["cell", "Column width", [0.9, 1.2, 0.01]], ["ligatures", "Ligatures"],
  ]],
  ["Space", [["padX", "Side padding", [0, 40, 2]], ["padY", "Top padding", [0, 40, 2]]]],
  ["Color", [
    ["surface", "Background", [["theme", "Theme default"], ["chrome", "Sidebar grey"]]],
    ["contrast", "Min. contrast", [1, 7, 0.5]], ["opacity", "Opacity", [0.5, 1, 0.02]],
  ]],
  ["Pane", [
    ["gap", "Gap", [0, 16, 1]], ["radius", "Radius", [0, 14, 1]], ["veil", "Unfocused fade", [0, 0.6, 0.05]],
    ["focusLone", "Line on a lone pane"],
    ["header", "Header", [["top", "Always, top"], ["bottom", "Always, bottom"], ["hover", "On hover"], ["none", "Hidden"]]],
    ["headerH", "Header height", [28, 44, 2]], ["scrollbar", "Scrollbar"],
  ]],
];
const HEADER_KNOBS = [
  ["Location", [["hdPath", "Path", [["full", "Full"], ["short", "Repo only"], ["off", "Hidden"]]], ["hdTree", "Worktree"], ["hdBranch", "Branch"], ["hdSame", "Branch, even when it matches the worktree"]]],
  ["Also show", [["hdStatus", "Status icon"], ["hdLead", "Lead label"], ["hdTeam", "Sub agent count"], ["hdCtx", "Context size"]]],
  ["Buttons", [["btMenu", "Menu"], ["btZoom", "Zoom"], ["btClose", "Close"]]],
];
const isHeaderKey = (key) => /^(hd|bt)/.test(key);

const params = new URLSearchParams(location.search);
const state = {
  page: params.get("page") ?? "preview", scene: params.get("scene") ?? "agent", panes: params.get("panes") ?? "one",
  show: params.get("show") ?? "pick", theme: params.get("theme") ?? "dark", pick: params.get("pick") ?? "current",
  tab: params.get("tab") ?? "header", head: params.get("head") ?? "line", place: params.get("place") ?? "same",
};
// A look suggestion and a header suggestion combine: each sets only its own keys.
const getPickLook = () => ({ ...CURRENT, ...SUGGESTIONS.find((s) => s.id === state.pick)?.set, ...HEADER_PICKS.find((s) => s.id === state.head)?.set });
let look = getPickLook();

const escapeHtml = (s) => s.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);
const getLuminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const getRatio = (a, b) => {
  const [hi, lo] = [getLuminance(a), getLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Herdr's rule: under the ratio, near-white or near-black, whichever contrasts more.
const fixColor = ({ color, background, min }) => {
  if (min <= 1 || getRatio(color, background) >= min) return color;
  return getRatio("#F5F5F5", background) > getRatio("#0A0A0A", background) ? "#F5F5F5" : "#0A0A0A";
};

const measured = new Map();
// The font's own cell, as the terminal sizes it, before the multipliers.
const measureCell = ({ font, size, weight }) => {
  const key = `${font}/${size}/${weight}`;
  if (!measured.has(key)) {
    const el = document.createElement("span");
    el.style.cssText = `position:absolute;visibility:hidden;white-space:pre;line-height:normal;font:${weight} ${size}px/normal "${font}",monospace`;
    el.textContent = "M".repeat(100);
    document.body.append(el);
    const box = el.getBoundingClientRect();
    measured.set(key, { w: box.width / 100, h: box.height });
    el.remove();
  }
  return measured.get(key);
};

const lineHtml = ({ line, colors, background, min }) => {
  const kind = line.startsWith("+|") ? " add" : line.startsWith("-|") ? " del" : "";
  const text = kind ? line.slice(2) : line;
  const html = escapeHtml(text)
    .replace(/\[\[([a-z])(!?)\|(.*?)\]\](?!\])/g, (_m, code, bold, body) => {
      const span = `<span style="color:${fixColor({ color: colors[code], background, min })}">${body}</span>`;
      return bold ? `<b>${span}</b>` : span;
    })
    .replace("▮", '<i class="cursor"></i>');
  return `<div class="row${kind}">${html}</div>`;
};

// The location: the path in the quiet grey, its last folder lit with the worktree mark, then the branch.
const placeHtml = (l) => {
  const place = PLACES[state.place];
  const isTree = place.isWorktree && l.hdTree;
  const parent = l.hdPath === "off" ? "" : `<span class="parent${l.hdPath === "short" ? " is-short" : ""}"><span class="long">${place.parent}</span><span class="brief">${place.short}</span></span>`;
  const folder = l.hdPath === "off" && !isTree ? "" : `<span class="folder${isTree ? " is-tree" : ""}">${place.folder}</span>`;
  const isBranchShown = l.hdBranch && (l.hdSame || !isTree || place.branch !== place.folder);
  const path = parent || folder ? `<span class="path" title="${place.parent}${place.folder}">${isTree ? ICONS.worktree : ICONS.folder}${parent}${folder}</span>` : "";
  return `<span class="place">${path}${isBranchShown ? `<span class="branch" title="Branch ${place.branch}">${ICONS.branch}<span>${place.branch}</span></span>` : ""}</span>`;
};

const headHtml = ({ l, pane, isLead, isLone }) => {
  const { info } = pane;
  const isCurrent = l.hdStyle === "current";
  const extra = [isLead && l.hdTeam && info.team, isCurrent && l.hdBranch && !pane.isShellTab && PLACES[state.place].branch, l.hdCtx && info.ctx].filter(Boolean).join(" · ");
  const mark = l.hdStatus ? `<span class="mark">${pane.isAgent ? ICONS.ring : ICONS.terminal}</span>` : "";
  const isNamed = l.hdStyle !== "place" || !isLone;
  const name = isNamed ? `<span class="name">${escapeHtml(pane.title)}</span>` : "";
  const lead = isLead && l.hdLead ? '<span class="pill">Lead</span>' : "";
  const meta = extra ? `<span class="meta">${escapeHtml(extra)}</span>` : "";
  const place = isCurrent && l.hdPath === "off" && !l.hdTree ? "" : placeHtml(l);
  const buttons = pane.isShellTab
    ? `<span class="fact">${info.port}</span><span class="fact is-plain">Open</span>`
    : [["btMenu", "more"], ["btZoom", "expand"], ["btClose", "x"]].filter(([key]) => l[key]).map(([, icon]) => `<span class="deco">${ICONS[icon]}</span>`).join("");
  const title = `${name}${lead}${meta}`;
  const body = l.hdStyle === "two" ? `<div class="stack"><div>${title}</div>${place}</div><span class="grow"></span>`
    : l.hdStyle === "right" ? `${title}<span class="grow"></span>${place}`
      : `${title}${place}<span class="grow"></span>`;
  return `<div class="pane-head is-${l.hdStyle}">${mark}${body}${buttons}</div>`;
};

const paneHtml = ({ l, pane, isLead, isFocused, isLone }) => {
  const colors = THEMES[state.theme];
  const background = l.surface === "chrome" ? colors.chrome : colors.background;
  const hasLine = isFocused && (!isLone || l.focusLone);
  const classes = ["pane", `head-${l.header}`, hasLine && "has-focus-line", !isFocused && "is-unfocused"].filter(Boolean).join(" ");
  return `<article class="${classes}" aria-label="${escapeHtml(pane.title)}">
    ${headHtml({ l, pane, isLead, isLone })}
    <div class="screen${l.scrollbar ? " has-bar" : ""}" tabindex="0" role="region" aria-label="${escapeHtml(pane.title)} output">${pane.lines.map((line) => lineHtml({ line, colors, background, min: l.contrast })).join("")}</div>
    ${isFocused ? "" : '<div class="veil"></div>'}
  </article>`;
};

// A second line in the header needs this much more height.
const TWO_LINE_EXTRA = 16;

const getStageVars = (l) => {
  const colors = THEMES[state.theme];
  const cell = measureCell(l);
  const solid = l.surface === "chrome" ? colors.chrome : colors.background;
  const fill = `color-mix(in srgb, ${solid} ${l.opacity * 100}%, transparent)`;
  const isHairline = l.gap <= 1;
  return {
    "--mono": `"${l.font}"`, "--size": `${l.size}px`, "--weight": l.weight, "--bold": l.bold,
    "--row": `${Math.round(cell.h * l.line * 2) / 2}px`, "--spacing": `${(l.cell - 1) * cell.w}px`,
    "--liga": l.ligatures ? "normal" : "none", "--calt": l.ligatures ? "normal" : '"calt" 0, "liga" 0',
    "--pad-x": `${l.padX}px`, "--pad-y": `${l.padY}px`, "--gap": `${l.gap}px`, "--radius": `${l.radius}px`,
    "--veil": l.veil, "--head-h": `${l.headerH + (l.hdStyle === "two" ? TWO_LINE_EXTRA : 0)}px`, "--head-bg": l.header === "hover" ? solid : l.opacity < 1 ? "transparent" : solid,
    "--pane-bg": fill, "--pane-solid": solid, "--pane-line": isHairline ? "transparent" : "var(--chrome)",
    "--desk-bg": isHairline ? "var(--line)" : "var(--chrome)", "--fg": fixColor({ color: colors.foreground, background: solid, min: l.contrast }),
    "--cur": colors.cursor, "--sel": colors.selection, "--add": colors.add, "--del": colors.del,
  };
};

// Desk's tab row, so the header is seen under the tab that names it.
const tabsHtml = (scene) => `<div class="tabrow" aria-hidden="true">${[["v2 fixes", true], [scene.title, scene.isAgent], ["Sidebar design polish", true]].map(([title, isAgent], i) => `<span class="tab${i === 1 ? " is-active" : ""}">${isAgent ? ICONS.ring : ICONS.terminal}<span>${escapeHtml(title)}</span></span>`).join("")}</div>`;

const drawStage = ({ l, name }) => {
  const scene = SCENES[state.scene];
  const isTeam = state.panes === "team";
  const stage = document.createElement("div");
  stage.className = "stage";
  const panes = [{ ...scene }, ...(isTeam ? KIDS.map((k) => ({ ...k, isAgent: true })) : [])];
  stage.innerHTML = `<div class="stage-cap"><strong>${name}</strong><span class="grid-size"></span></div>${tabsHtml(scene)}
    <div class="desk${isTeam ? " is-team" : ""}${l.opacity < 1 ? " is-glass" : ""}">${panes.map((pane, i) => paneHtml({ l, pane, isLead: isTeam && i === 0 && scene.isAgent, isFocused: i === 0, isLone: !isTeam })).join("")}</div>`;
  for (const [key, value] of Object.entries(getStageVars(l))) stage.style.setProperty(key, value);
  $("#stages").append(stage);
  return () => finishStage({ stage, l });
};

// After every stage is on the page, so side by side measures the final widths.
const finishStage = ({ stage, l }) => {
  const screen = $(".screen", stage);
  const cell = measureCell(l);
  const row = parseFloat(getStageVars(l)["--row"]);
  const cols = Math.floor((screen.clientWidth - 2 * l.padX) / (cell.w * l.cell));
  const rows = Math.floor((screen.clientHeight - 2 * l.padY) / row);
  $(".grid-size", stage).textContent = `${cols} columns × ${rows} rows`;
  stage.querySelectorAll(".pane").forEach((pane) => wirePane(pane));
};

const wirePane = (pane) => {
  const screen = $(".screen", pane);
  screen.scrollTop = screen.scrollHeight;
};

const isChanged = (key) => look[key] !== CURRENT[key];
const getConfig = () => {
  const root = {}, pane = {}, header = {}, settings = {}, notes = [];
  if (isChanged("padX") || isChanged("padY")) root.terminal_padding = [look.padX, look.padY];
  const rootKeys = { font: "font", size: "font_size", weight: "font_weight", bold: "font_weight_bold", line: "terminal_line_height", cell: "terminal_cell_width", opacity: "terminal_opacity" };
  for (const [key, name] of Object.entries(rootKeys)) if (isChanged(key)) root[name] = look[key];
  if (look.opacity < 1) {
    root.window_blur = true;
    notes.push("Glass also needs translucent background colors on the layout.");
  }
  for (const key of ["gap", "radius", "veil"]) if (isChanged(key)) pane[key] = look[key];
  if (isChanged("headerH")) header.height = look.headerH;
  if (look.header === "hover") header.reveal = "hover";
  if (look.header === "bottom") header.position = "bottom";
  if (look.header === "none") pane.header = null;
  else if (Object.keys(header).length) pane.header = header;
  if (isChanged("contrast")) settings.minimum_contrast = look.contrast;
  if (isChanged("ligatures")) settings.font_ligatures = look.ligatures;
  if (isChanged("scrollbar")) settings.pane_scrollbars = look.scrollbar;
  const parts = [];
  const add = (where, value) => { if (Object.keys(value).length) parts.push(`${where}\n${JSON.stringify(value, null, 2).replace(/\[\s+(\d+),\s+(\d+)\s+\]/g, "[$1, $2]")}`); };
  add("gh44-desk.json, root", root);
  add("gh44-desk.json, pane frame (gap and radius live in the pane_gaps option)", pane);
  add("settings.json", settings);
  if (look.surface === "chrome") parts.push(`themes/gh44-dark.json and gh44-light.json\n"background": "${THEMES.dark.chrome}" and "${THEMES.light.chrome}"`);
  if (isChanged("focusLone")) notes.push("Shell tabs drop the focus line. Agent tabs already do (focus_lone: false).");
  const headerNames = HEADER_KNOBS.flatMap(([, knobs]) => knobs).filter(([key]) => !["hdPath", "hdSame"].includes(key) && isChanged(key));
  if (look.header !== "none" && Object.keys(look).some((key) => isHeaderKey(key) && isChanged(key))) {
    const shown = headerNames.filter(([key]) => look[key]).map(([, label]) => label);
    const gone = headerNames.filter(([key]) => !look[key]).map(([, label]) => label);
    if (isChanged("hdPath")) shown.unshift(look.hdPath === "full" ? "Full path" : "Repo");
    if (!look.hdSame) gone.push("Branch when it matches the worktree");
    parts.unshift([`Pane header (Desk code: parts/head.js, model/paneHead.js)`, `style: ${HEADER_PICKS.find((s) => s.id === state.head).name}`, shown.length && `add: ${shown.join(", ")}`, gone.length && `remove: ${gone.join(", ")}`, look.hdStyle === "two" && `header height: ${look.headerH + TWO_LINE_EXTRA}`].filter(Boolean).join("\n"));
  }
  if (notes.length) parts.push(notes.join("\n"));
  return parts.join("\n\n") || "Nothing changes. Pick a suggestion or move a control.";
};

const drawKnobs = ({ form, groups }) => {
  $(form).innerHTML = groups.map(([name, knobs]) => `<fieldset><legend>${name}</legend>${knobs.map(([key, label, spec]) => {
    const id = `k-${key}`;
    const isRange = Array.isArray(spec) && typeof spec[0] === "number";
    if (!spec) return `<label class="check"><input type="checkbox" id="${id}" data-knob="${key}">${label}</label>`;
    const control = isRange ? `<input type="range" id="${id}" data-knob="${key}" min="${spec[0]}" max="${spec[1]}" step="${spec[2]}"><output for="${id}"></output>`
        : `<select id="${id}" data-knob="${key}">${spec.map((o) => (Array.isArray(o) ? `<option value="${o[0]}">${o[1]}</option>` : `<option>${o}</option>`)).join("")}</select>`;
    return `<div class="knob${isRange ? "" : " wide"}"><label for="${id}">${label}</label>${control}</div>`;
  }).join("")}</fieldset>`).join("");
};

const syncKnobs = () => document.querySelectorAll("[data-knob]").forEach((el) => {
  const key = el.dataset.knob;
  if (el.type === "checkbox") el.checked = look[key];
  else el.value = look[key];
  const output = el.parentElement.querySelector("output");
  if (output) output.textContent = look[key];
  el.parentElement.classList.toggle("is-changed", isChanged(key));
});

const draw = () => {
  document.documentElement.dataset.theme = state.theme;
  document.body.dataset.page = state.page;
  document.body.dataset.tab = state.tab;
  document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", String(state[b.parentElement.dataset.key] === b.dataset.v)));
  const picked = SUGGESTIONS.find((s) => s.id === state.pick);
  const pickedHead = HEADER_PICKS.find((s) => s.id === state.head);
  const isEdited = Object.keys(CURRENT).some((key) => look[key] !== getPickLook()[key]);
  const names = [state.head !== "current" && pickedHead.name, state.pick !== "current" && picked.name].filter(Boolean).join(" + ") || "Current";
  const name = `${names}${isEdited ? ", edited" : ""}`;
  $("#stages").replaceChildren();
  if (state.page === "preview") {
    const finishes = [];
    if (state.show !== "pick") finishes.push(drawStage({ l: CURRENT, name: "Current" }));
    if (state.show !== "current") finishes.push(drawStage({ l: look, name }));
    finishes.forEach((finish) => finish());
  }
  syncKnobs();
  $("#config").textContent = getConfig();
  history.replaceState(null, "", `?${new URLSearchParams(state)}`);
};

const drawPicks = ({ box, picks, name, picked }) => $(box).insertAdjacentHTML("beforeend", picks.map((s) => `<label class="pick"><input type="radio" name="${name}" value="${s.id}"${s.id === picked ? " checked" : ""}><b>${s.name}</b>${s.tag ? `<em>${s.tag}</em>` : ""}<span>${s.note}</span></label>`).join(""));
drawPicks({ box: "#picks", picks: SUGGESTIONS, name: "pick", picked: state.pick });
drawPicks({ box: "#head-picks", picks: HEADER_PICKS, name: "head", picked: state.head });
const showPick = () => {
  if (state.show === "current") state.show = "pick";
  state.page = "preview";
  draw();
};
$("#picks").addEventListener("change", (e) => {
  state.pick = e.target.value;
  const next = getPickLook();
  look = { ...next, ...Object.fromEntries(Object.entries(look).filter(([key]) => isHeaderKey(key))) };
  showPick();
});
$("#head-picks").addEventListener("change", (e) => {
  state.head = e.target.value;
  const next = getPickLook();
  look = { ...look, ...Object.fromEntries(Object.entries(next).filter(([key]) => isHeaderKey(key))) };
  showPick();
});
drawKnobs({ form: "#knobs", groups: KNOBS });
drawKnobs({ form: "#head-knobs", groups: HEADER_KNOBS });
$("#place").innerHTML = Object.entries(PLACES).map(([id, place]) => `<option value="${id}">${place.name}</option>`).join("");
$("#place").value = state.place;
$("#place").addEventListener("change", (e) => {
  state.place = e.target.value;
  showPick();
});
$(".panel").addEventListener("submit", (e) => e.preventDefault());
$(".panel").addEventListener("input", (e) => {
  if (!e.target.dataset.knob) return;
  const el = e.target;
  const key = el.dataset.knob;
  look = { ...look, [key]: el.type === "checkbox" ? el.checked : el.type === "range" ? Number(el.value) : el.value };
  showPick();
});
document.addEventListener("click", (e) => {
  const button = e.target.closest(".seg button");
  if (!button) return;
  state[button.parentElement.dataset.key] = button.dataset.v;
  draw();
});
document.addEventListener("keydown", (e) => {
  if (e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey || e.target.matches("select")) return;
  state.show = state.show === "current" ? "pick" : "current";
  draw();
});
$("#copy").addEventListener("click", async (e) => {
  await navigator.clipboard.writeText(getConfig());
  e.target.textContent = "Copied";
  setTimeout(() => { e.target.textContent = "Copy changes"; }, 1500);
});
$("#research").innerHTML = RESEARCH.map(([title, note, rows]) => `<section><h2>${title}</h2><p>${note}</p><table>${rows.map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</table></section>`).join("");
addEventListener("resize", draw);
await Promise.all(["Lilex", "JetBrains Mono", "Geist Mono"].flatMap((f) => [400, 700].map((w) => document.fonts.load(`${w} 12px "${f}"`))));
draw();
