// Prototype of Omnia's own worktrees dialog. Two tabs (worktrees, branches), one list, one right side: what is chosen, or the step
// you are in (new, remove, rename). Every menu entry opens this dialog at a step.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ico = (id, cls = '') => `<svg class="ico ${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const state = (s) => `<svg class="ico s-${s}" role="img" aria-label="${STATE_WORDS[s]}"><use href="#s-${s}"/></svg>`;
const STATE_WORDS = { needs: 'needs you', working: 'working', done: 'done', idle: 'idle' };
const URGENCY = ['needs', 'working', 'done', 'idle'];
const REMOVE_MS = 700;
// The two kinds. A worktree is a folder with a branch checked out in it; a branch here has no folder.
const KINDS = {
  worktree: { icon: 'i-folder', label: 'Worktrees', hint: 'folders with a branch checked out', none: 'No worktrees yet.' },
  branch: { icon: 'i-branch', label: 'Branches', hint: 'not checked out in any folder', none: 'Every branch has a worktree.' },
};
const KIND_IDS = Object.keys(KINDS);

let items = makeItems();
let current = 'omnia-v2'; // the space on the stage
const ui = { chosen: 'main', ticked: new Set(), step: 'info', filter: '', name: '', from: 'main', tab: 'worktree', kind: 'worktree', alsoBranch: false, busy: new Set(), said: null, fetched: '2 min ago', scene: 'normal' };

const find = (b) => items.find((i) => i.b === b);
const folderOf = (i) => (i.isMain ? '~/Code/gh44-omnia' : `${HOME_WT}/${i.dir ?? i.b}`);
const isMerged = (i) => i.pr?.s === 'merged';
const isSafe = (i) => !i.isMain && !i.files.length && !i.agents.some((a) => a.s === 'working' || a.s === 'needs') && (isMerged(i) || i.unpushed === 0);
const kindOf = (i) => (i.hasFolder ? 'worktree' : 'branch');
const isCleanable = (i) => i.hasFolder && !i.isOpen && isMerged(i) && isSafe(i);
const toBranch = (s) => s.trim().replace(/\s+/g, '-').replace(/[~^:?*[\]\\]+|\.\.+/g, '').replace(/^[-/.]+|[/.]+$/g, '');
const hitsOf = (kind) => {
  const f = ui.filter.trim().toLowerCase();
  return items.filter((i) => kindOf(i) === kind && (!f || i.b.toLowerCase().includes(f) || (i.pr && `#${i.pr.n}`.includes(f)))).sort((a, z) => Number(z.isOpen) - Number(a.isOpen) || Number(isCleanable(a)) - Number(isCleanable(z)));
};
const shown = () => hitsOf(ui.tab);
const otherTab = () => KIND_IDS.find((k) => k !== ui.tab);
const canCreate = () => { const n = toBranch(ui.filter); return Boolean(n) && !ui.filter.startsWith('#') && !find(n); };
const CREATE = { worktree: '+worktree', branch: '+branch' };
const createKind = () => KIND_IDS.find((k) => CREATE[k] === ui.chosen);
const rowIds = () => [...shown().map((i) => i.b), ...(canCreate() ? [CREATE[ui.tab]] : [])];

/* ── The list ── */
// A row says one thing: what stands in the way of removing it, else how its PR ended or its number.
// The PR's state and how far behind it is are on the right side.
const LIVE = ['needs', 'working', 'done'];
const factOf = (i) => {
  if (ui.busy.has(i.b)) return { text: 'Removing…' };
  if (i.files.length) return { text: `${i.files.length} changed`, cls: 'files' };
  if (i.unpushed && !isMerged(i)) return { text: `${i.unpushed} not pushed`, cls: 'files' };
  if (isMerged(i) && !isCleanable(i)) return { text: 'merged', cls: 'pr-merged' };
  if (i.pr) return { text: i.pr.s === 'closed' ? 'PR closed' : `#${i.pr.n}` };
  return { text: '' };
};
const rowHtml = (i) => {
  const live = LIVE.find((s) => i.agents.some((a) => a.s === s));
  const isBusy = ui.busy.has(i.b);
  const isTicked = ui.ticked.has(i.b);
  const fact = factOf(i);
  const mark = isBusy ? ico('i-sync', 'is-busy') : ico(KINDS[kindOf(i)].icon);
  return `<div class="row ${i.hasFolder ? '' : 'no-folder'} ${i.isMain ? '' : 'can-tick'} ${isTicked ? 'is-ticked' : ''} ${isBusy ? 'is-leaving' : ''}" role="option" id="row-${esc(i.b)}" data-row="${esc(i.b)}" aria-selected="${ui.ticked.size ? isTicked : ui.chosen === i.b}">
    <span><span class="mark">${mark}</span>${i.isMain ? '' : `<span class="tick" data-tick="${esc(i.b)}" title="Select, or ⌘ click the row">${ico('i-check')}</span>`}</span>
    <span class="who"><span class="name cut" title="${esc(i.b)}${i.isOpen ? ', open as a space' : ''}">${esc(i.b)}</span>${live && !isBusy ? state(live) : ''}</span>
    <span class="fact ${fact.cls ?? ''}">${fact.text}</span></div>`;
};
// Worktrees come in three groups; an action on a whole group sits on its heading.
const GROUPS = { open: 'Open', shut: 'Not open', merged: 'Merged' };
const groupOf = (i) => (i.isOpen ? 'open' : isCleanable(i) ? 'merged' : 'shut');
const headHtml = (g) => `<div class="group" role="presentation"><h2>${GROUPS[g]}</h2>${g === 'merged' ? '<button class="link" data-act="cleanup" title="Remove all merged worktrees">Clean up</button>' : ''}</div>`;
const renderTabs = () => {
  const isLoading = ui.scene === 'loading';
  $('tabs').innerHTML = KIND_IDS.map((k) => `<button class="tab" role="tab" id="tab-${k}" data-act="tab-${k}" aria-selected="${k === ui.tab}" aria-controls="list" title="${KINDS[k].label}: ${KINDS[k].hint} (← →)">${ico(KINDS[k].icon)}${KINDS[k].label}${isLoading ? '' : `<span>${hitsOf(k).length}</span>`}</button>`).join('');
  $('tab-acts').innerHTML = `<button class="btn new" data-act="new-${ui.tab}" ${isLoading ? 'disabled' : ''}>${ico('i-plus')}New ${ui.tab}</button>`;
  $('list').setAttribute('aria-label', KINDS[ui.tab].label);
};
const renderList = () => {
  const rows = shown();
  $('list').classList.toggle('has-ticks', ui.ticked.size > 0);
  const k = ui.tab;
  const others = ui.filter.trim() ? hitsOf(otherTab()).length : 0;
  $('list').innerHTML = rows.map((i, n) => (k === 'worktree' && (!n || groupOf(rows[n - 1]) !== groupOf(i)) ? headHtml(groupOf(i)) : '') + rowHtml(i)).join('')
    + (canCreate() ? `<div class="row is-create" role="option" id="row-${CREATE[k]}" data-row="${CREATE[k]}" aria-selected="${ui.chosen === CREATE[k]}">${ico('i-plus')}<span class="cut">New ${k} <span class="name">${esc(toBranch(ui.filter))}</span></span></div>` : '')
    + (!rows.length && !canCreate() ? `<p class="note none">${ui.filter.trim() ? `Nothing in ${KINDS[k].label} matches.` : KINDS[k].none}</p>` : '')
    + (others ? `<p class="note none"><button class="link" data-act="other-tab">${others} ${others === 1 ? 'match' : 'matches'} in ${KINDS[otherTab()].label}</button></p>` : '');
  $('filter').setAttribute('aria-activedescendant', `row-${ui.chosen}`);
  document.getElementById(`row-${ui.chosen}`)?.scrollIntoView({ block: 'nearest' });
};

/* ── The right side ── */
const actHtml = ({ act, icon, label, note = '', cls = '', title = '', isOff = false }) => `<button class="${cls}" data-act="${act}" title="${esc(title)}" ${isOff ? 'disabled' : ''}>${ico(icon)}<span>${label}</span><small>${note}</small></button>`;
// Only what helps choose an action. A list that can grow (files, agents) stays out of here.
const infoHtml = (i) => {
  const lead = i.isMain ? 'Main checkout' : i.isOpen ? 'Worktree, open' : i.hasFolder ? 'Worktree, not open' : 'Branch, no folder';
  const go = i.isOpen ? 'Go to space' : i.hasFolder ? 'Open as a space' : 'Create worktree';
  const work = [
    i.hasFolder && actHtml({ act: 'agent', icon: 'i-plus', label: 'New agent…' }),
    i.pr && actHtml({ act: 'pr', icon: 'i-pr', label: 'Open PR', note: `#${i.pr.n} <span class="pr-${i.pr.s}">${i.pr.s}</span>` }),
    i.hasFolder && !i.isMain && i.behind > 0 && actHtml({ act: 'update', icon: 'i-merge', label: 'Merge main in', note: i.files.length ? 'commit first' : `${i.behind} behind`, isOff: i.files.length > 0 }),
  ];
  const place = [
    i.hasFolder && actHtml({ act: 'copy', icon: 'i-copy', label: 'Copy path', title: folderOf(i) }),
    i.hasFolder && actHtml({ act: 'finder', icon: 'i-folder', label: 'Show in Finder' }),
    !i.isMain && actHtml({ act: 'rename', icon: 'i-pencil', label: 'Rename branch…' }),
  ];
  const end = [!i.isMain && actHtml({ act: 'remove', icon: 'i-trash', label: i.hasFolder ? 'Remove worktree…' : 'Delete branch…', note: '<kbd>⌘⌫</kbd>', cls: 'danger' })];
  const groups = [work, place, end].map((g) => g.filter(Boolean).join('')).filter(Boolean);
  return `<h2 class="mono">${esc(i.b)}</h2><p class="lead">${lead} · last commit ${i.when}</p>
  <button class="btn primary wide" data-act="open">${go}</button>
  <div class="more">${groups.join('<hr>')}</div>`;
};

const nameProblem = ({ name, own = null }) => (name && name !== own && find(name) ? `${name} already exists.` : '');
// New work starts from main or a plain branch, never from another worktree's work in progress.
const canStartFrom = (i) => i.isMain || !i.hasFolder;
const newHtml = () => {
  const name = toBranch(ui.name);
  const isWorktree = ui.kind === 'worktree';
  return `<form data-form="new" style="display:contents"><h2>New ${ui.kind}</h2><p class="lead">${isWorktree ? 'A new branch in its own folder, opened as a space.' : 'Only a branch. Give it a worktree when you start on it.'}</p>
  <label class="formrow">Branch name<span class="field"><input class="mono" id="new-name" value="${esc(ui.name)}" autocomplete="off" spellcheck="false" aria-describedby="new-note"></span></label>
  <p class="note" id="new-note"></p>
  <label class="formrow">Start from<select id="new-from">${items.filter(canStartFrom).map((i) => `<option ${i.b === ui.from ? 'selected' : ''}>${esc(i.b)}</option>`).join('')}</select></label>
  <div class="end"><button type="button" class="btn quiet" data-act="back">Cancel</button>${isWorktree ? `<button type="button" class="btn" data-needs-name data-act="create-agent" ${name ? '' : 'disabled'}>Create, then agent…</button>` : ''}<button type="submit" class="btn primary" data-needs-name ${name ? '' : 'disabled'}>Create</button></div></form>`;
};
const renderNewNote = () => {
  const name = toBranch(ui.name);
  const taken = find(name);
  const problem = ui.kind === 'worktree' && taken && !taken.hasFolder ? `${name} is already a branch. Choose it in the list to give it a worktree.` : nameProblem({ name });
  $('new-note').textContent = problem || (ui.kind === 'branch' ? 'No folder is made.' : name ? `${HOME_WT}/${name}` : 'The folder takes the same name.');
  $('new-note').classList.toggle('bad', Boolean(problem));
  $('detail').querySelectorAll('[data-needs-name]').forEach((b) => { b.disabled = !name || Boolean(problem); });
};

const renameHtml = (i) => `<form data-form="rename" style="display:contents"><h2>Rename branch</h2><p class="lead">The folder and its agents stay where they are.</p>
  <label class="formrow">Branch name<span class="field"><input class="mono" id="rename-name" value="${esc(i.b)}" autocomplete="off" spellcheck="false"></span></label>
  <p class="note bad" id="rename-note" role="alert"></p>
  ${i.pr ? `<p class="note">#${i.pr.n} keeps the old name on GitHub.</p>` : ''}
  <div class="end"><button type="button" class="btn quiet" data-act="back">Cancel</button><button type="submit" class="btn primary">Rename</button></div></form>`;

const isBranchLoss = (i) => i.unpushed > 0 && !isMerged(i);
// True when removing it, as asked right now, loses work for good.
const losesWork = (i) => i.files.length > 0 || ((ui.alsoBranch || !i.hasFolder) && isBranchLoss(i));
const ledger = ({ title, rows, cls = '' }) => (rows.length ? `<div class="ledger"><h3 class="${cls}">${title}</h3><ul>${rows.map((r) => `<li>${r.mark ?? ico(r.icon)}<span>${r.html}</span></li>`).join('')}</ul></div>` : '');
// Removing asks one question. The red box shows only when work would be lost.
const getAgentsText = (i) => URGENCY.map((x) => [i.agents.filter((a) => a.s === x).length, STATE_WORDS[x]]).filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(', ');
const warnHtml = (i) => [
  i.files.length ? `<p class="warn lost">${ico('s-needs')}<span><b>${count(i.files.length, 'uncommitted file')}</b> will be lost</span></p>` : '',
  i.agents.length ? `<p class="warn">${ico('i-x')}<span>Ends <b>${count(i.agents.length, 'agent')}</b> (${getAgentsText(i)})</span></p>` : '',
].join('');
const keepText = (i) => `Deletes the folder, with ignored files like .env. The branch${i.ahead ? ` and its ${count(i.ahead, 'commit')}` : ''} stay${i.ahead ? '' : 's'}.`;
const bothText = (i) => (isBranchLoss(i) ? `<span class="lost">${count(i.unpushed, 'commit')} not pushed will be lost.</span>` : isMerged(i) ? 'The branch is already merged.' : 'All its commits are pushed.');
const askHtml = (i) => `<h2>${i.hasFolder ? 'Remove this worktree?' : 'Delete this branch?'}</h2><p class="lead mono">${esc(i.b)}</p>`;
const confirmHtml = (i) => {
  const verb = !i.hasFolder ? 'Delete branch' : ui.alsoBranch ? 'Remove both' : 'Remove worktree';
  return `<div class="end"><button class="btn quiet" data-act="back">Cancel</button><button class="btn ${losesWork(i) ? 'danger' : 'primary'}" data-act="confirm">${verb}</button></div>`;
};
const removeHtml = (i) => {
  const option = ({ value, title, text }) => `<label class="pick"><input type="radio" name="also" value="${value}" ${ui.alsoBranch === (value === 'both') ? 'checked' : ''}><span><b>${title}</b><small>${text}</small></span></label>`;
  return `${askHtml(i)}${warnHtml(i)}
  ${i.hasFolder ? `<div class="picks" role="radiogroup" aria-label="What to remove">${option({ value: 'keep', title: 'Only the worktree', text: keepText(i) })}${option({ value: 'both', title: 'Worktree and branch', text: bothText(i) })}</div>` : `<p class="warn">${ico('i-branch')}<span>${bothText(i)}</span></p>`}
  ${confirmHtml(i)}`;
};

const whyKept = (i) => (i.files.length ? `${count(i.files.length, 'changed file')}` : i.agents.some((a) => a.s === 'working' || a.s === 'needs') ? 'agents still running' : `${count(i.unpushed, 'commit')} not pushed`);
const bulkHtml = () => {
  const all = [...ui.ticked].map(find).filter(Boolean);
  const go = all.filter(isSafe);
  const keep = all.filter((i) => !isSafe(i));
  return `<h2>${all.length} selected</h2><p class="lead">Only what has nothing to lose goes.</p>
  ${ledger({ title: `Goes away (${go.length})`, rows: go.map((i) => ({ icon: KINDS[kindOf(i)].icon, html: `<b class="mono">${esc(i.b)}</b>${i.pr ? ` #${i.pr.n} ${i.pr.s}` : ''}` })) })}
  ${ledger({ title: `Kept (${keep.length})`, rows: keep.map((i) => ({ icon: 'i-check', html: `<b class="mono">${esc(i.b)}</b> ${whyKept(i)}` })) })}
  ${go.some((i) => i.hasFolder) ? `<label class="check"><input type="checkbox" id="also" ${ui.alsoBranch ? 'checked' : ''}>Delete their branches too</label>` : ''}
  <div class="end"><button class="btn quiet" data-act="untick">Clear selection</button><button class="btn primary" data-act="confirm-all" ${go.length ? '' : 'disabled'}>Remove ${go.length}</button></div>`;
};

const renderDetail = () => {
  const i = find(ui.chosen);
  const el = $('detail');
  if (ui.step === 'new') { el.innerHTML = newHtml(); renderNewNote(); return; }
  if (ui.ticked.size) { el.innerHTML = bulkHtml(); return; }
  const making = createKind();
  if (making) {
    const isWorktree = making === 'worktree';
    el.innerHTML = `<h2 class="mono">${esc(toBranch(ui.filter))}</h2><p class="lead kind">${ico(KINDS[making].icon)}${isWorktree ? 'New branch from main, in its own folder' : 'New branch from main, no folder'}</p><div class="acts"><button class="btn primary" data-act="create-typed">${isWorktree ? 'Create and open' : 'Create branch'}</button><button class="btn" data-act="new-typed">More options…</button></div>`;
    return;
  }
  if (!i) { el.innerHTML = ''; return; }
  switch (ui.step) {
    case 'rename': el.innerHTML = renameHtml(i); return;
    case 'remove': el.innerHTML = removeHtml(i); return;
    default: el.innerHTML = infoHtml(i);
  }
};

const enterWord = () => { const i = find(ui.chosen); return createKind() ? 'create' : i?.isOpen ? 'go to space' : i && !i.hasFolder ? 'create worktree' : 'open'; };
const renderFoot = () => {
  if (ui.scene === 'no-repo') { $('foot').innerHTML = '<span class="grow"></span><span><kbd>esc</kbd>close</span>'; return; }
  if (!ui.said && (ui.step !== 'info' || ui.ticked.size)) {
    $('foot').innerHTML = `${ui.step === 'new' || ui.step === 'rename' ? `<span><kbd>↵</kbd>${ui.step === 'new' ? 'create' : 'rename'}</span>` : ''}<span class="grow"></span><span><kbd>esc</kbd>${ui.step === 'info' ? 'clear selection' : 'back'}</span>`;
    return;
  }
  $('foot').innerHTML = ui.said
    ? `<span>${esc(ui.said.text)}</span>${ui.said.undo ? '<button class="link" data-act="undo">Undo</button>' : ''}${ui.said.branch ? '<button class="link" data-act="show-branch">Show the branch</button>' : ''}`
    : `<span><kbd>↵</kbd>${enterWord()}</span><span class="grow"></span><span><kbd>esc</kbd>${ui.filter ? 'clear search' : 'close'}</span>`;
};
const renderScene = () => {
  const isBlank = ui.scene === 'no-repo';
  $('body').hidden = isBlank; $('blank').hidden = !isBlank; $('fetch').hidden = isBlank; $('tabs').hidden = isBlank;
  $('blank').innerHTML = '<h2>Not a git repository</h2><p>~/Code/gh44-omnia has no git history, so there are no branches or worktrees to manage.</p><button class="btn" data-act="init">Run git init</button>';
  $('fetch').title = `Fetched ${ui.fetched}. Fetch again`;
  if (ui.scene !== 'loading') return false;
  $('list').innerHTML = [150, 190, 120, 170, 140].map((w) => `<div class="row"><span></span><span class="skel" style="width:${w}px"></span></div>`).join('');
  $('detail').innerHTML = '<div class="skel" style="width:60%;height:14px"></div><div class="skel" style="width:85%;margin-top:12px"></div><div class="skel" style="width:45%;margin-top:32px"></div>';
  return true;
};
const render = () => { renderTree(); renderTabs(); if (!renderScene()) { renderList(); renderDetail(); } renderFoot(); };

/* ── Actions ── */
const say = (text, undo = null) => { ui.said = { text, undo }; };
const focusStep = () => {
  const el = { new: $('new-name'), rename: $('rename-name') }[ui.step];
  if (el) { el.focus(); el.select(); return; }
  if (ui.step === 'remove') { const i = find(ui.chosen); $('detail').querySelector(losesWork(i) ? '[data-act="back"]' : '[data-act="confirm"]').focus(); return; }
  $('filter').focus();
};
const toStep = (step) => {
  if (step === 'remove' && ui.busy.has(ui.chosen)) return;
  ui.step = step; ui.said = null;
  if (step !== 'new') ui.ticked.clear();
  if (step === 'remove') ui.alsoBranch = isMerged(find(ui.chosen));
  render(); focusStep();
};
const choose = (b) => { ui.chosen = b; ui.step = 'info'; ui.ticked.clear(); ui.said = null; render(); };
const firstRow = () => (ui.tab === 'worktree' && !ui.filter.trim() ? current : rowIds()[0] ?? '');
const toTab = (kind) => { ui.tab = kind; choose(firstRow()); $('list').scrollTop = 0; $('filter').focus(); };
const reveal = (b) => { ui.filter = ''; $('filter').value = ''; ui.tab = kindOf(find(b)); choose(b); };
const toggleTick = (b) => {
  if (!find(b) || find(b).isMain) return;
  if (!ui.ticked.delete(b)) ui.ticked.add(b);
  ui.step = 'info'; ui.said = null; ui.alsoBranch = [...ui.ticked].every((x) => isMerged(find(x)));
  render(); $('filter').focus();
};
const showSpace = (b, line) => { current = b; $('dlg').close(); renderStage(line); renderTree(); };
const handleOpen = () => {
  const i = find(ui.chosen);
  if (!i) return;
  const line = i.isOpen ? '' : i.hasFolder ? `opened ${folderOf(i)}` : `created ${folderOf(i)}`;
  i.hasFolder = true; i.isOpen = true;
  showSpace(i.b, line);
};
const create = ({ name, from, isAgent, kind }) => {
  const base = find(from);
  if (kind === 'branch') {
    items.push({ b: name, hasFolder: false, isOpen: false, files: [], ahead: base.ahead, behind: base.behind, unpushed: 0, pr: null, agents: [], when: base.when });
    reveal(name); $('filter').focus();
    say(`Created branch ${name} from ${from}.`); renderFoot();
    return;
  }
  items.splice(1, 0, { b: name, hasFolder: true, isOpen: true, files: [], ahead: base.ahead, behind: base.behind, unpushed: 0, pr: null, agents: [], when: base.when });
  showSpace(name, `created ${HOME_WT}/${name} from ${from}${isAgent ? '\n(New work opens here, with this worktree picked)' : ''}`);
};
const removeMany = (list) => {
  const before = structuredClone(items);
  const wasCurrent = current;
  const order = shown().map((i) => i.b);
  const at = Math.min(...list.map((i) => order.indexOf(i.b)));
  const isLossless = !list.some(losesWork);
  const { alsoBranch } = ui;
  const [one] = list;
  const said = list.length > 1 ? `Removed ${one.hasFolder ? count(list.length, 'worktree') : `${list.length} branches`}.`
    : !one.hasFolder ? `Deleted branch ${one.b}.` : alsoBranch ? `Removed worktree and branch ${one.b}.` : `Removed the worktree. ${one.b} is now in Branches.`;
  list.forEach((i) => ui.busy.add(i.b));
  ui.ticked.clear(); ui.step = 'info'; ui.said = null; render(); $('filter').focus();
  setTimeout(() => {
    for (const i of list) {
      ui.busy.delete(i.b);
      if (alsoBranch || !i.hasFolder) items = items.filter((x) => x.b !== i.b);
      else Object.assign(i, { hasFolder: false, isOpen: false, files: [], agents: [] });
      if (current === i.b) current = 'main';
    }
    const left = shown().map((i) => i.b);
    if (!left.includes(ui.chosen)) ui.chosen = left[Math.min(at, left.length - 1)] ?? '';
    say(said, isLossless ? () => { items = before; current = wasCurrent; reveal(list[0].b); } : null);
    if (list.length === 1 && find(one.b)) ui.said.branch = one.b;
    renderStage(); render();
  }, REMOVE_MS);
};

const startNew = (kind) => { ui.kind = kind; ui.name = canCreate() ? toBranch(ui.filter) : ''; ui.ticked.clear(); toStep('new'); };
const ACTS = {
  'tab-worktree': () => toTab('worktree'),
  'tab-branch': () => toTab('branch'),
  'other-tab': () => { ui.tab = otherTab(); choose(rowIds()[0] ?? ''); $('filter').focus(); },
  'show-branch': () => { reveal(ui.said.branch); $('filter').focus(); },
  open: handleOpen,
  agent: () => { const i = find(ui.chosen); i.hasFolder = true; i.isOpen = true; showSpace(i.b, '(New work opens here, with this worktree picked)'); },
  back: () => toStep('info'),
  rename: () => toStep('rename'),
  remove: () => toStep('remove'),
  confirm: () => removeMany([find(ui.chosen)]),
  'confirm-all': () => removeMany([...ui.ticked].map(find).filter(isSafe)),
  untick: () => { ui.ticked.clear(); render(); $('filter').focus(); },
  cleanup: () => { ui.ticked = new Set(items.filter((i) => isCleanable(i)).map((i) => i.b)); ui.alsoBranch = true; ui.step = 'info'; ui.said = null; render(); $('detail').querySelector('[data-act="confirm-all"]').focus(); },
  update: () => { const i = find(ui.chosen); i.behind = 0; i.ahead += 1; i.unpushed += 1; say(`Merged main into ${i.b}. Not pushed yet.`); render(); $('filter').focus(); },
  copy: () => { navigator.clipboard?.writeText(folderOf(find(ui.chosen))).catch(() => {}); say('Path copied.'); renderFoot(); },
  finder: () => { say('Opens Finder in the app.'); renderFoot(); },
  pr: () => { say('Opens the PR on GitHub in the app.'); renderFoot(); },
  undo: () => { ui.said.undo(); say('Put back. Agents that ended stay in Recently closed.'); renderStage(); render(); $('filter').focus(); },
  'create-typed': () => create({ name: toBranch(ui.filter), from: 'main', isAgent: false, kind: createKind() }),
  'create-agent': () => create({ name: toBranch(ui.name), from: ui.from, isAgent: true, kind: 'worktree' }),
  'new-typed': () => startNew(createKind()),
  'new-worktree': () => startNew('worktree'),
  'new-branch': () => startNew('branch'),
  init: () => { ui.scene = 'only-main'; $('scene').value = ui.scene; setScene(); },
};
const handleEnter = () => (createKind() ? ACTS['create-typed']() : handleOpen());

const openDialog = ({ chosen = current, step = 'info' } = {}) => {
  Object.assign(ui, { chosen, tab: kindOf(find(chosen)), step: 'info', filter: '', name: '', kind: 'worktree', from: 'main', said: null });
  ui.ticked.clear(); $('filter').value = '';
  render();
  if (!$('dlg').open) $('dlg').showModal();
  $('dlg').append($('controls')); // the page behind a modal takes no clicks
  $('list').scrollTop = 0;
  if (step === 'info') $('filter').focus(); else toStep(step);
};
const setScene = () => {
  ui.scene = $('scene').value;
  items = ui.scene === 'only-main' ? makeItems().slice(0, 1) : makeItems();
  current = ui.scene === 'only-main' ? 'main' : 'omnia-v2';
  renderStage(); openDialog();
};

$('dlg').addEventListener('click', (e) => {
  if (e.target === $('dlg')) { $('dlg').close(); return; }
  const act = e.target.closest('[data-act]');
  if (act) { ACTS[act.dataset.act](); return; }
  const tick = e.target.closest('[data-tick]');
  const row = e.target.closest('[data-row]');
  if (!row || ui.busy.has(row.dataset.row)) return;
  if (tick || e.metaKey || e.ctrlKey) toggleTick(row.dataset.row);
  else { choose(row.dataset.row); $('filter').focus(); }
});
$('list').addEventListener('dblclick', (e) => { if (e.target.closest('[data-row]') && !e.target.closest('[data-tick]')) handleEnter(); });
$('list').addEventListener('mousedown', (e) => { if (!e.target.closest('button')) e.preventDefault(); });
$('dlg').addEventListener('change', (e) => {
  if (e.target.id === 'also') { ui.alsoBranch = e.target.checked; renderDetail(); $('also').focus(); }
  if (e.target.name === 'also') { ui.alsoBranch = e.target.value === 'both'; renderDetail(); $('detail').querySelector('input:checked').focus(); }
  if (e.target.id === 'new-from') ui.from = e.target.value;
});
$('dlg').addEventListener('input', (e) => {
  if (e.target.id === 'new-name') { ui.name = e.target.value; renderNewNote(); }
  if (e.target.id === 'rename-name') $('rename-note').textContent = nameProblem({ name: toBranch(e.target.value), own: ui.chosen });
});
$('dlg').addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.dataset.form === 'new') { create({ name: toBranch(ui.name), from: ui.from, isAgent: false, kind: ui.kind }); return; }
  const name = toBranch($('rename-name').value);
  if (!name || nameProblem({ name, own: ui.chosen })) return;
  const i = find(ui.chosen); const old = i.b;
  if (current === old) current = name;
  i.dir ??= old; i.b = name; ui.chosen = name; toStep('info'); if (old !== name) { say(`Renamed ${old} to ${name}.`); renderFoot(); } renderStage();
});
// On keydown, not cancel: Chrome closes a dialog that refuses cancel twice.
$('dlg').addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (ui.step !== 'info') toStep('info');
  else if (ui.ticked.size) ACTS.untick();
  else if (ui.filter) { ui.filter = ''; $('filter').value = ''; choose(firstRow()); }
  else $('dlg').close();
});
$('filter').addEventListener('input', () => { ui.filter = $('filter').value; choose(rowIds()[0] ?? ''); });
$('filter').addEventListener('keydown', (e) => {
  if (ui.scene === 'loading') return;
  if (e.key === 'Enter') { e.preventDefault(); if (ui.ticked.size) $('detail').querySelector('[data-act="confirm-all"]').focus(); else handleEnter(); return; }
  if (e.key === 'Backspace' && e.metaKey && !ui.filter && find(ui.chosen) && !find(ui.chosen).isMain) { e.preventDefault(); toStep('remove'); return; }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !ui.filter) { e.preventDefault(); toTab(otherTab()); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const ids = rowIds(); if (!ids.length) return;
  choose(ids[(ids.indexOf(ui.chosen) + (e.key === 'ArrowDown' ? 1 : ids.length - 1)) % ids.length]);
});
$('close').addEventListener('click', () => $('dlg').close());
$('fetch').addEventListener('click', () => { ui.fetched = 'just now'; say('Fetched just now.'); renderScene(); if (ui.scene !== 'loading') render(); });

/* ── The window behind: sidebar rows and their right-click menu ── */
function renderTree() {
  const row = ({ i, isRepo }) => `<button class="srow ${isRepo ? '' : 'is-kid'} ${i.b === current ? 'is-current' : ''}" data-space="${esc(i.b)}" aria-haspopup="menu">${isRepo ? '<span class="tile"></span>' : ico('i-branch')}<span class="cut">${isRepo ? 'gh44-omnia' : esc(i.b)}</span></button>`;
  $('tree').innerHTML = items.filter((i) => i.isOpen).map((i) => row({ i, isRepo: Boolean(i.isMain) })).join('');
}
function renderStage(line = '') {
  $('stage-head').innerHTML = `${ico('i-branch')}<span class="mono">${esc(current)}</span>`;
  $('stage-term').textContent = `${line ? `${line}\n` : ''}~ ${folderOf(find(current))}\n❯ `;
}
let menuFrom = null;
const closeMenu = () => { $('menu').hidden = true; menuFrom?.classList.remove('is-target'); };
$('tree').addEventListener('contextmenu', (e) => {
  const at = e.target.closest('[data-space]'); if (!at) return;
  e.preventDefault(); closeMenu(); menuFrom = at; at.classList.add('is-target');
  const b = at.dataset.space;
  const entry = ({ icon, label, go, cls = '' }) => `<button role="menuitem" class="${cls}" data-go="${go}">${ico(icon)}${label}</button>`;
  $('menu').innerHTML = [entry({ icon: 'i-plus', label: 'New agent…', go: '' }), entry({ icon: 'i-plus', label: 'New tab', go: '' }), '<hr>',
    entry({ icon: 'i-branch', label: 'Worktrees and branches…', go: 'info' }),
    b === 'main' ? entry({ icon: 'i-plus', label: 'New worktree…', go: 'new' }) : entry({ icon: 'i-trash', label: 'Remove worktree…', go: 'remove' }),
    '<hr>', entry({ icon: 'i-pencil', label: 'Rename…', go: '' }), entry({ icon: 'i-x', label: 'Close space', go: '', cls: 'danger' })].join('');
  $('menu').dataset.space = b; $('menu').hidden = false;
  const box = at.getBoundingClientRect();
  const m = $('menu').getBoundingClientRect();
  $('menu').style.left = `${Math.min(e.clientX || box.left + 24, innerWidth - m.width - 8)}px`;
  $('menu').style.top = `${Math.min(e.clientY || box.bottom, innerHeight - m.height - 8)}px`;
  $('menu').querySelector('button').focus();
});
$('tree').addEventListener('click', (e) => { const at = e.target.closest('[data-space]'); if (at) { current = at.dataset.space; renderStage(); renderTree(); } });
$('menu').addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (!b) return; closeMenu(); if (b.dataset.go) openDialog({ chosen: $('menu').dataset.space, step: b.dataset.go }); });
$('menu').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeMenu(); menuFrom.focus(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const all = [...$('menu').querySelectorAll('button')];
  all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
});
document.addEventListener('pointerdown', (e) => { if (!$('menu').contains(e.target)) closeMenu(); });
$('dlg').addEventListener('close', () => document.body.append($('controls')));
$('scene').addEventListener('change', setScene);
$('theme').addEventListener('change', () => { document.documentElement.dataset.theme = $('theme').value; });

renderStage();
openDialog({ chosen: 'fix-new-agent-focus' });
