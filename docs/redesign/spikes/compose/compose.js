// New work compose variants: one live dialog, a variant per decision from the Variants panel.
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const STORE_KEY = "nw-compose-proto-2";
const DEFAULT_W = 760;
const MIN_W = 600;
const MAX_W = 1280;
const SNAP_PX = 18;
const SNAPS = [760, 960, 1200];
const FIELD_H = 200;
const FIELD_MIN_H = 120;
const FIELD_MAX_VH = 0.6;
const TOAST_MS = 5000;
const MINUTE = 60_000;

const QUESTIONS = [
  {
    key: "name", label: "Name field",
    options: {
      A: ["Title line", "A large borderless line above the prompt, like a doc title. Empty: the name it will get shows faint."],
      B: ["In the head", "The \"New work\" head is the name: click it to rename. Saves a row."],
      C: ["Labelled row", "A quiet one-line row inside the well, Name … optional, a hairline over the prompt."],
    },
  },
  {
    key: "size", label: "Prompt height",
    options: {
      A: ["200 fixed", "The field opens 200px tall (112 today), then scrolls."],
      B: ["Grows", "Starts at 180px and grows with the text up to 56% of the window, then scrolls."],
      C: ["Drag", "200px, plus a grip under the well to drag its height. The height is kept."],
    },
  },
  {
    key: "width", label: "Width",
    options: {
      drag: ["Drag edges", "Drag either side: it grows from the center, snaps at 760, 960 and 1200. Double-click resets."],
      presets: ["S M L", "A small S / M / L switch in the head: 760, 960, 1200."],
      none: ["Fixed", "760 as today; full screen is the way to more room."],
    },
  },
  {
    key: "close", label: "Close with text",
    options: {
      A: ["Inline bar", "The footer turns into: Discard · Keep writing · Save draft. No second dialog."],
      B: ["Alert", "A small alert over the dialog asks to save the prompt as a draft."],
      C: ["Auto-save", "No question: it closes and keeps a draft, a toast offers Undo and Discard."],
    },
  },
  {
    key: "drafts", label: "Drafts",
    options: {
      A: ["Head menu", "Drafts n in the head opens a list: pick one to keep writing, delete on hover."],
      B: ["Rail", "A drafts rail on the dialog's left, toggled from the head. Always there in full screen."],
      C: ["Sidebar", "Drafts sit in the Desk sidebar under New work; a click opens that draft."],
    },
  },
  {
    key: "full", label: "Full screen",
    options: {
      A: ["Fill", "The same dialog fills the window, 24px in. Everything stays where it was."],
      B: ["Focus writer", "The whole window, one centered 760 column, 16px text, word count. Pickers sit under it."],
    },
  },
];
const DEFAULT_PICKS = { name: "C", size: "A", width: "none", close: "A", drafts: "B", full: "A" };

const SEED_DRAFTS = () => [
  {
    id: "d1", name: "Theme tokens migration", where: "gh44-theme", at: Date.now() - 3 * 60 * MINUTE,
    text: "Move every color in herdr-mods to the gh44 tokens.\n\nContext:\n- palette/tokens.json is the source; build.mjs writes gh44.css\n- the desk still has 14 raw hex values (grep #[0-9A-F]{6} in ui/)\n\nSteps:\n1. List each raw value and the token it maps to\n2. Replace them one mod at a time, one commit each\n3. Light and dark shots of the sidebar, a pane and the New work dialog\n\nOpen questions:\n- ",
  },
  {
    id: "d2", name: "", where: "gh44-omnia", at: Date.now() - 26 * 60 * MINUTE,
    text: "Audit the sidebar drag code for the dropped-row flicker: when a row is dropped between two spaces",
  },
];

const read = () => {
  try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? "null"); } catch { return null; }
};
const saved = read();
const state = {
  picks: { ...DEFAULT_PICKS, ...(saved?.picks ?? {}) },
  drafts: saved?.drafts ?? SEED_DRAFTS(),
  width: saved?.width ?? DEFAULT_W,
  fieldH: saved?.fieldH ?? FIELD_H,
  isRailOpen: saved?.isRailOpen ?? true,
  isOpen: true,
  isFull: false,
  isConfirm: false,
  draftId: null,
  loaded: { name: "", text: "" },
};
const persist = () => localStorage.setItem(STORE_KEY, JSON.stringify({
  picks: state.picks, drafts: state.drafts, width: state.width, fieldH: state.fieldH, isRailOpen: state.isRailOpen,
}));

const dlg = $("#dlg");
const text = $("#text");
const nameInputs = [$("#nameLine"), $("#nameHead"), $("#nameRow")];

// ── Name: three inputs, one value ──
const getName = () => nameInputs.find((i) => i.value)?.value ?? "";
const setName = (value) => nameInputs.forEach((i) => { i.value = value; });
const syncNamePlaceholder = () => {
  nameInputs[0].placeholder = "Name (optional)";
  nameInputs[1].placeholder = "New work";
  nameInputs[2].placeholder = "";
};
nameInputs.forEach((input) => input.addEventListener("input", () => {
  nameInputs.forEach((other) => { if (other !== input) other.value = input.value; });
  syncNamePlaceholder();
}));
nameInputs.forEach((input) => input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); text.focus(); }
}));

// ── Variants ──
const applyPicks = () => {
  for (const [key, value] of Object.entries(state.picks)) document.documentElement.dataset[key] = value;
  dlg.dataset.closeMode = state.picks.close;
  renderChoices();
  renderLayout();
  renderDrafts();
};

const renderChoices = () => {
  $("#chBody").innerHTML = QUESTIONS.map((q) => `
    <div class="ch-q">
      <div class="ch-label">${q.label}</div>
      <div class="seg ch-seg" role="radiogroup" aria-label="${q.label}">
        ${Object.entries(q.options).map(([value, [label]]) => `<button type="button" role="radio" data-q="${q.key}" data-v="${value}" aria-checked="${state.picks[q.key] === value}">${label}</button>`).join("")}
      </div>
      <p class="ch-desc">${q.options[state.picks[q.key]][1]}</p>
    </div>`).join("");
};
$("#chBody").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-q]");
  if (!button) return;
  state.picks[button.dataset.q] = button.dataset.v;
  persist();
  applyPicks();
});
$("#chCollapse").addEventListener("click", (e) => {
  const isMin = $("#choices").classList.toggle("is-min");
  e.currentTarget.textContent = isMin ? "Show" : "Hide";
  e.currentTarget.setAttribute("aria-expanded", String(!isMin));
});
$("#chReset").addEventListener("click", () => {
  localStorage.removeItem(STORE_KEY);
  location.reload();
});
$("#chCopy").addEventListener("click", async () => {
  const lines = QUESTIONS.map((q) => `${q.label}: ${q.options[state.picks[q.key]][0]}`);
  await navigator.clipboard.writeText(lines.join("\n")).catch(() => null);
  toast({ text: "Picks copied: paste them in the chat" });
});

// ── Layout: width, field height, full screen ──
const getWidth = () => (state.picks.width === "none" ? DEFAULT_W : state.width);
const RAIL_W = 220;
const renderLayout = () => {
  const isRailShown = state.picks.drafts === "B" && state.isRailOpen;
  dlg.style.setProperty("--dlg-w", `${getWidth() + (isRailShown ? RAIL_W : 0)}px`);
  dlg.style.setProperty("--field-h", `${state.picks.size === "C" ? state.fieldH : FIELD_H}px`);
  dlg.classList.toggle("is-full", state.isFull);
  dlg.classList.toggle("rail-open", state.isRailOpen || (state.isFull && state.picks.drafts === "B"));
  $$("#widthSeg button").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.w) === state.width)));
  $$("#fullBtn use, #fullBtnHead use").forEach((u) => u.setAttribute("href", state.isFull ? "#i-min" : "#i-max"));
  $("#fullBtnHead").title = state.isFull ? "Exit full screen  ⇧⌘F" : "Full screen  ⇧⌘F";
  renderCount();
};

const toggleFull = () => {
  state.isFull = !state.isFull;
  renderLayout();
  text.focus();
};
$("#fullBtn").addEventListener("click", toggleFull);
$("#fullBtnHead").addEventListener("click", toggleFull);

$("#widthSeg").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-w]");
  if (!button) return;
  state.width = Number(button.dataset.w);
  persist();
  renderLayout();
});

// Drag either side: the dialog stays centered, so it grows twice the pointer's move.
$$(".grip-x").forEach((grip) => {
  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    const side = Number(grip.dataset.side);
    const startX = e.clientX;
    const startW = state.width;
    dlg.classList.add("is-dragging");
    const move = (ev) => {
      const raw = startW + side * (ev.clientX - startX) * 2;
      const max = Math.min(MAX_W, window.innerWidth - 48);
      const clamped = Math.max(MIN_W, Math.min(max, raw));
      const snap = SNAPS.find((s) => Math.abs(s - clamped) < SNAP_PX);
      state.width = Math.round(snap ?? clamped);
      $("#widthRead").textContent = `${state.width}px`;
      renderLayout();
    };
    const up = () => {
      dlg.classList.remove("is-dragging");
      grip.removeEventListener("pointermove", move);
      grip.removeEventListener("pointerup", up);
      persist();
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("pointerup", up);
  });
  grip.addEventListener("dblclick", () => {
    state.width = DEFAULT_W;
    persist();
    renderLayout();
  });
});

$("#gripY").addEventListener("pointerdown", (e) => {
  const grip = e.currentTarget;
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  const startY = e.clientY;
  const startH = state.fieldH;
  dlg.classList.add("is-dragging", "is-dragging-y");
  const move = (ev) => {
    state.fieldH = Math.round(Math.max(FIELD_MIN_H, Math.min(window.innerHeight * FIELD_MAX_VH, startH + ev.clientY - startY)));
    renderLayout();
  };
  const up = () => {
    dlg.classList.remove("is-dragging", "is-dragging-y");
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("pointerup", up);
    persist();
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("pointerup", up);
});
$("#gripY").addEventListener("dblclick", () => {
  state.fieldH = FIELD_H;
  persist();
  renderLayout();
});

// Word count: in full screen, or once the prompt is long.
const LONG_PROMPT = 400;
const renderCount = () => {
  const value = text.value.trim();
  const words = value ? value.split(/\s+/).length : 0;
  const isShown = state.isFull || value.length > LONG_PROMPT;
  $("#count").textContent = isShown && words ? `${words} ${words === 1 ? "word" : "words"}` : "";
};

// ── Drafts ──
const ago = (at) => {
  const minutes = Math.round((Date.now() - at) / MINUTE);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
};
const firstLine = (value) => value.split("\n").find((l) => l.trim()) ?? "";
const escapeHtml = (value) => value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const draftItem = (d) => `
  <button type="button" class="draft-item" role="menuitem" data-id="${d.id}" aria-current="${d.id === state.draftId}">
    <span class="draft-name ${d.name ? "" : "untitled"}">${escapeHtml(d.name || firstLine(d.text))}</span>
    <span class="draft-meta"><span class="mono">${escapeHtml(d.where)}</span> · ${ago(d.at)}${d.name ? ` · ${escapeHtml(firstLine(d.text))}` : ""}</span>
    <span class="draft-del" role="button" tabindex="0" data-del="${d.id}" aria-label="Delete draft" title="Delete draft"><svg class="ico"><use href="#i-trash"/></svg></span>
  </button>`;

const renderDrafts = () => {
  const sorted = [...state.drafts].sort((a, b) => b.at - a.at);
  $("#draftCount").textContent = String(sorted.length);
  $("#sideDraftCount").textContent = String(sorted.length);
  $("#draftsMenu").innerHTML = `<div class="menu-h"><span>Drafts</span><span>⌘S saves the open one</span></div>`
    + (sorted.length ? sorted.map(draftItem).join("") : `<div class="menu-empty">No drafts. Save draft (⌘S) keeps a prompt here until you start it.</div>`);
  $("#railList").innerHTML = sorted.length ? sorted.map(draftItem).join("") : `<div class="menu-empty">No drafts yet. ⌘S saves the prompt here.</div>`;
  $("#sideDraftList").innerHTML = sorted.map((d) => `
    <button type="button" class="side-draft" data-id="${d.id}" aria-current="${state.isOpen && d.id === state.draftId}">
      <svg class="ico"><use href="#i-draft"/></svg><span>${escapeHtml(d.name || firstLine(d.text))}</span><time>${ago(d.at)}</time>
    </button>`).join("");
  const draft = state.drafts.find((d) => d.id === state.draftId);
  $("#headStatus").innerHTML = draft ? `<svg class="ico"><use href="#i-check"/></svg>Draft · saved ${ago(draft.at)}` : "";
};

const isDirty = () => text.value.trim() !== "" && (text.value !== state.loaded.text || getName() !== state.loaded.name);

const load = ({ text: value = "", name = "", id = null, where = "gh44-omnia" }) => {
  text.value = value;
  setName(name);
  state.draftId = id;
  state.loaded = { text: value, name };
  $("#pickWhere").textContent = where;
  $("#branch").value = "";
  hideBranchError?.();
  syncNamePlaceholder();
  renderDrafts();
  renderCount();
};

// Save the open prompt as a draft (a new one, or over the one it came from).
const saveDraft = () => {
  if (!text.value.trim()) return null;
  const where = $("#pickWhere").textContent;
  const existing = state.drafts.find((d) => d.id === state.draftId);
  if (existing) Object.assign(existing, { name: getName(), text: text.value, where, at: Date.now() });
  else {
    const id = `d${Date.now()}`;
    state.drafts.push({ id, name: getName(), text: text.value, where, at: Date.now() });
    state.draftId = id;
  }
  state.loaded = { text: text.value, name: getName() };
  persist();
  renderDrafts();
  return state.draftId;
};

const openDraft = (id) => {
  const draft = state.drafts.find((d) => d.id === id);
  if (!draft) return;
  // What was being written is kept as a draft first, never dropped.
  if (isDirty() && state.draftId !== id) {
    saveDraft();
    toast({ text: "The open prompt was kept in Drafts" });
  }
  load(draft);
  closeMenu();
  if (!state.isOpen) openDialog({ keep: true });
  text.focus();
};

const deleteDraft = (id) => {
  const draft = state.drafts.find((d) => d.id === id);
  state.drafts = state.drafts.filter((d) => d.id !== id);
  if (state.draftId === id) state.draftId = null;
  persist();
  renderDrafts();
  toast({ text: `Deleted “${(draft?.name || firstLine(draft?.text ?? "")).slice(0, 28)}”`, action: "Undo", onAction: () => {
    state.drafts.push(draft);
    persist();
    renderDrafts();
  } });
};

const handleDraftClick = (e) => {
  const del = e.target.closest("[data-del]");
  if (del) { e.stopPropagation(); deleteDraft(del.dataset.del); return; }
  const item = e.target.closest("[data-id]");
  if (item) openDraft(item.dataset.id);
};
$("#draftsMenu").addEventListener("click", handleDraftClick);
$("#railList").addEventListener("click", handleDraftClick);
$("#sideDraftList").addEventListener("click", handleDraftClick);

const closeMenu = () => {
  $("#draftsMenu").hidden = true;
  $("#draftsBtn").setAttribute("aria-expanded", "false");
};
$("#draftsBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  const menu = $("#draftsMenu");
  menu.hidden = !menu.hidden;
  $("#draftsBtn").setAttribute("aria-expanded", String(!menu.hidden));
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".drafts-menu")) closeMenu();
});
$("#railToggle").addEventListener("click", () => {
  state.isRailOpen = !state.isRailOpen;
  persist();
  renderLayout();
});
$("#railNew").addEventListener("click", () => {
  if (isDirty()) saveDraft();
  load({});
  text.focus();
});

// ── Open, close, confirm ──
const openDialog = ({ keep = false } = {}) => {
  state.isOpen = true;
  dlg.hidden = false;
  $("#scrim").hidden = false;
  $("#reopen").hidden = true;
  if (!keep && !state.draftId) load({ text: text.value, name: getName() });
  renderDrafts();
  requestAnimationFrame(() => text.focus());
};

const closeNow = () => {
  state.isOpen = false;
  state.isConfirm = false;
  state.isFull = false;
  dlg.classList.remove("is-confirm");
  $("#alertScrim").hidden = true;
  dlg.hidden = true;
  $("#scrim").hidden = true;
  $("#reopen").hidden = false;
  closeMenu();
  renderLayout();
  renderDrafts();
};

const showConfirm = () => {
  state.isConfirm = true;
  dlg.classList.add("is-confirm");
  if (state.picks.close === "B") {
    $("#alertScrim").hidden = false;
    requestAnimationFrame(() => $("#alertScrim [data-act='save']").focus());
  } else {
    requestAnimationFrame(() => $(".foot-confirm [data-act='save']").focus());
  }
};
const hideConfirm = () => {
  state.isConfirm = false;
  dlg.classList.remove("is-confirm");
  $("#alertScrim").hidden = true;
  text.focus();
};

// esc, Cancel, ×, a click beside: ask first when there is an unsaved prompt.
const requestClose = () => {
  if (state.isConfirm) { hideConfirm(); return; }
  if (!isDirty()) { closeNow(); return; }
  if (state.picks.close === "C") {
    const id = saveDraft();
    closeNow();
    toast({ text: "Kept in Drafts", action: "Discard", onAction: () => {
      state.drafts = state.drafts.filter((d) => d.id !== id);
      load({});
      persist();
      renderDrafts();
    } });
    return;
  }
  showConfirm();
};

const handleConfirm = (act) => {
  if (act === "keep") { hideConfirm(); return; }
  if (act === "save") {
    saveDraft();
    closeNow();
    toast({ text: `Saved to Drafts${getName() ? `: ${getName()}` : ""}` });
    load({});
    return;
  }
  if (act === "discard") {
    const before = { text: text.value, name: getName(), id: state.draftId };
    closeNow();
    load({});
    toast({ text: "Prompt discarded", action: "Undo", onAction: () => {
      load(before);
      openDialog({ keep: true });
    } });
  }
};
$$("[data-act]").forEach((b) => b.addEventListener("click", () => handleConfirm(b.dataset.act)));

$("#closeBtn").addEventListener("click", requestClose);
$("#cancel").addEventListener("click", requestClose);
$("#scrim").addEventListener("click", requestClose);
$("#reopen").addEventListener("click", () => openDialog());
$("#sideNew").addEventListener("click", () => {
  if (!state.isOpen) { load({}); openDialog({ keep: true }); }
});

$("#saveDraft").addEventListener("click", () => {
  if (!text.value.trim()) { toast({ text: "Write something first" }); text.focus(); return; }
  saveDraft();
  toast({ text: `Saved to Drafts${getName() ? `: ${getName()}` : ""}` });
  text.focus();
});

const start = () => {
  if (!text.value.trim()) { toast({ text: "Describe the work first." }); return; }
  if (state.checkout === "new" && !$("#branch").value.trim()) { showBranchError(); return; }
  const name = getName() || $("#branch").value.trim() || "agent";
  if (state.draftId) state.drafts = state.drafts.filter((d) => d.id !== state.draftId);
  persist();
  closeNow();
  load({});
  toast({ text: `Started ${name}` });
};
$("#start").addEventListener("click", start);

text.addEventListener("input", () => {
  syncNamePlaceholder();
  renderCount();
});

document.addEventListener("keydown", (e) => {
  const isMod = e.metaKey || e.ctrlKey;
  if (!state.isOpen) {
    if (isMod && e.key.toLowerCase() === "n") { e.preventDefault(); openDialog(); }
    return;
  }
  if (e.key === "Escape") {
    e.preventDefault();
    if (!$("#draftsMenu").hidden) { closeMenu(); return; }
    if (state.isFull && !state.isConfirm) { toggleFull(); return; }
    requestClose();
    return;
  }
  if (state.isConfirm) {
    if (e.key === "Enter") { e.preventDefault(); handleConfirm(document.activeElement?.dataset?.act ?? "save"); }
    return;
  }
  if (isMod && e.key.toLowerCase() === "s") { e.preventDefault(); $("#saveDraft").click(); return; }
  if (isMod && e.shiftKey && e.key.toLowerCase() === "f") { e.preventDefault(); toggleFull(); return; }
  // In full screen ↵ writes a line: a long prompt starts with ⌘↵.
  if (e.target === text && e.key === "Enter") {
    if (isMod || (!e.shiftKey && !state.isFull)) { e.preventDefault(); start(); }
  }
});

// The bar's hint follows the mode: full screen writes lines on ↵.
const observer = new MutationObserver(() => {
  $("#barHint").textContent = dlg.classList.contains("is-full") ? "⌘↵ start · ↵ new line" : "↵ start · ⇧↵ new line";
});
observer.observe(dlg, { attributes: true, attributeFilter: ["class"] });

// ── Checkout: a new worktree's branch is required, never guessed from the prompt ──
state.checkout = "new";
const renderCheckout = () => {
  $("#checkout").classList.toggle("is-main", state.checkout === "main");
  $$("#checkoutMenu [data-co]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.co === state.checkout)));
  if (state.checkout === "main") hideBranchError();
};
const showBranchError = () => {
  $("#checkout").classList.add("is-invalid");
  $("#branch").setAttribute("aria-invalid", "true");
  $("#branchErr").hidden = false;
  $("#branch").focus();
};
const hideBranchError = () => {
  $("#checkout").classList.remove("is-invalid");
  $("#branch").removeAttribute("aria-invalid");
  $("#branchErr").hidden = true;
};
$("#branch").addEventListener("input", () => { if ($("#branch").value.trim()) hideBranchError(); });
$("#branch").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); start(); } });
$("#checkoutBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  $("#checkoutMenu").hidden = !$("#checkoutMenu").hidden;
});
$("#checkoutMenu").addEventListener("click", (e) => {
  const row = e.target.closest("[data-co]");
  if (!row) return;
  state.checkout = row.dataset.co;
  $("#checkoutMenu").hidden = true;
  renderCheckout();
  if (state.checkout === "new") $("#branch").focus();
});
document.addEventListener("click", (e) => { if (!e.target.closest(".checkout")) $("#checkoutMenu").hidden = true; });
renderCheckout();

// ── Toasts ──
const toast = ({ text: message, action = null, onAction = null }) => {
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<svg class="ico"><use href="#i-check"/></svg><span>${escapeHtml(message)}</span><span class="spacer"></span>`;
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn ghost sm";
    button.textContent = action;
    button.addEventListener("click", () => { onAction?.(); el.remove(); });
    el.append(button);
  }
  $("#toasts").append(el);
  setTimeout(() => el.remove(), TOAST_MS);
};

// ── Start ──
dlg.hidden = false;
$("#scrim").hidden = false;
$("#reopen").hidden = true;
// A shot preset: ?picks=name:B,drafts:B&draft=d1&full=1&confirm=1&menu=1
const params = new URLSearchParams(location.search);
for (const pair of (params.get("picks") ?? "").split(",").filter(Boolean)) {
  const [key, value] = pair.split(":");
  state.picks[key] = value;
}
applyPicks();
load({ text: "", name: "" });
if (params.get("draft")) openDraft(params.get("draft"));
if (params.get("text")) { text.value = params.get("text"); syncNamePlaceholder(); }
if (params.get("full")) toggleFull();
if (params.get("confirm")) { text.value += " (edited)"; requestClose(); }
if (params.get("menu")) $("#draftsBtn").click();
if (params.get("startEmpty")) start();
text.focus();
