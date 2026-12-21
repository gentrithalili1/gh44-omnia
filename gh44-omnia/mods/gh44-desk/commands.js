// Pure, so tests/ can load it.
// Every gh44-desk command, the part that owns it, and the slice that builds its handler.
// A `gh44-desk.<command>` reaches every shown copy of the mod (spike 0.1, change 10): each copy
// runs only the commands its part owns. Copies in an inactive stack child or a hidden node get
// nothing, so every owner is a part that is always shown: the tab row, or the status bar.
// Keys send `<command>` or `<command>:<value>` (keys.json shorthand); `parseCommand` splits them.

export const ALWAYS_SHOWN_PARTS = ["tabrow", "status"];

// area: the module that handles it once built (parts/<area>.js); until then the owner drops it.
/** @type {Record<string, { owner: string, area: string, about: string }>} */
export const COMMANDS = {
  new: { owner: "tabrow", area: "newWork", about: "New work dialog (⌘⇧N); new:lead:<address>, new:space:<id> or new:text:<text> preselect" },
  search: { owner: "tabrow", area: "sidebar", about: "Search in the sidebar (⌘K)" },
  toggleMode: { owner: "tabrow", area: "stagehead", about: "Terminal or Clean for the stage member (⌘\\)" },
  toggleSidebar: { owner: "tabrow", area: "sidebar", about: "Collapse the sidebar to the rail, or show it (⌘B)" },
  tab: { owner: "tabrow", area: "tabrow", about: "Tab n, from tab1 … tab9 (⌘1 … ⌘9)" },
  memberPrev: { owner: "tabrow", area: "tabrow", about: "Previous team member onto the stage (⌥←)" },
  memberNext: { owner: "tabrow", area: "tabrow", about: "Next team member onto the stage (⌥→)" },
  back: { owner: "tabrow", area: "tabrow", about: "Back to the agent shown before, full screen again if it was (⌘[)" },
  forward: { owner: "tabrow", area: "tabrow", about: "Forward again after a back (⌘])" },
  rowPrev: { owner: "tabrow", area: "sidebar", about: "Previous agent in the sidebar (⌥↑)" },
  rowNext: { owner: "tabrow", area: "sidebar", about: "Next agent in the sidebar (⌥↓)" },
  view: { owner: "tabrow", area: "sidebar", about: "Agents view n, from view1 … view9 (⌥1 … ⌥9)" },
  attention: { owner: "tabrow", area: "sidebar", about: "Open the oldest wait, then the next (⌘⇧A)" },
  overview: { owner: "tabrow", area: "right", about: "Right island on Overview (⌘⇧O)" },
  changes: { owner: "tabrow", area: "right", about: "Right island on Changes (⌘⇧G)" },
  settings: { owner: "tabrow", area: "settings", about: "Desk settings dialog (⌘⌥,)" },
  escape: { owner: "tabrow", area: "tabrow", about: "Close one layer (esc)" },
  undo: { owner: "status", area: "toast", about: "Run the last Undo (⌘Z)" },
  demo: { owner: "tabrow", area: "tabrow", about: "Demo world on, off or toggled (demo, demo:on, demo:off)" },
  scene: { owner: "tabrow", area: "tabrow", about: "Set up a render-check scene (scene:<name>)" },
  stage: { owner: "tabrow", area: "tabrow", about: "Put an agent on the stage and open its team's tab (stage:<address>)" },
  startWork: { owner: "tabrow", area: "newWork", about: "Run the starts the New work dialog queued (omnia.desk.nwStart)" },
  shell: { owner: "tabrow", area: "tabrow", about: "Open a plain terminal as a shell tab, the terminal menu's Open (shell:<address>)" },
  rowAct: { owner: "tabrow", area: "menu", about: "Run the row actions the menus queued (omnia.desk.rowActs)" },
  split: { owner: "tabrow", area: "menu", about: "Split the focused pane (split:right ⌘D, split:down ⌘⇧D); in a team tab, New sub agent instead" },
  closeAsked: { owner: "tabrow", area: "menu", about: "Close the agents a confirm dialog asked about (closeAsked:<ids>, comma-separated)" },
  closeTab: { owner: "tabrow", area: "menu", about: "Close the shown tab, as its × (⌘W): its agents keep running" },
  closePane: { owner: "tabrow", area: "menu", about: "Close the focused pane (⌘⇧W), or closePane:<pane>, as a window: one of an agent's several panes goes alone, its last asks first and ends it with its sub agents" },
  perf: { owner: "tabrow", area: "tabrow", about: "Record render and I/O timings to data/gh44-desk/perf.json (perf:on, perf:off, perf:reset, perf:poke)" },
};

// new's value: "lead:<address>" (a lead's menu), "space:<id>" (a space's menu), "text:<text>" (a
// search without results), or none.
/** @param {string | null} value @returns {{ lead?: string, space?: string, text?: string }} */
export const parseNewWorkValue = (value) => {
  const raw = String(value ?? "");
  const cut = raw.indexOf(":");
  if (cut < 0) return {};
  const kind = raw.slice(0, cut);
  const rest = raw.slice(cut + 1);
  if (!rest || !["lead", "space", "text"].includes(kind)) return {};
  return { [kind]: rest };
};

// Numbered commands: tab1 … tab9 and view1 … view9 are `tab` and `view` with the number as value.
const NUMBERED = /^(tab|view)([1-9])$/;

// "<command>" or "<command>:<value>" → { name, value }. Numbered forms fold into their base command.
/** @param {string} text @returns {{ name: string, value: string | null }} */
export const parseCommand = (text) => {
  const raw = String(text ?? "").trim();
  const cut = raw.indexOf(":");
  const head = cut < 0 ? raw : raw.slice(0, cut);
  const value = cut < 0 ? null : raw.slice(cut + 1);
  const numbered = NUMBERED.exec(head);
  if (numbered) return { name: numbered[1], value: numbered[2] };
  return { name: head, value };
};

// The part that runs a command, or null for a command Desk does not know.
/** @param {string} name */
export const getCommandOwner = (name) => COMMANDS[name]?.owner ?? null;

// Should this part run this command? Only the owner does; every other copy drops it.
/** @param {{ part: string, name: string }} params */
export const isOwnCommand = ({ part, name }) => getCommandOwner(name) === part;

// Every command name a keys section may bind, numbered forms spelled out.
export const getCommandNames = () => Object.keys(COMMANDS).flatMap((name) => (name === "tab" || name === "view"
  ? Array.from({ length: 9 }, (_, i) => `${name}${i + 1}`)
  : [name]));
