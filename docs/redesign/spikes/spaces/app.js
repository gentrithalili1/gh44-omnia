'use strict';
/* Omnia Desk spike: branches and worktrees, new work, closing a tab. Plain DOM, one re-render per state change. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = (id, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const PICKS_KEY = 'omnia-spaces-picks';
const TOAST_MS = 5200;
const HOLD_MS = 700;

function glyph(s) {
  switch (s) {
    case 'working':
      return '<svg class="g working" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--working)" stroke-opacity=".25" stroke-width="1.5"/><path class="arc" d="M7 1.75a5.25 5.25 0 0 1 5.25 5.25" fill="none" stroke="var(--working)" stroke-width="1.5" stroke-linecap="round"/></svg>';
    case 'needs':
      return '<svg class="g" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" fill="var(--needs)"/><path d="M7 3.8v3.6" stroke="var(--chrome)" stroke-width="1.6" stroke-linecap="round"/><circle cx="7" cy="9.9" r=".95" fill="var(--chrome)"/></svg>';
    case 'blocked':
      return '<svg class="g" viewBox="0 0 14 14" aria-hidden="true"><rect x="1" y="1" width="12" height="12" rx="3" fill="var(--blocked)"/><path d="M4.8 4.8l4.4 4.4M9.2 4.8l-4.4 4.4" stroke="var(--chrome)" stroke-width="1.6" stroke-linecap="round"/></svg>';
    case 'done':
      return '<svg class="g" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--done)" stroke-width="1.5"/><path d="M4.6 7.2l1.7 1.7 3.2-3.6" fill="none" stroke="var(--done)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    case 'program':
      return '<svg class="g" viewBox="0 0 14 14" aria-hidden="true"><rect x="1.25" y="2.25" width="11.5" height="9.5" rx="2" fill="none" stroke="var(--done)" stroke-width="1.4"/><path d="M4 5.6l1.8 1.4L4 8.4" fill="none" stroke="var(--done)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    case 'idle':
      return '<svg class="g" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.25" fill="none" stroke="var(--subtle)" stroke-width="1.5"/></svg>';
    default: {
      const never = s;
      throw new Error(`unknown state ${never}`);
    }
  }
}
const URGENCY = ['needs', 'blocked', 'working', 'program', 'done', 'idle'];
const worst = (list) => URGENCY.find((s) => list.includes(s)) || 'idle';

/* ───────────────────────── Topics ───────────────────────── */

const TOPICS = [
  {
    id: 'branches', n: 1, label: 'Branches and worktrees', rec: 'B',
    variants: {
      A: { name: 'Sidebar tree', line: 'Every checkout sits under its repo in Spaces with its changes, behind count and PR. Actions live on the row. Merged ones fold into one Clean up row.' },
      B: { name: 'Branches board', line: 'A repo’s Branches open on the stage: every branch and worktree in one list, grouped by what you can do with it. Create, open, pull and remove from there. The sidebar keeps only what is open.' },
      C: { name: 'Switcher ⌘⇧B', line: 'A keyboard switcher over every branch of the repo: type to filter, ↵ goes there or opens it, a new name creates it.' },
    },
  },
  {
    id: 'new', n: 2, label: 'Start new work', rec: 'A',
    variants: {
      A: { name: 'Where first', line: 'One question, three answers: a new branch, an existing branch, or this space. A plain list under it says what Start will do before you press it.' },
      B: { name: 'One sentence', line: 'Today’s picker line, but one branch picker replaces “where” and “checkout”, and the same plain list says what happens.' },
      C: { name: 'Prompt, then place', line: 'Write first. Start then asks where it runs, with the best guess on ↵.' },
    },
  },
  {
    id: 'close', n: 3, label: 'Closing a tab', rec: 'A',
    variants: {
      A: { name: 'Ask at the tab', line: 'Closing a tab ends what is in it and takes it off the sidebar. When something still runs, a small ask opens under the tab and lists what will stop.' },
      B: { name: 'Ask in a dialog', line: 'The same rule. The ask is a centered dialog over the window.' },
      C: { name: 'Hold to close', line: 'The same rule, with no ask. A tab with something running closes only while you hold its ×. Undo follows either way.' },
    },
  },
];

const app = {
  topic: 'branches',
  variant: { branches: 'B', new: 'A', close: 'A' },
  picks: loadPicks(),
};

function loadPicks() {
  try {
    const raw = JSON.parse(localStorage.getItem(PICKS_KEY) || '{}');
    return { branches: raw.branches || '', new: raw.new || '', close: raw.close || '', note: raw.note || '' };
  } catch (error) {
    console.warn('picks: could not read saved picks', error);
    return { branches: '', new: '', close: '', note: '' };
  }
}
function savePicks() {
  try {
    localStorage.setItem(PICKS_KEY, JSON.stringify(app.picks));
  } catch (error) {
    console.warn('picks: could not save', error);
  }
}

function readHash() {
  const [t, v] = location.hash.slice(1).split('/');
  if (TOPICS.some((x) => x.id === t) || t === 'picks') app.topic = t;
  if (v && TOPICS.find((x) => x.id === t)?.variants[v]) app.variant[t] = v;
}
function writeHash() {
  const v = app.variant[app.topic];
  history.replaceState(null, '', `#${app.topic}${v ? `/${v}` : ''}`);
}

function renderTopics() {
  const tabs = TOPICS.map((t) => `<button role="tab" aria-selected="${app.topic === t.id}" data-topic="${t.id}"><span class="n">${t.n}</span>${t.label}${app.picks[t.id] ? '<span class="picked" title="Picked"></span>' : ''}</button>`).join('');
  $('#topics').innerHTML = `${tabs}<button role="tab" aria-selected="${app.topic === 'picks'}" data-topic="picks">Your picks</button>`;
}

function renderPage() {
  renderTopics();
  writeHash();
  const root = $('#topic-root');
  if (app.topic === 'picks') {
    root.innerHTML = picksHtml();
    return;
  }
  const t = TOPICS.find((x) => x.id === app.topic);
  const v = app.variant[t.id];
  const vb = Object.entries(t.variants).map(([k, x]) => `<button role="tab" aria-selected="${k === v}" data-variant="${k}">${k} · ${esc(x.name)}${k === t.rec ? '<span class="rec">pick</span>' : ''}</button>`).join('');
  root.innerHTML = `
    <div class="vbar">
      <div class="variants" role="tablist" aria-label="Variant">${vb}</div>
      <p>${esc(t.variants[v].line)}</p>
    </div>
    <div class="stage">
      <div class="window" id="win" aria-label="Desk window, ${esc(t.label)}"></div>
      <aside class="notes" id="notes"></aside>
    </div>`;
  MODULES[t.id].render();
  renderNotes();
}

function renderNotes() {
  const t = TOPICS.find((x) => x.id === app.topic);
  const v = app.variant[t.id];
  const mod = MODULES[t.id];
  const isPicked = app.picks[t.id] === v;
  $('#notes').innerHTML = `
    <section class="pickbox">
      <p>${isPicked ? `<b>${v} · ${esc(t.variants[v].name)}</b> is your pick for ${esc(t.label.toLowerCase())}.` : `Like <b>${v} · ${esc(t.variants[v].name)}</b>?`}</p>
      <button class="btn ${isPicked ? '' : 'primary'} sm" data-pick="${v}" type="button">${isPicked ? `${icon('check')}Picked` : `Pick ${v}`}</button>
    </section>
    ${mod.notes(v)}
    <section>
      <h3>What Desk would run</h3>
      <ol class="log" id="log">${logItems(mod.state.log)}</ol>
    </section>`;
}
function logItems(log) {
  if (!log.length) return '<li class="empty">Use the window: every action lists its command here.</li>';
  return log.map((l, i) => `<li class="${i === 0 && l.fresh ? 'fresh' : ''}">${esc(l.text)}</li>`).join('');
}
function pushLog(mod, ...lines) {
  for (const text of lines) mod.state.log.unshift({ text, fresh: true });
  mod.state.log.length = Math.min(mod.state.log.length, 30);
  const el = $('#log');
  if (el) el.innerHTML = logItems(mod.state.log);
  for (const l of mod.state.log) l.fresh = false;
}

/* A toast inside the window, with actions. */
function showToast(mod, msg, actions = []) {
  clearTimeout(mod.state.toastTimer);
  mod.state.toast = { msg, actions };
  mod.render();
  mod.state.toastTimer = setTimeout(() => {
    mod.state.toast = null;
    mod.render();
  }, TOAST_MS);
}
function toastHtml(state) {
  if (!state.toast) return '';
  const acts = state.toast.actions.map((a) => `<button class="btn sm ${a.primary ? 'primary' : ''}" data-act="${a.act}" type="button">${esc(a.label)}</button>`).join('');
  return `<div class="wtoast" role="status"><span>${state.toast.msg}</span>${acts}<button class="icon-btn" data-act="toast-x" aria-label="Dismiss">${icon('x')}</button></div>`;
}

/* Position for a popover under an element, relative to the window, kept inside it. */
function anchorIn(el, width = 340) {
  const win = $('#win');
  const wr = win.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.left - wr.left - 12, wr.width - width - 8));
  return { x: left, y: r.bottom - wr.top + 8, arrow: Math.max(12, r.left - wr.left - left + r.width / 2 - 5) };
}

function sideTop(extra = '') {
  return `<div class="traffic" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="side-top"><b>Omnia</b><span class="spacer"></span><span class="icon-btn" aria-hidden="true">${icon('sidebar')}</span></div>
    <div class="search">${icon('search')}<span class="stxt">Search</span><span class="kbd">⌘K</span></div>
    <button class="row newwork" type="button" data-act="newwork">${icon('plus')}<span class="label">New work</span><span class="kbd">⌘N</span></button>${extra}`;
}

/* ───────────────────────── 1. Branches and worktrees ───────────────────────── */

const T1 = {
  state: {
    repos: makeRepos(),
    sel: 'omnia/omnia-v2',
    board: 'omnia',
    checked: new Set(),
    menu: null,
    ask: null,
    pal: { open: true, q: '', idx: 0, confirm: '', repo: 'omnia' },
    create: '',
    log: [],
    toast: null,
  },
  find(k) {
    const [rid, ...rest] = k.split('/');
    const b = rest.join('/');
    const r = this.state.repos.find((x) => x.id === rid);
    return { r, it: r?.items.find((i) => i.b === b) };
  },
  render() {
    const v = app.variant.branches;
    const s = this.state;
    const win = $('#win');
    if (!win) return;
    let canvas = '';
    if (v === 'B') canvas = this.board();
    else canvas = this.space(v);
    win.innerHTML = `
      <aside class="side">${sideTop()}<div class="side-scroll">${this.side(v)}</div></aside>
      <div class="main">
        <div class="tabrow">${this.tabs()}</div>
        <div class="canvas">${canvas}</div>
      </div>
      ${s.menu ? this.menuHtml() : ''}
      ${s.ask ? this.askHtml() : ''}
      ${v === 'C' && s.pal.open ? this.palette() : ''}
      ${toastHtml(s)}`;
    if (v === 'C' && s.pal.open) {
      const input = $('#pal-q');
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
      $('.pitem.on')?.scrollIntoView({ block: 'nearest' });
    }
  },
  tabs() {
    const { r, it } = this.find(this.state.sel);
    const isOpenSel = it && it.open;
    const name = app.variant.branches === 'B' ? `Branches · ${this.state.repos.find((x) => x.id === this.state.board).name}` : (isOpenSel ? it.b : r?.name);
    return `<div class="tab on">${app.variant.branches === 'B' ? icon('branch') : glyph(worst(it?.agents || []))}<span class="tname">${esc(name || '')}</span><span class="x">${icon('x', 'sm')}</span></div>
      <div class="tab">${glyph('working')}<span class="tname">State tokens</span><span class="tcount">3</span></div>
      <div class="tab">${glyph('needs')}<span class="tname">learn tidy</span></div>
      <button class="icon-btn tab-plus" data-act="newwork" aria-label="New work">${icon('plus')}</button>`;
  },
  badges(it, isFull) {
    const out = [];
    if (it.dirty) out.push(`<span class="badge dirty" title="${plural(it.dirty, 'changed file')}">${it.dirty}</span>`);
    if (isFull && it.up) out.push(`<span class="badge" title="${plural(it.up, 'commit')} ahead">↑${it.up}</span>`);
    if (it.down) out.push(`<span class="badge behind" title="${plural(it.down, 'commit')} behind main">↓${it.down}</span>`);
    if (it.pr) out.push(`<span class="pr ${it.pr.s}" title="PR #${it.pr.n} ${it.pr.s}">#${it.pr.n}</span>`);
    return `<span class="badges">${out.join('')}</span>`;
  },
  side(v) {
    const s = this.state;
    const rows = [`<div class="row sec">${icon('down', 'tw')}<span class="label">Spaces</span></div>`];
    for (const r of s.repos) {
      const agentCount = r.items.reduce((n, i) => n + i.agents.length, 0);
      const states = r.items.flatMap((i) => i.agents);
      rows.push(`<div class="row" data-act="repo" data-repo="${r.id}">
        ${icon('down', 'tw')}<span class="tile" style="background:${r.hue}"></span><span class="label">${esc(r.name)}</span>
        <span class="after">${agentCount ? `<span class="subtle num">${agentCount}</span>` : ''}${states.includes('needs') ? glyph('needs') : ''}
        <button class="icon-btn more" data-act="repo-menu" data-repo="${r.id}" aria-label="Actions for ${esc(r.name)}" aria-expanded="${s.menu?.repo === r.id}">${icon('dots')}</button></span></div>`);
      const items = r.items.filter((i) => (v === 'A' ? ['open', 'disk'].includes(groupOf(i)) : i.open));
      for (const it of items) {
        const k = `${r.id}/${it.b}`;
        const isOn = v !== 'B' && s.sel === k;
        rows.push(`<div class="row in1 ${isOn ? 'on' : ''} ${it.open ? '' : 'dim'} ${it.fresh ? 'arriving' : ''}" data-act="co" data-key="${esc(k)}" tabindex="0" role="button" title="${esc(pathOf(r, it) || it.b)}">
          ${icon('branch', it.open ? '' : 'faint')}<span class="label mono">${esc(it.b)}</span>
          <span class="after">${v === 'A' ? this.badges(it, false) : (it.agents.length ? glyph(worst(it.agents)) : '')}
          ${v === 'A' ? `<button class="icon-btn more" data-act="co-menu" data-key="${esc(k)}" aria-label="Actions for ${esc(it.b)}" aria-expanded="${s.menu?.key === k}">${icon('dots')}</button>` : ''}</span></div>`);
        it.fresh = false;
      }
      if (v === 'A') {
        const merged = r.items.filter((i) => groupOf(i) === 'merged');
        if (merged.length) rows.push(`<button class="row in1 cleanup" type="button" data-act="cleanup" data-repo="${r.id}">${icon('trash')}<span class="label">Clean up ${plural(merged.length, 'merged worktree')}</span></button>`);
      }
      if (v === 'B') {
        const isOn = s.board === r.id;
        rows.push(`<button class="row in1 ${isOn ? 'on' : ''}" type="button" data-act="board" data-repo="${r.id}">${icon('branch', 'faint')}<span class="label">Branches</span><span class="after"><span class="subtle num">${r.items.length}</span>${r.items.some((i) => groupOf(i) === 'merged') ? '<span class="pr merged" title="Merged worktrees to clean up">merged</span>' : ''}</span></button>`);
      }
    }
    rows.push(`<div class="row sec">${icon('right', 'tw')}<span class="label">Agents</span><span class="count">12</span></div>`);
    rows.push(`<div class="row sec">${icon('right', 'tw')}<span class="label">Terminals</span><span class="count">2</span></div>`);
    if (v === 'C') rows.push(`<button class="row" type="button" data-act="pal-open" style="margin-top:10px;color:var(--muted)">${icon('branch')}<span class="label">Switch branch</span><span class="kbd">⌘⇧B</span></button>`);
    return rows.join('');
  },
  space(v) {
    const { r, it } = this.find(this.state.sel);
    if (!it) return '<div class="empty-canvas"><div>Pick a checkout in the sidebar.</div></div>';
    const path = pathOf(r, it);
    const st = worst(it.agents);
    const meta = [`⎇ ${it.b}`, it.dirty ? plural(it.dirty, 'changed file') : 'clean', `↑${it.up} ↓${it.down}`, it.pr ? `PR #${it.pr.n} ${it.pr.s}` : 'no PR'].join(' · ');
    const lines = it.agents.length
      ? `<span class="p">${esc(path)} $</span> claude\n<span class="ok">✻</span> ${it.agents.length > 1 ? `Lead with ${plural(it.agents.length - 1, 'sub agent')}` : 'One agent'} in this worktree\n\n<span class="p">$</span> git status -sb\n## ${esc(it.b)}...origin/${esc(it.b)}${it.up ? ` [ahead ${it.up}]` : ''}\n${it.dirty ? ' M gh44-omnia/mods/gh44-desk/io/tabs.js\n M gh44-omnia/mods/gh44-desk/model/sidebar.js\n' : ''}`
      : `<span class="p">${esc(path)} $</span> git status -sb\n## ${esc(it.b)}...origin/${esc(it.b)}${it.down ? ` [behind ${it.down}]` : ''}\n${it.dirty ? '<span class="warn"> M gh44-omnia/mods/gh44-desk/io/paneClose.js\n M tests/desk-pane-close.test.js</span>\n' : ''}\nNo agent here yet.`;
    return `<div class="phead"><span class="tile" style="background:${r.hue}"></span><span class="name">${esc(r.name)}</span><span class="meta">${esc(meta)}</span><span class="spacer"></span>
        ${v === 'A' ? `<button class="btn ghost sm" data-act="co-new" data-key="${esc(`${r.id}/${it.b}`)}">${icon('agent')}New agent here</button>` : ''}
        ${it.agents.length ? glyph(st) : ''}</div>
      <pre class="term">${lines}</pre>
      <div class="status"><span>${icon('laptop', 'sm')}This computer</span><span>${icon('branch', 'sm')}${esc(it.b)}</span><span class="mono">${esc(path || '')}</span></div>`;
  },
  board() {
    const s = this.state;
    const r = s.repos.find((x) => x.id === s.board);
    const counts = { all: r.items.length, open: 0, disk: 0, merged: 0, branch: 0 };
    for (const it of r.items) counts[groupOf(it)] += 1;
    const order = ['open', 'disk', 'merged', 'branch'];
    const groups = order.map((g) => {
      const items = r.items.filter((i) => groupOf(i) === g);
      if (!items.length) return '';
      const bulk = g === 'merged' ? `<button class="btn sm" data-act="cleanup" data-repo="${r.id}">${icon('trash')}Remove all ${items.length}</button>` : '';
      return `<div class="bgroup">${esc(GROUPS[g].label)}<span class="c">${items.length}</span><span class="hint">${esc(GROUPS[g].hint)}</span>${bulk}</div>${items.map((it) => this.brow(r, it)).join('')}`;
    }).join('');
    const checked = [...s.checked].filter((k) => k.startsWith(`${r.id}/`));
    return `<div class="phead">${icon('branch')}<span class="name">Branches</span><span class="meta">${esc(r.name)} · ${esc(r.root)} · worktrees in ${esc(WT_ROOT)}/${esc(r.name)}</span><span class="spacer"></span><button class="btn ghost sm" data-act="fetch" data-repo="${r.id}">${icon('pull')}Fetch</button></div>
      <div class="board">
        <form class="board-top" data-form="create">
          <label class="field">${icon('plus')}<span class="sr">New branch name</span><input id="create-name" placeholder="new branch name" value="${esc(s.create)}" autocomplete="off" spellcheck="false"><span class="from">from origin/${esc(r.base)}</span></label>
          <button class="btn sm" type="submit" ${s.create.trim() ? '' : 'disabled'}>Create and open</button>
          <span class="spacer"></span>
          <span class="subtle" style="font-size:12px">${plural(r.items.length, 'branch', 'branches')} · ${counts.merged} to clean up</span>
        </form>
        <div class="colhead"><span></span><span>Branch</span><span>PR</span><span>Changes</span><span>↑↓ vs main</span><span>Agents</span><span></span></div>
        <div class="board-list">${groups}</div>
        ${checked.length ? `<div class="selbar"><b>${checked.length} selected</b><span class="spacer"></span><button class="btn ghost sm" data-act="sel-clear">Clear</button><button class="btn danger sm" data-act="sel-remove">${icon('trash')}Remove ${plural(checked.length, 'worktree')}</button></div>` : ''}
      </div>`;
  },
  brow(r, it) {
    const k = `${r.id}/${it.b}`;
    const g = groupOf(it);
    const isChecked = this.state.checked.has(k);
    const canRemove = !it.isMain && !it.noTree;
    const openLabel = it.open ? 'Go to space' : (it.noTree ? 'Check out as worktree' : 'Open as space');
    return `<div class="brow ${isChecked ? 'sel' : ''} ${it.fresh ? 'arriving' : ''}" data-key="${esc(k)}">
      ${canRemove ? `<input type="checkbox" data-act="check" data-key="${esc(k)}" aria-label="Select ${esc(it.b)}" ${isChecked ? 'checked' : ''}>` : '<span></span>'}
      <span class="bname">${icon('branch', g === 'open' ? '' : 'faint')}<span title="${esc(pathOf(r, it) || 'no worktree')}">${esc(it.b)}</span>${it.isMain ? '<span class="tag">main checkout</span>' : ''}</span>
      <span class="cell">${it.pr ? `<span class="pr ${it.pr.s}">#${it.pr.n} ${it.pr.s}</span>` : '—'}</span>
      <span class="cell" style="color:${it.dirty ? 'var(--needs)' : ''}">${it.noTree ? '—' : (it.dirty ? plural(it.dirty, 'file') : 'clean')}</span>
      <span class="cell">↑${it.up} <span style="color:${it.down ? 'var(--working)' : ''}">↓${it.down}</span></span>
      <span class="cell agents">${it.agents.length ? it.agents.slice(0, 5).map(glyph).join('') : '—'}</span>
      <span class="acts">
        <button class="icon-btn" data-act="co-open" data-key="${esc(k)}" title="${openLabel}" aria-label="${openLabel} ${esc(it.b)}">${icon('open')}</button>
        <button class="icon-btn" data-act="co-new" data-key="${esc(k)}" title="New agent here" aria-label="New agent in ${esc(it.b)}">${icon('agent')}</button>
        ${it.down && !it.noTree ? `<button class="icon-btn" data-act="co-pull" data-key="${esc(k)}" title="Pull ${it.down}" aria-label="Pull ${esc(it.b)}">${icon('pull')}</button>` : ''}
        ${canRemove ? `<button class="icon-btn" data-act="co-remove" data-key="${esc(k)}" title="Remove worktree" aria-label="Remove ${esc(it.b)}">${icon('trash')}</button>` : ''}
      </span></div>`;
  },
  palItems() {
    const s = this.state;
    const r = s.repos.find((x) => x.id === s.pal.repo);
    const q = s.pal.q.trim().toLowerCase();
    const order = ['open', 'disk', 'merged', 'branch'];
    const items = r.items.filter((i) => !q || i.b.toLowerCase().includes(q))
      .sort((a, b) => order.indexOf(groupOf(a)) - order.indexOf(groupOf(b)));
    const list = items.map((it) => ({ kind: 'co', k: `${r.id}/${it.b}`, r, it }));
    const isNew = q && !r.items.some((i) => i.b.toLowerCase() === q);
    const create = { kind: 'create', name: s.pal.q.trim().replace(/\s+/g, '-'), r };
    // A new name goes first only when nothing matches; otherwise the matches lead and create waits at the end.
    if (isNew && !list.length) list.unshift(create);
    else if (isNew) list.push(create);
    return list;
  },
  palette() {
    const s = this.state;
    const r = s.repos.find((x) => x.id === s.pal.repo);
    const list = this.palItems();
    s.pal.idx = Math.min(s.pal.idx, Math.max(0, list.length - 1));
    let lastGroup = '';
    const rows = list.map((x, i) => {
      const isOn = i === s.pal.idx;
      if (x.kind === 'create') {
        return `<button class="pitem ${isOn ? 'on' : ''}" data-act="pal-pick" data-i="${i}">${icon('plus')}<span>Create <span class="pn">${esc(x.name)}</span> from origin/${esc(r.base)}</span><span class="what">New worktree and space${isOn ? ' ↵' : ''}</span></button>`;
      }
      const g = groupOf(x.it);
      const head = g !== lastGroup ? `<div class="ph">${esc(GROUPS[g].label)}</div>` : '';
      lastGroup = g;
      if (s.pal.confirm === x.k) {
        return `${head}<div class="pitem on" style="color:var(--blocked)">${icon('trash')}<span>Remove <span class="pn">${esc(x.it.b)}</span>?${x.it.dirty ? ` ${plural(x.it.dirty, 'changed file')} will be lost.` : ''}</span><span class="what">↵ remove · esc keep</span></div>`;
      }
      const what = x.it.open ? 'Go to space' : (x.it.noTree ? 'Check out' : 'Open as space');
      return `${head}<button class="pitem ${isOn ? 'on' : ''}" data-act="pal-pick" data-i="${i}">${icon('branch', x.it.open ? '' : 'faint')}<span class="pn">${esc(x.it.b)}</span>${this.badges(x.it, true)}<span class="what">${what}${isOn ? ' ↵' : ''}</span></button>`;
    }).join('');
    return `<div class="palette" role="dialog" aria-label="Switch branch">
      <div class="pin">${icon('branch')}<input id="pal-q" value="${esc(s.pal.q)}" placeholder="Switch to a branch, or type a new name" autocomplete="off" spellcheck="false" aria-label="Branch">
        <button class="btn ghost sm" data-act="pal-repo" title="Next repo  tab"><span class="tile" style="background:${r.hue}"></span>${esc(r.name)}${icon('down', 'sm')}</button></div>
      <div class="plist">${rows || '<div class="ph">No branch matches.</div>'}</div>
      <div class="pfoot"><span><span class="kbd">↵</span> go or open</span><span><span class="kbd">⌘↵</span> new agent there</span><span><span class="kbd">⌘⌫</span> remove</span><span><span class="kbd">tab</span> next repo</span></div>
    </div>`;
  },
  menuHtml() {
    const s = this.state;
    const m = s.menu;
    let body = '';
    if (m.key) {
      const { it } = this.find(m.key);
      const k = esc(m.key);
      body = `<div class="mhead mono">${esc(it.b)}</div>
        <button data-act="co-open" data-key="${k}">${icon('open')}${it.open ? 'Go to space' : 'Open as its own space'}</button>
        <button data-act="co-new" data-key="${k}">${icon('agent')}New agent here…</button>
        <button data-act="co-pull" data-key="${k}" ${it.down ? '' : 'disabled'}>${icon('pull')}Pull${it.down ? ` ${it.down} commits` : ': up to date'}</button>
        ${it.pr ? `<button data-act="noop">${icon('pr')}Open PR #${it.pr.n}<span class="hint">${it.pr.s}</span></button>` : ''}
        <button data-act="co-copy" data-key="${k}">${icon('copy')}Copy path</button>
        <hr><button class="danger" data-act="co-remove" data-key="${k}" ${it.isMain ? 'disabled' : ''}>${icon('trash')}${it.isMain ? 'Main checkout stays' : 'Remove worktree…'}</button>`;
    } else {
      const r = s.repos.find((x) => x.id === m.repo);
      const merged = r.items.filter((i) => groupOf(i) === 'merged').length;
      body = `<div class="mhead">${esc(r.name)}</div>
        <button data-act="newbranch" data-repo="${r.id}">${icon('plus')}New branch…</button>
        ${app.variant.branches === 'B' ? `<button data-act="board" data-repo="${r.id}">${icon('branch')}Branches<span class="hint">${r.items.length}</span></button>` : ''}
        ${app.variant.branches === 'C' ? `<button data-act="pal-open" data-repo="${r.id}">${icon('branch')}Switch branch…<span class="hint">⌘⇧B</span></button>` : ''}
        <button data-act="fetch" data-repo="${r.id}">${icon('pull')}Fetch</button>
        <hr><button data-act="cleanup" data-repo="${r.id}" ${merged ? '' : 'disabled'}>${icon('trash')}Clean up merged<span class="hint">${merged}</span></button>`;
    }
    return `<div class="menu" role="menu" style="left:${m.x}px;top:${m.y}px">${body}</div>`;
  },
  removeRisk(r, it) {
    const lines = [];
    if (it.open) lines.push(`Closes its space${it.agents.length ? ` and ends ${plural(it.agents.length, 'agent')}` : ''}.`);
    if (it.dirty) lines.push(`<b>${plural(it.dirty, 'changed file')}</b> in it will be lost.`);
    const isMerged = it.pr && it.pr.s === 'merged';
    if (isMerged) lines.push(`PR #${it.pr.n} is merged, so the local branch goes too.`);
    else if (it.up) lines.push(`${plural(it.up, 'commit')} on no remote: the branch <code>${esc(it.b)}</code> stays, only the folder goes.`);
    else lines.push(`The branch <code>${esc(it.b)}</code> stays.`);
    return lines;
  },
  askHtml() {
    const s = this.state;
    const a = s.ask;
    if (a.kind === 'remove') {
      const { r, it } = this.find(a.key);
      const label = it.dirty ? `Remove, lose ${plural(it.dirty, 'change')}` : 'Remove worktree';
      return `<div class="pop" role="alertdialog" aria-labelledby="ask-h" style="left:${a.x}px;top:${a.y}px;--arrow:${a.arrow}px">
        <h4 id="ask-h">Remove ${esc(it.b)}?</h4>
        <p class="mono" style="font-size:11.5px">${esc(pathOf(r, it))}</p>
        <p>${this.removeRisk(r, it).join(' ')}</p>
        <div class="acts"><button class="btn sm" data-act="ask-x">Cancel</button><button class="btn danger sm" data-act="remove-yes" data-key="${esc(a.key)}" autofocus>${label}</button></div></div>`;
    }
    const keys = a.keys;
    const list = keys.map((k) => {
      const { it } = this.find(k);
      return `<li>${icon('branch', 'faint')}<span class="mono">${esc(it.b)}</span><span class="sw">${it.pr ? `#${it.pr.n} ${it.pr.s}` : ''}${it.dirty ? ` · ${plural(it.dirty, 'change')}` : ''}</span></li>`;
    }).join('');
    const lost = keys.reduce((n, k) => n + (this.find(k).it.dirty || 0), 0);
    return `<div class="pop ${a.arrow ? '' : 'no-arrow'}" role="alertdialog" aria-labelledby="ask-h" style="left:${a.x}px;top:${a.y}px;--arrow:${a.arrow || 0}px">
      <h4 id="ask-h">Remove ${plural(keys.length, 'worktree')}?</h4>
      <p>${a.kind === 'cleanup' ? 'Their PRs are merged and nothing in them changed. The folders and local branches go.' : 'The folders go. Branches with unmerged commits stay.'}${lost ? ` <b>${plural(lost, 'changed file')}</b> will be lost.` : ''}</p>
      <ul class="who">${list}</ul>
      <div class="acts"><button class="btn sm" data-act="ask-x">Cancel</button><button class="btn danger sm" data-act="bulk-yes" autofocus>Remove ${keys.length}</button></div></div>`;
  },
  /* actions */
  open(k) {
    const s = this.state;
    const { r, it } = this.find(k);
    const path = `${WT_ROOT}/${r.name}/${it.b}`;
    if (it.noTree) {
      it.noTree = false;
      pushLog(this, `git -C ${r.root} worktree add ${path} ${it.b}`);
    }
    if (!it.open) {
      it.open = true;
      pushLog(this, `herdr-app do space.new '{"cwd":"${pathOf(r, it)}","name":"${it.b}"}'`);
      it.fresh = true;
      showToast(this, `Opened <b>${esc(it.b)}</b> as its own space.`);
    } else {
      pushLog(this, `desk: openSpace("${it.b}")  # goes to the space, never New work`);
    }
    s.sel = k;
    if (app.variant.branches === 'B') s.board = r.id;
  },
  newAgent(k) {
    const { r, it } = this.find(k);
    pushLog(this, `New work opens set to: ${r.name} / ${it.b}`);
    showToast(this, `New work opens, set to <b>${esc(it.b)}</b>.`);
  },
  pull(k) {
    const { r, it } = this.find(k);
    if (!it.down) return;
    pushLog(this, `git -C ${pathOf(r, it)} pull --ff-only`);
    const n = it.down;
    it.down = 0;
    showToast(this, `Pulled ${plural(n, 'commit')} into <b>${esc(it.b)}</b>.`);
  },
  remove(k) {
    const s = this.state;
    const { r, it } = this.find(k);
    const isMerged = it.pr && it.pr.s === 'merged';
    if (it.open) pushLog(this, `desk: closeSpace("${it.b}")  # ends its agents first`);
    pushLog(this, `git -C ${r.root} worktree remove ${it.dirty ? '--force ' : ''}${pathOf(r, it)}`);
    if (isMerged) pushLog(this, `git -C ${r.root} branch -d ${it.b}`);
    if (isMerged || !it.up) r.items = r.items.filter((x) => x !== it);
    else Object.assign(it, { noTree: true, open: false, dirty: 0, agents: [] });
    s.checked.delete(k);
    if (s.sel === k) s.sel = `${r.id}/${r.items.find((x) => x.open)?.b || r.items[0].b}`;
  },
  create(name, rid) {
    const s = this.state;
    const r = s.repos.find((x) => x.id === rid);
    const b = name.trim().replace(/\s+/g, '-');
    if (!b) return;
    const existing = r.items.find((i) => i.b === b);
    if (existing) {
      this.open(`${r.id}/${b}`);
      return;
    }
    const path = `${WT_ROOT}/${r.name}/${b}`;
    r.items.splice(1, 0, { b, open: true, dirty: 0, up: 0, down: 0, pr: null, agents: [], when: 'now', fresh: true });
    pushLog(this, `git -C ${r.root} worktree add -b ${b} ${path} origin/${r.base}`, `herdr-app do space.new '{"cwd":"${path}","name":"${b}"}'`);
    s.sel = `${r.id}/${b}`;
    s.create = '';
    showToast(this, `Created <b>${esc(b)}</b> from origin/${esc(r.base)} and opened its space.`, [{ label: 'New agent here', act: 'co-new-sel' }]);
  },
  palPick(i, mode) {
    const s = this.state;
    const x = this.palItems()[i];
    if (!x) return;
    if (x.kind === 'create') {
      if (mode === 'remove') return;
      s.pal.open = false;
      s.pal.q = '';
      this.create(x.name, x.r.id);
      return;
    }
    if (mode === 'remove') {
      if (x.it.isMain || x.it.noTree) return;
      if (s.pal.confirm === x.k) {
        this.remove(x.k);
        s.pal.confirm = '';
        showToast(this, `Removed <b>${esc(x.it.b)}</b>.`);
      } else s.pal.confirm = x.k;
      this.render();
      return;
    }
    s.pal.open = false;
    s.pal.q = '';
    if (mode === 'agent') this.newAgent(x.k);
    else this.open(x.k);
    this.render();
  },
  handle(act, el, ev) {
    const s = this.state;
    const k = el.dataset.key;
    const close = () => { s.menu = null; s.ask = null; };
    switch (act) {
      case 'co':
        close();
        this.open(k);
        break;
      case 'co-menu': {
        ev.stopPropagation();
        const isSame = s.menu?.key === k;
        close();
        if (!isSame) { const p = anchorIn(el, 230); s.menu = { key: k, x: p.x, y: p.y - 2 }; }
        break;
      }
      case 'repo-menu': {
        ev.stopPropagation();
        const isSame = s.menu?.repo === el.dataset.repo;
        close();
        if (!isSame) { const p = anchorIn(el, 230); s.menu = { repo: el.dataset.repo, x: p.x, y: p.y - 2 }; }
        break;
      }
      case 'repo':
        close();
        if (app.variant.branches === 'B') s.board = el.dataset.repo;
        break;
      case 'board': close(); s.board = el.dataset.repo; break;
      case 'co-open': close(); this.open(k); if (app.variant.branches === 'B') { pushLog(this, 'desk: the space opens in its own tab'); } break;
      case 'co-new': close(); this.newAgent(k); return;
      case 'co-new-sel': this.newAgent(s.sel); return;
      case 'co-pull': close(); this.pull(k); return;
      case 'co-copy': close(); pushLog(this, `pbcopy ← ${pathOf(this.find(k).r, this.find(k).it)}`); showToast(this, 'Copied the path.'); return;
      case 'co-remove': {
        const p = anchorIn(el.closest('.menu') ? $(`.row[data-key="${CSS.escape(k)}"]`) || el : el);
        close();
        s.ask = { kind: 'remove', key: k, ...p };
        break;
      }
      case 'remove-yes': {
        const { it } = this.find(k);
        close();
        this.remove(k);
        showToast(this, `Removed <b>${esc(it.b)}</b>.`);
        return;
      }
      case 'cleanup': {
        const r = s.repos.find((x) => x.id === el.dataset.repo);
        const keys = r.items.filter((i) => groupOf(i) === 'merged').map((i) => `${r.id}/${i.b}`);
        const p = anchorIn(el.closest('.menu') ? $(`.row[data-repo="${r.id}"]`) : el);
        close();
        if (keys.length) s.ask = { kind: 'cleanup', keys, ...p };
        break;
      }
      case 'sel-remove': {
        const keys = [...s.checked];
        close();
        s.ask = { kind: 'selected', keys, x: 300, y: 380, arrow: 0 };
        break;
      }
      case 'sel-clear': s.checked.clear(); break;
      case 'bulk-yes': {
        const n = s.ask.keys.length;
        for (const key of s.ask.keys) this.remove(key);
        close();
        showToast(this, `Removed ${plural(n, 'worktree')}.`);
        return;
      }
      case 'check':
        if (el.checked) s.checked.add(k); else s.checked.delete(k);
        break;
      case 'fetch': close(); pushLog(this, `git -C ${s.repos.find((x) => x.id === el.dataset.repo).root} fetch --prune`); showToast(this, 'Fetched. Behind counts and PRs are fresh.'); return;
      case 'newbranch': {
        const rid = el.dataset.repo;
        close();
        if (app.variant.branches === 'B') { s.board = rid; this.render(); $('#create-name')?.focus(); return; }
        if (app.variant.branches === 'C') { s.pal = { ...s.pal, open: true, repo: rid, q: '', idx: 0 }; break; }
        pushLog(this, `New work opens on "New branch" in ${s.repos.find((x) => x.id === rid).name}`);
        showToast(this, 'New work opens on <b>New branch</b> for this repo.');
        return;
      }
      case 'pal-open': close(); s.pal = { ...s.pal, open: true, q: '', idx: 0, confirm: '', repo: el.dataset.repo || s.pal.repo }; break;
      case 'pal-repo': {
        const ids = s.repos.map((x) => x.id);
        s.pal.repo = ids[(ids.indexOf(s.pal.repo) + 1) % ids.length];
        s.pal.idx = 0;
        break;
      }
      case 'pal-pick': this.palPick(Number(el.dataset.i), ev.metaKey ? 'agent' : 'go'); return;
      case 'ask-x': close(); break;
      case 'toast-x': s.toast = null; break;
      case 'newwork': pushLog(this, 'New work (topic 2)'); showToast(this, 'New work is topic 2.'); return;
      case 'noop': close(); break;
      default: return;
    }
    this.render();
  },
  input(el) {
    const s = this.state;
    if (el.id === 'create-name') {
      s.create = el.value;
      const btn = el.closest('form').querySelector('button[type="submit"]');
      btn.disabled = !el.value.trim();
    }
    if (el.id === 'pal-q') {
      s.pal.q = el.value;
      s.pal.idx = 0;
      s.pal.confirm = '';
      this.render();
    }
  },
  submit(form) {
    if (form.dataset.form === 'create') this.create(this.state.create, this.state.board);
    this.render();
  },
  key(ev) {
    const s = this.state;
    const v = app.variant.branches;
    const isSwitchKey = (ev.metaKey || ev.ctrlKey || ev.altKey) && (ev.key === 'b' || ev.key === 'B' || ev.code === 'KeyB');
    if (v === 'C' && isSwitchKey) {
      ev.preventDefault();
      s.pal = { ...s.pal, open: !s.pal.open, q: '', idx: 0, confirm: '' };
      this.render();
      return;
    }
    if (ev.key === 'Escape') {
      if (s.pal.confirm) { s.pal.confirm = ''; this.render(); return; }
      if (s.menu || s.ask) { s.menu = null; s.ask = null; this.render(); return; }
      if (v === 'C' && s.pal.open) { s.pal.open = false; this.render(); }
      return;
    }
    if (v !== 'C' || !s.pal.open || ev.target.id !== 'pal-q') return;
    const n = this.palItems().length;
    if (ev.key === 'ArrowDown') { ev.preventDefault(); s.pal.idx = (s.pal.idx + 1) % n; s.pal.confirm = ''; this.render(); }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); s.pal.idx = (s.pal.idx - 1 + n) % n; s.pal.confirm = ''; this.render(); }
    if (ev.key === 'Tab') { ev.preventDefault(); this.handle('pal-repo', ev.target, ev); }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (s.pal.confirm) this.palPick(s.pal.idx, 'remove');
      else this.palPick(s.pal.idx, ev.metaKey || ev.ctrlKey ? 'agent' : 'go');
    }
    if (ev.key === 'Backspace' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); this.palPick(s.pal.idx, 'remove'); }
  },
  notes(v) {
    const shared = `<section><h3>In every variant</h3><ul>
      <li>Each checkout shows <b>changed files</b>, <b>ahead and behind</b> and its <b>PR</b>, read every 30 s with the git calls Desk already runs, plus one <code>gh pr list</code>.</li>
      <li>A worktree with no space opens as <b>its own space</b>. Today a click on it opens the repo’s main space.</li>
      <li>Remove says what it costs: changed files are lost, a branch with commits on no remote stays, and a merged one goes with its folder.</li>
      <li>Herdr’s stock worktree dialog goes away. Every branch action is in Desk.</li>
    </ul></section>`;
    const per = {
      A: `<section><h3>Try</h3><ul><li>Hover <b>pane-close-undo</b> and open ⋯: Pull, Remove (it has 2 changes).</li><li>Click <b>spike-read-view</b>: it opens as its own space.</li><li><b>Clean up 2 merged worktrees</b> under gh44-omnia.</li></ul></section>
        <section><h3>Trade-off</h3><p>Nothing new to learn, and the state is always in view. The sidebar gets longer with every worktree, and branches with no worktree have no home.</p></section>`,
      B: `<section><h3>Try</h3><ul><li>Type a name in <b>new branch name</b> and Create: it makes the worktree and opens its space.</li><li><b>Remove all 2</b> in Merged, or tick rows for a bulk remove.</li><li>Hover a row: open, new agent, pull, remove.</li><li>Switch repos with <b>Branches</b> under each repo in the sidebar.</li></ul></section>
        <section><h3>Why this is the pick</h3><p>The sidebar stays about what runs now: open worktrees only. Everything else about branches, the ones on disk, merged and branch-only, lives in one list grouped by what you can do with it, so a cleanup is one click instead of a hunt. It reuses the stage the Changes diff already uses, so it is a Desk tab like any other (⌘W closes it).</p></section>`,
      C: `<section><h3>Try</h3><ul><li>Type <b>spike</b>, press ↵: it opens as its own space.</li><li>Type a new name: the first row creates it.</li><li><kbd>⌘⌫</kbd> on a row asks inline, ↵ removes.</li><li><kbd>tab</kbd> switches repo. Reopen with the sidebar’s Switch branch, <kbd>⌘⇧B</kbd> or <kbd>⌥B</kbd> (the browser may keep ⌘⇧B).</li></ul></section>
        <section><h3>Trade-off</h3><p>Fastest from the keyboard, nothing on screen until you ask. Cleanup is one row at a time, and you only see the state of the branches you type. Pairs well with B as its shortcut.</p></section>`,
    };
    const build = `<section><h3>What a build touches</h3><ul>
      <li><code>io/git.js:30</code> keeps <b>ahead</b> (read today, then dropped) and adds <code>status --porcelain</code> per worktree.</li>
      <li><code>model/sidebar.js:245</code>: a closed worktree opens as its own space, not its repo’s.</li>
      <li>Remove reuses the dirty and unmerged checks in <code>lib/spaces/worktreeList.js:83-113</code>.</li>
      <li>${v === 'B' ? 'A new <code>parts/branches.js</code> stage view and a <code>branches</code> Desk tab kind next to team and shell (<code>model/tabs.js</code>).' : v === 'C' ? 'A new <code>parts/branchSwitcher.js</code> and one key in <code>layouts/gh44-desk.keys.json</code>.' : 'Badges and the Clean up row in <code>parts/sidebar.js</code>; menu items in <code>model/menus.js:283-314</code>.'}</li>
    </ul></section>`;
    return per[v] + shared + build;
  },
};

/* ───────────────────────── 2. Start new work ───────────────────────── */

const DEFAULT_PROMPT = 'Fix the #171 review comments in the layout recipe';
const T2 = {
  state: {
    open: true, prompt: DEFAULT_PROMPT, where: 'new', repo: 'omnia', name: '', isNameEdited: false, base: 'main',
    ex: 'omnia/fix-new-agent-focus', as: 'agent', hereAs: 'sub', step: 1, choice: 0, menu: '', exQ: '',
    log: [], toast: null,
  },
  repos: makeRepos(),
  repo() { return this.repos.find((r) => r.id === this.state.repo); },
  branchName() { return this.state.isNameEdited ? this.state.name : slugify(this.state.prompt); },
  ex() {
    const [rid, ...rest] = this.state.ex.split('/');
    const r = this.repos.find((x) => x.id === rid);
    return { r, it: r.items.find((i) => i.b === rest.join('/')) };
  },
  agentWord() { return this.state.as === 'lead' ? 'a lead agent' : 'an agent'; },
  plan() {
    const s = this.state;
    const p = JSON.stringify(s.prompt.length > 38 ? `${s.prompt.slice(0, 36)}…` : s.prompt);
    if (s.where === 'new') {
      const r = this.repo();
      const b = this.branchName().trim();
      const taken = r.items.find((i) => i.b === b);
      if (taken) {
        return { steps: [['branch', `<code>${esc(b)}</code> already exists. Pick it under <b>Existing branch</b>, or change the name.`]], cmd: '', isReady: false, start: 'Start' };
      }
      return {
        steps: [
          ['branch', `Creates branch <code>${esc(b)}</code> from <code>origin/${esc(s.base)}</code>`, true],
          ['folder', `Worktree at <code>${esc(WT_ROOT)}/${esc(r.name)}/${esc(b)}</code>`, true],
          ['space', `Opens a new space, <code>${esc(b)}</code>`, true],
          ['agent', `Starts ${this.agentWord()} there with your prompt`],
        ],
        cmd: `omnia-work --repo ${r.name} --branch ${b}${s.as === 'lead' ? ' --lead' : ''} -- ${p}`,
        isReady: !!b, start: 'Start in a new space',
      };
    }
    if (s.where === 'existing') {
      const { r, it } = this.ex();
      const g = groupOf(it);
      const path = pathOf(r, it) || `${WT_ROOT}/${r.name}/${it.b}`;
      const agentStep = ['agent', `Starts ${this.agentWord()} with your prompt`];
      const warn = it.pr?.s === 'merged' ? [['pr', `PR #${it.pr.n} is merged: this branch is ${plural(it.down, 'commit')} behind main.`]] : [];
      if (g === 'open') {
        return { steps: [['space', `Goes to space <code>${esc(it.b)}</code>, already open`], ['agent', `Opens a new tab there with ${this.agentWord()}`]], cmd: `herdr-app do tab.new '{"space":"${it.b}","argv":["claude",${p}]}'`, isReady: true, start: `Start in ${it.b}` };
      }
      if (g === 'branch') {
        return { steps: [['folder', `Checks out <code>${esc(it.b)}</code> into <code>${esc(path)}</code>`, true], ['space', `Opens a new space, <code>${esc(it.b)}</code>`, true], agentStep], cmd: `omnia-work --repo ${r.name} --branch ${it.b} -- ${p}`, isReady: true, start: 'Start in a new space' };
      }
      return { steps: [...warn, ['folder', `Uses the worktree at <code>${esc(path)}</code>`], ['space', `Opens it as a new space, <code>${esc(it.b)}</code>`, true], agentStep], cmd: `omnia-work --repo ${r.name} --branch ${it.b} -- ${p}`, isReady: true, start: 'Start in a new space' };
    }
    if (s.hereAs === 'sub') {
      const slug = slugify(s.prompt);
      return { steps: [['space', 'Stays in <code>gh44-omnia</code> on <code>omnia-v2</code>, the same files as its lead'], ['crown', `Joins <b>Omnia redesign</b>’s tab as sub agent <code>5 · ${esc(slug)}</code>`]], cmd: `omnia-child --name ${slug} ${p}   # from Omnia redesign`, isReady: true, start: 'Start sub agent' };
    }
    return { steps: [['space', 'Stays in <code>gh44-omnia</code> on <code>omnia-v2</code>'], ['agent', `Opens a new tab here with ${this.agentWord()}`]], cmd: `herdr-app do tab.new '{"space":"omnia-v2","argv":["claude",${p}]}'`, isReady: true, start: 'Start here' };
  },
  planHtml() {
    const pl = this.plan();
    const rows = pl.steps.map(([ic, text, isNew]) => `<li>${icon(ic === 'pr' ? 'pr' : ic === 'crown' ? 'crown' : ic)}<span>${text}</span>${isNew ? '<span class="new">new</span>' : ''}</li>`).join('');
    return `<div class="plan-h">Start will</div><ol>${rows}</ol>`;
  },
  refreshPlan() {
    const el = $('#plan');
    if (el) el.innerHTML = this.planHtml();
    const pl = this.plan();
    const btn = $('#start');
    if (btn) { btn.disabled = !pl.isReady; btn.firstChild.textContent = pl.start; }
    const name = $('#branch-name');
    if (name && !this.state.isNameEdited && document.activeElement !== name) name.value = this.branchName();
  },
  render() {
    const s = this.state;
    const win = $('#win');
    if (!win) return;
    win.innerHTML = `
      <div style="display:contents">
        <aside class="side ${s.open ? 'dimdesk' : ''}">${sideTop()}<div class="side-scroll">
          <div class="row sec">${icon('down', 'tw')}<span class="label">Agents</span><span class="count">By space</span></div>
          <div class="row">${icon('down', 'tw')}<span class="tile" style="background:var(--seafoam)"></span><span class="label">gh44-omnia</span><span class="after">${glyph('needs')}</span></div>
          <div class="row in1 on">${glyph('working')}<span class="label">Omnia redesign</span></div>
          <div class="row in2">${glyph('done')}<span class="label">1 · audit</span></div>
          <div class="row in2">${glyph('needs')}<span class="label">2 · clean-view</span></div>
          <div class="row in2">${glyph('working')}<span class="label">3 · task-doc</span></div>
          <div class="row in2">${glyph('working')}<span class="label">4 · directions</span></div>
          <div class="row in1">${glyph('idle')}<span class="label">fix new-agent focus</span></div>
          <div class="row">${icon('down', 'tw')}<span class="tile" style="background:var(--rose)"></span><span class="label">gh44-theme</span></div>
          <div class="row in1">${glyph('working')}<span class="label">State tokens</span></div>
        </div></aside>
        <div class="main ${s.open ? 'dimdesk' : ''}">
          <div class="tabrow"><div class="tab on">${glyph('working')}<span class="tname">Omnia redesign</span><span class="tcount">5</span></div><div class="tab">${glyph('working')}<span class="tname">State tokens</span><span class="tcount">3</span></div><button class="icon-btn tab-plus" data-act="nw-open" aria-label="New work">${icon('plus')}</button></div>
          <div class="canvas focus-frame">
            <div class="phead">${glyph('working')}<span class="name">Omnia redesign</span><span class="lead-pill">Lead</span><span class="meta">4 sub agents · gh44-omnia · omnia-v2</span></div>
            <pre class="term"><span class="ok">✻</span> Splitting the sidebar work into 4 pieces…\n  ⎿ 1 · audit       done\n  ⎿ 2 · clean-view  needs you\n  ⎿ 3 · task-doc    working\n  ⎿ 4 · directions  working</pre>
            ${s.open ? '' : `<button class="btn primary reopen" data-act="nw-open">${icon('plus')}New work <span class="kbd">⌘N</span></button>`}
          </div>
        </div>
      </div>
      ${s.open ? `<div class="scrim" data-act="nw-close"></div>${this.dialog()}` : ''}
      ${toastHtml(s)}`;
    if (s.open) {
      const ta = $('#nw-prompt');
      if (ta && (app.variant.new !== 'C' || s.step === 1)) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }
  },
  dialog() {
    const v = app.variant.new;
    const s = this.state;
    const head = `<div class="nw-head"><b id="nw-title">New work</b><span class="spacer"></span><button class="icon-btn" data-act="nw-close" aria-label="Close">${icon('x')}</button></div>`;
    const prompt = `<label class="sr" for="nw-prompt">What should the agent do?</label><textarea id="nw-prompt" placeholder="What should the agent do?" spellcheck="false">${esc(s.prompt)}</textarea>`;
    const pl = this.plan();
    const foot = (left = '') => `<div class="nw-foot">${left || `<span class="machine">${icon('laptop')}This computer${icon('down', 'sm')}</span>`}<span class="spacer"></span>
      <button class="btn ghost" data-act="nw-close">Cancel <span class="kbd">esc</span></button>
      <button class="btn primary" id="start" data-act="nw-start" ${pl.isReady ? '' : 'disabled'}>${esc(pl.start)}<span class="kbd">↵</span></button></div>`;
    let body = '';
    if (v === 'A') body = `<div class="nw-body">${prompt}${this.whereA()}<div class="plan" id="plan">${this.planHtml()}</div></div>${foot()}`;
    if (v === 'B') body = `<div class="nw-body">${prompt}${this.sentenceB()}<div class="plan" id="plan">${this.planHtml()}</div></div>${foot('<span class="machine subtle">↵ starts · ⇧↵ new line</span>')}`;
    if (v === 'C') {
      if (s.step === 1) {
        body = `<div class="nw-body">${prompt}<p class="subtle" style="margin:10px 0 0;font-size:12.5px">Next, Desk asks where it runs.</p></div>
          <div class="nw-foot"><span class="machine">${icon('laptop')}This computer${icon('down', 'sm')}</span><span class="spacer"></span><button class="btn ghost" data-act="nw-close">Cancel <span class="kbd">esc</span></button><button class="btn primary" data-act="nw-next">Next<span class="kbd">↵</span></button></div>`;
      } else {
        body = `<div class="nw-body"><button class="link" data-act="nw-back" style="font-size:12.5px">‹ ${esc(s.prompt.length > 60 ? `${s.prompt.slice(0, 58)}…` : s.prompt)}</button>${this.suggestC()}<div class="plan" id="plan">${this.planHtml()}</div></div>${foot()}`;
      }
    }
    return `<div class="nw" role="dialog" aria-modal="true" aria-labelledby="nw-title">${head}${body}</div>`;
  },
  repoPick() {
    const r = this.repo();
    const s = this.state;
    const menu = s.menu === 'repo' ? `<div class="menu" role="menu" style="left:0;top:32px">${this.repos.map((x) => `<button data-act="nw-repo" data-repo="${x.id}"><span class="tile" style="background:${x.hue}"></span>${esc(x.name)}${x.id === r.id ? `<span class="hint">${icon('check')}</span>` : ''}</button>`).join('')}<hr><button data-act="noop">${icon('folder')}Another folder…</button></div>` : '';
    return `<span style="position:relative"><button class="pick" data-act="nw-menu" data-menu="repo"><span class="tile" style="background:${r.hue}"></span>${esc(r.name)}${icon('down', 'chev sm')}</button>${menu}</span>`;
  },
  branchList(repoId) {
    const s = this.state;
    const r = this.repos.find((x) => x.id === repoId);
    const order = ['open', 'disk', 'merged', 'branch'];
    const what = { open: 'open, new tab there', disk: 'on disk, opens a space', merged: 'merged · old', branch: 'checks out' };
    const items = [...r.items].sort((a, b) => order.indexOf(groupOf(a)) - order.indexOf(groupOf(b)));
    return `<div class="blist" role="radiogroup" aria-label="Branch">${items.map((it) => {
      const k = `${r.id}/${it.b}`;
      return `<button role="radio" aria-checked="${s.ex === k}" data-act="nw-ex" data-key="${esc(k)}">${icon('branch', it.open ? '' : 'faint')}<span class="pn">${esc(it.b)}</span>${T1.badges(it, false)}<span class="what">${what[groupOf(it)]}</span></button>`;
    }).join('')}</div>`;
  },
  whereA() {
    const s = this.state;
    const card = (id, ic, title, desc) => `<button role="radio" aria-checked="${s.where === id}" data-act="nw-where" data-where="${id}"><span class="wt">${icon(ic)}${title}</span><span class="wd">${desc}</span></button>`;
    let fields = '';
    if (s.where === 'new') {
      fields = `<div class="fields">${this.repoPick()}<label class="pick text">${icon('branch')}<span class="sr">Branch name</span><input id="branch-name" value="${esc(this.branchName())}" spellcheck="false" autocomplete="off"></label><span class="word">from</span><span class="pick">origin/${esc(s.base)}${icon('down', 'chev sm')}</span>
        <span class="spacer"></span>${this.asSeg()}</div>`;
    } else if (s.where === 'existing') {
      fields = `<div class="fields">${this.repoPick()}<span class="spacer"></span>${this.asSeg()}</div>${this.branchList(s.repo)}`;
    } else {
      fields = `<div class="fields"><span class="word">As</span><div class="seg" role="radiogroup" aria-label="As">
        <button role="radio" aria-checked="${s.hereAs === 'sub'}" data-act="nw-here" data-as="sub">Sub agent of Omnia redesign</button>
        <button role="radio" aria-checked="${s.hereAs === 'agent'}" data-act="nw-here" data-as="agent">New agent</button></div></div>`;
    }
    return `<div class="lbl">Where does it work?</div>
      <div class="where" role="radiogroup" aria-label="Where">
        ${card('new', 'plus', 'New branch', 'Its own worktree and space')}
        ${card('existing', 'branch', 'Existing branch', 'A branch or worktree you have')}
        ${card('here', 'space', 'This space', 'omnia-v2, beside Omnia redesign')}
      </div>${fields}`;
  },
  asSeg() {
    const s = this.state;
    return `<div class="seg" role="radiogroup" aria-label="As"><button role="radio" aria-checked="${s.as === 'agent'}" data-act="nw-as" data-as="agent">Agent</button><button role="radio" aria-checked="${s.as === 'lead'}" data-act="nw-as" data-as="lead">Lead agent</button></div>`;
  },
  sentenceB() {
    const s = this.state;
    let branchLabel = '';
    if (s.where === 'new') branchLabel = `${icon('plus')}new branch`;
    else if (s.where === 'here') branchLabel = `${icon('space')}this space · omnia-v2`;
    else branchLabel = `${icon('branch')}<span class="mono">${esc(this.ex().it.b)}</span>`;
    const bmenu = s.menu === 'branch' ? `<div class="menu branches" role="menu" style="left:0;top:32px">
      <button data-act="nw-where" data-where="new">${icon('plus')}New branch<span class="hint">own worktree and space</span></button>
      <button data-act="nw-where" data-where="here">${icon('space')}This space<span class="hint">omnia-v2</span></button><hr>
      ${this.repo().items.map((it) => `<button data-act="nw-ex" data-key="${esc(`${s.repo}/${it.b}`)}">${icon('branch', it.open ? '' : 'faint')}<span class="pn">${esc(it.b)}</span><span class="hint">${groupOf(it) === 'open' ? 'open' : groupOf(it) === 'branch' ? 'no worktree' : groupOf(it) === 'merged' ? 'merged' : 'on disk'}</span></button>`).join('')}</div>` : '';
    const asOpts = s.where === 'here'
      ? [['sub', 'a sub agent of Omnia redesign'], ['agent', 'an agent']]
      : [['agent', 'an agent'], ['lead', 'a lead agent']];
    const asVal = s.where === 'here' ? s.hereAs : s.as;
    const asLabel = asOpts.find(([k]) => k === asVal)?.[1] || asOpts[0][1];
    const amenu = s.menu === 'as' ? `<div class="menu" role="menu" style="left:0;top:32px">${asOpts.map(([k, l]) => `<button data-act="${s.where === 'here' ? 'nw-here' : 'nw-as'}" data-as="${k}">${esc(l)}${k === asVal ? `<span class="hint">${icon('check')}</span>` : ''}</button>`).join('')}</div>` : '';
    return `<div class="sentence">
      <span>Work in</span>${this.repoPick()}
      <span>on</span><span style="position:relative"><button class="pick" data-act="nw-menu" data-menu="branch">${branchLabel}${icon('down', 'chev sm')}</button>${bmenu}</span>
      ${s.where === 'new' ? `<label class="pick text">${icon('branch')}<span class="sr">Branch name</span><input id="branch-name" value="${esc(this.branchName())}" spellcheck="false" autocomplete="off"></label>` : ''}
      <span>as</span><span style="position:relative"><button class="pick" data-act="nw-menu" data-menu="as">${esc(asLabel)}${icon('down', 'chev sm')}</button>${amenu}</span>
      <span>on</span><span class="pick">${icon('laptop')}This computer${icon('down', 'chev sm')}</span>
    </div>`;
  },
  suggestC() {
    const s = this.state;
    const slug = this.branchName();
    const opts = [
      { where: 'new', title: `New branch ${slug}`, desc: 'Its own worktree and space in gh44-omnia', why: 'Best guess: nothing open matches #171' },
      { where: 'here', hereAs: 'sub', title: 'Sub agent of Omnia redesign', desc: 'Joins its tab, works on omnia-v2' },
      { where: 'here', hereAs: 'agent', title: 'New agent in this space', desc: 'A new tab in gh44-omnia on omnia-v2' },
      { where: 'existing', title: 'Another branch…', desc: `Pick from ${this.repo().items.length} in gh44-omnia` },
    ];
    return `<div class="lbl">Where should it run?</div><div class="suggest" role="radiogroup" aria-label="Where">${opts.map((o, i) => `<button role="radio" aria-checked="${s.choice === i}" class="${s.choice === i ? 'best' : ''}" data-act="nw-choice" data-i="${i}">${icon(o.where === 'new' ? 'plus' : o.where === 'here' ? (o.hereAs === 'sub' ? 'crown' : 'space') : 'branch')}<span><span class="st">${esc(o.title)}</span><br><span class="sd">${esc(o.desc)}</span></span>${o.why && s.choice === i ? `<span class="why">${esc(o.why)}</span>` : ''}${s.choice === i ? '<span class="kbd" style="margin-left:auto">↵</span>' : ''}</button>`).join('')}</div>${s.where === 'existing' ? this.branchList(s.repo) : ''}`;
  },
  applyChoice(i) {
    const s = this.state;
    s.choice = i;
    const map = [{ where: 'new' }, { where: 'here', hereAs: 'sub' }, { where: 'here', hereAs: 'agent' }, { where: 'existing' }];
    Object.assign(s, map[i]);
  },
  start() {
    const s = this.state;
    const pl = this.plan();
    if (!pl.isReady) return;
    pushLog(this, pl.cmd);
    s.open = false;
    s.menu = '';
    const where = s.where === 'new' ? `a new space, <b>${esc(this.branchName())}</b>` : s.where === 'existing' ? `<b>${esc(this.ex().it.b)}</b>` : (s.hereAs === 'sub' ? 'Omnia redesign’s tab' : 'this space');
    showToast(this, `Started in ${where}.`, [{ label: 'Go there', act: 'noop', primary: false }]);
  },
  handle(act, el) {
    const s = this.state;
    switch (act) {
      case 'nw-open': s.open = true; s.step = 1; break;
      case 'nw-close': s.open = false; s.menu = ''; break;
      case 'nw-where': s.where = el.dataset.where; s.menu = ''; break;
      case 'nw-here': s.hereAs = el.dataset.as; s.menu = ''; break;
      case 'nw-as': s.as = el.dataset.as; s.menu = ''; break;
      case 'nw-ex': s.ex = el.dataset.key; s.where = 'existing'; s.menu = ''; break;
      case 'nw-repo': {
        s.repo = el.dataset.repo;
        s.menu = '';
        const r = this.repo();
        s.ex = `${r.id}/${(r.items.find((i) => !i.isMain) || r.items[0]).b}`;
        break;
      }
      case 'nw-menu': s.menu = s.menu === el.dataset.menu ? '' : el.dataset.menu; break;
      case 'nw-next': s.step = 2; this.applyChoice(s.choice); break;
      case 'nw-back': s.step = 1; break;
      case 'nw-choice': this.applyChoice(Number(el.dataset.i)); break;
      case 'nw-start': this.start(); return;
      case 'newwork': s.open = true; s.step = 1; break;
      case 'toast-x': s.toast = null; break;
      case 'noop': s.menu = ''; break;
      default: return;
    }
    this.render();
  },
  input(el) {
    const s = this.state;
    if (el.id === 'nw-prompt') { s.prompt = el.value; this.refreshPlan(); }
    if (el.id === 'branch-name') { s.name = el.value; s.isNameEdited = true; this.refreshPlan(); }
  },
  key(ev) {
    const s = this.state;
    if (ev.key === 'Escape') {
      if (s.menu) { s.menu = ''; this.render(); return; }
      if (s.open) { s.open = false; this.render(); }
      return;
    }
    const isNewKey = (ev.metaKey || ev.ctrlKey || ev.altKey) && ev.code === 'KeyN';
    if (isNewKey) { ev.preventDefault(); s.open = true; s.step = 1; this.render(); return; }
    if (!s.open || ev.key !== 'Enter' || ev.shiftKey) return;
    ev.preventDefault();
    if (app.variant.new === 'C' && s.step === 1) { s.step = 2; this.applyChoice(s.choice); this.render(); return; }
    this.start();
  },
  notes(v) {
    const per = {
      A: `<section><h3>Try</h3><ul><li>Edit the prompt: the branch name follows it until you type your own.</li><li>Switch <b>New branch</b>, <b>Existing branch</b> and <b>This space</b>: the list under them changes.</li><li>In Existing branch, pick <b>spike-read-view</b>: it warns the PR is merged.</li></ul></section>
        <section><h3>Why this is the pick</h3><p>Today the dialog asks four things at once (machine, where, checkout, type) in Desk’s words, and you learn what they meant after Start. A asks the one question that matters, in your words, and spells out the result: a branch, a folder, a space, an agent. The <b>new</b> tag marks what Start creates.</p></section>`,
      B: `<section><h3>Try</h3><ul><li>Open the branch picker: New branch, This space, then every branch of the repo with its state.</li><li>Pick <b>This space</b>: “as” offers a sub agent of Omnia redesign.</li></ul></section>
        <section><h3>Trade-off</h3><p>The smallest change from today: one picker, not two, and the same Start will list. Still a sentence of pickers to read before you see the choice that matters.</p></section>`,
      C: `<section><h3>Try</h3><ul><li>Write, press ↵: the best guess is on ↵ again.</li><li>Pick <b>Another branch…</b> for the full list.</li></ul></section>
        <section><h3>Trade-off</h3><p>Writing stays clean, and the guess can use the prompt (a PR number, a ticket). Every start takes two ↵, and a wrong guess is easy to accept without reading.</p></section>`,
    };
    return `${per[v]}
      <section><h3>One way in, in every variant</h3>
      <table class="map">
        <tr><td>⌘N, sidebar +, tab +</td><td>New work. ⌘N stops making an empty Herdr space.</td></tr>
        <tr><td>⌘D in a team</td><td>New work set to <b>This space · Sub agent</b></td></tr>
        <tr><td>⌘T</td><td>New terminal in this space, named so. Never “New tab”.</td></tr>
        <tr><td>Space or worktree row</td><td>Goes there. Never opens New work.</td></tr>
        <tr><td class="gone">New space (empty)</td><td>Gone: a space without work is a folder with nothing in it.</td></tr>
        <tr><td class="gone">⌘⇧T, machine “New agent…”</td><td>Gone: New work covers both.</td></tr>
        <tr><td class="gone">Herdr’s worktree dialog</td><td>Gone: New branch here, removal in Branches.</td></tr>
      </table></section>
      <section><h3>What a build touches</h3><ul>
        <li><code>parts/newWork.js:1464-1500</code>: the picker line becomes ${v === 'B' ? 'one branch picker' : 'the where control'}; <code>model/newWork.js:513-558</code> already maps each case to <code>omnia-work</code>, <code>omnia-child</code> or <code>tab.new</code>. The plan list reads that same mapping, so it cannot lie.</li>
        <li><code>model/sidebar.js:808-816</code>: a row click without a team goes to the space.</li>
        <li><code>keys.json</code> and <code>layouts/gh44-desk.keys.json</code>: ⌘N, ⌘T; drop ⌘⇧T and machine New space in <code>model/menus.js:325</code>.</li></ul></section>`;
  },
};

/* ───────────────────────── 3. Closing a tab ───────────────────────── */

const T3 = {
  state: { tabs: makeTabs(), active: 'omnia', closed: [], ask: null, hold: null, tip: null, log: [], toast: null, isClosedOpen: false, lastClosed: null },
  tab(id) { return this.state.tabs.find((t) => t.id === id); },
  render() {
    const s = this.state;
    const win = $('#win');
    if (!win) return;
    const t = this.tab(s.active);
    win.innerHTML = `
      <aside class="side">${sideTop()}<div class="side-scroll">${this.side()}</div></aside>
      <div class="main">
        <div class="tabrow" role="tablist" aria-label="Tabs">${s.tabs.map((x) => this.tabHtml(x)).join('')}<button class="icon-btn tab-plus" aria-label="New work">${icon('plus')}</button></div>
        <div class="canvas ${t && t.kind === 'team' ? '' : ''}">${t ? this.canvas(t) : `<div class="empty-canvas"><div><b>No tabs open</b><p>Every agent here was closed. Reopen one from Recently closed, or start new work.</p><button class="btn primary sm">${icon('plus')}New work</button></div></div>`}</div>
      </div>
      ${s.ask ? this.askHtml() : ''}
      ${s.tip ? `<div class="tip" style="left:${s.tip.x}px">${s.tip.text}</div>` : ''}
      ${toastHtml(s)}`;
    if (s.ask) $('[data-act="close-yes"]')?.focus();
  },
  tabHtml(t) {
    const s = this.state;
    const st = worst(t.members.map((m) => m.s));
    const live = t.members.filter((m) => IS_LIVE[m.s]).length;
    const label = live ? `Close ${t.name}, ${plural(live, 'thing')} still running` : `Close ${t.name}`;
    return `<div class="tab ${s.active === t.id ? 'on' : ''}" data-tab="${t.id}" role="tab" aria-selected="${s.active === t.id}">
      <button class="row" style="all:unset;display:flex;align-items:center;gap:7px;cursor:pointer;min-width:0" data-act="tab" data-id="${t.id}">${t.kind === 'shell' ? icon('term') : glyph(st)}<span class="tname">${esc(t.name)}</span>${t.members.length > 1 ? `<span class="tcount">${t.members.length}</span>` : ''}${t.port ? `<span class="tcount">:${t.port}</span>` : ''}</button>
      <button class="x" data-act="tab-x" data-id="${t.id}" aria-label="${esc(label)}" title="${esc(label)}">${icon('x', 'sm')}${app.variant.close === 'C' && live ? '<svg class="hold-ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/></svg>' : ''}</button></div>`;
  },
  side() {
    const s = this.state;
    const rows = [`<div class="row sec">${icon('down', 'tw')}<span class="label">Agents</span><span class="count">By space</span></div>`];
    for (const [sid, sp] of Object.entries(SPACES)) {
      const tabs = s.tabs.filter((t) => t.space === sid && t.kind === 'team');
      if (!tabs.length) continue;
      const all = tabs.flatMap((t) => t.members.map((m) => m.s));
      rows.push(`<div class="row" data-space="${sid}">${icon('down', 'tw')}<span class="tile" style="background:${sp.hue}"></span><span class="label">${esc(sp.name)}</span><span class="after"><span class="subtle num">${all.length}</span>${all.includes('needs') ? glyph('needs') : ''}</span></div>`);
      for (const t of tabs) {
        t.members.forEach((m, i) => {
          const isOn = s.active === t.id && i === 0;
          rows.push(`<button class="row ${i === 0 ? 'in1' : 'in2'} ${isOn ? 'on' : ''} ${t.fresh ? 'arriving' : ''}" type="button" data-act="tab" data-id="${t.id}" data-tab="${t.id}">${glyph(m.s)}<span class="label">${esc(m.n)}</span></button>`);
        });
        t.fresh = false;
      }
    }
    const terms = s.tabs.filter((t) => t.kind === 'shell');
    rows.push(`<div class="row sec">${icon('down', 'tw')}<span class="label">Terminals</span></div>`);
    if (!terms.length) rows.push('<div class="row in1 dim"><span class="label">None running</span></div>');
    for (const t of terms) rows.push(`<button class="row in1 ${s.active === t.id ? 'on' : ''} ${t.fresh ? 'arriving' : ''}" type="button" data-act="tab" data-id="${t.id}" data-tab="${t.id}">${icon('term', 'faint')}<span class="label mono">${esc(t.name)}</span><span class="after"><span class="pr draft">:${t.port}</span></span></button>`);
    rows.push(`<button class="row sec" type="button" data-act="closed-toggle" style="margin-top:10px">${icon(s.isClosedOpen ? 'down' : 'right', 'tw')}<span class="label">Recently closed</span><span class="count">${s.closed.length}</span></button>`);
    if (s.isClosedOpen) {
      if (!s.closed.length) rows.push('<div class="row in1 dim"><span class="label">Nothing closed yet</span></div>');
      for (const c of s.closed) rows.push(`<button class="row in1 dim arriving" type="button" data-act="reopen" data-id="${c.tab.id}" title="Reopen with claude --resume">${icon('undo', 'faint')}<span class="label">${esc(c.tab.name)}</span><span class="after"><span class="faint" style="font-size:11px">${c.tab.members.length > 1 ? `team of ${c.tab.members.length}` : 'reopen'}</span></span></button>`);
    }
    return rows.join('');
  },
  canvas(t) {
    if (t.kind === 'shell') {
      return `<div class="phead">${icon('term')}<span class="name mono">${esc(t.name)}</span><span class="meta">${esc(t.members[0].cmd)} · port ${t.port}</span></div>
        <pre class="term"><span class="p">$</span> ${esc(t.members[0].cmd)}\nServing HTTP on :: port ${t.port} (http://[::]:${t.port}/) ...\n::1 - - [21/Dec/2026 10:14:02] "GET / HTTP/1.1" 200 -\n::1 - - [21/Dec/2026 10:14:02] "GET /style.css HTTP/1.1" 200 -</pre>`;
    }
    const [lead, ...kids] = t.members;
    const leadHead = `<div class="phead">${glyph(lead.s)}<span class="name">${esc(lead.n)}</span>${kids.length ? '<span class="lead-pill">Lead</span>' : ''}<span class="meta">${kids.length ? `${plural(kids.length, 'sub agent')} · ` : ''}${esc(SPACES[t.space].name)} · ${esc(t.wt)}</span><span class="spacer"></span><button class="icon-btn" data-act="tab-x" data-id="${t.id}" aria-label="Close ${esc(t.name)}">${icon('x')}</button></div>`;
    const body = {
      working: '<span class="ok">✻</span> Working… (4m 12s · ↓ 3.1k tokens)\n  ⎿ Reading gh44-desk/io/tabs.js',
      needs: '<span class="warn">?</span> Merge two sections of communication.md into one?\n  ❯ 1. Yes\n    2. No, keep both',
      done: '<span class="ok">✓</span> Pushed 3 commits. PR #88 merged.\n\n<span class="p">›</span> ',
      idle: '<span class="p">›</span> ',
      blocked: '<span class="warn">✗</span> herdr-theme failed: token build exited 1',
    }[lead.s] || '';
    return `<div class="team-board" style="${kids.length ? '' : 'grid-template-rows:1fr'}">
      <div class="team-lead">${leadHead}<pre class="term">${body}</pre></div>
      ${kids.length ? `<div class="team-kids">${kids.map((k) => `<div class="kid"><b>${glyph(k.s)}${esc(k.n)}</b><span>${esc(STATE_WORD[k.s])}</span></div>`).join('')}</div>` : ''}
    </div>`;
  },
  askHtml() {
    const a = this.state.ask;
    const t = this.tab(a.id);
    const live = t.members.filter((m) => IS_LIVE[m.s]);
    const isShell = t.kind === 'shell';
    const list = t.members.map((m) => {
      const cls = m.s === 'working' ? 'w' : m.s === 'blocked' ? 'b' : IS_LIVE[m.s] ? 'live' : '';
      return `<li>${isShell ? icon('term') : glyph(m.s)}<span>${esc(isShell ? m.cmd : m.n)}</span><span class="sw ${cls}">${esc(STATE_WORD[m.s])}${m.lead ? ' · lead' : ''}</span></li>`;
    }).join('');
    const title = isShell ? `Stop ${t.name}?` : `Close ${t.name}?`;
    const what = isShell
      ? `Stops the program and frees port ${t.port}. The terminal leaves the sidebar.`
      : `Ends ${t.members.length > 1 ? `the team, ${plural(t.members.length, 'agent')}` : 'the agent'}. ${plural(live.length, 'is', 'are').replace(/^\d+ /, `${live.length} `)} still running. ${t.members.length > 1 ? 'They leave' : 'It leaves'} the sidebar and ${t.members.length > 1 ? 'wait' : 'waits'} in Recently closed.`;
    const yes = isShell ? 'Stop and close' : `Close ${t.members.length > 1 ? `${t.members.length} agents` : 'agent'}`;
    const inner = `<h4 id="ask-h">${esc(title)}</h4><p>${what}</p><ul class="who">${list}</ul>
      <div class="acts"><button class="btn sm" data-act="ask-x">Cancel <span class="kbd">esc</span></button><button class="btn danger sm" data-act="close-yes" data-id="${t.id}">${esc(yes)} <span class="kbd">↵</span></button></div>`;
    if (app.variant.close === 'B') return `<div class="scrim" data-act="ask-x"></div><div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="ask-h">${inner}</div>`;
    return `<div class="pop" role="alertdialog" aria-labelledby="ask-h" style="left:${a.x}px;top:${a.y}px;--arrow:${a.arrow}px">${inner}</div>`;
  },
  request(id, el) {
    const s = this.state;
    const t = this.tab(id);
    const live = t.members.filter((m) => IS_LIVE[m.s]);
    if (!live.length) { this.close(id); return; }
    if (app.variant.close === 'C') {
      const wr = $('#win').getBoundingClientRect();
      const r = el.getBoundingClientRect();
      s.tip = { x: Math.max(8, r.left - wr.left - 60), text: `Hold × to close: ${plural(live.length, 'thing')} still running` };
      this.render();
      clearTimeout(s.tipTimer);
      s.tipTimer = setTimeout(() => { s.tip = null; this.render(); }, 1800);
      return;
    }
    const tabEl = $(`.tab[data-tab="${id}"]`) || el;
    s.ask = { id, ...anchorIn(tabEl) };
    this.render();
  },
  close(id) {
    const s = this.state;
    const t = this.tab(id);
    s.ask = null;
    s.tip = null;
    for (const el of $$(`[data-tab="${id}"]`)) el.classList.add('leaving');
    const kids = t.members.length - 1;
    pushLog(this, t.kind === 'shell'
      ? `hc interrupt ${t.name}  # then close its tab and sidebar row`
      : `desk: closeAgent("${t.members[0].n}", { team: true })  # ends ${plural(t.members.length, 'terminal')}, sub agents first`, `omnia.closed ← ${t.name}${kids > 0 ? ` (team of ${t.members.length})` : ''}`);
    setTimeout(() => {
      const idx = s.tabs.indexOf(t);
      s.tabs = s.tabs.filter((x) => x !== t);
      s.closed.unshift({ tab: t, idx });
      s.lastClosed = id;
      if (s.active === id) s.active = (s.tabs[Math.max(0, idx - 1)] || s.tabs[0])?.id;
      const msg = t.kind === 'shell'
        ? `Stopped <b>${esc(t.name)}</b>. Port ${t.port} is free.`
        : `Closed <b>${esc(t.name)}</b>${kids > 0 ? ` and ${plural(kids, 'sub agent')}` : ''}. Reopen from Recently closed.`;
      const actions = [{ label: 'Undo', act: 'undo' }];
      if (t.mergedWt) actions.unshift({ label: 'Remove its merged worktree', act: 'rm-wt' });
      showToast(this, msg, actions);
    }, 180);
  },
  reopen(id) {
    const s = this.state;
    const i = s.closed.findIndex((c) => c.tab.id === id);
    if (i < 0) return;
    const [c] = s.closed.splice(i, 1);
    c.tab.fresh = true;
    s.tabs.splice(Math.min(c.idx, s.tabs.length), 0, c.tab);
    s.active = id;
    pushLog(this, c.tab.kind === 'shell' ? `hc run --bg --name ${c.tab.name} "${c.tab.members[0].cmd}"` : `claude --resume  # for each of ${plural(c.tab.members.length, 'agent')}, team order kept`);
  },
  handle(act, el, ev) {
    const s = this.state;
    switch (act) {
      case 'tab': s.active = el.dataset.id; s.ask = null; break;
      case 'tab-x':
        ev.stopPropagation();
        if (s.hold?.done && Date.now() - s.hold.at < 500) { s.hold = null; return; }
        s.hold = null;
        this.request(el.dataset.id, el);
        return;
      case 'close-yes': this.close(el.dataset.id); return;
      case 'ask-x': s.ask = null; break;
      case 'undo': clearTimeout(s.toastTimer); s.toast = null; this.reopen(s.lastClosed); break;
      case 'rm-wt': clearTimeout(s.toastTimer); s.toast = null; pushLog(this, 'git -C ~/Code/gh44-brain worktree remove ~/.herdr/worktrees/gh44-brain/address-review-171', 'git -C ~/Code/gh44-brain branch -d address-review-171'); showToast(this, 'Removed worktree <b>address-review-171</b>.'); return;
      case 'reopen': this.reopen(el.dataset.id); break;
      case 'closed-toggle': s.isClosedOpen = !s.isClosedOpen; break;
      case 'toast-x': s.toast = null; break;
      default: return;
    }
    this.render();
  },
  holdStart(el) {
    const s = this.state;
    if (app.variant.close !== 'C') return;
    const t = this.tab(el.dataset.id);
    if (!t || !t.members.some((m) => IS_LIVE[m.s])) return;
    el.classList.add('holding');
    s.hold = { id: t.id, el, timer: setTimeout(() => { s.hold = { done: true, at: Date.now() }; el.classList.remove('holding'); this.close(t.id); }, HOLD_MS) };
  },
  holdEnd() {
    const s = this.state;
    if (!s.hold || s.hold.done) return;
    clearTimeout(s.hold.timer);
    s.hold.el.classList.remove('holding');
    s.hold = null;
  },
  key(ev) {
    const s = this.state;
    if (s.ask) {
      if (ev.key === 'Escape') { s.ask = null; this.render(); }
      if (ev.key === 'Enter') { ev.preventDefault(); this.close(s.ask.id); }
      return;
    }
    const isCloseKey = (ev.altKey || ev.ctrlKey) && ev.code === 'KeyW';
    if (isCloseKey && s.active) {
      ev.preventDefault();
      const t = this.tab(s.active);
      const isLive = t.members.some((m) => IS_LIVE[m.s]);
      if (app.variant.close === 'C' && isLive) {
        if (s.armed === t.id) { s.armed = null; this.close(t.id); return; }
        s.armed = t.id;
        const x = $(`.tab[data-tab="${t.id}"] .x`);
        this.request(t.id, x);
        s.tip.text = `Press ⌥W again to close: ${plural(t.members.filter((m) => IS_LIVE[m.s]).length, 'thing')} running`;
        this.render();
        setTimeout(() => { s.armed = null; }, 1800);
        return;
      }
      this.request(t.id, $(`.tab[data-tab="${t.id}"] .x`));
    }
  },
  notes(v) {
    const per = {
      A: `<section><h3>Try</h3><ul><li>× on <b>address-review #171</b> (done): closes at once, and offers to remove its merged worktree.</li><li>× on <b>Omnia redesign</b>: the ask lists 5 agents, 4 running. <kbd>↵</kbd> closes, <kbd>esc</kbd> keeps.</li><li><kbd>⌥W</kbd> closes the shown tab (the browser keeps ⌘W).</li><li><b>Recently closed</b> reopens, or Undo in the toast.</li></ul></section>
        <section><h3>Why this is the pick</h3><p>The ask appears where your eye already is and does not dim the window, so you can still read what you are about to stop. It names every agent with its state, so “4 still running” is a fact, not a guess.</p></section>`,
      B: `<section><h3>Try</h3><p>The same as A: × on a running tab, or <kbd>⌥W</kbd>.</p></section><section><h3>Trade-off</h3><p>Hard to miss, and the same shape as Desk’s other asks (Close agent, Remove worktree). It hides the tab you are deciding about.</p></section>`,
      C: `<section><h3>Try</h3><ul><li>Click × on a running tab: a hint says to hold. Hold it for 0.7 s.</li><li><kbd>⌥W</kbd> twice closes from the keyboard.</li></ul></section><section><h3>Trade-off</h3><p>No dialog to read, and Undo covers mistakes. You do not see which agents stop, and a hold is a new gesture to learn.</p></section>`,
    };
    return `${per[v]}
      <section><h3>The rule, in every variant</h3><ul>
        <li><b>A tab is its agents.</b> Closing it ends them and takes them off the sidebar. No more “keeps running in the sidebar”.</li>
        <li><b>Asks only when something runs:</b> working, needs you, blocked, or a terminal with a program. Done and idle close at once.</li>
        <li>Every close lands in <b>Recently closed</b> with Undo, and a team comes back whole.</li>
        <li>When the closed tab was the last user of a <b>merged worktree</b>, the toast offers to remove it.</li>
        <li>The setting “Closing a lead’s tab” (keep or ask) goes away.</li>
      </ul></section>
      <section><h3>What a build touches</h3><ul>
        <li><code>io/tabs.js:85-101</code> <code>closeTabWithUndo</code> calls the row Close path (<code>io/rowActions.js:567-611</code>) for the tab’s root, which already ends sub agents first and writes Recently closed.</li>
        <li>The ask reuses the confirm copy in <code>model/menus.js:552-566</code>, gated by <code>model/states.js</code> (working, quiet, needs, blocked).</li>
        <li><code>model/toasts.js:46</code> new copy; remove the setting in <code>model/settings.js:13,32,147</code> and <code>io/settings.js:123-148</code>.</li>
      </ul></section>`;
  },
};

const MODULES = { branches: T1, new: T2, close: T3 };

/* ───────────────────────── Picks ───────────────────────── */

function picksText() {
  const lines = ['Design picks for Omnia Desk (docs/redesign/spikes/spaces):'];
  for (const t of TOPICS) {
    const v = app.picks[t.id];
    lines.push(`${t.n}. ${t.label}: ${v ? `${v} · ${t.variants[v].name}` : 'no pick yet'}`);
  }
  if (app.picks.note.trim()) lines.push(`Notes: ${app.picks.note.trim()}`);
  return lines.join('\n');
}
function picksHtml() {
  const rows = TOPICS.map((t) => `<div class="prow"><h3>${t.n}. ${esc(t.label)}</h3><div class="opts" role="radiogroup" aria-label="${esc(t.label)}">${Object.entries(t.variants).map(([k, x]) => `
    <label class="opt"><input type="radio" name="pick-${t.id}" value="${k}" data-pickfor="${t.id}" ${app.picks[t.id] === k ? 'checked' : ''}><span><span class="ot">${k} · ${esc(x.name)}</span>${k === t.rec ? '<span class="rec">Claude’s pick</span>' : ''}<br><span class="od">${esc(x.line)}</span></span></label>`).join('')}</div></div>`).join('');
  return `<div class="vbar"><h2>Your picks</h2><p>Choose one per topic, add anything to change, then copy the message back to Claude.</p></div>
    <div class="picks">${rows}
      <div class="prow"><h3>Anything to change</h3><div><label class="sr" for="pick-note">Notes</label><textarea id="pick-note" placeholder="For example: B, but keep the merged badge in the sidebar">${esc(app.picks.note)}</textarea></div></div>
      <div class="prow"><h3>Message</h3><div><pre id="pick-text">${esc(picksText())}</pre><div class="copyrow"><button class="btn primary" data-act="copy-picks">${icon('copy')}Copy for Claude</button><button class="btn ghost" data-act="rec-picks">Use Claude’s picks</button><span class="subtle" id="copy-state" aria-live="polite"></span></div></div></div>
    </div>`;
}

/* ───────────────────────── Events ───────────────────────── */

document.addEventListener('click', (ev) => {
  const topicBtn = ev.target.closest('[data-topic]');
  if (topicBtn) { app.topic = topicBtn.dataset.topic; renderPage(); return; }
  const varBtn = ev.target.closest('[data-variant]');
  if (varBtn) {
    app.variant[app.topic] = varBtn.dataset.variant;
    const mod = MODULES[app.topic];
    if (mod.state.menu !== undefined) mod.state.menu = mod === T2 ? '' : null;
    if (mod.state.ask !== undefined) mod.state.ask = null;
    if (mod === T2) Object.assign(T2.state, { open: true, step: 1 });
    renderPage();
    return;
  }
  const pickBtn = ev.target.closest('[data-pick]');
  if (pickBtn) { app.picks[app.topic] = pickBtn.dataset.pick; savePicks(); renderTopics(); renderNotes(); return; }
  const actEl = ev.target.closest('[data-act]');
  if (actEl?.dataset.act === 'copy-picks') {
    navigator.clipboard.writeText(picksText()).then(
      () => { $('#copy-state').textContent = 'Copied. Paste it in the Claude session.'; },
      (error) => { console.warn('copy failed', error); $('#copy-state').textContent = 'Copy was blocked: select the text above.'; },
    );
    return;
  }
  if (actEl?.dataset.act === 'rec-picks') {
    for (const t of TOPICS) app.picks[t.id] = t.rec;
    savePicks();
    renderPage();
    return;
  }
  const mod = MODULES[app.topic];
  if (!mod) return;
  if (actEl && $('#win')?.contains(actEl)) { mod.handle(actEl.dataset.act, actEl, ev); return; }
  // A click anywhere else in the window closes menus and popovers.
  if ($('#win')?.contains(ev.target)) {
    const s = mod.state;
    if (s.menu || s.ask) {
      if (ev.target.closest('.menu, .pop, .dialog')) return;
      s.menu = mod === T2 ? '' : null;
      s.ask = null;
      mod.render();
    }
  }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.pickfor) { app.picks[el.dataset.pickfor] = el.value; savePicks(); renderTopics(); $('#pick-text').textContent = picksText(); }
});
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'pick-note') { app.picks.note = ev.target.value; savePicks(); $('#pick-text').textContent = picksText(); return; }
  MODULES[app.topic]?.input?.(ev.target);
});
document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  MODULES[app.topic]?.submit?.(ev.target);
});
document.addEventListener('keydown', (ev) => MODULES[app.topic]?.key?.(ev));
document.addEventListener('pointerdown', (ev) => {
  const x = ev.target.closest('[data-act="tab-x"]');
  if (x && app.topic === 'close') T3.holdStart(x);
});
document.addEventListener('pointerup', () => { if (app.topic === 'close') T3.holdEnd(); });
document.addEventListener('pointerleave', (ev) => { if (app.topic === 'close' && ev.target === T3.state.hold?.el) T3.holdEnd(); }, true);
window.addEventListener('hashchange', () => { readHash(); if (app.topic === 'new') Object.assign(T2.state, { open: true, step: 1 }); renderPage(); });

readHash();
renderPage();
