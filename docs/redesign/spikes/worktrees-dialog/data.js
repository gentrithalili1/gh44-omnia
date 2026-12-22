// Stand-in repo, from the Desk demo plus what a week leaves behind. Nothing here runs git.
// files: uncommitted; unpushed: commits on no remote; hasFolder: a worktree exists; isOpen: it is a space.
const HOME_WT = '~/.herdr/worktrees/gh44-omnia';
const makeItems = () => [
  { b: 'main', isMain: true, hasFolder: true, isOpen: true, files: [], ahead: 0, behind: 0, unpushed: 0, pr: null, agents: [], when: '2h ago' },
  { b: 'omnia-v2', hasFolder: true, isOpen: true, files: ['parts/sidebar.js', 'model/menus.js', 'io/git.js'], ahead: 41, behind: 0, unpushed: 6, pr: { n: 182, s: 'draft' }, agents: [{ n: 'Omnia redesign', s: 'working' }, { n: '2 · clean-view', s: 'needs' }, { n: '3 · task-doc', s: 'working' }], when: 'now' },
  { b: 'fix-new-agent-focus', hasFolder: true, isOpen: true, files: [], ahead: 2, behind: 5, unpushed: 0, pr: { n: 179, s: 'open' }, agents: [{ n: 'fix new-agent focus', s: 'idle' }], when: '1h ago' },
  { b: 'pane-close-undo', hasFolder: true, isOpen: false, files: ['io/undo.js', 'io/paneClose.js'], ahead: 1, behind: 3, unpushed: 1, pr: null, agents: [], when: '2d ago' },
  { b: 'rail-peek-delay', hasFolder: true, isOpen: false, files: [], ahead: 3, behind: 8, unpushed: 0, pr: { n: 176, s: 'open' }, agents: [], when: '4d ago' },
  { b: 'spike-read-view', hasFolder: true, isOpen: false, files: [], ahead: 0, behind: 12, unpushed: 0, pr: { n: 170, s: 'merged' }, agents: [], when: '3d ago' },
  { b: 'layout-recipe', hasFolder: true, isOpen: false, files: [], ahead: 0, behind: 20, unpushed: 0, pr: { n: 171, s: 'merged' }, agents: [], when: '5d ago' },
  { b: 'oncall-sentry', hasFolder: false, isOpen: false, files: [], ahead: 4, behind: 30, unpushed: 4, pr: null, agents: [], when: '2w ago' },
  { b: 'terminals-guidelines', hasFolder: false, isOpen: false, files: [], ahead: 1, behind: 14, unpushed: 0, pr: { n: 165, s: 'closed' }, agents: [], when: '3w ago' },
];
