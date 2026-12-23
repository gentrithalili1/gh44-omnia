/* Stand-in world, from the Desk demo (model/demoData.js) plus the checkouts a real week leaves behind. */
const WT_ROOT = '~/.herdr/worktrees';

function makeRepos() {
  return [
    {
      id: 'omnia', name: 'gh44-omnia', hue: 'var(--seafoam)', root: '~/Code/gh44-omnia', base: 'main',
      items: [
        { b: 'main', isMain: true, open: true, dirty: 0, up: 0, down: 0, pr: null, agents: [], when: '2h' },
        { b: 'omnia-v2', open: true, dirty: 3, up: 41, down: 0, pr: { n: 182, s: 'draft' }, agents: ['working', 'done', 'needs', 'working', 'working'], when: 'now' },
        { b: 'fix-new-agent-focus', open: true, dirty: 0, up: 2, down: 5, pr: { n: 179, s: 'open' }, agents: ['idle'], when: '1h' },
        { b: 'pane-close-undo', open: false, dirty: 2, up: 1, down: 3, pr: null, agents: [], when: '2d' },
        { b: 'spike-read-view', open: false, dirty: 0, up: 0, down: 12, pr: { n: 170, s: 'merged' }, agents: [], when: '3d' },
        { b: 'layout-recipe', open: false, dirty: 0, up: 0, down: 20, pr: { n: 171, s: 'merged' }, agents: [], when: '5d' },
        { b: 'oncall-sentry', noTree: true, open: false, dirty: 0, up: 4, down: 30, pr: { n: 165, s: 'closed' }, agents: [], when: '2w' },
      ],
    },
    {
      id: 'theme', name: 'gh44-theme', hue: 'var(--rose)', root: '~/Code/gh44-theme', base: 'main',
      items: [
        { b: 'main', isMain: true, open: false, dirty: 0, up: 0, down: 2, pr: null, agents: [], when: '1d' },
        { b: 'state-tokens', open: true, dirty: 5, up: 6, down: 3, pr: { n: 44, s: 'open' }, agents: ['working', 'working', 'blocked'], when: 'now' },
        { b: 'contrast-pass', open: false, dirty: 0, up: 0, down: 9, pr: { n: 41, s: 'merged' }, agents: [], when: '1w' },
      ],
    },
    {
      id: 'brain', name: 'gh44-brain', hue: 'var(--sage)', root: '~/Code/gh44-brain', base: 'main',
      items: [
        { b: 'main', isMain: true, open: true, dirty: 1, up: 0, down: 0, pr: null, agents: ['needs'], when: '2m' },
        { b: 'address-review-171', open: true, dirty: 0, up: 0, down: 1, pr: { n: 88, s: 'merged' }, agents: ['done'], when: '20m' },
      ],
    },
  ];
}

function pathOf(repo, it) {
  if (it.noTree) return null;
  if (it.isMain) return repo.root;
  return `${WT_ROOT}/${repo.name}/${it.b}`;
}

/* Where a checkout sits: in a space, on disk only, merged and clean (safe to remove), or a branch with no checkout. */
function groupOf(it) {
  if (it.open) return 'open';
  if (it.noTree) return 'branch';
  if (!it.isMain && it.pr && it.pr.s === 'merged' && !it.dirty) return 'merged';
  return 'disk';
}

const GROUPS = {
  open: { label: 'Open in a space', hint: 'Has a space in Desk' },
  disk: { label: 'On disk', hint: 'A worktree with no space' },
  merged: { label: 'Merged, safe to remove', hint: 'PR merged, no local changes' },
  branch: { label: 'Branches only', hint: 'No worktree yet' },
};

/* Tabs for the close demo. Each tab holds a team or a terminal. */
function makeTabs() {
  return [
    { id: 'omnia', space: 'omnia', name: 'Omnia redesign', kind: 'team', wt: 'omnia-v2', members: [
      { n: 'Omnia redesign', s: 'working', lead: true }, { n: '1 · audit', s: 'done' }, { n: '2 · clean-view', s: 'needs' }, { n: '3 · task-doc', s: 'working' }, { n: '4 · directions', s: 'working' },
    ] },
    { id: 'theme', space: 'theme', name: 'State tokens', kind: 'team', wt: 'state-tokens', members: [
      { n: 'State tokens', s: 'working', lead: true }, { n: '1 · build-states', s: 'working' }, { n: '2 · herdr-theme', s: 'blocked' },
    ] },
    { id: 'tidy', space: 'brain', name: 'learn tidy', kind: 'team', wt: 'main', members: [{ n: 'learn tidy', s: 'needs' }] },
    { id: 'review', space: 'brain', name: 'address-review #171', kind: 'team', wt: 'address-review-171', mergedWt: true, members: [{ n: 'address-review #171', s: 'done' }] },
    { id: 'focus', space: 'omnia', name: 'fix new-agent focus', kind: 'team', wt: 'fix-new-agent-focus', members: [{ n: 'fix new-agent focus', s: 'idle' }] },
    { id: 'decision', space: 'omnia', name: 'omnia-decision', kind: 'shell', port: 4444, members: [{ n: 'omnia-decision', s: 'program', cmd: 'python3 -m http.server 4444' }] },
  ];
}

const SPACES = { omnia: { name: 'gh44-omnia', hue: 'var(--seafoam)' }, theme: { name: 'gh44-theme', hue: 'var(--rose)' }, brain: { name: 'gh44-brain', hue: 'var(--sage)' } };

const STATE_WORD = { working: 'Working', needs: 'Needs you', blocked: 'Blocked', done: 'Done', idle: 'Idle', program: 'Running' };
/* Anything that would lose work or a live process if it ended without asking. */
const IS_LIVE = { working: true, needs: true, blocked: true, program: true, done: false, idle: false };

function slugify(text) {
  const words = text.toLowerCase().replace(/[#@/]/g, ' ').replace(/[^a-z0-9\s-]/g, '').split(/\s+/).filter(Boolean)
    .filter((w) => !['the', 'a', 'an', 'in', 'on', 'of', 'and', 'to', 'for', 'with'].includes(w));
  return words.slice(0, 4).join('-') || 'new-work';
}
