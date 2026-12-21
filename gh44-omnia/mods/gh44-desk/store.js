// Pure, so tests/ can load it.
// Every place Desk keeps state (05 Q6): UI state that survives a restart in shared() under
// omnia.desk.*, and the hc docs for views and tasks (decision T). Parts read and write through
// io/shared.js, which applies these defaults; a change in one part re-renders the others.

export const SHARED_PREFIX = "omnia.desk.";

// name → { key, initial }. `initial` is what a fresh install reads; never mutate it.
export const STORE = {
  // Open Desk tabs, one per team or shell: [{ id, kind: "team" | "shell", root?, term?, focus?, diff? }]
  tabs: { key: "omnia.desk.tabs", initial: [] },
  // The shown tab's id
  active: { key: "omnia.desk.active", initial: null },
  // The right island: "overview" | "changes" | "closed"
  right: { key: "omnia.desk.right", initial: "overview" },
  // Sidebar collapsed to the 56px rail
  collapsed: { key: "omnia.desk.collapsed", initial: false },
  // Sidebar layout: "sections" | "merged" (03 §4.18 item 3)
  side: { key: "omnia.desk.side", initial: "sections" },
  // Agents view in the Sections layout: "spaces" (By space, the default), "status" or a custom view id
  lens: { key: "omnia.desk.lens", initial: "spaces" },
  // Terminal or Clean per agent address: { [address]: "term" | "clean" }
  modes: { key: "omnia.desk.modes", initial: {} },
  // Folded groups by key ("sp:<space>", "sec:<section>")
  fold: { key: "omnia.desk.fold", initial: { "sec:spaces": true } },
  // Agents opened since their last finish or reply: { [address]: turn }
  seen: { key: "omnia.desk.seen", initial: {} },
  // Toasts waiting or shown: [{ id, text, undo?, at }]
  toasts: { key: "omnia.desk.toasts", initial: [] },
  // A drag in progress across parts: { kind, id, from } | null (publish start and end only)
  drag: { key: "omnia.desk.drag", initial: null },
  // The highlighted member (owner highlight from a diff, guide lines): address | null
  hl: { key: "omnia.desk.hl", initial: null },
  // Review comments not yet sent, per author: { [author]: [{ id, path, label, text }] } (model/reviewDraft.js)
  review: { key: "omnia.desk.review", initial: {} },
  // Slice 5.5: demo mode's review comments, kept apart (demo ids can match real addresses)
  reviewDemo: { key: "omnia.desk.reviewDemo", initial: {} },
  // Slice 5.5: the comment being written: { open: { author, path, label } | null, closedAt }
  reviewComposer: { key: "omnia.desk.reviewComposer", initial: { open: null, closedAt: 0 } },
  // New work dialog choices: { space, repo, checkout, type, machine } (repo: picked without a space)
  nw: { key: "omnia.desk.nw", initial: { space: null, repo: null, checkout: "new", type: "agent", machine: "local" } },
  // Round 6: the New work [where] menu's Recent group, newest first: ["space:<id>" | "repo:<name>" | "new:<machine>"]
  nwWhere: { key: "omnia.desk.nwWhere", initial: [] },
  // What the next New work opens with, read once (model/newWork.js NwHandoff): a search's words or
  // full screen's carried prompt; null opens it blank
  nwOpen: { key: "omnia.desk.nwOpen", initial: /** @type {unknown} */ (null) },
  // New work's saved prompts, newest first (model/newWork.js NwDraft)
  nwDrafts: { key: "omnia.desk.nwDrafts", initial: /** @type {unknown[]} */ ([]) },
  // Whether New work shows its drafts rail (the head's toggle hides it)
  nwRail: { key: "omnia.desk.nwRail", initial: true },
  // The New work prompt column's width, dragged from its sides (null: 760)
  nwWidth: { key: "omnia.desk.nwWidth", initial: /** @type {number | null} */ (null) },
  // Settings dialog values (comp S.settings)
  settings: { key: "omnia.desk.settings", initial: { layout: "stage", peek: true, reports: true, icons: "glyphs" } },
  // The synthetic world from the prototype instead of hc (render checks, desk-try.sh --demo)
  demo: { key: "omnia.desk.demo", initial: false },
  // Round 5: bumped by gh44-desk.perf:poke, a shared write that re-renders every copy as an hc
  // event does (io/perf.js measures what that costs)
  perfPoke: { key: "omnia.desk.perfPoke", initial: 0 },
  // Working agents with no new output for 10 minutes (model/states.js quiet tracker, run by the tab row): [address]
  quiet: { key: "omnia.desk.quiet", initial: [] },
  // Counts the right island's openings, so its content fades in each time it opens (slice 1.3, A9)
  // The agent the stage block showed when the empty desk hid it (io/canvas.js): a real address
  stageAgent: { key: "omnia.desk.stageAgent", initial: null },
  // Slice 3.3: a click on the member already on the stage asks its clean input for the keyboard
  // (parts/clean.js focuses it when this changes, slice 4.2): { id, at } | null
  focusInput: { key: "omnia.desk.focusInput", initial: null },
  // Slice 4.2: questions asked and answered in demo mode, { address: { at, answer?: { key, label, at } } } (model/permission.js withDemoAsks)
  questionDemo: { key: "omnia.desk.questionDemo", initial: {} },
  // Slice 4.2: messages sent from clean mode in demo mode, { address: [{ text, at }] } (model/permission.js withDemoAsks)
  sendDemo: { key: "omnia.desk.sendDemo", initial: {} },
  // New work (slice 6.1): the lead the open dialog offers "a child of" for: address | null
  nwLead: { key: "omnia.desk.nwLead", initial: null },
  // The open New work dialog's overlay id, so a second open replaces it: string | null
  nwOverlay: { key: "omnia.desk.nwOverlay", initial: null },
  // Starts the dialog asked for, run by the tab row (command startWork): [{ id, at, text, choice, lead }]
  nwStart: { key: "omnia.desk.nwStart", initial: [] },
  // Agents started in demo mode, as terminals the demo world adds (model/newWork.js withDemoStarts)
  nwDemo: { key: "omnia.desk.nwDemo", initial: [] },
  // Slice 2.2: the demo world's seen map, kept apart from the live one (demo ids can match real
  // addresses): { [address]: turn }, null for the comp's start (model/demo.js getDemoSeen)
  seenDemo: { key: "omnia.desk.seenDemo", initial: null },
  // Slice 5.2: the shown team's task doc as last read (io/task.js, run by the tab row): { name, version, value } | null
  task: { key: "omnia.desk.task", initial: null },
  // Slice 5.3: the shown team's changes as last read (io/changes.js, run by the tab row): { root, read } | null
  changes: { key: "omnia.desk.changes", initial: null },
  // Texts waiting for an agent's turn to end (io/changes.js sendToAgent): [{ terminal, text, label }]
  sendQueue: { key: "omnia.desk.sendQueue", initial: [] },
  // Slice 6.2: the Settings section last shown (model/settings.js SETTINGS_NAV id), and the open dialog's overlay id
  settingsTab: { key: "omnia.desk.settingsTab", initial: "desk" },
  settingsOverlay: { key: "omnia.desk.settingsOverlay", initial: null },
  // Slice 5.4: bumped after a diff action, so the diff part reads the file again at once
  diffTick: { key: "omnia.desk.diffTick", initial: 0 },
  // Slice 5.4: the shown diff's last read for the stage head: { key, add, del, stage, status } | null
  diffInfo: { key: "omnia.desk.diffInfo", initial: null },
  // Slice 5.4: demo mode's Stage and Discard (model/diff.js DemoDiffState)
  diffDemo: { key: "omnia.desk.diffDemo", initial: {} },
  // Slice 2.4: the sidebar's width before it collapsed to the rail, to expand back to it (px)
  sidePx: { key: "omnia.desk.sidePx", initial: 272 },
  // Slice 3.5: permissions answered in demo mode, { address: { choice, at } } (model/permission.js withDemoAnswers)
  answerDemo: { key: "omnia.desk.answerDemo", initial: {} },
  // Slice 2.5: row actions the menus asked for, run by the tab row (command rowAct): [{ id, at, action: { kind, ... } }]
  rowActs: { key: "omnia.desk.rowActs", initial: [] },
  // Round 8 item 6: the Close waiting on its confirm dialog (command closeAsked runs it): { ids, at } | null
  closeAsk: { key: "omnia.desk.closeAsk", initial: null },
  // Slice 2.5: the agent renamed in place in the sidebar: { id, at } | null
  renaming: { key: "omnia.desk.renaming", initial: null },
  // Slice 2.5: the open menu overlay's id, so a second menu replaces it: string | null
  menuOverlay: { key: "omnia.desk.menuOverlay", initial: null },
  // Slice 2.5: what the menus did to the demo world (model/menus.js MenuDemo; demo ids can match real addresses)
  menuDemo: { key: "omnia.desk.menuDemo", initial: {} },
  // Round 6: Recently closed rows a row menu's Remove from list hid, by session (a demo row: its id).
  closedHidden: { key: "omnia.desk.closedHidden", initial: [] },
  // Round 4: a scene's pointer, the sidebar row it holds as hovered (demo mode only) | null
  hoverDemo: { key: "omnia.desk.hoverDemo", initial: null },
  // Slice 2.6: the sidebar's multi-select (model/treeNav.js TreeSelection): { ids, anchor }
  sel: { key: "omnia.desk.sel", initial: { ids: [], anchor: null } },
  // Slice 2.6: the sidebar tree has the keyboard: { id } (the keyboard row's agent, or null) | null
  treeFocus: { key: "omnia.desk.treeFocus", initial: null },
  // Slice 2.6: put the keyboard on the sidebar tree, at a row key or where it was (isMenu: open its menu): { key, at, isMenu } | null
  treeAsk: { key: "omnia.desk.treeAsk", initial: null },
  // Slice 2.6: scroll an agent's row into view (⌥↑ ⌥↓ from outside the tree): { id, at } | null
  treeReveal: { key: "omnia.desk.treeReveal", initial: null },
  // Slice 2.7: the sidebar search, typed text and filter chips (model/search.js SearchState): { query, tokens }
  search: { key: "omnia.desk.search", initial: { query: "", tokens: [] } },
  // Slice 2.7: put the keyboard in the search field (⌘K, the rail, the filter picker): { at, isSelect } | null
  searchAsk: { key: "omnia.desk.searchAsk", initial: null },
  // Slice 2.8: the omnia.views doc as last read (io/views.js, watched by the tab row): { version, value } | null
  views: { key: "omnia.desk.views", initial: null },
  // Slice 2.8: demo mode's views and team sections, kept apart (demo ids can match real addresses):
  // { views: DeskView[] | null (null: the comp's), member: { [viewId]: { [root]: sectionId | "" } } }
  viewsDemo: { key: "omnia.desk.viewsDemo", initial: { views: null, member: {} } },
  // Slice 2.8: the open view editor's overlay id, so a second open replaces it: string | null
  viewEditOverlay: { key: "omnia.desk.viewEditOverlay", initial: null },
  // Round 8: the open image viewer's overlay id (io/imageView.js), so a second open replaces it: string | null
  imageViewOverlay: { key: "omnia.desk.imageViewOverlay", initial: null },
  // Slice 2.9: what drags moved in demo mode, as labels per demo address (model/drop.js DropDemo; demo ids can match real addresses)
  dropDemo: { key: "omnia.desk.dropDemo", initial: { labels: {} } },
  // Slice 2.10: the quick view, never saved and shown only while it is the lens: { view, prevLens } | null (model/views.js QuickView)
  quick: { key: "omnia.desk.quick", initial: null },
  // Slice 2.10: a new view named in the Agents header: { id, at } | null
  namingView: { key: "omnia.desk.namingView", initial: null },
  // Slice 2.11: the open peek: { id, overlay, isHot (the pointer is on it), rowId (the agent row the pointer is on), at } | null
  peek: { key: "omnia.desk.peek", initial: null },
  // Round 8: the agents this window showed, for ⌘[ ⌘] and the head's back (model/history.js History)
  history: { key: "omnia.desk.history", initial: { back: [], fwd: [] } },
  // Slice 7.2: macOS Reduce motion as the last copy read it, so a copy (an overlay) starts with it
  // before its own read answers: boolean
  reducedMotion: { key: "omnia.desk.reducedMotion", initial: false },
};

export const STORE_NAMES = Object.keys(STORE);

// hc docs (spike 0.2: 1 to 32 of a-z 0-9 - _ . , starting with a letter or digit).
export const DOCS = { views: "omnia.views", taskPrefix: "omnia.task." };
export const DOC_NAME_MAX = 32;
const DOC_NAME = /^[a-z0-9][a-z0-9._-]*$/;

/** @param {string} name */
export const isDocName = (name) => typeof name === "string" && name.length >= 1 && name.length <= DOC_NAME_MAX && DOC_NAME.test(name);

// The hc doc of one task. Throws when the id would make an invalid doc name.
/** @param {string} id */
export const getTaskDocName = (id) => {
  const name = `${DOCS.taskPrefix}${id}`;
  if (!isDocName(name)) throw new Error(`task id "${id}" makes an invalid hc doc name "${name}"`);
  return name;
};

// A deep copy of a JSON value, so a caller never edits a default in place.
const copy = (value) => (value === null || typeof value !== "object" ? value : JSON.parse(JSON.stringify(value)));

/** @param {string} name */
const entryOf = (name) => {
  const entry = STORE[name];
  if (!entry) throw new Error(`unknown Desk store name: ${name}`);
  return entry;
};

/** @param {string} name */
export const getStoreKey = (name) => entryOf(name).key;

/** @param {string} name */
export const getStoreDefault = (name) => copy(entryOf(name).initial);

// A stored value, or the default when nothing is stored (undefined or null for non-null defaults).
/** @param {{ name: string, value: unknown }} params */
export const withStoreDefault = ({ name, value }) => {
  const initial = entryOf(name).initial;
  if (value === undefined) return copy(initial);
  if (value === null && initial !== null) return copy(initial);
  return value;
};
