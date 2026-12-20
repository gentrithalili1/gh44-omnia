// Direction B · Desk. The sidebar holds everything (spaces › leads › children › terminals,
// status, custom views). The desk holds one team per tab: the focused member's terminal
// as the main island, the rest of the team as live tiles. Reads and writes the shared
// store (shared/data.js, shared/session.js), so both modes stay one session.

(function () {
  const O = window.Omnia;
  const D = O.data;
  const B = window.B_DATA;
  const esc = O.esc;
  const glyph = O.glyph;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  const EXTRA = {
    stage: '<rect x="1.5" y="2.5" width="8.5" height="11" rx="1.5"/><rect x="11.5" y="2.5" width="3" height="5" rx="1"/><rect x="11.5" y="8.5" width="3" height="5" rx="1"/>',
    grid: '<rect x="2" y="2.5" width="5.2" height="5" rx="1.2"/><rect x="8.8" y="2.5" width="5.2" height="5" rx="1.2"/><rect x="2" y="8.5" width="5.2" height="5" rx="1.2"/><rect x="8.8" y="8.5" width="5.2" height="5" rx="1.2"/>',
    focus: '<rect x="2" y="2.5" width="12" height="11" rx="1.5"/>',
    expand: '<path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9"/>',
    sidebar: '<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M6 3v10"/>',
    indent: '<path d="M3 3.5h10M7 8h6M3 12.5h10M3 6.2 5 8l-2 1.8"/>',
    outdent: '<path d="M3 3.5h10M7 8h6M3 12.5h10M5 6.2 3 8l2 1.8"/>',
    // From direction A (round 3): trash, pencil, laptop, server
    trash: '<path d="M3.5 4.5h9M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5"/>',
    pencil: '<path d="M10.5 3.5l2 2L6 12H4v-2z"/>',
    laptop: '<path d="M3.5 4h9v6.5h-9z"/><path d="M2 12.5h12"/>',
    server: '<rect x="3" y="2.5" width="10" height="4.5" rx="1"/><rect x="3" y="9" width="10" height="4.5" rx="1"/><path d="M5.5 4.8h.01M5.5 11.2h.01"/>',
    sections: '<rect x="2.5" y="2.5" width="11" height="3" rx="1"/><rect x="2.5" y="6.5" width="11" height="3" rx="1"/><rect x="2.5" y="10.5" width="11" height="3" rx="1"/>',
    views: '<rect x="2" y="2.5" width="12" height="3.5" rx="1"/><rect x="2" y="7.5" width="5.5" height="6" rx="1"/><rect x="9" y="7.5" width="5" height="6" rx="1"/>',
    restore: '<path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.8v2.6h2.6"/>',
    more: '<circle cx="3.5" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r=".9" fill="currentColor" stroke="none"/>',
    lines: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>',
    pin: '<path d="M6 2.5h4M6.8 2.5v4L4.5 9h7L9.2 6.5v-4M8 9v4.5"/>',
    copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5V3a.5.5 0 0 0-.5-.5H3a.5.5 0 0 0-.5.5v7a.5.5 0 0 0 .5.5h.5"/>',
    stop: '<rect x="4" y="4" width="8" height="8" rx="1.5"/>',
    move: '<path d="M2.5 5h8M8 2.5 10.5 5 8 7.5M13.5 11h-8M8 8.5 5.5 11 8 13.5"/>',
    filter: '<path d="M2.5 3.5h11l-4.2 5v4.3l-2.6 1.2V8.5z"/>',
  };
  function ic(name, cls) {
    if (EXTRA[name]) return '<svg class="ico ' + (cls || "") + '" viewBox="0 0 16 16" aria-hidden="true">' + EXTRA[name] + "</svg>";
    return O.icon(name, cls);
  }

  const SECTION_COLORS = ["seafoam", "sky", "sage", "ochre", "clay", "rose"];
  const RANK = { needs: 0, blocked: 1, working: 2, idle: 3, done: 4 };
  const LAYOUTS = ["stage", "grid", "focus"];
  const LAYOUT_NAME = { stage: "Stage", grid: "Grid", focus: "Focus" };
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const SIDE_KEY = "omnia-decision.b.sidebar";
  function storedSide() {
    try { return localStorage.getItem(SIDE_KEY) === "merged" ? "merged" : "sections"; } catch (e) { return "sections"; }
  }

  const S = {
    tabs: [
      { id: "k1", kind: "team", root: "t41", focus: "t41", layout: "stage", diff: null },
      { id: "k2", kind: "team", root: "t51", focus: "t51", layout: "stage", diff: null },
      { id: "k3", kind: "team", root: "t61", focus: "t61", layout: "stage", diff: null },
    ],
    active: "k1",
    right: "overview",
    collapsed: false,
    // Sidebar layout (round 3, the user's choice, kept between visits): "sections" (Spaces, Agents · view,
    // Terminals, from ref-sidebar-sections.png) or "merged" (one tree of spaces, each with its teams and terminals)
    side: storedSide(),
    // By space first (r3-sectioned-view.png): the quietest Agents view, one tile per space header
    lens: "spaces",
    mode: {},
    lastMode: "term",
    fold: { "sp:mods": true, "sec:spaces": true, closed: true },
    // Finished or replied since you last had it on the stage (04-sidebar-ideas ★3)
    unseen: { t42: true, t46: true, t62: true },
    pinned: {},
    sel: {},
    selAnchor: null,
    renaming: null,
    // Review comments on a diff (round 3): pending per author until Submit sends them as one message
    review: {},
    composer: null,
    reviewDraft: "",
    // Files staged from the diff island, by path
    staged: {},
    // The tree's one Tab stop (role="tree"): the last focused item, found again after a re-render
    treeStop: null,
    query: "",
    // Filter tokens in search (gap 7): the same { field, op, value } rules a view section holds
    tokens: [],
    // A view whose name is being typed in the Agents header (after Save as view or a drop on it)
    namingView: null,
    // Where Discard returns from a quick view (V3)
    prevLens: "spaces",
    drafts: {},
    views: B.views,
    member: B.membership,
    settings: { startMode: "last", layout: "stage", peek: true, reports: true },
    seq: 1,
    drag: null,
    nw: { space: "omnia", checkout: "new", type: "agent", machine: "local" },
    nwDraft: "",
    nwLead: null,
    peekId: null,
  };

  // ---------- Model helpers ----------
  const tab = function () { return S.tabs.find(function (t) { return t.id === S.active; }); };
  const kids = function (id) { return O.children(id).slice().sort(function (a, b) { return (a.n || 0) - (b.n || 0); }); };
  const team = function (root) { const r = O.agent(root); return r ? [r].concat(kids(root)) : []; };
  const rootOf = function (a) { return a.parent ? (O.agent(a.parent) || a) : a; };
  const worst = function (list) { return list.reduce(function (w, a) { return !w || RANK[a.state] < RANK[w.state] ? a : w; }, null); };
  const spaceColor = function (c) { return "var(--gh44-" + c + ")"; };
  const modeOf = function (id) { return S.mode[id] || "term"; };
  const view = function (id) { return S.views.find(function (v) { return v.id === id; }); };
  const onDesk = function (id) { const t = tab(); return !!t && t.kind === "team" && team(t.root).some(function (a) { return a.id === id; }); };
  const nextN = function (leadId) { return kids(leadId).reduce(function (m, a) { return Math.max(m, a.n || 0); }, 0) + 1; };
  const startMode = function () { return S.settings.startMode === "last" ? S.lastMode : S.settings.startMode; };
  const plain = function (s) { return s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^- /gm, "").replace(/\*(.+?)\*/g, "$1"); };
  const taskOf = function (root) { return root && root.task ? D.tasks[root.task] : null; };
  const isAttention = function (a) { return a.state === "needs" || a.state === "blocked"; };
  const shortSpace = function (sp) { return sp.name.replace(/^gh44-/, ""); };
  const minutes = function (s) { const m = /^(\d+)([mh])$/.exec(s || ""); return m ? Number(m[1]) * (m[2] === "h" ? 60 : 1) : 0; };
  // Oldest wait first: the order of the attention line and ⌘⇧A
  const attention = function () { return O.needs().slice().sort(function (a, b) { return minutes(b.since) - minutes(a.since); }); };
  // Neutral: the space's color lives in its tile and dot, so the chip stays quiet next to them
  function spaceChip(spaceId) {
    const sp = O.space(spaceId);
    return sp ? '<span class="sp-chip">' + esc(shortSpace(sp)) + "</span>" : "";
  }
  // A's space tile: a rounded square in the space's subtle color holding its dot
  function spaceTile(sp) {
    return '<span class="sp-tile" style="--c:var(--gh44-' + sp.color + ');--c-subtle:var(--gh44-' + sp.color + '-subtle)" aria-hidden="true"><i></i></span>';
  }

  // Round 3: the most urgent state of a group of agents. Error, then needs you, then working, then
  // done until that agent has been opened. Open (its rows visible), a group shows only error and needs you.
  const URGENT = ["blocked", "needs", "working", "done"];
  function urgentGlyph(list, open) {
    for (let i = 0; i < URGENT.length; i += 1) {
      const st = URGENT[i];
      if (open && (st === "working" || st === "done")) return "";
      const hits = list.filter(function (a) { return a.state === st && (st !== "done" || S.unseen[a.id]); });
      if (!hits.length) continue;
      if (st === "working") return O.glyphFor(hits.find(function (a) { return !a.quiet; }) || hits[0]);
      return st === "done" ? glyph("done").replace('aria-label="Done"', 'aria-label="Done, not opened yet"') : glyph(st);
    }
    return "";
  }

  function setSide(side) {
    S.side = side === "merged" ? "merged" : "sections";
    try { localStorage.setItem(SIDE_KEY, S.side); } catch (e) { /* private mode: the choice lasts this visit */ }
    hidePeek(); closeMenu();
    renderSide();
  }
  const merged = function () { return S.side === "merged"; };

  // ---------- Rules (V1) and filter tokens (gap 7) ----------
  // A rule is { field, op, value }: field status, space, lead, machine or name; op "is" or "not".
  // Rules on one field: any "is" may match and every "is not" must hold. Different fields: all hold.
  // Search tokens are the same objects, so a filter saves as a view section unchanged (V2).
  const FIELD = { status: "status", space: "space", lead: "lead", machine: "machine", name: "name" };
  const TOKEN_FIELD = { is: "status", space: "space", lead: "lead", on: "machine" };
  const FIELD_TOKEN = { status: "is", space: "space", lead: "lead", machine: "on" };
  const STATUS_VALUES = ["needs", "blocked", "working", "idle", "done", "unseen"];
  const STATUS_ALIAS = { "needs-you": "needs", "not-seen": "unseen", new: "unseen" };
  const leadsList = function () { return D.agents.filter(function (a) { return !a.parent && O.children(a.id).length; }); };
  const machinesList = function () { const out = []; D.spaces.forEach(function (sp) { if (out.indexOf(sp.machine) < 0) out.push(sp.machine); }); return out; };
  const machineName = function (m) { return m === "local" ? "this computer" : m; };
  const uid = function (p) { return p + Date.now().toString(36) + S.seq++; };

  function ruleHit(a, r) {
    switch (r.field) {
      case "status": return r.value === "unseen" ? !!S.unseen[a.id] : a.state === r.value;
      case "space": return a.space === r.value;
      case "lead": return rootOf(a).id === r.value;
      case "machine": return (O.space(a.space) || {}).machine === r.value;
      case "name": return !!r.value && O.label(a).toLowerCase().indexOf(r.value.toLowerCase()) >= 0;
      default: return false;
    }
  }
  function matches(a, rules) {
    const byField = {};
    rules.forEach(function (r) { (byField[r.field] = byField[r.field] || []).push(r); });
    return Object.keys(byField).every(function (f) {
      const pos = byField[f].filter(function (r) { return r.op !== "not"; });
      const neg = byField[f].filter(function (r) { return r.op === "not"; });
      return (!pos.length || pos.some(function (r) { return ruleHit(a, r); })) && neg.every(function (r) { return !ruleHit(a, r); });
    });
  }
  function valueLabel(r) {
    switch (r.field) {
      case "status": return r.value === "unseen" ? "not seen" : O.STATE_WORD[r.value].toLowerCase();
      case "space": return (O.space(r.value) || {}).name || r.value;
      case "lead": return (O.agent(r.value) || {}).name || "a closed lead";
      case "machine": return machineName(r.value);
      default: return "“" + r.value + "”";
    }
  }
  // "space is gh44-theme": menus, tooltips, the editor
  function ruleText(r) { return FIELD[r.field] + (r.field === "name" ? " contains " : r.op === "not" ? " is not " : " is ") + valueLabel(r); }
  // "space:theme": the token as you type it
  function tokenText(r) {
    let v = r.value;
    if (r.field === "space") v = shortSpace(O.space(r.value) || { name: r.value });
    if (r.field === "lead") { v = (O.agent(r.value) || {}).name || r.value; if (/\s/.test(v)) v = '"' + v + '"'; }
    return (r.op === "not" ? "-" : "") + FIELD_TOKEN[r.field] + ":" + v;
  }
  // One typed token to a rule; null when the key or value is unknown (it then stays text)
  function parseToken(neg, key, raw) {
    const field = TOKEN_FIELD[key];
    const v = raw.replace(/^"|"$/g, "").toLowerCase();
    if (!field || !v) return null;
    const starts = function (s) { return String(s).toLowerCase().indexOf(v) === 0; };
    let value = null;
    if (field === "status") value = STATUS_ALIAS[v] || STATUS_VALUES.find(starts);
    if (field === "space") value = (D.spaces.find(function (sp) { return starts(sp.id) || starts(shortSpace(sp)) || starts(sp.name); }) || {}).id;
    if (field === "lead") value = (D.agents.find(function (a) { return !a.parent && starts(a.name); }) || {}).id;
    if (field === "machine") value = v === "this" || v === "this-computer" ? "local" : machinesList().find(starts);
    return value ? { field: field, op: neg ? "not" : "is", value: value } : null;
  }
  const sameRule = function (a, b) { return a.field === b.field && a.value === b.value; };

  // Which section shows each team in view v. A team you dragged into a section stays there;
  // otherwise the first section, top to bottom, whose rules match any of its agents takes it.
  function claims(v) {
    const mem = S.member[v.id] || {};
    const order = sectionOrder(v).map(function (x) { return x.s; });
    const known = order.map(function (s) { return s.id; });
    const out = {};
    D.agents.forEach(function (r) {
      if (r.parent) return;
      if (known.indexOf(mem[r.id]) >= 0) { out[r.id] = mem[r.id]; return; }
      const members = team(r.id);
      const hit = order.find(function (s) { return s.rules && s.rules.length && members.some(function (a) { return matches(a, s.rules); }); });
      if (hit) out[r.id] = hit.id;
    });
    return out;
  }

  // The last lines of a member's terminal, for tiles and peek
  function lines(id, n) {
    const out = [];
    (D.sessions[id] || []).forEach(function (e) {
      switch (e.k) {
        case "user": case "report": out.push({ t: "> " + e.text }); break;
        case "think": out.push({ t: "✻ " + e.text }); break;
        case "say": plain(e.text).split(/\n+/).forEach(function (l) { if (l.trim()) out.push({ t: "⏺ " + l }); }); break;
        case "tool":
          out.push({ t: "⏺ " + e.name + "(" + e.arg + ")" });
          (e.out || []).slice(0, 1).forEach(function (o) { out.push({ t: "  ⎿  " + o }); });
          break;
        case "ask": out.push({ t: "? " + e.tool + " command · waiting for you", w: false }); break;
        case "status": out.push({ t: "✻ " + e.text, w: true }); break;
        default: break;
      }
    });
    return out.slice(-n);
  }

  // ---------- Motion ----------
  // One transition at a time: a new one skips the running one, and a skipped one is not an error
  let morphing = null;
  function morph(fn) {
    if (document.startViewTransition && !reduceMotion.matches) {
      if (morphing) morphing.skipTransition();
      const vt = document.startViewTransition(function () { fn(); renderAll(); });
      morphing = vt;
      vt.finished.catch(function () { /* skipped by the next one */ }).then(function () { if (morphing === vt) morphing = null; });
      vt.ready.catch(function () { /* skipped before it started */ });
    } else { fn(); renderAll(); }
  }

  // ---------- Toast with Undo ----------
  let toastTimer;
  function toast(text, undo) {
    const el = $("#toast");
    el.innerHTML = "<span>" + esc(text) + "</span>" + (undo ? '<button class="btn" id="undoBtn">Undo</button>' : "");
    el.classList.add("show");
    if (undo) $("#undoBtn").onclick = function () { undo(); el.classList.remove("show"); renderAll(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, undo ? 5200 : 2600);
  }

  // ---------- Sidebar ----------
  function buildSide() {
    $("#side").innerHTML =
      '<div class="side-top">' +
      '<div class="traffic" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<div class="brand"><svg viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="4.6" fill="var(--o-brand)"/><ellipse cx="9" cy="9" rx="8" ry="3.2" fill="none" stroke="var(--o-brand)" stroke-width="1.2" transform="rotate(-22 9 9)"/></svg><span>Omnia</span></div>' +
      '<span class="spacer"></span>' +
      // Round 3: one quiet switch for the sidebar layout
      '<div class="seg side-seg" id="sideSeg" role="group" aria-label="Sidebar layout">' +
      '<button data-side="sections" aria-label="Sections" title="Sections: Spaces, Agents, Terminals">' + ic("sections") + "</button>" +
      '<button data-side="merged" aria-label="Merged" title="Merged: one tree of spaces with their agents and terminals">' + ic("tree") + "</button></div>" +
      '<button class="icon-btn" id="collapseBtn" aria-label="Collapse sidebar" title="Collapse sidebar  ⌘B">' + ic("sidebar") + "</button>" +
      "</div>" +
      '<div class="side-full">' +
      '<div class="side-search" id="searchBox">' + ic("search") + '<span class="tok-list" id="tokList"></span>' +
      '<input id="search" type="text" placeholder="Search" aria-label="Search agents, spaces and terminals. Filters: is:, space:, lead:, on:" autocomplete="off" spellcheck="false"><kbd>⌘K</kbd>' +
      '<button class="icon-btn sm s-filter" id="filterBtn" aria-haspopup="menu" aria-expanded="false" aria-label="Filter agents" title="Filter  is:needs  space:theme  lead:&quot;…&quot;  on:mini">' + ic("filter") + "</button></div>" +
      '<button class="side-new" id="newBtn">' + ic("plus") + "New work<kbd>⌘⇧N</kbd></button>" +
      '<div class="tree" id="tree" role="tree" aria-label="Agents and terminals" aria-multiselectable="true"></div>' +
      '<div class="selbar" id="selBar" hidden></div>' +
      "</div>" +
      '<nav class="rail" id="rail" aria-label="Spaces"></nav>';
  }

  function lensName() {
    if (S.lens === "status") return "By status";
    const v = S.lens !== "spaces" ? view(S.lens) : null;
    return v ? v.name : "By space";
  }

  // One agent row. Children keep round 1's look: number, tree line, and the reason line when they wait.
  function agentRow(a, o) {
    o = o || {};
    const n = O.children(a.id).length;
    const t = tab();
    const current = !!t && t.kind === "team" && t.focus === a.id && !t.diff;
    const attn = isAttention(a);
    // Round 3: an error shows as its icon only; the row keeps the reason line for needs you, the
    // error text waits in the tooltip, the peek and the agent itself
    const sub = a.state === "needs" ? '<span class="sub"><span class="reason ' + a.state + '">' + esc(a.reason) + "</span><span>" + esc(a.note) + "</span></span>" : "";
    // Elapsed time only where something waits, a space chip where the view mixes spaces
    const meta = '<span class="tail">' + (attn ? '<span class="since ' + a.state + '">' + esc(a.since) + "</span>" : "") +
      (o.space && !a.parent ? spaceChip(a.space) : "") + "</span>";
    const disc = n && o.disc ? '<button class="disc" data-fold="ld:' + a.id + '" aria-expanded="' + !S.fold["ld:" + a.id] + '" aria-label="Fold ' + esc(a.name) + '\'s team" tabindex="-1">' + ic("down") + "</button>" : "";
    const lead = a.parent ? O.agent(a.parent) : null;
    const title = (o.flat && lead ? lead.name + " › " : "") + O.label(a) + " · " + O.STATE_WORD[a.state] + " · " + (a.reason && attn ? a.reason + ": " : "") + a.note + (S.unseen[a.id] ? " · not seen yet" : "");
    const cls = "row" + (n ? " lead" : "") + (o.child ? " child" : "") + (onDesk(a.id) ? " on-desk" : "") + (S.sel[a.id] ? " sel" : "");
    const unseen = S.unseen[a.id] ? '<span class="unseen-dot" aria-label="Not seen yet"></span>' : "";
    if (S.renaming === a.id) {
      return '<div class="rw' + (o.child ? " c" : "") + '">' + disc + '<div class="' + cls + ' renaming">' + O.glyphFor(a) +
        '<input class="rename" data-rename="' + a.id + '" value="' + esc(a.name) + '" aria-label="Rename ' + esc(a.name) + '" spellcheck="false"><span></span></div></div>';
    }
    return '<div class="rw' + (o.child ? " c" : "") + '">' + disc +
      '<button class="' + cls + '" data-open="' + a.id + '" draggable="true" role="treeitem" aria-selected="' + !!S.sel[a.id] + '"' +
      (n && o.disc ? ' aria-expanded="' + !S.fold["ld:" + a.id] + '"' : "") +
      (current ? ' aria-current="true"' : "") + ' title="' + esc(title) + '">' +
      O.glyphFor(a) + '<span class="name">' + esc(O.label(a)) + unseen + "</span>" + meta + sub + "</button>" +
      '<button class="more" data-row-menu="' + a.id + '" aria-label="Actions for ' + esc(O.label(a)) + '" title="Actions  ⇧F10" tabindex="-1">' + ic("more") + "</button></div>";
  }

  function teamBlock(root, o) {
    o = o || {};
    const ks = kids(root.id);
    if (!ks.length) return agentRow(root, { space: o.space });
    const folded = S.fold["ld:" + root.id];
    return '<div class="team">' + agentRow(root, { disc: true, space: S.side === "sections" && o.space }) +
      (folded ? "" : ks.map(function (k) { return agentRow(k, { child: true }); }).join("")) + "</div>";
  }

  function termRow(tm) {
    const t = tab();
    const current = t && t.kind === "shell" && t.term === tm.id;
    return '<div class="rw"><button class="row shell-row" data-term="' + tm.id + '" role="treeitem"' + (current ? ' aria-current="true"' : "") + ' title="' + esc(tm.cmd) + '">' +
      ic("terminal") + '<span class="name">' + esc(tm.name) + "</span>" + (tm.port ? '<span class="port">:' + tm.port + "</span>" : '<span class="meta"></span>') + "</button>" +
      '<button class="more" data-term-menu="' + tm.id + '" aria-label="Actions for ' + esc(tm.name) + '" title="Actions" tabindex="-1">' + ic("more") + "</button></div>";
  }

  // A group header (machine, space, custom section, status group) with an optional ⋯ menu.
  // As in A: the count sits by the name, the state on the right. A space has A's tile, a section its dot.
  function groupHead(o) {
    const lead = o.space ? spaceTile(o.space) : o.icon ? ic(o.icon, "g-ico") : o.color ? '<span class="sp-dot" style="background:' + spaceColor(o.color) + '"></span>' : "";
    return '<div class="gh"><button class="grp-h' + (o.cls ? " " + o.cls : "") + '" data-fold="' + o.fold + '" aria-expanded="' + !S.fold[o.fold] + '"' + (o.attrs || "") + ">" +
      ic("down", "chev") + lead + '<span class="g-name">' + esc(o.name) + "</span>" + (o.after || "") +
      (o.count !== undefined ? '<span class="count">' + o.count + "</span>" : "") +
      '<span class="tail">' + (o.tail || "") + "</span></button>" +
      (o.menu ? '<button class="more" data-group-menu="' + o.menu + '" aria-label="Actions for ' + esc(o.name) + '" title="Actions" tabindex="-1">' + ic("more") + "</button>" : "") + "</div>";
  }
  // A group: its header, then its rows indented under it (A's indentation)
  function group(head, body, o) {
    o = o || {};
    return '<div class="grp' + (o.cls ? " " + o.cls : "") + '" role="group">' + groupHead(head) + (S.fold[head.fold] ? "" : '<div class="grp-body">' + body + "</div>") + "</div>";
  }
  function spaceHead(sp, list, key, extra) {
    const h = { fold: key, name: sp.name, space: sp, count: list.length, tail: urgentGlyph(list, !S.fold[key]),
      attrs: ' title="' + esc(sp.name + (sp.machine !== "local" ? " on " + sp.machine : "") + " · " + O.countsLine(O.spaceCounts(sp.id))) + '"' };
    Object.keys(extra || {}).forEach(function (k) { h[k] = k === "attrs" ? h.attrs + extra.attrs : extra[k]; });
    return h;
  }

  // ---------- Sections sidebar (ref-sidebar-sections.png) ----------
  // o.naming: the view name as a field in place of the subtitle; o.attrs: extra attributes (drop target)
  function secHead(key, title, sub, extra, o) {
    o = o || {};
    const naming = o.naming ? view(o.naming) : null;
    return '<div class="sec-h' + (naming ? " naming" : "") + '"' + (o.attrs || "") + '><button class="sec-t" data-fold="' + key + '" aria-expanded="' + !S.fold[key] + '">' + ic("down", "chev") +
      "<span>" + title + "</span>" + (naming ? '<span class="sec-sub">·</span>' : sub ? '<span class="sec-sub">· ' + esc(sub) + "</span>" : "") + "</button>" +
      (naming ? '<input class="rename view-name" data-view-name="' + naming.id + '" value="' + esc(naming.name) + '" aria-label="Name the view" spellcheck="false">' : "") +
      (extra || "") + "</div>";
  }

  // V4: shown on the Agents header while you drag an agent row
  function newViewPill() { return '<span class="nv-drop" aria-hidden="true">' + ic("plus") + "New view</span>"; }

  // V3: a quick view is temporary until you keep it
  function quickBar() {
    const v = view(S.lens);
    if (!v || !v.temp) return "";
    return '<div class="qv-bar" role="group" aria-label="Quick view"><span>Quick view, not saved</span><span class="spacer"></span>' +
      '<button class="btn sm ghost" data-qv="discard">Discard</button><button class="btn sm" data-qv="keep">Keep</button></div>';
  }

  // Spaces section, as in A: machine (laptop or server icon), its spaces as tiles, and the worktrees
  // of a space that has more than one on tree lines under it
  function sectionSpaces() {
    return machinesList().map(function (m) {
      const spaces = D.spaces.filter(function (sp) { return sp.machine === m; });
      const rows = spaces.map(function (sp) {
        const agents = D.agents.filter(function (a) { return a.space === sp.id; });
        const wts = (B.worktrees || {})[sp.id] || [];
        const behind = wts.find(function (w) { return w.behind; });
        const t = tab();
        const cur = t && t.kind === "team" && (O.agent(t.root) || {}).space === sp.id;
        const tree = wts.length > 1;
        const fk = "wt:" + sp.id;
        const disc = tree ? '<button class="disc" data-fold="' + fk + '" aria-expanded="' + !S.fold[fk] + '" aria-label="Fold the worktrees of ' + esc(sp.name) + '" tabindex="-1">' + ic("down") + "</button>" : "";
        const row = '<div class="rw">' + disc + '<button class="row space-row" data-space="' + sp.id + '" data-drop-space="' + sp.id + '" role="treeitem"' + (cur ? ' aria-current="true"' : "") +
          (tree ? ' aria-expanded="' + !S.fold[fk] + '"' : "") + ' title="' + esc(sp.name + " · " + sp.branch + " · " + O.countsLine(O.spaceCounts(sp.id))) + '">' +
          // As in the group heads: the count by the name, the state and ↓n on the right
          spaceTile(sp) + '<span class="name">' + esc(sp.name) + '<span class="count">' + agents.length + "</span></span>" +
          '<span class="tail">' + (behind ? '<span title="' + behind.behind + ' commits behind its base">↓' + behind.behind + "</span>" : "") + urgentGlyph(agents, false) + "</span></button></div>";
        if (!tree) return row;
        return '<div class="team">' + row + (S.fold[fk] ? "" : wts.map(function (w) {
          return '<div class="rw c"><button class="row child wt-row' + (w.cur ? " cur" : "") + '" data-space="' + sp.id + '" role="treeitem" title="' + esc(w.b + (w.cur ? " · checked out" : " · worktree")) + '">' + ic("branch") + '<span class="name">' + esc(w.b) + "</span></button></div>";
        }).join("")) + "</div>";
      }).join("");
      return group({ fold: "mc:" + m, name: m === "local" ? "This computer" : m, icon: m === "local" ? "laptop" : "server", cls: "machine-h",
        after: m === "local" ? "" : '<span class="g-sub">ssh</span>', tail: '<span class="online" title="Connected"></span>' }, rows);
    }).join("");
  }

  function sectionAgents() {
    let html = pinnedGroup();
    if (S.lens === "status") html += treeStatus();
    else if (S.lens !== "spaces" && view(S.lens)) html += treeView(view(S.lens));
    else {
      html += D.spaces.map(function (sp) {
        const roots = O.roots(sp.id);
        if (!roots.length) return "";
        const all = D.agents.filter(function (a) { return a.space === sp.id; });
        return group(spaceHead(sp, all, "as:" + sp.id, { attrs: ' data-drop-space="' + sp.id + '"', menu: "space:" + sp.id }), roots.map(function (r) { return teamBlock(r); }).join(""));
      }).join("");
    }
    return html + closedGroup();
  }

  function sectionTerminals() {
    return D.spaces.map(function (sp) {
      const terms = D.terminals.filter(function (t) { return t.space === sp.id; });
      if (!terms.length) return "";
      return group(spaceHead(sp, terms, "tm:" + sp.id, { tail: "" }), terms.map(termRow).join(""));
    }).join("") || '<div class="tree-empty">No terminals. Programs started with <code>hc run --bg</code> show here with their ports.</div>';
  }

  function treeSections() {
    const menuBtn = '<button class="icon-btn sm" id="viewMenuBtn" data-lens-menu aria-haspopup="menu" aria-expanded="false" aria-label="Agents view: ' + esc(lensName()) + '" title="View  ⌥1 – ⌥9">' + ic("lines") + "</button>";
    return '<section class="sec" aria-label="Spaces">' + secHead("sec:spaces", "Spaces") + (S.fold["sec:spaces"] ? "" : '<div class="sec-b">' + sectionSpaces() + "</div>") + "</section>" +
      '<section class="sec" aria-label="Agents">' + secHead("sec:agents", "Agents", lensName(), newViewPill() + menuBtn, { naming: S.namingView, attrs: " data-drop-newview" }) +
      (S.fold["sec:agents"] ? "" : quickBar() + '<div class="sec-b">' + sectionAgents() + "</div>") + "</section>" +
      '<section class="sec" aria-label="Terminals">' + secHead("sec:terms", "Terminals", "By space") + (S.fold["sec:terms"] ? "" : '<div class="sec-b">' + sectionTerminals() + "</div>") + "</section>";
  }

  function pinnedGroup() {
    const list = D.agents.filter(function (a) { return S.pinned[a.id]; });
    if (!list.length) return "";
    return group({ fold: "pn", name: "Pinned", cls: "state-h", count: list.length }, list.map(function (a) { return agentRow(a, { flat: true, space: !merged() }); }).join(""));
  }

  function closedGroup() {
    return group({ fold: "closed", name: "Recently closed", cls: "state-h", count: D.closed.length }, D.closed.map(function (c) {
      return '<div class="rw"><button class="closed-row" data-reopen="' + c.id + '" title="Reopen with claude --resume">' + ic("restore") + "<span>" + esc(c.name) + '</span><span class="meta">' + esc(c.ago) + "</span></button></div>";
    }).join(""), { cls: "closed-grp" });
  }

  // Merged layout (round 3): one tree of spaces, each holding its teams and then its terminals
  function treeMerged() {
    return D.spaces.map(function (sp) {
      const agents = D.agents.filter(function (a) { return a.space === sp.id; });
      const terms = D.terminals.filter(function (t) { return t.space === sp.id; });
      const body = O.roots(sp.id).map(function (r) { return teamBlock(r); }).join("") + terms.map(termRow).join("");
      return group(spaceHead(sp, agents, "sp:" + sp.id, { attrs: ' data-drop-space="' + sp.id + '"', menu: "space:" + sp.id }), body || '<div class="tree-empty">No agents yet.</div>');
    }).join("");
  }

  function treeStatus() {
    const groups = [["needs", "Needs you"], ["blocked", "Blocked"], ["unseen", "Done, not seen"], ["working", "Working"], ["idle", "Idle"], ["done", "Done"]];
    return groups.map(function (g) {
      let list;
      if (g[0] === "unseen") list = D.agents.filter(function (a) { return S.unseen[a.id] && !isAttention(a) && a.state !== "working"; });
      else if (g[0] === "needs" || g[0] === "blocked") list = attention().filter(function (a) { return a.state === g[0]; });
      else list = D.agents.filter(function (a) { return a.state === g[0] && !(S.unseen[a.id] && a.state !== "working"); });
      if (!list.length) return "";
      return group({ fold: "st:" + g[0], name: g[1], cls: "state-h " + g[0], count: list.length, menu: "status:" + g[0] }, list.map(function (a) { return agentRow(a, { flat: true, space: true }); }).join(""));
    }).join("");
  }

  function treeView(v) {
    if (!S.member[v.id]) S.member[v.id] = {};
    const cl = claims(v);
    const roots = D.agents.filter(function (a) { return !a.parent; });
    function sectionHTML(sec, depth) {
      const mine = roots.filter(function (a) { return cl[a.id] === sec.id; });
      const subs = v.sections.filter(function (s) { return s.parentId === sec.id; });
      const members = [];
      mine.forEach(function (r) { members.push.apply(members, team(r.id)); });
      const rules = sec.rules && sec.rules.length ? sec.rules : null;
      const said = rules ? rules.map(ruleText).join(", ") : "";
      const key = "sc:" + sec.id;
      let body = mine.map(function (r) { return teamBlock(r, { space: true }); }).join("") + subs.map(function (s) { return sectionHTML(s, depth + 1); }).join("");
      if (!mine.length && !subs.length) body = '<div class="tree-empty" data-drop-section="' + sec.id + '">' + (rules ? "No team matches " + esc(said) + " right now." : "Drag agents here.") + "</div>";
      return group({ fold: key, name: sec.name || "Untitled", color: sec.color, attrs: ' data-drop-section="' + sec.id + '"' + (rules ? ' title="' + esc(sec.name + " fills itself: " + said) + '"' : ""),
        after: rules ? '<span class="g-rule" aria-label="Fills itself: ' + esc(said) + '">' + ic("filter") + "</span>" : "", count: members.length, tail: urgentGlyph(members, !S.fold[key]), menu: "section:" + sec.id }, body, { cls: depth ? "sub" : "" });
    }
    // A quick view holds one team or one space and the Agents header already names it: its rows show
    // without a section header that would say the name a third time
    if (v.temp && v.sections.length === 1) {
      const only = roots.filter(function (a) { return cl[a.id] === v.sections[0].id; });
      return only.map(function (r) { return teamBlock(r); }).join("") || '<div class="tree-empty">Nothing here right now.</div>';
    }
    let html = v.sections.filter(function (s) { return !s.parentId; }).map(function (s) { return sectionHTML(s, 0); }).join("");
    const loose = roots.filter(function (a) { return !cl[a.id]; });
    // Views made from a filter or a quick view hide what is in no section, with one quiet line to show it
    if (loose.length && v.rest === "hide") {
      html += '<button class="rest-row" data-rest-show="' + v.id + '"><span>' + loose.length + (loose.length > 1 ? " other teams" : " other team") + '</span><span class="tail">Show</span></button>';
    } else if (loose.length) {
      const key = "sc:unsorted:" + v.id;
      const all = [];
      loose.forEach(function (r) { all.push.apply(all, team(r.id)); });
      html += group({ fold: key, name: "Unsorted", cls: "state-h", count: loose.length, tail: urgentGlyph(all, !S.fold[key]), menu: "unsorted:" + v.id }, loose.map(function (r) { return teamBlock(r, { space: true }); }).join(""));
    }
    return html;
  }

  function treeSearch(q) {
    const ql = q.toLowerCase();
    const hit = function (s) { return String(s || "").toLowerCase().indexOf(ql) >= 0; };
    const toks = S.tokens;
    const agents = D.agents.filter(function (a) {
      const sp = O.space(a.space);
      return (!toks.length || matches(a, toks)) && (!q || hit(a.name) || hit(a.note) || hit(sp && sp.name) || hit(O.label(a)));
    });
    // Filters narrow agents only; terminals show for plain text
    const terms = toks.length ? [] : D.terminals.filter(function (t) { return hit(t.name) || hit(t.cmd) || hit(t.port); });
    let html = "";
    if (toks.length) {
      // V2: what you filtered becomes a view in one click
      // Views belong to the Sections layout, so Merged filters without offering to save
      html += '<div class="res-h"><span>' + (agents.length === 1 ? "1 agent matches" : agents.length + " agents match") + "</span>" +
        (merged() ? "" : '<button class="btn sm" data-save-filter title="A view with these rules: teams join and leave it as they match">' + ic("views") + "Save as view</button>") + "</div>";
      html += agents.length ? '<div class="grp" role="group">' + agents.map(function (a) { return agentRow(a, { flat: true, space: true }); }).join("") + "</div>" :
        '<div class="tree-empty">' + (merged() ? "No agent matches right now." : "No agent matches right now. Saved as a view, it fills in when one does.") + "</div>";
      return html + unknownToken(q);
    }
    if (agents.length) html += '<div class="grp" role="group"><div class="grp-h state-h"><span>Agents</span><span class="tail"><span>' + agents.length + "</span></span></div>" +
      agents.map(function (a) { return agentRow(a, { flat: true, space: true }); }).join("") + "</div>";
    if (terms.length) html += '<div class="grp" role="group"><div class="grp-h state-h"><span>Terminals</span></div>' + terms.map(termRow).join("") + "</div>";
    html += '<button class="start-row" data-start-text="' + esc(q) + '">' + ic("plus") + "<span>Start “" + esc(q) + "” as new work</span></button>";
    if (!agents.length && !terms.length) html = '<div class="tree-empty">Nothing matches <b>' + esc(q) + "</b>.</div>" + unknownToken(q) + html;
    return html;
  }

  // A token whose value is unknown stays text; say what the key accepts
  function unknownToken(q) {
    const m = /(?:^|\s)-?(is|space|lead|on):\S*/.exec(q || "");
    if (!m) return "";
    const field = TOKEN_FIELD[m[1]];
    const ok = field === "status" ? STATUS_VALUES : field === "space" ? D.spaces.map(shortSpace) :
      field === "lead" ? leadsList().map(function (a) { return /\s/.test(a.name) ? '"' + a.name + '"' : a.name; }) : machinesList();
    return '<div class="tree-empty"><code>' + m[1] + ":</code> takes " + ok.map(function (x) { return "<code>" + esc(x) + "</code>"; }).join(" ") + ". Finish with a space.</div>";
  }

  const TREE_ITEMS = ".sec-t, .grp-h, .row, .closed-row, .rest-row, .start-row";
  function renderTree() {
    const tree = $("#tree");
    const scroll = tree.scrollTop;
    const focused = document.activeElement && tree.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    let html;
    if (S.query || S.tokens.length) html = treeSearch(S.query);
    else if (merged()) html = pinnedGroup() + treeMerged() + closedGroup();
    else html = treeSections();
    tree.innerHTML = html;
    tree.scrollTop = scroll;
    // role="tree": one Tab stop, arrow keys inside. The stop is the last focused item, else the open agent.
    const items = $$(TREE_ITEMS, tree).filter(function (el) { return el.tagName === "BUTTON"; });
    items.forEach(function (el) { el.tabIndex = -1; });
    const stop = (focused && $(focused, tree)) || (S.treeStop && $(S.treeStop, tree)) || $('.row[aria-current="true"]', tree) || items[0];
    if (stop) stop.tabIndex = 0;
    if (focused) { const el = $(focused, tree); if (el) el.focus({ preventScroll: true }); }
    const r = $("#tree .rename");
    if (r) { r.focus(); r.select(); }
  }

  // Filter tokens as chips in the search field; click one to flip is / is not
  function renderSearchBox() {
    $("#searchBox").classList.toggle("has-tok", S.tokens.length > 0);
    $("#tokList").innerHTML = S.tokens.map(function (r, i) {
      return '<span class="tok' + (r.op === "not" ? " not" : "") + '"><button class="tok-t" data-tok-flip="' + i + '" title="' + esc(ruleText(r)) + ". Click to " + (r.op === "not" ? "include" : "exclude") + '">' + esc(tokenText(r)) + "</button>" +
        '<button class="tok-x" data-tok-del="' + i + '" aria-label="Remove filter ' + esc(tokenText(r)) + '">' + ic("x") + "</button></span>";
    }).join("");
  }
  // A selector that finds the same tree item after a re-render
  function focusKey(el) {
    const item = el.closest("[data-open], [data-term], [data-space], [data-fold], [data-reopen]");
    if (!item) return null;
    const attrs = ["data-open", "data-term", "data-space", "data-fold", "data-reopen"];
    for (let i = 0; i < attrs.length; i += 1) if (item.hasAttribute(attrs[i])) return "[" + attrs[i] + '="' + CSS.escape(item.getAttribute(attrs[i])) + '"]';
    return null;
  }

  // Multi-select bar (★5)
  function renderSelBar() {
    const ids = Object.keys(S.sel).filter(function (id) { return S.sel[id] && O.agent(id); });
    const bar = $("#selBar");
    bar.hidden = ids.length < 2;
    if (bar.hidden) return;
    bar.innerHTML = '<span class="n">' + ids.length + " selected</span>" +
      (merged() ? "" : '<button class="btn sm ghost" data-sel-act="move">Move</button>') +
      '<button class="btn sm ghost" data-sel-act="pin">Pin</button>' +
      '<button class="btn sm ghost" data-sel-act="close">Close</button>' +
      '<span class="spacer"></span><button class="icon-btn sm" data-sel-act="clear" aria-label="Clear selection" title="Clear  esc">' + ic("x") + "</button>";
  }

  function renderRail() {
    const t = tab();
    const cur = t && t.kind === "team" ? (O.agent(t.root) || {}).space : null;
    // Each space tile carries its most urgent state, like a folded space in the sidebar
    $("#rail").innerHTML =
      '<button class="icon-btn" data-rail="search" aria-label="Search" title="Search  ⌘K">' + ic("search") + "</button>" +
      '<button class="icon-btn" data-rail="new" aria-label="New work" title="New work  ⌘⇧N">' + ic("plus") + "</button>" +
      "<hr>" +
      D.spaces.map(function (sp) {
        const agents = D.agents.filter(function (a) { return a.space === sp.id; });
        return '<button class="sp" data-rail-space="' + sp.id + '"' + (cur === sp.id ? ' aria-current="true"' : "") + ' title="' + esc(sp.name) + " · " + esc(O.countsLine(O.spaceCounts(sp.id))) + '" aria-label="' + esc(sp.name) + '" style="--c:var(--gh44-' + sp.color + ');--c-subtle:var(--gh44-' + sp.color + '-subtle)">' +
          esc(sp.name.replace(/^gh44-/, "").slice(0, 2)) + urgentGlyph(agents, false) + "</button>";
      }).join("");
  }

  function renderSide() {
    $("#desk").classList.toggle("collapsed", S.collapsed);
    $("#collapseBtn").setAttribute("aria-label", S.collapsed ? "Expand sidebar" : "Collapse sidebar");
    $("#collapseBtn").title = (S.collapsed ? "Expand sidebar" : "Collapse sidebar") + "  ⌘B";
    $("#side").classList.toggle("sections", !merged());
    $$("#sideSeg [data-side]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.side === S.side)); });
    renderSearchBox();
    renderTree();
    renderSelBar();
    renderRail();
  }

  // ---------- Tab row ----------
  function tabInfo(t) {
    if (t.kind === "shell") { const tm = D.terminals.find(function (x) { return x.id === t.term; }); return { g: ic("terminal"), title: tm ? tm.name : "terminal", n: "" }; }
    const tm = team(t.root);
    const w = worst(tm);
    return { g: w ? O.glyphFor(w) : "", title: tm[0] ? tm[0].name : "closed", n: tm.length > 1 ? String(tm.length) : "" };
  }

  function renderTabs() {
    const t = tab();
    const root = t && t.kind === "team" ? O.agent(t.root) : null;
    const task = taskOf(root);
    const open = task ? task.decisions.filter(function (d) { return d.state === "open"; }).length + task.blockers.length : 0;
    const files = task && D.changes[root.task] ? D.changes[root.task].reduce(function (n, g) { return n + g.files.length; }, 0) : 0;
    const layout = t && t.kind === "team" ? t.layout : null;
    const tabs = S.tabs.map(function (x, i) {
      const info = tabInfo(x);
      const sel = x.id === S.active;
      return '<div class="tab" role="tab" aria-selected="' + sel + '" data-tab="' + x.id + '" draggable="true" tabindex="' + (sel ? 0 : -1) + '" title="' + esc(info.title) + (i < 9 ? "  ⌘" + (i + 1) : "") + '">' +
        info.g + '<span class="tt">' + esc(info.title) + "</span>" + (info.n ? '<span class="n">' + info.n + "</span>" : "") +
        '<button class="x" data-close="' + x.id + '" aria-label="Close tab ' + esc(info.title) + '">' + ic("x") + "</button></div>";
    }).join("");
    const layoutBtns = LAYOUTS.map(function (l) {
      return '<button class="icon-btn" data-layout-set="' + l + '" aria-pressed="' + (layout === l) + '"' + (layout ? "" : " disabled") + ' aria-label="' + LAYOUT_NAME[l] + ' layout" title="' + LAYOUT_NAME[l] + ' layout  ⌘⇧L cycles">' + ic(l) + "</button>";
    }).join("");
    $("#tabrow").innerHTML =
      '<div class="tabs" role="tablist" aria-label="Open teams">' + tabs + "</div>" +
      '<button class="icon-btn add" id="tabNew" aria-label="New work" title="New work  ⌘⇧N">' + ic("plus") + "</button>" +
      '<span class="spacer"></span><div class="tools">' + layoutBtns + '<span class="sep"></span>' +
      // Overview: an ochre dot when something waits on you; Changes: the file count after the icon.
      // Factory stays hidden until it ships.
      '<button class="icon-btn" data-right="overview" aria-pressed="' + (S.right === "overview") + '" aria-label="Overview' + (open ? ", " + open + " open" : "") + '" title="Overview' + (open ? " · " + open + " open" : "") + '  ⌘⇧O">' + ic("overview") + (open ? '<span class="dot-badge"></span>' : "") + "</button>" +
      '<button class="icon-btn' + (files ? " with-n" : "") + '" data-right="changes" aria-pressed="' + (S.right === "changes") + '" aria-label="Changes' + (files ? ", " + files + " files" : "") + '" title="Changes  ⌘⇧D">' + ic("changes") + (files ? '<span class="n">' + files + "</span>" : "") + "</button>" +
      '<span class="sep"></span><button class="icon-btn" id="settingsBtn" aria-label="Settings" title="Settings  ⌘,">' + ic("sliders") + "</button></div>";
  }

  // ---------- Canvas ----------
  // Round 3: the lead carries a mark wherever the team shows (stage, tile, grid island)
  function leadMark(a) { return !a.parent && O.children(a.id).length ? '<span class="lead-mark">Lead</span>' : ""; }

  function island(a, focus) {
    const lead = a.parent ? O.agent(a.parent) : null;
    const n = O.children(a.id).length;
    const sp = O.space(a.space);
    const m = modeOf(a.id);
    const ask = O.pendingAsk(a.id);
    const ctx = lead ? 'child of <button data-open="' + lead.id + '">' + esc(lead.name) + "</button>" : n ? n + " children" : "agent";
    return '<section class="isl main-isl' + (focus ? " is-focus" : "") + '" data-member="' + a.id + '" style="view-transition-name:v-' + a.id + '" aria-label="' + esc(O.label(a)) + (n ? ", lead" : "") + '">' +
      '<header class="isl-head">' + O.glyphFor(a) + '<span class="title">' + esc(O.label(a)) + "</span>" + leadMark(a) +
      '<span class="ctx">' + ctx + ' · <span class="mono">' + esc(sp.branch) + '</span> · <span class="mono">' + esc(a.ctx) + " ctx</span></span>" +
      '<span class="spacer"></span>' +
      '<div class="seg" role="group" aria-label="Presentation of ' + esc(O.label(a)) + '">' +
      '<button data-mode="term" data-agent="' + a.id + '" aria-pressed="' + (m === "term") + '" title="Terminal  ⌘\\">' + ic("terminal") + '<span class="lbl">Terminal</span></button>' +
      '<button data-mode="clean" data-agent="' + a.id + '" aria-pressed="' + (m === "clean") + '" title="Clean  ⌘\\">' + ic("clean") + '<span class="lbl">Clean</span></button></div>' +
      '<button class="icon-btn" data-maximize="' + a.id + '" aria-label="Focus layout" title="Focus on this terminal  ⌘⇧L">' + ic("expand") + "</button>" +
      "</header>" +
      '<div class="isl-body"><div class="' + (m === "clean" ? "tclean" : "term") + '" data-session="' + a.id + '" tabindex="0" aria-label="' + esc(O.label(a)) + (m === "clean" ? " clean view" : " terminal") + '"></div>' +
      '<label class="b-input"><span class="caret" aria-hidden="true">❯</span><input data-input="' + a.id + '" placeholder="' +
      (ask ? "1 allow once · 2 allow for the session · 3 deny" : "Message " + esc(O.label(a))) + '" aria-label="Message ' + esc(O.label(a)) + '" autocomplete="off" spellcheck="false"></label>' +
      "</div></section>";
  }

  function tile(a) {
    const ask = O.pendingAsk(a.id);
    const st = a.state;
    const attention = st === "needs" || st === "blocked";
    return '<div class="tile' + (st === "needs" ? " needs" : "") + (st === "blocked" ? " blocked" : "") + '" role="listitem" data-tile="' + a.id + '" style="view-transition-name:v-' + a.id + '">' +
      '<div class="t-h">' + O.glyphFor(a) + '<button class="name" data-tile-open="' + a.id + '" title="Show ' + esc(O.label(a)) + ' on the stage">' + esc(O.label(a)) + '</button><span class="meta">' + esc(a.since) + "</span></div>" +
      // On a tile the lead mark sits where a child's reason tag sits, so the name keeps its room
      '<div class="t-note">' + leadMark(a) + (attention ?'<span class="reason ' + st + '">' + esc(a.reason) + "</span> " : "") + esc(a.note) + "</div>" +
      '<div class="t-lines" aria-hidden="true">' + lines(a.id, 10).map(function (l) { return '<div class="l' + (l.w ? " w" : "") + '">' + esc(l.t) + "</div>"; }).join("") + "</div>" +
      (ask ? '<div class="t-act"><button class="btn primary" data-answer="once" data-agent="' + a.id + '">Allow once</button><button class="btn ghost" data-answer="deny" data-agent="' + a.id + '">Deny</button></div>' : "") +
      "</div>";
  }

  function findFile(t) {
    const root = O.agent(t.root);
    const groups = D.changes[root && root.task] || [];
    for (let i = 0; i < groups.length; i += 1) {
      const f = groups[i].files.find(function (x) { return x.path === t.diff.path; });
      if (f) return { group: groups[i], file: f };
    }
    return null;
  }

  function diffIsland(t) {
    const hit = findFile(t);
    if (!hit) { t.diff = null; return ""; }
    const a = O.agent(hit.group.agent);
    const f = hit.file;
    const lines = diffLines(f);
    const pending = S.review[a.id] || [];
    const comp = S.composer && S.composer.path === f.path ? S.composer : null;
    // Each line: an old and a new line number in the gutter (the + to comment sits over it), then the text
    const body = lines.map(function (r, i) {
      if (r.kind === "hunk") return '<div class="hunk">' + esc(r.text) + "</div>";
      const here = pending.filter(function (c) { return c.path === f.path && c.line === i; });
      return '<div class="dl ' + r.kind + (here.length || (comp && comp.line === i) ? " has-c" : "") + '" data-dl="' + i + '" data-label="' + esc(r.label) + '">' +
        '<span class="gut" aria-hidden="true"><span>' + (r.o || "") + "</span><span>" + (r.n || "") + "</span></span>" +
        '<button class="dl-c" data-cl="' + i + '" aria-label="Comment on ' + esc(r.label) + '" title="Comment on ' + esc(r.label) + '">' + ic("plus") + "</button>" +
        '<span class="ln ' + r.kind + '">' + esc(r.text) + "</span></div>" +
        here.map(function (c) {
          return '<div class="rc"><div class="rc-h"><span>' + esc(r.label) + '</span><span class="spacer"></span><button class="icon-btn sm" data-rc-del="' + c.id + '" aria-label="Delete the comment on ' + esc(r.label) + '" title="Delete">' + ic("x") + "</button></div>" +
            '<div class="rc-t">' + esc(c.text) + "</div></div>";
        }).join("") +
        (comp && comp.line === i ? '<div class="rc rc-new"><div class="rc-h"><span>' + esc(r.label) + '</span></div><textarea data-rc-text rows="2" placeholder="Comment on ' + esc(r.label) + '" aria-label="Comment on ' + esc(r.label) + '">' + esc(S.reviewDraft) + "</textarea>" +
          '<div class="rc-act"><button class="btn sm ghost" data-rc-cancel>Cancel</button><button class="btn sm primary" data-rc-add>Add comment</button></div></div>' : "");
    }).join("");
    const files = pending.reduce(function (out, c) { if (out.indexOf(c.path) < 0) out.push(c.path); return out; }, []);
    // The review bar shows once a comment exists: Submit sends every comment to the author as one message
    const bar = pending.length ? '<div class="rv-bar"><span>' + (pending.length === 1 ? "1 comment" : pending.length + " comments") + (files.length > 1 ? " on " + files.length + " files" : "") + " for " + esc(O.label(a)) + "</span>" +
      '<span class="spacer"></span><button class="btn sm ghost" data-rv-discard>Discard comments</button><button class="btn sm primary" data-rv-submit="' + a.id + '">Submit review</button></div>' : "";
    const staged = !!S.staged[f.path];
    return '<section class="isl main-isl is-focus diff-isl" style="view-transition-name:v-diff" aria-label="Diff of ' + esc(f.path) + '">' +
      '<header class="isl-head">' + ic("changes") + '<span class="title">' + esc(f.path) + "</span>" +
      '<span class="ctx">by <button data-open="' + a.id + '">' + esc(O.label(a)) + '</button> · <span class="add-n">+' + f.add + '</span> <span class="del-n">−' + f.del + "</span></span>" +
      '<span class="spacer"></span><button class="btn" data-stage-file aria-pressed="' + staged + '">' + (staged ? "Unstage" : "Stage") + '</button><button class="btn ghost" data-discard-file>Discard file</button>' +
      '<button class="icon-btn" data-close-diff aria-label="Close diff" title="Close diff  esc">' + ic("x") + "</button></header>" +
      '<div class="diff" data-author="' + a.id + '" data-path="' + esc(f.path) + '">' + body + "</div>" + bar + "</section>";
  }

  // Diff rows with line numbers from the hunk headers: added and context lines count in the new file,
  // removed lines in the old one
  function diffLines(f) {
    const rows = (f.diff && D.diffs[f.diff]) || B.genericDiff(f.path, f.add, f.del);
    let oldN = 1;
    let newN = 1;
    return rows.map(function (r) {
      if (r[0] === "hunk") {
        const m = /-(\d+)(?:,\d+)? \+(\d+)/.exec(r[1]);
        if (m) { oldN = Number(m[1]); newN = Number(m[2]); }
        return { kind: "hunk", text: r[1] };
      }
      const row = { kind: r[0], text: r[1] };
      if (r[0] !== "add") { row.o = oldN; oldN += 1; }
      if (r[0] !== "del") { row.n = newN; newN += 1; }
      row.label = r[0] === "del" ? "removed line " + row.o : "line " + row.n;
      return row;
    });
  }

  function openComposer(line, label) {
    const t = tab();
    if (!t || !t.diff) return;
    S.composer = { path: t.diff.path, line: line, label: label };
    S.reviewDraft = "";
    renderCanvas();
    const ta = $("[data-rc-text]");
    if (ta) { ta.focus({ preventScroll: true }); ta.closest(".rc").scrollIntoView({ block: "nearest" }); }
  }
  function closeComposer() {
    S.composer = null; S.reviewDraft = "";
    renderCanvas();
  }
  function addComment() {
    const ta = $("[data-rc-text]");
    const box = ta && ta.closest(".diff");
    const text = ta ? ta.value.trim() : "";
    if (!box || !S.composer) return;
    if (!text) { ta.focus(); return; }
    const author = box.dataset.author;
    (S.review[author] = S.review[author] || []).push({ id: uid("c"), path: S.composer.path, line: S.composer.line, label: S.composer.label, text: text });
    closeComposer();
    renderRight();
  }
  // Discard file throws away the file's changes; Undo puts the file, its comments and the diff back
  function discardFile() {
    const t = tab();
    const hit = t && t.diff ? findFile(t) : null;
    if (!hit) return;
    const g = hit.group;
    const f = hit.file;
    const at = g.files.indexOf(f);
    const author = g.agent;
    const kept = (S.review[author] || []).filter(function (c) { return c.path === f.path; });
    const wasStaged = !!S.staged[f.path];
    g.files.splice(at, 1);
    if (S.review[author]) {
      S.review[author] = S.review[author].filter(function (c) { return c.path !== f.path; });
      if (!S.review[author].length) delete S.review[author];
    }
    if (S.composer && S.composer.path === f.path) S.composer = null;
    delete S.staged[f.path];
    morph(function () { t.diff = null; });
    toast("Discarded the changes in " + f.path.split("/").pop() + ".", function () {
      g.files.splice(at, 0, f);
      if (kept.length) S.review[author] = (S.review[author] || []).concat(kept);
      if (wasStaged) S.staged[f.path] = true;
      t.diff = { path: f.path };
    });
  }
  function submitReview(author) {
    const list = S.review[author] || [];
    const a = O.agent(author);
    if (!list.length || !a) return;
    const msg = "Review of your changes, " + list.length + (list.length === 1 ? " comment" : " comments") + ":\n" +
      list.map(function (c) { return "- " + c.path + ", " + c.label + ": " + c.text; }).join("\n");
    delete S.review[author];
    S.composer = null;
    O.send(author, msg);
    toast("Sent " + list.length + (list.length === 1 ? " comment" : " comments") + " to " + O.label(a) + " as one message.");
  }

  function shellIsland(id) {
    const tm = D.terminals.find(function (x) { return x.id === id; });
    if (!tm) return "";
    const out = (B.shells[id] || []).map(function (l, i) { return i === 0 ? '<span class="cmd">' + esc(l) + "</span>" : esc(l); }).join("\n");
    const sp = O.space(tm.space);
    return '<section class="isl main-isl is-focus" style="view-transition-name:v-' + id + '" aria-label="' + esc(tm.name) + '">' +
      '<header class="isl-head">' + ic("terminal") + '<span class="title">' + esc(tm.name) + '</span><span class="ctx">terminal in ' + esc(sp.name) + " · <span class=\"mono\">" + esc(tm.cmd) + "</span></span>" +
      '<span class="spacer"></span>' + (tm.port ? '<span class="chip mono">:' + tm.port + '</span><a class="btn ghost" href="http://localhost:' + tm.port + '/" target="_blank" rel="noopener">Open ' + ic("external") + "</a>" : "") + "</header>" +
      '<div class="isl-body"><div class="shell" tabindex="0">' + out + "</div>" +
      '<label class="b-input"><span class="caret" aria-hidden="true">$</span><input data-shell="' + id + '" placeholder="Type a command" aria-label="Command for ' + esc(tm.name) + '" autocomplete="off"></label></div></section>';
  }

  // New work: a dialog over the desk (round 2). Same composer as round 1's tab.
  function renderNewWork() {
    const lead = S.nwLead ? O.agent(S.nwLead) : null;
    const opt = function (v, l, cur) { return '<option value="' + v + '"' + (v === cur ? " selected" : "") + ">" + esc(l) + "</option>"; };
    const sp = D.spaces.map(function (s) { return opt(s.id, s.name, S.nw.space); }).join("");
    const branch = (O.space(S.nw.space) || {}).branch;
    $("#nwDlg").innerHTML =
      '<div class="dlg-h"><b>New work</b><span class="spacer"></span><button class="icon-btn sm" data-dlg-close aria-label="Close new work" title="Close  esc">' + ic("x") + "</button></div>" +
      '<textarea id="nwText" rows="3" placeholder="Fix the #171 review comments in the layout recipe" aria-label="Describe the work">' + esc(S.nwDraft) + "</textarea>" +
      '<div class="nw-sentence">Start in <select class="field" id="nwSpace" aria-label="Space">' + sp + "</select> on " +
      '<select class="field" id="nwCheckout" aria-label="Checkout">' + opt("new", "+ new worktree", S.nw.checkout) + opt("current", branch + " (current)", S.nw.checkout) + "</select> as " +
      '<select class="field" id="nwType" aria-label="Type">' + opt("agent", "an agent", S.nw.type) + opt("lead", "a lead", S.nw.type) + (lead ? opt("child", "a child of " + lead.name, S.nw.type) : "") + "</select> on " +
      '<select class="field" id="nwMachine" aria-label="Machine">' + opt("local", "this computer", S.nw.machine) + opt("mini", "mini", S.nw.machine) + "</select></div>" +
      '<div class="dlg-f"><div class="recent">Recent <button data-recent="/gh44-address-review #171">/gh44-address-review #171</button><button data-recent="/gh44-learn tidy">/gh44-learn tidy</button></div>' +
      '<span class="spacer"></span><button class="btn ghost" data-dlg-close>Cancel <kbd>esc</kbd></button><button class="btn primary" id="nwStart">Start <kbd>↵</kbd></button></div>';
  }

  function emptyDesk() {
    return '<div class="empty-wrap"><div class="empty" style="max-width:420px"><b>No tabs open</b>Pick an agent or a terminal in the sidebar, or start new work with <kbd>⌘⇧N</kbd>. A tab holds one team: its lead, its children, their terminals.</div></div>';
  }

  function renderCanvas() {
    const c = $("#canvas");
    const t = tab();
    const ae = document.activeElement;
    const keep = ae && ae.closest && ae.closest("#canvas") ? (ae.dataset.input || ae.dataset.shell || ae.id || null) : null;
    const keepSel = keep && typeof ae.selectionStart === "number" ? [ae.selectionStart, ae.selectionEnd] : null;
    const scrolls = {};
    $$("[data-session]", c).forEach(function (el) { scrolls[el.dataset.session] = el.scrollHeight - el.scrollTop - el.clientHeight; });
    const diffEl = $(".diff-isl .diff", c);
    const diffScroll = diffEl ? { path: diffEl.dataset.path, top: diffEl.scrollTop, left: diffEl.scrollLeft } : null;
    const inComposer = !!(ae && ae.matches && ae.matches("[data-rc-text]"));

    if (!t) { c.dataset.layout = "focus"; c.innerHTML = emptyDesk(); return; }
    if (t.kind === "shell") { c.dataset.layout = "focus"; c.innerHTML = shellIsland(t.term); const sh = $(".shell", c); if (sh) sh.scrollTop = sh.scrollHeight; restore(); return; }

    const members = team(t.root);
    if (!members.length) { c.dataset.layout = "focus"; c.innerHTML = emptyDesk(); return; }
    if (!members.some(function (m) { return m.id === t.focus; })) t.focus = t.root;
    c.dataset.layout = t.layout;
    let html = "";
    const diff = t.diff ? diffIsland(t) : "";
    if (t.layout === "grid") {
      html = diff + members.map(function (m) { return island(m, !diff && m.id === t.focus); }).join("");
    } else {
      html = diff || island(O.agent(t.focus), true);
      if (t.layout === "stage") {
        const rest = members.filter(function (m) { return diff || m.id !== t.focus; });
        // With the lead on the stage, guide lines tie its children's tiles to it (the sidebar's tree lines)
        const linked = !diff && t.focus === t.root;
        if (rest.length) html += '<div class="tiles' + (linked ? " linked" : "") + '" role="list" aria-label="' + (linked ? "Children of " + esc(O.agent(t.root).name) : "Rest of the team") + '">' + rest.map(tile).join("") + "</div>";
      }
    }
    c.innerHTML = html;
    c.classList.toggle("no-reports", !S.settings.reports);
    $$("[data-session]", c).forEach(function (el) {
      const id = el.dataset.session;
      if (modeOf(id) === "clean") O.renderClean(el, id);
      else O.renderTerminal(el, id);
      if (scrolls[id] > 40) el.scrollTop = el.scrollHeight - el.clientHeight - scrolls[id];
    });
    $$("[data-input]", c).forEach(function (el) { el.value = S.drafts[el.dataset.input] || ""; });
    const newDiff = $(".diff-isl .diff", c);
    if (newDiff && diffScroll && diffScroll.path === newDiff.dataset.path) { newDiff.scrollTop = diffScroll.top; newDiff.scrollLeft = diffScroll.left; }
    if (inComposer) { const ta = $("[data-rc-text]", c); if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); } }
    restore();

    function restore() {
      if (!keep) return;
      const el = $('[data-input="' + keep + '"], [data-shell="' + keep + '"], #' + CSS.escape(keep), c);
      if (!el) return;
      el.focus({ preventScroll: true });
      if (keepSel && el.setSelectionRange) el.setSelectionRange(keepSel[0], keepSel[1]);
    }
  }

  // ---------- Right island ----------
  function stepGlyph(st) { return glyph(st === "todo" ? "todo" : st, st === "todo" ? "To do" : O.STATE_WORD[st]); }
  function ownerChip(id) {
    if (!id) return "";
    if (id === "you") return '<span class="owner">you</span>';
    const a = O.agent(id);
    return a ? '<button class="owner" data-owner="' + id + '" title="Show ' + esc(O.label(a)) + '">' + esc(O.label(a)) + "</button>" : "";
  }

  function overviewHTML(root) {
    if (!root) return '<div class="empty"><b>Nothing selected</b>Open an agent\'s tab to see its task here.</div>';
    const task = taskOf(root);
    if (!task) {
      const first = (D.sessions[root.id] || []).find(function (e) { return e.k === "user"; });
      return '<div class="ov"><h2>' + esc(root.name) + '</h2><p class="objective">' + (first ? "“" + esc(first.text) + "”" : "No prompt yet.") + '</p><div class="updated">Objective is the first prompt: a solo agent has no plan.</div>' +
        "<h3>Now</h3>" + '<ul class="steps"><li>' + O.glyphFor(root) + '<div><div class="t">' + esc(root.note) + '</div><div class="who">' + O.STATE_WORD[root.state] + " · " + esc(root.since) + "</div></div></li></ul>" +
        '<div class="empty" style="margin-top:24px"><b>Want a plan here?</b>Start the work as a lead (New work › as a lead). Leads keep their plan in the task doc with <code>omnia-task step &lt;n&gt; done</code>, and Overview shows it without following every tool call.</div></div>';
    }
    const done = task.steps.filter(function (s) { return s.state === "done"; }).length;
    const openD = task.decisions.filter(function (d) { return d.state === "open"; });
    const decided = task.decisions.filter(function (d) { return d.state !== "open"; });
    let h = '<div class="ov"><h2>' + esc(task.title) + '</h2><p class="objective">' + esc(task.objective) + '</p><div class="updated">Plan updated ' + esc(task.updated) + " by the lead</div>" +
      '<div class="pips" aria-hidden="true">' + task.steps.map(function (s) { return "<i class=\"" + s.state + "\"></i>"; }).join("") + "</div>" +
      '<div class="updated">' + done + " of " + task.steps.length + " steps done</div>";
    h += '<h3>Plan <span class="n">' + task.steps.length + '</span></h3><ul class="steps">' + task.steps.map(function (s) {
      return '<li class="' + s.state + '">' + stepGlyph(s.state) + '<div><div class="t">' + esc(s.title) + '</div><div class="who">' + ownerChip(s.owner) + (s.at ? "<span>" + esc(s.at) + "</span>" : "") + "</div></div></li>";
    }).join("") + "</ul>";
    h += '<h3>Needs you <span class="n">' + openD.length + "</span></h3>";
    h += openD.length ? openD.map(function (d) {
      const a = O.agent(d.from);
      const ask = a && O.pendingAsk(a.id);
      return '<div class="decision"><div class="q">' + esc(d.q) + '</div><div class="act">' +
        (ask ? '<button class="btn primary" data-answer="once" data-agent="' + a.id + '">Allow once</button><button class="btn ghost" data-answer="deny" data-agent="' + a.id + '">Deny</button>' : "") +
        (a ? '<button class="btn' + (ask ? " ghost" : "") + '" data-owner="' + a.id + '">Open ' + esc(O.label(a)) + "</button>" : "") + "</div></div>";
    }).join("") : '<div class="quiet-line">Nothing waits on you in this task.</div>';
    h += '<h3>Blockers <span class="n">' + task.blockers.length + "</span></h3>";
    h += task.blockers.length ? task.blockers.map(function (b) {
      const a = O.agent(b.from);
      return '<div class="decision"><div class="q">' + esc(b.what) + '</div><div class="a">' + (a ? esc(O.label(a)) : "") + " · " + esc(b.since) + '</div><div class="act">' + (a ? '<button class="btn" data-owner="' + a.id + '">Open ' + esc(O.label(a)) + "</button>" : "") + "</div></div>";
    }).join("") : '<div class="quiet-line">None.</div>';
    h += '<h3>Next</h3><div class="next">' + esc(task.next) + "</div>";
    if (decided.length) {
      h += '<h3>Decided <span class="n">' + decided.length + "</span></h3>" + decided.map(function (d) {
        return '<div class="decision"><div class="q">' + esc(d.q) + '</div><div class="a">' + esc(d.answer || "") + " · " + esc(d.by || "") + "</div></div>";
      }).join("");
    }
    h += '<details class="activity"><summary>' + ic("right") + "Recent activity " + '<span class="n">' + task.activity.length + "</span></summary><ul>" +
      task.activity.map(function (x) { const a = O.agent(x.who); return "<li><span>" + esc(a ? O.label(a) : x.who) + " " + esc(x.what) + "</span><span>" + esc(x.ago) + "</span></li>"; }).join("") + "</ul></details>";
    return h + "</div>";
  }

  function changesHTML(root, t) {
    if (!root) return '<div class="empty"><b>Nothing selected</b>Open an agent\'s tab to see what its team changed.</div>';
    const groups = D.changes[root.task] || [];
    if (!groups.length) return '<div class="empty"><b>No changes yet</b>' + esc(root.name) + " has not edited files in its worktree. Changes show here per agent, with a status per agent: In progress, Ready for review, Committed.</div>";
    const files = groups.reduce(function (n, g) { return n + g.files.length; }, 0);
    const ready = groups.filter(function (g) { return g.status === "ready"; }).length;
    const ST = { ready: "Ready for review", working: "In progress", committed: "Committed" };
    return '<p class="ch-sum">' + files + " files from " + groups.length + " agents" + (ready ? " · " + ready + " ready for review" : "") + "</p>" +
      groups.map(function (g) {
        const a = O.agent(g.agent);
        // Review comments not sent yet: a count on the author and on each file that holds some
        const pending = S.review[a.id] || [];
        const onFile = function (p) { return pending.filter(function (c) { return c.path === p; }).length; };
        return '<div class="cg"><div class="cg-h">' + O.glyphFor(a) + '<button class="who" data-owner="' + a.id + '">' + esc(O.label(a)) + "</button>" +
          (pending.length ? '<span class="pend">' + pending.length + " pending</span>" : "") +
          '<span class="st ' + g.status + '">' + ST[g.status] + (g.commit ? ' <span class="mono">' + esc(g.commit) + "</span>" : "") + "</span></div>" +
          g.files.map(function (f) {
            const cur = t && t.diff && t.diff.path === f.path;
            const parts = f.path.split("/");
            const name = parts.pop();
            const n = onFile(f.path);
            return '<button class="file" data-file="' + esc(f.path) + '"' + (cur ? ' aria-current="true"' : "") + (n ? ' aria-description="' + n + (n === 1 ? " comment" : " comments") + ' not sent"' : "") + "><span>" + (parts.length ? '<span class="dir">' + esc(parts.join("/")) + "/</span>" : "") + esc(name) + "</span>" +
              '<span class="nums">' + (n ? '<span class="pend" title="' + n + (n === 1 ? " comment" : " comments") + ' not sent">' + ic("note") + n + "</span>" : "") +
              '<span class="add-n">+' + f.add + '</span> <span class="del-n">−' + f.del + "</span></span></button>";
          }).join("") +
          (g.status === "ready" ? '<div class="cg-act"><button class="btn primary" data-pr="' + a.id + '">Ask for a PR</button><button class="btn ghost" data-owner="' + a.id + '">Open agent</button></div>' : "") +
          "</div>";
      }).join("");
  }

  function renderRight() {
    $("#work").classList.toggle("no-right", !S.right);
    const r = $("#right");
    if (!S.right) { r.innerHTML = ""; r.setAttribute("aria-hidden", "true"); return; }
    r.removeAttribute("aria-hidden");
    const t = tab();
    const root = t && t.kind === "team" ? O.agent(t.root) : null;
    const NAME = { overview: "Overview", changes: "Changes" };
    const scroll = $(".right-body", r) ? $(".right-body", r).scrollTop : 0;
    const body = S.right === "changes" ? changesHTML(root, t) : overviewHTML(root);
    const detailsOpen = $("details.activity", r) && $("details.activity", r).open;
    r.innerHTML = '<header class="isl-head"><span class="title">' + NAME[S.right] + "</span>" + (root ? '<span class="ctx">' + esc(root.name) + "</span>" : "") +
      '<span class="spacer"></span><button class="icon-btn" data-right="' + S.right + '" aria-label="Close ' + NAME[S.right] + '" title="Close">' + ic("x") + "</button></header>" +
      '<div class="right-body">' + body + "</div>";
    if (detailsOpen && $("details.activity", r)) $("details.activity", r).open = true;
    $(".right-body", r).scrollTop = scroll;
  }

  // ---------- Status bar ----------
  function renderStatus() {
    const t = tab();
    const a = t && t.kind === "team" ? O.agent(t.focus) : null;
    const sp = a ? O.space(a.space) : t && t.kind === "shell" ? O.space((D.terminals.find(function (x) { return x.id === t.term; }) || {}).space) : null;
    const working = D.agents.filter(function (x) { return x.state === "working"; }).length;
    $("#status").innerHTML =
      '<span class="it"><span class="dot" style="background:var(--o-done)"></span>' + (sp && sp.machine !== "local" ? esc(sp.machine) : "This computer") + "</span>" +
      (sp ? '<span class="it">' + ic("branch") + '<span class="mono">' + esc(sp.name) + " · " + esc(sp.branch) + "</span></span>" : "") +
      '<span class="it">' + D.agents.length + " agents · " + working + " working</span>";
  }

  // ---------- Menus: one popover, keyboard friendly ----------
  // items: [{ label, icon or pre (html: a glyph or dot), kbd, act, checked, disabled, danger }] or "-" for a rule or { head: "Label" }
  let menuAnchor = null;
  function showMenu(items, anchor, opts) {
    const m = $("#menu");
    opts = opts || {};
    // Inside a modal dialog the menu must live in the dialog's top layer to show and take clicks
    const host = $("dialog[open]") || document.body;
    if (m.parentNode !== host) host.appendChild(m);
    m.innerHTML = items.map(function (it, i) {
      if (it === "-") return "<hr>";
      if (it.head) return '<div class="lbl">' + esc(it.head) + "</div>";
      const role = typeof it.checked === "boolean" ? "menuitemradio" : "menuitem";
      return '<button role="' + role + '"' + (role === "menuitemradio" ? ' aria-checked="' + it.checked + '"' : "") + (it.disabled ? " disabled" : "") +
        (it.danger ? ' class="danger"' : "") + ' data-mi="' + i + '">' + (it.pre ? '<span class="mi-pre">' + it.pre + "</span>" : ic(it.icon || "right")) +
        "<span>" + esc(it.label) + "</span>" + (it.kbd ? "<kbd>" + esc(it.kbd) + "</kbd>" : "") + "</button>";
    }).join("");
    m._items = items;
    m.hidden = false;
    hidePeek();
    menuAnchor = anchor;
    if (anchor && anchor.setAttribute) anchor.setAttribute("aria-expanded", "true");
    const r = opts.at || anchor.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth - 8)) + "px";
    m.style.top = Math.max(8, Math.min(r.bottom + 4, window.innerHeight - m.offsetHeight - 8)) + "px";
    const sel = $('[aria-checked="true"]', m) || $("button:not([disabled])", m);
    if (sel) sel.focus();
  }
  function closeMenu(refocus) {
    const m = $("#menu");
    if (m.hidden) return;
    m.hidden = true;
    // Back to body, so a dialog that re-renders its content never takes the menu with it
    if (m.parentNode !== document.body) document.body.appendChild(m);
    if (menuAnchor && menuAnchor.setAttribute) menuAnchor.setAttribute("aria-expanded", "false");
    if (refocus && menuAnchor && menuAnchor.focus && document.contains(menuAnchor)) menuAnchor.focus();
    menuAnchor = null;
  }

  function openMenu(anchor) {
    const items = [{ head: "Show agents" },
      { label: "By space", icon: "folder", kbd: "⌥1", checked: S.lens === "spaces", act: function () { setLens("spaces"); } },
      { label: "By status", icon: "inbox", kbd: "⌥2", checked: S.lens === "status", act: function () { setLens("status"); } }];
    if (S.views.length) {
      items.push("-", { head: "Custom views" });
      S.views.forEach(function (v, i) { items.push({ label: v.name + (v.temp ? " · quick view" : ""), icon: "views", kbd: "⌥" + (i + 3), checked: S.lens === v.id, act: function () { setLens(v.id); } }); });
    }
    const cur = view(S.lens);
    items.push("-", { label: "New view…", icon: "plus", act: function () { openViewEditor(null); } },
      { label: "New view from a filter", icon: "filter", act: function () { openFilter(); } });
    if (cur) items.push({ label: "Edit “" + cur.name + "”…", icon: "note", act: function () { openViewEditor(cur.id); } });
    showMenu(items, anchor);
  }
  // Leaving a quick view discards it: it was never saved
  function setLens(l) {
    if (l !== S.lens) dropTemp(l);
    S.lens = l; S.namingView = null;
    renderSide();
  }
  function dropTemp(keepId) {
    const i = S.views.findIndex(function (v) { return v.temp && v.id !== keepId; });
    if (i >= 0) { delete S.member[S.views[i].id]; S.views.splice(i, 1); }
  }
  function lensOrDefault(l) { return l === "spaces" || l === "status" || view(l) ? l : "spaces"; }

  // Two steps in one popover: the field, then its value. o.onName adds "Name contains…".
  function rulePicker(anchor, at, onPick, o) {
    o = o || {};
    const step = function (field) { return function () { showMenu(valueItems(field, onPick), anchor, { at: at }); }; };
    const items = [{ head: o.head || "Filter by" },
      { label: "Status", icon: "inbox", kbd: "is:", act: step("status") },
      { label: "Space", icon: "folder", kbd: "space:", act: step("space") },
      { label: "Lead", icon: "tree", kbd: "lead:", act: step("lead") },
      { label: "Machine", icon: "laptop", kbd: "on:", act: step("machine") }];
    if (o.onName) items.push({ label: "Name contains…", icon: "search", act: o.onName });
    showMenu(items, anchor, { at: at });
  }
  function valueItems(field, onPick) {
    const item = function (value, label, pre, icon) {
      const r = { field: field, op: "is", value: value };
      return { label: label, pre: pre, icon: icon, kbd: tokenText(r), act: function () { onPick(r); } };
    };
    const head = { head: FIELD[field].charAt(0).toUpperCase() + FIELD[field].slice(1) + " is" };
    if (field === "status") return [head].concat(STATUS_VALUES.map(function (s) { return item(s, s === "unseen" ? "Not seen" : O.STATE_WORD[s], s === "unseen" ? '<span class="unseen-dot"></span>' : glyph(s)); }));
    if (field === "space") return [head].concat(D.spaces.map(function (sp) { return item(sp.id, sp.name, '<span class="sp-dot" style="background:' + spaceColor(sp.color) + '"></span>'); }));
    if (field === "lead") return [head].concat(leadsList().map(function (a) { return item(a.id, a.name, O.glyphFor(a)); }));
    return [head].concat(machinesList().map(function (m) { return item(m, m === "local" ? "This computer" : m, null, m === "local" ? "laptop" : "server"); }));
  }

  // Search filters (gap 7)
  function addToken(r) {
    if (!S.tokens.some(function (t) { return sameRule(t, r); })) S.tokens.push(r);
    S.query = $("#search").value.trim();
    S.collapsed = false;
    hidePeek(); renderSide();
    $("#search").focus();
  }
  function openFilter() {
    S.collapsed = false; renderSide();
    rulePicker($("#filterBtn"), null, addToken);
  }
  function clearSearch() { clearSearchState(); renderSide(); }
  // Finished tokens (followed by a space, or any on ↵) become chips; unknown ones stay text
  function takeTokens(input, all) {
    const re = all ? /(^|\s)(-?)(is|space|lead|on):("[^"]+"|[^\s"]+)(?=\s|$)/g : /(^|\s)(-?)(is|space|lead|on):("[^"]+"|[^\s"]+)(?=\s)/g;
    let changed = false;
    const rest = input.value.replace(re, function (m, pre, neg, key, raw) {
      const r = parseToken(neg, key, raw);
      if (!r) return m;
      if (!S.tokens.some(function (t) { return sameRule(t, r); })) S.tokens.push(r);
      changed = true;
      return pre;
    });
    if (changed) input.value = rest.replace(/\s{2,}/g, " ").replace(/^\s+/, "");
    return changed;
  }

  // ---------- New views without the editor ----------
  function showNewView(v, member, o) {
    const prev = S.lens;
    if (!(view(S.lens) || {}).temp) S.prevLens = S.lens;
    dropTemp();
    S.views.push(v);
    S.member[v.id] = member || {};
    S.lens = v.id;
    S.fold["sec:agents"] = false;
    S.namingView = o.naming && S.side === "sections" ? v.id : null;
    hidePeek();
    renderSide();
    if (o.toast) toast(o.toast, function () { S.namingView = null; removeView(v.id); S.lens = lensOrDefault(prev); });
  }
  function removeView(id) {
    const i = S.views.findIndex(function (x) { return x.id === id; });
    if (i >= 0) S.views.splice(i, 1);
    delete S.member[id];
  }

  // V2: the active filter becomes a one-section view with the same rules
  function saveFilterAsView() {
    const rules = S.tokens.slice();
    if (S.query) rules.push({ field: "name", op: "is", value: S.query });
    if (!rules.length) return;
    const name = rules.map(function (r) {
      const l = r.field === "status" ? (r.value === "unseen" ? "Not seen" : O.STATE_WORD[r.value]) : valueLabel(r);
      return (r.op === "not" ? "not " : "") + l;
    }).join(" · ");
    const spaceRule = rules.find(function (r) { return r.field === "space" && r.op !== "not"; });
    const color = spaceRule ? O.space(spaceRule.value).color : SECTION_COLORS[S.views.length % SECTION_COLORS.length];
    const v = { id: uid("v"), name: name, rest: "hide", sections: [{ id: uid("s"), name: name, color: color, parentId: null, rules: rules }] };
    S.query = ""; S.tokens = []; $("#search").value = "";
    showNewView(v, {}, { naming: true, toast: "Saved as a view. Teams join and leave it as they match." });
  }

  // V3: a temporary view of one team or one space, with Keep and Discard
  function quickView(kind, id) {
    let name, color, rule;
    if (kind === "team") { const a = O.agent(id); name = a.name; color = O.space(a.space).color; rule = { field: "lead", op: "is", value: id }; }
    else { const sp = O.space(id); name = sp.name; color = sp.color; rule = { field: "space", op: "is", value: id }; }
    const v = { id: uid("v"), name: name, temp: true, rest: "hide", sections: [{ id: uid("s"), name: name, color: color, parentId: null, rules: [rule] }] };
    clearSearchState();
    showNewView(v, {}, {});
    const keep = $('[data-qv="keep"]');
    if (keep) keep.focus();
  }
  function clearSearchState() { S.query = ""; S.tokens = []; const s = $("#search"); if (s) s.value = ""; }
  function keepQuick() {
    const v = view(S.lens);
    if (!v) return;
    delete v.temp;
    renderSide();
    toast("Kept “" + v.name + "” as a view. ⌥" + (S.views.indexOf(v) + 3) + " opens it.");
  }
  function discardQuick() {
    dropTemp();
    S.lens = lensOrDefault(S.prevLens);
    renderSide();
    const b = $("#viewMenuBtn");
    if (b) b.focus();
  }

  // V4: dropping a row on the Agents header starts a view with its team in it
  function viewFromDrop(a) {
    const root = rootOf(a);
    const sec = { id: uid("s"), name: root.name, color: O.space(root.space).color, parentId: null };
    const v = { id: uid("v"), name: root.name, sections: [sec] };
    const mem = {};
    mem[root.id] = sec.id;
    showNewView(v, mem, { naming: true, toast: "New view with " + root.name + (O.children(root.id).length ? "'s team" : "") + ". Name it, then drag more teams in." });
  }
  function finishViewName(input, keep, refocus) {
    const v = view(input.dataset.viewName);
    S.namingView = null;
    const next = input.value.trim();
    if (v && keep && next && next !== v.name) {
      if (v.sections.length === 1 && v.sections[0].name === v.name) v.sections[0].name = next;
      v.name = next;
    }
    renderSide();
    const h = refocus && $('#tree [data-fold="sec:agents"]');
    if (h) h.focus();
  }

  function addRule(v, sec, r) {
    const prev = sec.rules;
    sec.rules = (sec.rules || []).concat([r]);
    delete S.fold["sc:" + sec.id];
    renderSide();
    toast((sec.name || "The section") + " now fills itself: " + ruleText(r) + ".", function () { sec.rules = prev; });
  }

  // ★2: row actions, from ⋯, right-click or ⇧F10
  function rowMenu(id, anchor, at) {
    const a = O.agent(id);
    if (!a) return;
    const n = O.children(a.id).length;
    const v = view(S.lens) || S.views[0];
    const items = [
      { label: "Open", icon: "terminal", act: function () { openAgent(a.id); } },
      { label: "Rename", icon: "pencil", kbd: "F2", act: function () { startRename(a.id); } },
    ];
    if (!a.parent && n) items.push({ label: "New child of " + a.name + "…", icon: "plus", act: function () { newWork("", a.id); } });
    // Views live in the Sections layout; Merged keeps the row menu to the agent itself
    if (!a.parent && n && !merged()) items.push({ label: "Quick view of this team", icon: "views", act: function () { quickView("team", a.id); } });
    if (!a.parent && v && !merged()) {
      const cl = claims(v);
      items.push("-", { head: "Move to section in " + v.name });
      v.sections.forEach(function (s) {
        items.push({ label: (s.parentId ? "  " : "") + s.name, icon: "move", checked: cl[a.id] === s.id, act: function () { fileInto(a, v.id, s.id); } });
      });
    }
    items.push("-",
      { label: S.pinned[a.id] ? "Unpin" : "Pin", icon: "pin", act: function () { togglePin([a.id]); } },
      { label: "Copy session id", icon: "copy", act: function () { toast("Copied the session id of " + O.label(a) + " (revive.session)."); } },
      "-",
      { label: "Stop", icon: "stop", kbd: "ctrl+c", disabled: a.state === "done" || a.state === "idle", act: function () { stopAgent(a); } },
      { label: n ? "Close the team" : "Close", icon: "x", danger: true, act: function () { closeAgents([a.id]); } });
    showMenu(items, anchor, { at: at });
  }

  function termMenu(id, anchor, at) {
    const tm = D.terminals.find(function (x) { return x.id === id; });
    if (!tm) return;
    showMenu([
      { label: "Open", icon: "terminal", act: function () { openShell(tm.id); } },
      { label: tm.port ? "Open localhost:" + tm.port : "No port", icon: "external", disabled: !tm.port, act: function () { window.open("http://localhost:" + tm.port + "/", "_blank", "noopener"); } },
      "-",
      { label: "Restart", icon: "restore", act: function () { toast("Restarted " + tm.name + " (ctrl+c, then the same command)."); } },
      { label: "Stop", icon: "stop", kbd: "ctrl+c", danger: true, act: function () { toast("Sent ctrl+c to " + tm.name + "."); } },
    ], anchor, { at: at });
  }

  // Group menus: fold everything, and ★5's "Close done (n)"
  function groupMenu(key, anchor, at) {
    const kind = key.split(":")[0];
    const val = key.slice(kind.length + 1);
    let members = [];
    if (kind === "space") members = D.agents.filter(function (a) { return a.space === val; });
    else if (kind === "status") members = D.agents.filter(function (a) { return val === "unseen" ? S.unseen[a.id] : a.state === val; });
    const v = view(S.lens);
    if (kind === "section" || kind === "unsorted") {
      const cl = v ? claims(v) : {};
      const roots = D.agents.filter(function (a) { return !a.parent && (kind === "section" ? cl[a.id] === val : !cl[a.id]); });
      roots.forEach(function (r) { members.push(r); members = members.concat(O.children(r.id)); });
    }
    const done = members.filter(function (a) { return a.state === "done"; });
    const items = [
      { label: "Close done (" + done.length + ")", icon: "x", disabled: !done.length, act: function () { closeAgents(done.map(function (a) { return a.id; })); } },
      { label: "Mark all seen", icon: "check", disabled: !members.some(function (a) { return S.unseen[a.id]; }), act: function () { members.forEach(function (a) { delete S.unseen[a.id]; }); renderSide(); } },
    ];
    if (kind === "section" && v) {
      // V1 from the sidebar: give a section a rule without opening the editor
      const sec = v.sections.find(function (s) { return s.id === val; });
      const n = sec.rules ? sec.rules.length : 0;
      items.push("-", { label: "Add a rule…", icon: "filter", act: function () {
        rulePicker(anchor, at, function (r) { addRule(v, sec, r); }, { head: "Fill " + (sec.name || "this section") + " with agents where", onName: function () { openViewEditor(v.id, { nameRuleFor: sec.id }); } });
      } });
      if (n) items.push({ label: n > 1 ? "Remove its " + n + " rules" : "Remove the rule", icon: "x", act: function () {
        const prev = sec.rules; delete sec.rules; renderSide();
        toast(sec.name + " no longer fills itself. Teams you dragged in stay.", function () { sec.rules = prev; });
      } });
      items.push({ label: "Edit view…", icon: "note", act: function () { openViewEditor(S.lens); } });
    }
    if (kind === "unsorted" && v) items.push("-", { label: "Hide teams in no section", icon: "views", act: function () { v.rest = "hide"; renderSide(); } });
    if (kind === "space") {
      items.push("-");
      if (!merged()) items.push({ label: "Quick view of this space", icon: "views", act: function () { quickView("space", val); } });
      items.push({ label: "New work in " + O.space(val).name + "…", icon: "plus", act: function () { S.nw.space = val; newWork("", null, val); } });
    }
    showMenu(items, anchor, { at: at });
  }

  let peekTimer = null;
  let peekHide = null;
  function showPeek(row) {
    const a = O.agent(row.dataset.open);
    if (!a || S.drag || onDesk(a.id)) return;
    const p = $("#peek");
    const sp = O.space(a.space);
    const ask = O.pendingAsk(a.id);
    const lead = a.parent ? O.agent(a.parent) : null;
    p.innerHTML = '<div class="isl-head">' + O.glyphFor(a) + '<span class="title">' + esc(O.label(a)) + '</span><span class="ctx">' + (lead ? "in " + esc(lead.name) + " · " : "") + esc(sp.name) + "</span>" +
      '<span class="spacer"></span><span class="since' + (isAttention(a) ? " " + a.state : "") + '">' + esc(a.since) + "</span></div>" +
      '<div class="p-note">' + (a.state === "needs" || a.state === "blocked" ? '<span class="reason ' + a.state + '">' + esc(a.reason) + "</span> " : "") + esc(a.note) + "</div>" +
      '<div class="p-body">' + lines(a.id, 6).map(function (l) { return '<div class="l">' + esc(l.t) + "</div>"; }).join("") + "</div>" +
      '<div class="p-act">' + (ask ? '<button class="btn primary" data-answer="once" data-agent="' + a.id + '">Allow once</button><button class="btn ghost" data-answer="deny" data-agent="' + a.id + '">Deny</button>' : "") +
      '<span class="spacer"></span><button class="btn" data-open="' + a.id + '">Open</button></div>';
    p.hidden = false;
    S.peekId = a.id;
    const r = row.getBoundingClientRect();
    const side = $("#side").getBoundingClientRect();
    p.style.left = (side.right + 8) + "px";
    p.style.top = Math.max(8, Math.min(r.top - 10, window.innerHeight - p.offsetHeight - 36)) + "px";
  }
  function hidePeek() { clearTimeout(peekTimer); $("#peek").hidden = true; S.peekId = null; }

  // ---------- Dialogs ----------
  function openSettings() {
    const d = $("#settings");
    const sel = function (key, opts) {
      return '<select data-set="' + key + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (S.settings[key] === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>";
    };
    const sw = function (key) { return '<button class="switch" role="switch" data-switch="' + key + '" aria-checked="' + !!S.settings[key] + '" aria-label="' + key + '"></button>'; };
    const theme = document.documentElement.classList.contains("light") ? "light" : "dark";
    const sections = {
      general: '<h2>General</h2>' +
        row("Open at start", "What the desk shows when Omnia opens", '<select><option>Tabs from last time</option><option>Needs you first</option></select>') +
        row("Closing a lead's tab", "The team keeps running; the tab only leaves the desk", '<select><option>Keep agents running</option><option>Ask to stop the team</option></select>'),
      desk: '<h2>Desk</h2>' +
        row("Layout for new tabs", "Stage puts the focused member big and the rest of the team as live tiles", sel("layout", [["stage", "Stage"], ["grid", "Grid"], ["focus", "Focus"]])),
      sidebar: '<h2>Sidebar</h2>' +
        row("Layout", "Sections: Spaces, Agents and Terminals. Merged: one tree of spaces, each with its agents and terminals", '<select class="field" data-side-set><option value="sections"' + (merged() ? "" : " selected") + '>Sections</option><option value="merged"' + (merged() ? " selected" : "") + ">Merged</option></select>") +
        row("Peek on hover", "Hover an agent to see its last lines without opening it", sw("peek")) +
        row("Not seen dots", "Mark agents that finished or replied since you last had them on the stage", '<button class="switch" role="switch" aria-checked="true" aria-label="Not seen dots"></button>'),
      newwork: '<h2>New work</h2>' +
        row("Default type", "What ↵ starts from New work", '<select><option>Agent</option><option>Lead</option></select>') +
        row("Default checkout", "Where a new agent works", '<select><option>+ new worktree</option><option>Current checkout</option></select>') +
        row("Rename with Haiku", "Names a new agent from its prompt a few seconds after start", '<button class="switch" role="switch" aria-checked="true" aria-label="Rename with Haiku"></button>'),
      terminal: '<h2>Terminal and clean</h2>' +
        row("Start mode", "For an agent you open for the first time", sel("startMode", [["last", "Last used"], ["term", "Terminal"], ["clean", "Clean"]])) +
        row("Child reports in clean mode", "Show a lead's child reports as one line", sw("reports")),
      keyboard: '<h2>Keyboard</h2>' + [["⌘K", "Search the sidebar"], ["⌘⇧N", "New work"], ["⌘\\", "Terminal / Clean for the focused member"], ["⌘1 – ⌘9", "Tab n"], ["⌥← ⌥→", "Previous / next team member"], ["⌥↑ ⌥↓", "Previous / next agent in the sidebar"], ["⌘⇧L", "Cycle Stage, Grid, Focus"], ["⌘⇧O ⌘⇧D", "Overview / Changes"], ["⌘⇧A", "Open the oldest wait, then the next"], ["⌘B", "Collapse the sidebar"], ["⌥1 – ⌥9", "Agents view: by space, by status, custom views"], ["↑ ↓ ← →", "Move and fold in the sidebar"], ["F2", "Rename the agent"], ["⇧F10", "Row actions"], ["⌥↑ ⌥↓ on a row", "Move its team to the section above or below"], ["⌘-click ⇧-click", "Select several agents"], ["esc", "Close one layer"]]
        .map(function (k) { return row(k[1], "", "<kbd>" + k[0] + "</kbd>"); }).join(""),
      appearance: '<h2>Appearance</h2>' +
        row("Theme", "GH44 dark or light", '<select data-theme-set><option value="dark"' + (theme === "dark" ? " selected" : "") + '>Dark</option><option value="light"' + (theme === "light" ? " selected" : "") + ">Light</option></select>") +
        row("Agent icons", "Plain glyphs, or the astronaut set", "<select><option>Plain glyphs</option><option>Astronauts</option></select>"),
    };
    function row(l, dsc, ctl) { return '<div class="set-row"><div><div class="l">' + l + "</div>" + (dsc ? '<div class="d">' + dsc + "</div>" : "") + "</div>" + ctl + "</div>"; }
    const NAV = [["general", "General"], ["desk", "Desk"], ["sidebar", "Sidebar"], ["newwork", "New work"], ["terminal", "Terminal and clean"], ["keyboard", "Keyboard"], ["appearance", "Appearance"]];
    const cur = S.settingsTab || "desk";
    const curName = NAV.find(function (n) { return n[0] === cur; })[1];
    // Open already: swap only the pane, so the nav button keeps keyboard focus
    const pane = d.open && $(".set section", d);
    if (pane) {
      $$(".set nav [data-set-tab]", d).forEach(function (b) { b.setAttribute("aria-current", String(b.dataset.setTab === cur)); });
      pane.innerHTML = sections[cur];
      pane.setAttribute("aria-label", curName);
      return;
    }
    d.innerHTML = '<div class="dlg-h"><b>Settings</b><span>Saved as you change them</span><span class="spacer"></span><button class="icon-btn" data-dlg-close aria-label="Close settings">' + ic("x") + "</button></div>" +
      '<div class="set"><nav aria-label="Settings sections">' + NAV.map(function (n) { return '<button data-set-tab="' + n[0] + '" aria-current="' + (cur === n[0]) + '">' + n[1] + "</button>"; }).join("") +
      '</nav><section aria-label="' + curName + '">' + sections[cur] + "</section></div>";
    if (!d.open) d.showModal();
  }

  let editing = null;
  function sectionOrder(v) {
    const out = [];
    function walk(pid, depth) { v.sections.filter(function (s) { return (s.parentId || null) === pid; }).forEach(function (s) { out.push({ s: s, depth: depth }); walk(s.id, depth + 1); }); }
    walk(null, 0);
    return out;
  }
  // o.nameRuleFor: open with a new "name contains" rule on that section, its field focused
  function openViewEditor(viewId, o) {
    const src = viewId ? view(viewId) : null;
    editing = src ? JSON.parse(JSON.stringify(src)) : { id: "v" + Date.now(), name: "", sections: [{ id: "s" + Date.now(), name: "", color: "sky", parentId: null }], isNew: true };
    const ruleSec = o && o.nameRuleFor ? editing.sections.find(function (s) { return s.id === o.nameRuleFor; }) : null;
    if (ruleSec) ruleSec.rules = (ruleSec.rules || []).concat([{ field: "name", op: "is", value: "" }]);
    renderViewEditor();
    const d = $("#viewDlg");
    if (!d.open) d.showModal();
    const first = ruleSec ? $('[data-ve-rule-text="' + ruleSec.id + ":" + (ruleSec.rules.length - 1) + '"]') : $("#veName");
    if (first) first.focus();
  }
  function ruleChip(sid, i, r) {
    const k = sid + ":" + i;
    const x = '<button class="r-x" data-ve-rule-del="' + k + '" aria-label="Remove rule ' + esc(ruleText(r)) + '">' + ic("x") + "</button>";
    if (r.field === "name") {
      return '<span class="rule"><span class="r-f">name contains</span><input type="text" class="r-in" data-ve-rule-text="' + k + '" value="' + esc(r.value) + '" placeholder="text" aria-label="Name contains" spellcheck="false">' + x + "</span>";
    }
    return '<span class="rule' + (r.op === "not" ? " not" : "") + '"><button class="r-f" data-ve-rule-op="' + k + '" title="Switch between is and is not">' + FIELD[r.field] + (r.op === "not" ? " is not" : " is") + "</button><b>" + esc(valueLabel(r)) + "</b>" + x + "</span>";
  }
  function renderViewEditor() {
    const v = editing;
    $("#viewDlg").innerHTML = '<div class="dlg-h"><b>' + (v.isNew ? "New view" : "Edit view") + '</b><span>Sections group agents your way. Leads bring their children.</span><span class="spacer"></span><button class="icon-btn" data-dlg-close aria-label="Close">' + ic("x") + "</button></div>" +
      '<div class="ve"><div><label for="veName">Name</label><input type="text" id="veName" value="' + esc(v.name) + '" placeholder="Sprint 42"></div>' +
      '<div><label>Sections</label><div class="ve-secs">' + sectionOrder(v).map(function (x) {
        const rules = x.s.rules || [];
        return '<div class="ve-sec" style="padding-left:' + (x.depth * 22) + 'px">' +
          '<button class="color" data-ve-color="' + x.s.id + '" aria-label="Color: ' + x.s.color + '" title="Change color"><span class="sp-dot" style="background:' + spaceColor(x.s.color) + '"></span></button>' +
          '<input type="text" data-ve-name="' + x.s.id + '" value="' + esc(x.s.name) + '" placeholder="Section name" aria-label="Section name">' +
          '<button class="icon-btn" data-ve-rule-add="' + x.s.id + '" aria-haspopup="menu" aria-expanded="false" aria-label="Add a rule to this section" title="Add a rule: matching teams join on their own">' + ic("filter") + "</button>" +
          '<button class="icon-btn" data-ve-indent="' + x.s.id + '" aria-label="Nest under the section above" title="Nest  ⌘]">' + ic("indent") + "</button>" +
          '<button class="icon-btn" data-ve-outdent="' + x.s.id + '" aria-label="Move out a level" title="Move out  ⌘[">' + ic("outdent") + "</button>" +
          '<button class="icon-btn" data-ve-del="' + x.s.id + '" aria-label="Delete section" title="Delete section">' + ic("trash") + "</button></div>" +
          (rules.length ? '<div class="ve-rules" style="padding-left:' + (x.depth * 22 + 28) + 'px">' + rules.map(function (r, i) { return ruleChip(x.s.id, i, r); }).join("") + "</div>" : "");
      }).join("") + '</div></div><button class="btn ve-add" data-ve-add>' + ic("plus") + " Add section</button>" +
      '<div class="ve-rest"><label for="veRest">Teams in no section</label><select id="veRest"><option value="show"' + (v.rest === "hide" ? "" : " selected") + '>Show in Unsorted</option><option value="hide"' + (v.rest === "hide" ? " selected" : "") + ">Hide</option></select></div>" +
      '<div class="ve-note">Drag teams from the sidebar onto a section, or give it rules and matching teams join and leave on their own. A team shows once: where you dragged it, else in the first section that matches. Sections nest three levels deep.</div></div>' +
      '<div class="dlg-f">' + (v.isNew ? "" : '<button class="btn ghost" data-ve-delete-view>Delete view</button>') + '<span class="spacer"></span><button class="btn ghost" data-dlg-close>Cancel</button><button class="btn primary" data-ve-save>' + (v.isNew ? "Create view" : "Save") + "</button></div>";
  }
  function depthOf(v, s) { let d = 0; let p = s.parentId; while (p) { d += 1; const ps = v.sections.find(function (x) { return x.id === p; }); p = ps ? ps.parentId : null; } return d; }

  // ---------- Actions ----------
  function openAgent(id) {
    const a = O.agent(id);
    if (!a) return;
    hidePeek();
    const root = rootOf(a);
    morph(function () {
      let t = S.tabs.find(function (x) { return x.kind === "team" && x.root === root.id; });
      if (!t) {
        t = { id: "k" + (S.seq++ + 10), kind: "team", root: root.id, focus: id, layout: S.settings.layout, diff: null };
        const i = S.tabs.findIndex(function (x) { return x.id === S.active; });
        S.tabs.splice(i + 1, 0, t);
      }
      t.focus = id; t.diff = null; S.active = t.id;
      if (!S.mode[id]) S.mode[id] = startMode();
    });
  }

  function openShell(termId) {
    morph(function () {
      let t = S.tabs.find(function (x) { return x.kind === "shell" && x.term === termId; });
      if (!t) {
        t = { id: "k" + (S.seq++ + 10), kind: "shell", term: termId };
        const i = S.tabs.findIndex(function (x) { return x.id === S.active; });
        S.tabs.splice(i + 1, 0, t);
      }
      S.active = t.id;
    });
  }

  // A space opens its open tab, or its first team
  function openSpace(sp) {
    const rt = S.tabs.find(function (x) { return x.kind === "team" && (O.agent(x.root) || {}).space === sp; });
    if (rt) morph(function () { S.active = rt.id; });
    else { const r = O.roots(sp)[0]; if (r) openAgent(r.id); else newWork("", null, sp); }
  }

  function focusMember(id) {
    const t = tab();
    if (!t || t.kind !== "team" || !team(t.root).some(function (m) { return m.id === id; })) { openAgent(id); return; }
    if (t.focus === id && !t.diff) { const inp = $('[data-input="' + id + '"]'); if (inp) inp.focus(); return; }
    morph(function () { t.focus = id; t.diff = null; if (!S.mode[id]) S.mode[id] = startMode(); });
  }

  function stepMember(dir) {
    const t = tab();
    if (!t || t.kind !== "team") return;
    const m = team(t.root);
    const i = m.findIndex(function (x) { return x.id === t.focus; });
    const n = m[(i + dir + m.length) % m.length];
    if (n) focusMember(n.id);
  }

  function stepRow(dir) {
    const rows = $$("#tree .row[data-open]");
    if (!rows.length) return;
    const t = tab();
    const cur = t && t.kind === "team" ? t.focus : null;
    const i = rows.findIndex(function (r) { return r.dataset.open === cur; });
    const next = rows[(i + dir + rows.length) % rows.length];
    openAgent(next.dataset.open);
    setTimeout(function () { const r = $('#tree .row[data-open="' + next.dataset.open + '"]'); if (r) r.scrollIntoView({ block: "nearest" }); }, 0);
  }

  function setMode(id, m) {
    S.mode[id] = m; S.lastMode = m;
    renderCanvas();
    const inp = $('[data-input="' + id + '"]');
    if (inp) inp.focus({ preventScroll: true });
  }

  function setLayout(l) {
    const t = tab();
    if (!t || t.kind !== "team") return;
    morph(function () { t.prevLayout = t.layout; t.layout = l; });
  }

  // Opens the New work dialog. A lead id preselects "a child of <lead>"; the draft survives closing.
  function newWork(text, leadId, spaceId) {
    const d = $("#nwDlg");
    const cur = tab();
    if (!d.open) {
      const leadFromTab = cur && cur.kind === "team" && O.children(cur.root).length ? cur.root : null;
      S.nwLead = leadId || leadFromTab;
      S.nw.type = leadId ? "child" : "agent";
      const r = cur && cur.kind === "team" ? O.agent(cur.root) : null;
      S.nw.space = spaceId || (leadId ? O.agent(leadId).space : r ? r.space : S.nw.space);
    }
    if (text) S.nwDraft = text;
    closeMenu(); hidePeek();
    renderNewWork();
    if (!d.open) d.showModal();
    const ta = $("#nwText");
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function startRename(id) {
    S.renaming = id;
    if (S.side === "sections") S.fold["sec:agents"] = false;
    renderTree();
  }
  function finishRename(input, keep) {
    const a = O.agent(input.dataset.rename);
    const prev = a.name;
    const next = input.value.trim();
    S.renaming = null;
    if (keep && next && next !== prev) {
      a.name = next;
      renderAll();
      toast("Renamed to " + next + " (Herdr pane title, kept on resume).", function () { a.name = prev; });
    } else renderTree();
    const row = $('#tree [data-open="' + a.id + '"]');
    if (row) row.focus();
  }

  function togglePin(ids) {
    const on = ids.some(function (id) { return !S.pinned[id]; });
    ids.forEach(function (id) { if (on) S.pinned[id] = true; else delete S.pinned[id]; });
    renderSide();
    toast((on ? "Pinned " : "Unpinned ") + (ids.length > 1 ? ids.length + " agents" : O.agent(ids[0]).name) + ".");
  }

  function stopAgent(a) {
    const prev = { state: a.state, note: a.note, reason: a.reason };
    a.state = "idle"; a.note = "Stopped by you"; delete a.reason;
    O.emit();
    toast("Sent ctrl+c to " + O.label(a) + ". It keeps its session.", function () { a.state = prev.state; a.note = prev.note; a.reason = prev.reason; });
  }

  // Close agents (a lead takes its team along). Undo puts them back.
  function closeAgents(ids) {
    const gone = [];
    ids.forEach(function (id) {
      const a = O.agent(id);
      if (!a || gone.indexOf(a) >= 0) return;
      gone.push(a);
      O.children(a.id).forEach(function (k) { if (gone.indexOf(k) < 0) gone.push(k); });
    });
    if (!gone.length) return;
    const before = { agents: D.agents.slice(), closed: D.closed.slice(), tabs: S.tabs.slice(), active: S.active };
    const goneIds = gone.map(function (a) { return a.id; });
    for (let i = D.agents.length - 1; i >= 0; i -= 1) if (goneIds.indexOf(D.agents[i].id) >= 0) D.agents.splice(i, 1);
    gone.filter(function (a) { return !a.parent || goneIds.indexOf(a.parent) < 0; }).forEach(function (a) { D.closed.unshift({ id: a.id, name: a.name, space: a.space, ago: "now" }); });
    S.tabs = S.tabs.filter(function (t) { return !(t.kind === "team" && goneIds.indexOf(t.root) >= 0); });
    if (!S.tabs.some(function (t) { return t.id === S.active; })) S.active = S.tabs[0] ? S.tabs[0].id : null;
    goneIds.forEach(function (id) { delete S.sel[id]; delete S.pinned[id]; });
    renderAll();
    toast("Closed " + (gone.length > 1 ? gone.length + " agents" : gone[0].name) + ". Reopen from Recently closed.", function () {
      D.agents.length = 0; Array.prototype.push.apply(D.agents, before.agents);
      D.closed.length = 0; Array.prototype.push.apply(D.closed, before.closed);
      S.tabs = before.tabs; S.active = before.active;
    });
  }

  // ★1: ⌘⇧A opens the oldest wait, then the next one on each press
  function jumpAttention() {
    const list = attention();
    if (!list.length) { toast("Nothing waits on you."); return; }
    const t = tab();
    const cur = t && t.kind === "team" ? t.focus : null;
    const i = list.findIndex(function (a) { return a.id === cur; });
    openAgent(list[(i + 1) % list.length].id);
  }

  // ★5: ⌘-click toggles, ⇧-click selects a range of visible agent rows
  function selectRow(id, e) {
    const rows = $$("#tree .row[data-open]").map(function (r) { return r.dataset.open; });
    if (e.shiftKey && S.selAnchor && rows.indexOf(S.selAnchor) >= 0) {
      const a = rows.indexOf(S.selAnchor);
      const b = rows.indexOf(id);
      rows.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(function (x) { S.sel[x] = true; });
    } else {
      if (S.sel[id]) delete S.sel[id]; else S.sel[id] = true;
      S.selAnchor = id;
    }
    renderTree(); renderSelBar();
  }
  function clearSel() { S.sel = {}; S.selAnchor = null; renderTree(); renderSelBar(); }
  function selAction(act, anchor) {
    const ids = Object.keys(S.sel).filter(function (id) { return S.sel[id] && O.agent(id); });
    if (act === "clear") { clearSel(); return; }
    if (act === "pin") { togglePin(ids); return; }
    if (act === "close") { clearSel(); closeAgents(ids); return; }
    if (act === "move") {
      const v = view(S.lens) || S.views[0];
      const roots = ids.map(function (id) { return rootOf(O.agent(id)); }).filter(function (a, i, arr) { return arr.indexOf(a) === i; });
      if (!v) { toast("Make a custom view first."); return; }
      showMenu([{ head: "Move " + roots.length + " teams to a section in " + v.name }].concat(v.sections.map(function (s) {
        return { label: s.name, icon: "move", act: function () {
          const mem = S.member[v.id] || (S.member[v.id] = {});
          const prev = {}; roots.forEach(function (r) { prev[r.id] = mem[r.id]; mem[r.id] = s.id; });
          S.lens = v.id; clearSel(); renderSide();
          toast("Moved " + roots.length + " teams to " + s.name + ".", function () { roots.forEach(function (r) { if (prev[r.id]) mem[r.id] = prev[r.id]; else delete mem[r.id]; }); });
        } };
      })), anchor);
    }
  }

  function haikuName(text) {
    const stop = ["the", "a", "an", "in", "on", "of", "to", "and", "for", "with", "fix", "add", "make", "please", "this", "that", "it", "is"];
    const words = text.toLowerCase().replace(/[^a-z0-9#\s-]/g, " ").split(/\s+/).filter(function (w) { return w && stop.indexOf(w) < 0 && !/^#|^\d+$/.test(w); });
    return words.slice(0, 3).join(" ") || "new work";
  }

  function startNew() {
    const text = ($("#nwText") ? $("#nwText").value : S.nwDraft).trim();
    if (!text) { toast("Describe the work first."); const ta = $("#nwText"); if (ta) ta.focus(); return; }
    $("#nwDlg").close();
    const id = "t9" + S.seq++;
    const a = { id: id, space: S.nw.space, name: "new agent", parent: null, state: "working", note: "Starting", since: "0m", task: null, ctx: "2k" };
    if (S.nw.type === "child" && S.nwLead) { const lead = O.agent(S.nwLead); a.parent = lead.id; a.space = lead.space; a.n = nextN(lead.id); a.task = lead.task; }
    if (S.nw.type === "lead") a.role = "lead";
    D.agents.push(a);
    D.sessions[id] = [{ k: "user", text: text }, { k: "status", text: "Working… (0s · esc to interrupt)" }];
    S.mode[id] = startMode();
    S.nwDraft = "";
    morph(function () {
      const root = a.parent || id;
      let t = S.tabs.find(function (x) { return x.kind === "team" && x.root === root; });
      if (!t) {
        t = { id: "k" + (S.seq++ + 10), kind: "team", root: root, focus: id, layout: S.settings.layout, diff: null };
        S.tabs.splice(S.tabs.findIndex(function (x) { return x.id === S.active; }) + 1, 0, t);
      }
      t.focus = id; t.diff = null; S.active = t.id;
    });
    const cmd = a.parent ? "omnia-child" : "omnia-work";
    toast("Started with " + cmd + " in " + O.space(a.space).name + ". Haiku names it in a few seconds.");
    setTimeout(function () { a.name = haikuName(text); O.emit(); }, 1800);
    setTimeout(function () {
      const s = D.sessions[id];
      for (let i = s.length - 1; i >= 0; i -= 1) if (s[i].k === "status") s.splice(i, 1);
      s.push({ k: "tool", name: "Read", arg: "CLAUDE.md", out: ["Read 163 lines"] });
      s.push({ k: "say", text: "I'll start by reading the code around this, then propose the smallest change." });
      s.push({ k: "status", text: "Working… (6s · esc to interrupt)" });
      a.note = "Reading the code"; a.since = "1m";
      const tt = tab();
      if (!tt || tt.focus !== id) S.unseen[id] = true;
      O.emit();
    }, 3400);
  }

  function closeTab(id) {
    const i = S.tabs.findIndex(function (t) { return t.id === id; });
    if (i < 0) return;
    const gone = S.tabs[i];
    morph(function () {
      S.tabs.splice(i, 1);
      if (S.active === id) { const n = S.tabs[i] || S.tabs[i - 1]; S.active = n ? n.id : null; }
    });
    if (gone.kind === "team") {
      toast("Closed the tab. " + (O.agent(gone.root) || {}).name + " keeps running in the sidebar.", function () {
        S.tabs.splice(i, 0, gone); S.active = gone.id;
      });
    }
  }

  function answer(id, choice) {
    const a = O.agent(id);
    if (!a) return;
    if (choice === "terminal") { setMode(id, "term"); return; }
    const key = choice === "deny" ? "3" : choice === "session" ? "2" : "1";
    O.answer(id, choice === "deny" ? "deny" : "once");
    toast("Sent " + key + " to " + O.label(a) + " (hc keys, same terminal).");
  }

  function sendInput(id, el) {
    const text = el.value.trim();
    if (!text) return;
    const ask = O.pendingAsk(id);
    if (ask && /^[123]$/.test(text)) { el.value = ""; S.drafts[id] = ""; answer(id, text === "3" ? "deny" : text === "2" ? "session" : "once"); return; }
    el.value = ""; S.drafts[id] = "";
    O.send(id, text);
  }

  // Re-parent, detach, file into a section
  function reparent(a, L) {
    const prev = { parent: a.parent, n: a.n, role: L.role };
    const tabsBefore = S.tabs.slice();
    const activeBefore = S.active;
    a.parent = L.id; a.n = nextN(L.id); L.role = "lead";
    S.tabs = S.tabs.filter(function (t) { return !(t.kind === "team" && t.root === a.id); });
    if (!S.tabs.some(function (t) { return t.id === S.active; })) {
      let lt = S.tabs.find(function (t) { return t.kind === "team" && t.root === L.id; });
      if (!lt) { lt = { id: "k" + (S.seq++ + 10), kind: "team", root: L.id, focus: a.id, layout: S.settings.layout, diff: null }; S.tabs.push(lt); }
      S.active = lt.id;
    }
    renderAll();
    toast("Moved " + a.name + " under " + L.name + " as " + a.n + " · " + a.name + ". Notes sent to both.", function () {
      a.parent = prev.parent; a.n = prev.n; L.role = prev.role; S.tabs = tabsBefore; S.active = activeBefore;
    });
  }
  function detach(a) {
    const lead = O.agent(a.parent);
    const prev = { parent: a.parent, n: a.n };
    a.parent = null; delete a.n;
    S.tabs.forEach(function (t) { if (t.kind === "team" && t.focus === a.id) t.focus = t.root; });
    renderAll();
    toast("Took " + a.name + " out of " + lead.name + "'s team.", function () { a.parent = prev.parent; a.n = prev.n; });
  }
  function fileInto(a, viewId, secId) {
    const mem = S.member[viewId] || (S.member[viewId] = {});
    const prev = mem[a.id];
    mem[a.id] = secId;
    const sec = view(viewId).sections.find(function (s) { return s.id === secId; });
    if (S.fold["sc:" + secId]) delete S.fold["sc:" + secId];
    renderAll();
    toast("Filed " + a.name + (O.children(a.id).length ? " and its team" : "") + " under " + sec.name + ".", function () { if (prev) mem[a.id] = prev; else delete mem[a.id]; });
  }

  // ⌥↑ ⌥↓ on a row: the keyboard version of dragging a team to the section above or below
  function moveBetweenSections(a, dir) {
    const v = view(S.lens);
    const root = rootOf(a);
    if (merged()) return;
    if (!v) { toast("Teams move between sections in a custom view. Pick one with ⌥3."); return; }
    const order = sectionOrder(v).map(function (x) { return x.s.id; });
    const mem = S.member[v.id] || (S.member[v.id] = {});
    const at = order.indexOf(claims(v)[root.id]);
    const next = at < 0 ? (dir > 0 ? null : order[order.length - 1]) : order[at + dir];
    if (at < 0 && dir > 0) { toast(root.name + " is already in Unsorted."); return; }
    const prev = mem[root.id];
    if (next) mem[root.id] = next; else delete mem[root.id];
    // A rule still claims it: it can't drop to Unsorted until the rule lets go
    const still = !next && claims(v)[root.id];
    if (still) {
      if (prev) mem[root.id] = prev;
      toast(root.name + " matches the rules of " + v.sections.find(function (s) { return s.id === still; }).name + ", so it stays there.");
      return;
    }
    const name = next ? v.sections.find(function (s) { return s.id === next; }).name : "Unsorted";
    if (next) delete S.fold["sc:" + next];
    renderSide();
    const row = $('#tree .row[data-open="' + a.id + '"]');
    if (row) row.focus();
    toast("Moved " + root.name + " to " + name + ".", function () { if (prev) mem[root.id] = prev; else delete mem[root.id]; });
  }

  function dropFor(dragId, el) {
    const a = O.agent(dragId);
    if (!a || !el || !el.closest) return null;
    const nv = el.closest("[data-drop-newview]");
    if (nv) {
      const root = rootOf(a);
      return { ok: true, el: nv, hint: "New view with " + root.name + (O.children(root.id).length ? "'s team" : ""), run: function () { viewFromDrop(a); } };
    }
    const leadRow = el.closest(".row[data-open]");
    if (leadRow) {
      const L = O.agent(leadRow.dataset.open);
      if (!L || L.id === a.id) return null;
      if (L.parent) return { ok: false, el: leadRow, hint: "Drop on a lead or a solo agent, not a child" };
      if (O.children(a.id).length) return { ok: false, el: leadRow, hint: a.name + " leads its own team" };
      if (L.space !== a.space) return { ok: false, el: leadRow, hint: "Different space: a child works in its lead's space" };
      if (a.parent === L.id) return { ok: false, el: leadRow, hint: "Already under " + L.name };
      return { ok: true, el: leadRow, hint: "Move under " + L.name, run: function () { reparent(a, L); } };
    }
    const spH = el.closest("[data-drop-space]");
    if (spH) {
      if (!a.parent) return { ok: false, el: spH, hint: "Already top level" };
      if (spH.dataset.dropSpace !== a.space) return { ok: false, el: spH, hint: "Agents stay in their space" };
      return { ok: true, el: spH, hint: "Take out of " + O.agent(a.parent).name + "'s team", run: function () { detach(a); } };
    }
    const secH = el.closest("[data-drop-section]");
    if (secH) {
      if (a.parent) return { ok: false, el: secH, hint: "Children stay with their lead: drag the lead" };
      const v = view(S.lens);
      if (!v) return null;
      return { ok: true, el: secH, hint: "File under " + (v.sections.find(function (s) { return s.id === secH.dataset.dropSection; }) || {}).name, run: function () { fileInto(a, v.id, secH.dataset.dropSection); } };
    }
    const tr = el.closest("#tabrow");
    if (tr) {
      const root = rootOf(a);
      const open = S.tabs.some(function (t) { return t.kind === "team" && t.root === root.id; });
      return { ok: true, el: $(".tabs", tr), hint: open ? "Show its tab" : "Open " + root.name + "'s team in a tab", run: function () { openAgent(a.id); } };
    }
    return null;
  }

  // ---------- Render all ----------
  function renderAll() {
    const t = tab();
    if (t && t.kind === "team" && !t.diff) delete S.unseen[t.focus];
    renderSide();
    renderTabs();
    renderCanvas();
    renderRight();
    renderStatus();
  }

  // ---------- Events ----------
  function bind() {
    document.addEventListener("click", function (e) {
      const t = e.target;
      const q = function (s) { return t.closest ? t.closest(s) : null; };
      let el;

      if ((el = q("#menu [data-mi]"))) {
        const it = $("#menu")._items[Number(el.dataset.mi)];
        closeMenu();
        if (it && it.act && !it.disabled) it.act();
        return;
      }
      if (!q("#menu")) {
        const wasFor = menuAnchor;
        closeMenu();
        if (wasFor && (q("[data-lens-menu]") === wasFor || q('[data-row-menu], [data-term-menu], [data-group-menu], [aria-haspopup="menu"]') === wasFor)) return;
      }

      if ((el = q("[data-dlg-close]"))) { el.closest("dialog").close(); return; }

      // Search filters (gap 7) and the views made from them (V2, V3)
      if ((el = q("[data-tok-del]"))) { S.tokens.splice(Number(el.dataset.tokDel), 1); renderSide(); $("#search").focus(); return; }
      if ((el = q("[data-tok-flip]"))) { const r = S.tokens[Number(el.dataset.tokFlip)]; r.op = r.op === "not" ? "is" : "not"; renderSide(); $("#search").focus(); return; }
      if ((el = q("#filterBtn"))) { rulePicker(el, null, addToken); return; }
      if (q("#searchBox") && !q("button, input")) { $("#search").focus(); return; }
      if ((el = q("[data-save-filter]"))) { saveFilterAsView(); return; }
      if ((el = q("[data-qv]"))) { if (el.dataset.qv === "keep") keepQuick(); else discardQuick(); return; }
      if ((el = q("[data-rest-show]"))) { const v = view(el.dataset.restShow); if (v) { v.rest = "show"; renderSide(); } return; }
      if ((el = q("[data-answer]"))) { answer(el.dataset.agent || (el.closest("[data-member]") || {}).dataset.member, el.dataset.answer); return; }
      if ((el = q("[data-close]"))) { e.stopPropagation(); closeTab(el.dataset.close); return; }
      if ((el = q("[data-row-menu]"))) { rowMenu(el.dataset.rowMenu, el); return; }
      if ((el = q("[data-term-menu]"))) { termMenu(el.dataset.termMenu, el); return; }
      if ((el = q("[data-group-menu]"))) { groupMenu(el.dataset.groupMenu, el); return; }
      if ((el = q("[data-lens-menu]"))) { openMenu(el); return; }
      if ((el = q("[data-sel-act]"))) { selAction(el.dataset.selAct, el); return; }
      if ((el = q("#sideSeg [data-side]"))) { setSide(el.dataset.side); el.focus(); return; }
      if ((el = q("[data-fold]"))) {
        S.fold[el.dataset.fold] = !S.fold[el.dataset.fold];
        hidePeek(); renderSide();
        return;
      }
      if ((el = q("[data-reopen]"))) { toast("Reopening " + el.textContent.trim().replace(/\s+\S+$/, "") + " with claude --resume in its space."); return; }
      if ((el = q("#tree .row[data-open]")) && (e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); selectRow(el.dataset.open, e); return; }
      if ((el = q("[data-open]"))) { if (Object.keys(S.sel).length) { S.sel = {}; renderSelBar(); } openAgent(el.dataset.open); return; }
      if ((el = q("[data-space]"))) { openSpace(el.dataset.space); return; }
      if ((el = q("[data-owner]"))) { focusMember(el.dataset.owner); return; }
      if ((el = q("[data-term]"))) { openShell(el.dataset.term); return; }
      if ((el = q("[data-start-text]"))) { const txt = el.dataset.startText; S.query = ""; $("#search").value = ""; newWork(txt); return; }
      if ((el = q("[data-tab]"))) { if (S.active !== el.dataset.tab) morph(function () { S.active = el.dataset.tab; }); return; }
      if ((el = q("[data-mode]"))) { setMode(el.dataset.agent, el.dataset.mode); return; }
      if ((el = q("[data-maximize]"))) { const tb = tab(); setLayout(tb.layout === "focus" ? (tb.prevLayout && tb.prevLayout !== "focus" ? tb.prevLayout : "stage") : "focus"); return; }
      if ((el = q("[data-layout-set]"))) { setLayout(el.dataset.layoutSet); return; }
      if ((el = q("[data-right]"))) { const w = el.dataset.right; S.right = S.right === w ? null : w; renderTabs(); renderRight(); return; }
      if ((el = q("[data-tile]"))) { if (!q(".t-act")) focusMember(el.dataset.tile); return; }
      if ((el = q("[data-file]"))) { const tb = tab(); if (tb && tb.kind === "team") morph(function () { tb.diff = { path: el.dataset.file }; }); return; }
      // Review comments (round 3): click a line, add several, Submit sends them as one message
      if ((el = q("[data-rc-add]"))) { addComment(); return; }
      if ((el = q("[data-rc-cancel]"))) { closeComposer(); return; }
      if ((el = q("[data-rc-del]"))) {
        const box = el.closest(".diff");
        const list = S.review[box.dataset.author] || [];
        const i = list.findIndex(function (c) { return c.id === el.dataset.rcDel; });
        if (i >= 0) list.splice(i, 1);
        if (!list.length) delete S.review[box.dataset.author];
        renderCanvas(); renderRight();
        return;
      }
      if ((el = q("[data-rv-submit]"))) { submitReview(el.dataset.rvSubmit); return; }
      if ((el = q("[data-rv-discard]"))) {
        const author = $(".diff-isl .diff").dataset.author;
        const prev = S.review[author];
        delete S.review[author]; S.composer = null;
        renderCanvas(); renderRight();
        toast("Discarded " + (prev.length === 1 ? "1 comment" : prev.length + " comments") + ".", function () { S.review[author] = prev; });
        return;
      }
      if ((el = q(".diff-isl .dl")) && !q(".rc") && !String(window.getSelection() || "")) { openComposer(Number(el.dataset.dl), el.dataset.label); return; }
      if ((el = q("[data-close-diff]"))) { const tb = tab(); morph(function () { tb.diff = null; }); return; }
      if ((el = q("[data-stage-file]"))) {
        const p = tab().diff.path;
        const was = !!S.staged[p];
        if (was) delete S.staged[p]; else S.staged[p] = true;
        renderCanvas();
        toast((was ? "Unstaged " : "Staged ") + p + ".", function () { if (was) S.staged[p] = true; else delete S.staged[p]; });
        return;
      }
      if ((el = q("[data-discard-file]"))) { discardFile(); return; }
      if ((el = q("[data-pr]"))) { O.send(el.dataset.pr, "/gh44-create-pr"); toast("Sent /gh44-create-pr to " + O.label(O.agent(el.dataset.pr)) + "."); return; }
      if ((el = q("[data-rail]"))) { S.collapsed = false; renderSide(); if (el.dataset.rail === "search") $("#search").focus(); else newWork(); return; }
      if ((el = q("[data-rail-space]"))) { openSpace(el.dataset.railSpace); return; }
      if ((el = q("[data-recent]"))) { const ta = $("#nwText"); ta.value = el.dataset.recent + " "; S.nwDraft = ta.value; ta.focus(); return; }
      if ((el = q("[data-set-tab]"))) { S.settingsTab = el.dataset.setTab; openSettings(); return; }
      if ((el = q("[data-switch]"))) { const k = el.dataset.switch; S.settings[k] = !S.settings[k]; el.setAttribute("aria-checked", S.settings[k]); renderCanvas(); return; }
      if ((el = q(".switch"))) { el.setAttribute("aria-checked", el.getAttribute("aria-checked") !== "true"); return; }

      // View editor
      if (editing) {
        if ((el = q("[data-ve-color]"))) { const s = editing.sections.find(function (x) { return x.id === el.dataset.veColor; }); s.color = SECTION_COLORS[(SECTION_COLORS.indexOf(s.color) + 1) % SECTION_COLORS.length]; syncNames(); renderViewEditor(); return; }
        if ((el = q("[data-ve-add]"))) { syncNames(); editing.sections.push({ id: "s" + Date.now(), name: "", color: SECTION_COLORS[editing.sections.length % SECTION_COLORS.length], parentId: null }); renderViewEditor(); const ins = $$("[data-ve-name]"); ins[ins.length - 1].focus(); return; }
        if ((el = q("[data-ve-del]"))) { syncNames(); const id = el.dataset.veDel; const gone = [id]; let grew = true; while (grew) { grew = false; editing.sections.forEach(function (s) { if (gone.indexOf(s.parentId) >= 0 && gone.indexOf(s.id) < 0) { gone.push(s.id); grew = true; } }); } editing.sections = editing.sections.filter(function (s) { return gone.indexOf(s.id) < 0; }); renderViewEditor(); return; }
        if ((el = q("[data-ve-indent]"))) { syncNames(); indent(el.dataset.veIndent, 1); return; }
        if ((el = q("[data-ve-outdent]"))) { syncNames(); indent(el.dataset.veOutdent, -1); return; }
        if ((el = q("[data-ve-rule-add]"))) {
          syncNames();
          const sid = el.dataset.veRuleAdd;
          const s = editing.sections.find(function (x) { return x.id === sid; });
          const after = function (focusSel) { renderViewEditor(); const f = $(focusSel); if (f) f.focus(); };
          rulePicker(el, null, function (r) {
            if (!(s.rules || []).some(function (x) { return sameRule(x, r); })) s.rules = (s.rules || []).concat([r]);
            after('[data-ve-rule-add="' + sid + '"]');
          }, { head: "Fill " + (s.name || "this section") + " with agents where", onName: function () {
            s.rules = (s.rules || []).concat([{ field: "name", op: "is", value: "" }]);
            after('[data-ve-rule-text="' + sid + ":" + (s.rules.length - 1) + '"]');
          } });
          return;
        }
        if ((el = q("[data-ve-rule-del]"))) {
          syncNames();
          const p = el.dataset.veRuleDel.split(":");
          const s = editing.sections.find(function (x) { return x.id === p[0]; });
          s.rules.splice(Number(p[1]), 1);
          if (!s.rules.length) delete s.rules;
          renderViewEditor();
          const f = $('[data-ve-rule-add="' + p[0] + '"]'); if (f) f.focus();
          return;
        }
        if ((el = q("[data-ve-rule-op]"))) {
          syncNames();
          const p = el.dataset.veRuleOp.split(":");
          const r = editing.sections.find(function (x) { return x.id === p[0]; }).rules[Number(p[1])];
          r.op = r.op === "not" ? "is" : "not";
          renderViewEditor();
          const f = $('[data-ve-rule-op="' + el.dataset.veRuleOp + '"]'); if (f) f.focus();
          return;
        }
        if ((el = q("[data-ve-save]"))) { saveView(); return; }
        if ((el = q("[data-ve-delete-view]"))) { deleteView(); return; }
      }

      if (q("#collapseBtn")) { S.collapsed = !S.collapsed; hidePeek(); renderSide(); return; }
      if (q("#newBtn") || q("#tabNew")) { newWork(); return; }
      if (q("#settingsBtn")) { openSettings(); return; }
      if (q("#nwStart")) { startNew(); return; }
    });

    // Right-click on a row opens its menu where the pointer is
    document.addEventListener("contextmenu", function (e) {
      const rw = e.target.closest && e.target.closest("#tree .rw, #tree .gh");
      if (!rw) return;
      const at = { left: e.clientX, bottom: e.clientY };
      const row = $(".row[data-open]", rw);
      const term = $("[data-term]", rw);
      const grp = $("[data-group-menu]", rw);
      if (!row && !term && !grp) return;
      e.preventDefault();
      if (row) rowMenu(row.dataset.open, row, at);
      else if (term) termMenu(term.dataset.term, term, at);
      else groupMenu(grp.dataset.groupMenu, $(".grp-h", rw), at);
    });

    function syncNames() {
      if (!editing) return;
      const n = $("#veName"); if (n) editing.name = n.value;
      const rest = $("#veRest"); if (rest) editing.rest = rest.value;
      $$("[data-ve-name]").forEach(function (i) { const s = editing.sections.find(function (x) { return x.id === i.dataset.veName; }); if (s) s.name = i.value; });
      $$("[data-ve-rule-text]").forEach(function (i) {
        const p = i.dataset.veRuleText.split(":");
        const s = editing.sections.find(function (x) { return x.id === p[0]; });
        if (s && s.rules && s.rules[Number(p[1])]) s.rules[Number(p[1])].value = i.value.trim();
      });
    }
    function indent(id, dir) {
      const order = sectionOrder(editing);
      const i = order.findIndex(function (x) { return x.s.id === id; });
      const me = order[i];
      if (dir > 0) {
        if (me.depth >= 2) { toast("Sections nest three levels deep."); return; }
        for (let j = i - 1; j >= 0; j -= 1) { if (order[j].depth === me.depth) { me.s.parentId = order[j].s.id; break; } if (order[j].depth < me.depth) break; }
      } else if (me.s.parentId) {
        const p = editing.sections.find(function (x) { return x.id === me.s.parentId; });
        me.s.parentId = p ? p.parentId : null;
      }
      renderViewEditor();
      const inp = $('[data-ve-name="' + id + '"]'); if (inp) inp.focus();
    }
    function saveView() {
      syncNames();
      const v = editing;
      if (!v.name.trim()) { toast("Give the view a name."); $("#veName").focus(); return; }
      v.sections.forEach(function (s) {
        if (!s.name.trim()) s.name = "Untitled";
        // A "name contains" rule left empty matches nothing: drop it
        if (s.rules) { s.rules = s.rules.filter(function (r) { return r.field !== "name" || r.value; }); if (!s.rules.length) delete s.rules; }
      });
      const isNew = v.isNew;
      delete v.isNew;
      delete v.temp;
      if (isNew) { S.views.push(v); S.member[v.id] = {}; }
      else { const i = S.views.findIndex(function (x) { return x.id === v.id; }); S.views[i] = v; }
      S.lens = v.id; editing = null;
      $("#viewDlg").close();
      renderSide();
      toast(isNew ? "Created “" + v.name + "”. Drag agents from Unsorted into its sections." : "Saved “" + v.name + "”.");
    }
    function deleteView() {
      const id = editing.id;
      const i = S.views.findIndex(function (x) { return x.id === id; });
      const gone = S.views[i];
      S.views.splice(i, 1); S.lens = "spaces"; editing = null;
      $("#viewDlg").close();
      renderSide();
      toast("Deleted “" + gone.name + "”. Agents keep running.", function () { S.views.splice(i, 0, gone); S.lens = gone.id; });
    }
    // close fires a task later: only take a menu down that still lives in this dialog
    $("#viewDlg").addEventListener("close", function () { editing = null; if ($("#menu").parentNode === this) closeMenu(); });
    // esc in a dialog closes an open menu first, then the dialog
    $$("dialog.b-dlg").forEach(function (d) {
      d.addEventListener("cancel", function (e) { if (!$("#menu").hidden) { e.preventDefault(); closeMenu(true); } });
    });

    document.addEventListener("change", function (e) {
      const t = e.target;
      if (t.dataset && t.dataset.set) { S.settings[t.dataset.set] = t.value; if (t.dataset.set === "startMode" && t.value !== "last") S.lastMode = t.value; return; }
      if (t.matches && t.matches("[data-side-set]")) { setSide(t.value); return; }
      if (t.matches && t.matches("[data-theme-set]")) {
        document.documentElement.classList.remove("dark", "light");
        document.documentElement.classList.add(t.value);
        localStorage.setItem("omnia-decision.theme", t.value);
        return;
      }
      if (t.id === "nwSpace") { S.nw.space = t.value; renderNewWork(); $("#nwSpace").focus(); return; }
      if (t.id === "nwCheckout") S.nw.checkout = t.value;
      if (t.id === "nwType") S.nw.type = t.value;
      if (t.id === "nwMachine") S.nw.machine = t.value;
    });

    document.addEventListener("input", function (e) {
      const t = e.target;
      if (t.id === "search") {
        if (takeTokens(t, false)) renderSearchBox();
        S.query = t.value.trim(); hidePeek(); renderTree();
        return;
      }
      if (t.dataset && t.dataset.input) S.drafts[t.dataset.input] = t.value;
      if (t.id === "nwText") S.nwDraft = t.value;
      if (t.matches && t.matches("[data-rc-text]")) S.reviewDraft = t.value;
    });

    // Enter in inputs
    document.addEventListener("keydown", function (e) {
      const t = e.target;
      if (e.key !== "Enter" || e.isComposing) return;
      if (t.dataset && t.dataset.input) { e.preventDefault(); sendInput(t.dataset.input, t); return; }
      if (t.matches && t.matches("[data-rc-text]") && !e.shiftKey) { e.preventDefault(); addComment(); return; }
      if (t.dataset && t.dataset.shell) { e.preventDefault(); t.value = ""; toast("Sent to the terminal."); return; }
      if (t.dataset && t.dataset.rename) { e.preventDefault(); finishRename(t, true); return; }
      if (t.dataset && t.dataset.viewName) { e.preventDefault(); finishViewName(t, true, true); return; }
      if (t.id === "nwText" && !e.shiftKey) { e.preventDefault(); startNew(); return; }
      if (t.id === "search") {
        e.preventDefault();
        // ↵ first finishes a typed token, then opens the first result
        if (takeTokens(t, true)) { S.query = t.value.trim(); renderSearchBox(); renderTree(); return; }
        const first = $("#tree .row[data-open], #tree .row[data-term]");
        if (first) {
          if (first.dataset.open) openAgent(first.dataset.open); else openShell(first.dataset.term);
          clearSearch(); t.blur();
        } else if (S.query && !S.tokens.length) { const q = S.query; clearSearch(); newWork(q); }
        return;
      }
      if (t.id === "veName" || (t.dataset && (t.dataset.veName || t.dataset.veRuleText))) { e.preventDefault(); saveView(); }
    });

    // Global keys
    document.addEventListener("keydown", function (e) {
      const typing = O.isTyping(e);
      const m = function (c) { return O.match(e, c); };
      if (m("mod+k")) { e.preventDefault(); S.collapsed = false; renderSide(); $("#search").focus(); $("#search").select(); return; }
      if (m("mod+shift+n")) { e.preventDefault(); newWork(); return; }
      if (m("mod+\\")) {
        e.preventDefault();
        const t = tab();
        if (t && t.kind === "team" && !t.diff) setMode(t.focus, modeOf(t.focus) === "clean" ? "term" : "clean");
        return;
      }
      if (m("mod+b")) { e.preventDefault(); S.collapsed = !S.collapsed; hidePeek(); renderSide(); return; }
      if (m("mod+shift+o")) { e.preventDefault(); S.right = S.right === "overview" ? null : "overview"; renderTabs(); renderRight(); return; }
      if (m("mod+shift+d")) { e.preventDefault(); S.right = S.right === "changes" ? null : "changes"; renderTabs(); renderRight(); return; }
      if (m("mod+shift+a")) { e.preventDefault(); jumpAttention(); return; }
      if (m("mod+shift+l")) { e.preventDefault(); const t = tab(); if (t && t.kind === "team") setLayout(LAYOUTS[(LAYOUTS.indexOf(t.layout) + 1) % LAYOUTS.length]); return; }
      if (m("mod+,")) { e.preventDefault(); openSettings(); return; }
      for (let i = 1; i <= 9; i += 1) {
        if (m("mod+" + i)) { e.preventDefault(); const t = S.tabs[i - 1]; if (t) morph(function () { S.active = t.id; }); return; }
      }
      if (!typing && m("alt+arrowleft")) { e.preventDefault(); stepMember(-1); return; }
      if (!typing && m("alt+arrowright")) { e.preventDefault(); stepMember(1); return; }
      const inTree = e.target.closest && e.target.closest("#tree");
      if (!typing && !inTree && m("alt+arrowup")) { e.preventDefault(); stepRow(-1); return; }
      if (!typing && !inTree && m("alt+arrowdown")) { e.preventDefault(); stepRow(1); return; }
      if (!typing && !merged()) {
        for (let i = 1; i <= 9; i += 1) {
          if (m("alt+" + i)) {
            e.preventDefault();
            const lenses = ["spaces", "status"].concat(S.views.map(function (v) { return v.id; }));
            if (lenses[i - 1]) setLens(lenses[i - 1]);
            return;
          }
        }
      }
      if (e.key === "Escape") {
        if ($("dialog[open]")) return;
        if (!$("#menu").hidden) { closeMenu(true); return; }
        if (!$("#peek").hidden) { hidePeek(); if (!Object.keys(S.sel).length) return; }
        if (e.target.dataset && e.target.dataset.rename) { finishRename(e.target, false); return; }
        if (e.target.dataset && e.target.dataset.viewName) { finishViewName(e.target, false, true); return; }
        if (e.target.id === "search" && (S.query || S.tokens.length)) { clearSearch(); e.target.focus(); return; }
        if (Object.keys(S.sel).length) { clearSel(); return; }
        const t = tab();
        if (e.target.matches && e.target.matches("[data-rc-text]")) { closeComposer(); return; }
        if (t && t.kind === "team" && t.diff) { morph(function () { t.diff = null; }); return; }
        if (typing) e.target.blur();
      }
      // Menu: arrows move, Home and End jump
      if (!$("#menu").hidden && ["ArrowDown", "ArrowUp", "Home", "End"].indexOf(e.key) >= 0) {
        e.preventDefault();
        const items = $$("#menu button:not([disabled])");
        const i = items.indexOf(document.activeElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next].focus();
      }
    });

    // ★4: the sidebar is a keyboard tree. ↑ ↓ move, ← → fold, ↵ opens, ⌥↑ ⌥↓ move a team between sections,
    // F2 renames, ⇧F10 or the menu key opens row actions, letters jump by name.
    let typeBuf = "";
    let typeTimer = null;
    $("#tree").addEventListener("keydown", treeKey);
    function treeKey(e) {
      const t = e.target;
      if (t.matches("input")) return;
      const items = $$(TREE_ITEMS, $("#tree")).filter(function (el) { return el.tagName === "BUTTON"; });
      const i = items.indexOf(t.closest(TREE_ITEMS));
      if (i < 0) return;
      const cur = items[i];
      const id = cur.dataset.open;
      const go = function (el) { if (el) { el.focus(); el.scrollIntoView({ block: "nearest" }); } };
      const foldKey = cur.dataset.fold || (id && O.children(id).length ? "ld:" + id : null) ||
        (cur.dataset.space && cur.hasAttribute("aria-expanded") ? "wt:" + cur.dataset.space : null);
      if (e.key === "ArrowDown" && !e.altKey) { e.preventDefault(); go(items[i + 1]); return; }
      if (e.key === "ArrowUp" && !e.altKey) { e.preventDefault(); go(items[i - 1]); return; }
      if (e.key === "Home") { e.preventDefault(); go(items[0]); return; }
      if (e.key === "End") { e.preventDefault(); go(items[items.length - 1]); return; }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (foldKey && S.fold[foldKey]) { S.fold[foldKey] = false; renderSide(); } else go(items[i + 1]);
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (foldKey && !S.fold[foldKey]) { S.fold[foldKey] = true; renderSide(); return; }
        const a = id && O.agent(id);
        if (a && a.parent) { go($('#tree .row[data-open="' + a.parent + '"]')); return; }
        // To the group header above
        for (let j = i - 1; j >= 0; j -= 1) if (items[j].matches(".grp-h, .sec-t")) { go(items[j]); return; }
        return;
      }
      if (e.key === "F2" && id) { e.preventDefault(); startRename(id); return; }
      if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
        e.preventDefault();
        if (id) rowMenu(id, cur);
        else if (cur.dataset.term) termMenu(cur.dataset.term, cur);
        else { const g = cur.parentElement && $("[data-group-menu]", cur.parentElement); if (g) groupMenu(g.dataset.groupMenu, cur); }
        return;
      }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && id) { e.preventDefault(); moveBetweenSections(O.agent(id), e.key === "ArrowUp" ? -1 : 1); return; }
      if (e.key === " " && id) { e.preventDefault(); selectRow(id, { shiftKey: false }); go($('#tree .row[data-open="' + id + '"]')); return; }
      // Type-ahead: letters and digits jump to the next row whose name starts with them
      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && /\S/.test(e.key)) {
        e.preventDefault(); e.stopPropagation();
        clearTimeout(typeTimer);
        typeBuf += e.key.toLowerCase();
        typeTimer = setTimeout(function () { typeBuf = ""; }, 700);
        const names = items.map(function (el) { const n = $(".name, .g-name, span", el); return n ? n.textContent.trim().toLowerCase() : ""; });
        const start = typeBuf.length > 1 ? i : i + 1;
        for (let k = 0; k < items.length; k += 1) {
          const j = (start + k) % items.length;
          if (names[j].indexOf(typeBuf) === 0) { go(items[j]); return; }
        }
      }
    }
    // The decision page's 1 / 2 direction keys must not fire while typing ahead in the tree
    window.addEventListener("keydown", function (e) {
      if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey && e.target.closest && e.target.closest("#tree") && !e.target.matches("input")) {
        e.stopImmediatePropagation();
        treeKey(e);
      }
    }, true);
    // The Tab stop follows focus, so Tab back into the tree lands where you left it
    $("#tree").addEventListener("focusin", function (e) {
      const it = e.target.closest && e.target.closest(TREE_ITEMS);
      if (!it || it.tagName !== "BUTTON") return;
      $$(TREE_ITEMS, this).forEach(function (el) { if (el !== it) el.tabIndex = -1; });
      it.tabIndex = 0;
      S.treeStop = focusKey(it);
    });
    // Leaving a rename field keeps the new name
    $("#tree").addEventListener("focusout", function (e) {
      if (e.target.dataset && e.target.dataset.rename && S.renaming) finishRename(e.target, true);
      if (e.target.dataset && e.target.dataset.viewName && S.namingView) finishViewName(e.target, true);
    });
    // Backspace in an empty search removes the last filter chip
    $("#search").addEventListener("keydown", function (e) {
      if (e.key !== "Backspace" || e.target.value || !S.tokens.length) return;
      e.preventDefault();
      S.tokens.pop();
      renderSide();
    });

    // Hover: highlight a plan owner's island or tile
    document.addEventListener("mouseover", function (e) {
      const o = e.target.closest && e.target.closest("[data-owner]");
      $$(".hl").forEach(function (x) { x.classList.remove("hl"); });
      if (o) $$('[data-member="' + o.dataset.owner + '"], [data-tile="' + o.dataset.owner + '"]').forEach(function (x) { x.classList.add("hl"); });
    });

    // Peek
    const tree = $("#tree");
    tree.addEventListener("mouseover", function (e) {
      const row = e.target.closest && e.target.closest(".row[data-open]");
      if (!row || !S.settings.peek || S.drag) return;
      clearTimeout(peekHide);
      if (S.peekId === row.dataset.open) return;
      clearTimeout(peekTimer);
      peekTimer = setTimeout(function () { showPeek(row); }, 450);
    });
    tree.addEventListener("mouseout", function (e) {
      const row = e.target.closest && e.target.closest(".row[data-open]");
      if (!row || (e.relatedTarget && row.contains(e.relatedTarget))) return;
      clearTimeout(peekTimer);
      peekHide = setTimeout(hidePeek, 180);
    });
    tree.addEventListener("scroll", hidePeek);
    $("#peek").addEventListener("mouseenter", function () { clearTimeout(peekHide); });
    $("#peek").addEventListener("mouseleave", function () { peekHide = setTimeout(hidePeek, 180); });

    // Drag and drop
    const hint = $("#dragHint");
    let lastEl = null;
    let dropAt = null;
    function clearDrop() { if (lastEl) lastEl.classList.remove("drop-ok"); lastEl = null; $$(".tab.drop-before").forEach(function (x) { x.classList.remove("drop-before"); }); }
    document.addEventListener("dragstart", function (e) {
      const row = e.target.closest && e.target.closest(".row[data-open]");
      const tb = e.target.closest && e.target.closest(".tab[data-tab]");
      if (row) {
        S.drag = { kind: "agent", id: row.dataset.open };
        e.dataTransfer.setData("text/plain", O.label(O.agent(row.dataset.open)));
        e.dataTransfer.effectAllowed = "move";
        row.classList.add("dragging");
        $("#side").classList.add("drag-agent");
        hidePeek();
      } else if (tb) {
        S.drag = { kind: "tab", id: tb.dataset.tab };
        e.dataTransfer.setData("text/plain", tb.textContent);
        e.dataTransfer.effectAllowed = "move";
        tb.classList.add("dragging");
      }
    });
    document.addEventListener("dragover", function (e) {
      if (!S.drag) return;
      clearDrop();
      if (S.drag.kind === "tab") {
        const tb = e.target.closest && e.target.closest(".tab[data-tab]");
        if (tb && tb.dataset.tab !== S.drag.id) { e.preventDefault(); tb.classList.add("drop-before"); dropAt = { tab: tb.dataset.tab }; }
        else dropAt = null;
        return;
      }
      const d = dropFor(S.drag.id, e.target);
      dropAt = d;
      if (d) {
        hint.textContent = d.hint;
        hint.classList.add("show");
        hint.classList.toggle("no", !d.ok);
        hint.style.left = (e.clientX + 14) + "px";
        hint.style.top = (e.clientY + 14) + "px";
        if (d.ok) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; lastEl = d.el; lastEl.classList.add("drop-ok"); }
      } else hint.classList.remove("show");
    });
    document.addEventListener("drop", function (e) {
      if (!S.drag) return;
      e.preventDefault();
      const d = dropAt;
      const drag = S.drag;
      endDrag();
      if (drag.kind === "tab" && d && d.tab) {
        const from = S.tabs.findIndex(function (t) { return t.id === drag.id; });
        const moved = S.tabs.splice(from, 1)[0];
        const to = S.tabs.findIndex(function (t) { return t.id === d.tab; });
        S.tabs.splice(to, 0, moved);
        renderTabs();
        return;
      }
      if (d && d.ok && d.run) d.run();
    });
    function endDrag() {
      S.drag = null; dropAt = null; clearDrop();
      $("#side").classList.remove("drag-agent");
      hint.classList.remove("show");
      $$(".dragging").forEach(function (x) { x.classList.remove("dragging"); });
    }
    document.addEventListener("dragend", endDrag);
  }

  // Digits in a clean-mode permission prompt answer it. Capture phase on window, so the decision
  // page's 1 / 2 direction switch (shared/session.js) never sees them.
  window.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || !/^[123]$/.test(e.key)) return;
    const ae = document.activeElement;
    const box = ae && ae.closest && ae.closest(".tc-ask");
    if (!box) return;
    const member = box.closest("[data-member]");
    if (!member) return;
    e.preventDefault(); e.stopImmediatePropagation();
    answer(member.dataset.member, e.key === "3" ? "deny" : e.key === "2" ? "session" : "once");
  }, true);

  // ---------- Boot ----------
  buildSide();
  bind();
  O.on(renderAll);
  renderAll();
  window.addEventListener("resize", function () { hidePeek(); closeMenu(); });
  window.BDesk = { S: S, renderAll: renderAll, openAgent: openAgent, focusMember: focusMember, setLayout: setLayout, newWork: newWork, jumpAttention: jumpAttention, openViewEditor: openViewEditor, openSettings: openSettings, showPeek: showPeek, rowMenu: rowMenu,
    groupMenu: groupMenu, quickView: quickView, viewFromDrop: viewFromDrop, addToken: addToken, claims: claims };
})();
