// Pure, so tests/ can load it.
// The pane header (round 6, parts/panehead.js): Herdr draws one copy on each pane of the stage's tab
// block, lead, child or a split the person made, as gh44-omnia's gh44-pane does. This file decides
// what a header shows: which member its pane holds, its role in the team (the lead, a child linked
// to a lead pane above it, a lone agent, or a plain pane), the quiet line after the name, and what
// fits at its width. A slot (gh44-omnia's omnia-row --slots and omnia-pane clean, block id
// omnia-slot:<member>) is a gh44-desk pane showing a member's clean view in place of its terminal.
import { getTeam, isLead, getChildren } from "./team.js";
import { getChildrenText } from "./stage.js";
import { getWaitText, STATE_RANK } from "./states.js";

/** @typedef {import("./world.js").DeskMember} DeskMember */
/** @typedef {{ pane: string, terminal: string | null, tab: string, mod?: string, title?: string, name?: string | null, cwd?: string | null, branch?: string | null, focused?: boolean, zoomed?: boolean }} HeadPane */
/** @typedef {"lead" | "child" | "agent" | "plain"} PaneRole */

// Render checks (tools/desk-shot.sh --kids, --split) start probe terminals under these names in the
// probe tab: kid i (<probe space>-kid-i, the space desk-shot or desk-shot-<home>) stands for the
// shown team's i-th child, the split for a pane the person made.
export const DEMO_KID_PREFIX = "desk-shot-kid-";
const DEMO_KID_NAME = /^desk-shot[\w-]*?-kid-(.*)$/;

export const DEMO_SPLIT_NAME = "desk-shot-split";

// Header widths (layout units) where pieces drop out, widest first: all but the quiet line's first
// piece and the switch's labels below `full`, that piece and ⋯ below `compact`, the switch below
// `tight` (parts/head.js).
export const HEAD_FULL_W = 520;
export const HEAD_COMPACT_W = 340;
export const HEAD_TIGHT_W = 240;
/** @typedef {"full" | "compact" | "tight" | "mini"} HeadFit */

/** @param {number} width @returns {HeadFit} */
export const getHeadFit = (width) => {
  if (width >= HEAD_FULL_W) return "full";
  if (width >= HEAD_COMPACT_W) return "compact";
  return width >= HEAD_TIGHT_W ? "tight" : "mini";
};

export const SLOT_PREFIX = "omnia-slot:";
// Herdr's id for the block of a terminal it adopted, adopt:p:<terminal>. omnia-pane clean keeps it
// for the slot, so the pane keeps the keyboard across Terminal / Clean (round 8).
export const ADOPT_PREFIX = "adopt:p:";
// The links band between a lead and its sub agents' row (omnia-row --links): omnia-links:<lead>.
export const LINKS_PREFIX = "omnia-links:";
// The mod a slot pane runs (gh44-omnia/bin/omnia-pane writes it).
const SLOT_MOD = "gh44-desk";

// The ids a member's slot can have: omnia-slot:<member>, or its terminal's adopted block id.
/** @param {string} member @returns {string[]} */
export const getSlotPaneIds = (member) => [`${SLOT_PREFIX}${member}`, `${ADOPT_PREFIX}${member}`];

// The member a slot stands for, or null for any other pane.
/** @param {HeadPane} pane @returns {string | null} */
export const getSlotMember = (pane) => {
  if (pane.terminal !== null || pane.mod !== SLOT_MOD) return null;
  const prefix = [SLOT_PREFIX, ADOPT_PREFIX].find((p) => pane.pane.startsWith(p));
  return prefix ? pane.pane.slice(prefix.length) || null : null;
};

// The terminal a pane shows or stands for: its own, or its slot's member.
/** @param {HeadPane} pane @returns {string | null} */
export const getPaneAddress = (pane) => pane.terminal ?? getSlotMember(pane);

// The pane a member shows in: its own while it is still a pane, else its slot (Clean, or no pane in
// this tab), else null.
/** @param {{ panes: { pane: string }[], member: { id: string, pane: string | null } }} params @returns {string | null} */
export const getMemberPane = ({ panes, member }) => {
  if (member.pane && panes.some((p) => p.pane === member.pane)) return member.pane;
  const ids = getSlotPaneIds(member.id);
  return panes.find((p) => ids.includes(p.pane))?.pane ?? null;
};

// The member a live pane holds: its slot's, by its pane id, else by its terminal (a sub-agent given a
// pane).
/** @param {{ members: DeskMember[], pane: HeadPane }} params @returns {DeskMember | null} */
export const getPaneMember = ({ members, pane }) => {
  const slot = getSlotMember(pane);
  if (slot) return members.find((m) => m.id === slot) ?? null;
  return members.find((m) => m.pane === pane.pane) ?? (pane.terminal ? members.find((m) => m.id === pane.terminal) ?? null : null);
};

// The member a demo probe pane stands for: kid i is the team's i-th child in tree order, the split
// probe none (a plain pane), any other probe the team's root (the probe space's first pane).
/** @param {{ members: DeskMember[], root: string, terminalName: string | null | undefined }} params @returns {DeskMember | null} */
export const getDemoPaneMember = ({ members, root, terminalName }) => {
  if (terminalName === DEMO_SPLIT_NAME) return null;
  const team = getTeam({ members, root });
  const kid = typeof terminalName === "string" ? DEMO_KID_NAME.exec(terminalName) : null;
  if (kid) {
    const i = Number(kid[1]);
    return Number.isInteger(i) && i >= 1 ? team.slice(1)[i - 1] ?? null : null;
  }
  return team[0] ?? null;
};

// The pane's role: a lead, a child, a lone agent, or a plain pane with no member.
/** @param {{ members: DeskMember[], member: DeskMember | null }} params @returns {{ role: PaneRole }} */
export const getPaneRole = ({ members, member }) => {
  if (!member) return { role: "plain" };
  if (member.lead) return { role: "child" };
  return { role: isLead({ members, id: member.id }) ? "lead" : "agent" };
};

// The glyph's state: a lead's head shows its team's most urgent state, as the team's tab and its
// sidebar row do (round 7 item 13: a lead idle on `hc wait` showed ○ while its tab showed ✓);
// any other head its member's own.
/** @param {{ members: DeskMember[], member: DeskMember, role: PaneRole }} params @returns {string} */
export const getHeadState = ({ members, member, role }) => {
  if (role !== "lead") return member.state;
  return members.filter((m) => m.root === member.id)
    .reduce((worst, m) => (STATE_RANK[m.state] < STATE_RANK[worst] ? m.state : worst), member.state);
};

// The quiet line after the name: a lead's "n children · branch · ctx", a child's "age · ctx", a lone
// agent's "branch · ctx", a plain pane's folder. Empty parts drop out.
/**
 * @param {{ members: DeskMember[], member: DeskMember | null, role: PaneRole, contextText: string | null, folder?: string | null, now: number }} params
 * @returns {string[]}
 */
export const getPaneMeta = ({ members, member, role, contextText, folder = null, now }) => {
  if (!member) return folder ? [folder] : [];
  switch (role) {
    case "lead":
      return [getChildrenText(getChildren({ members, id: member.id }).length), member.branch ?? "", contextText ?? ""].filter(Boolean);
    case "child":
      return [getWaitText({ since: member.since, now }), contextText ?? ""].filter(Boolean);
    case "agent":
      return [member.branch ?? "", contextText ?? ""].filter(Boolean);
    case "plain":
      return folder ? [folder] : [];
    default:
      throw new Error(`unknown pane role: ${/** @type {any} */ (role)}`);
  }
};

// A plain pane's name: the name someone gave it, else its program's title (Herdr falls back to the
// terminal's bare address, which is never shown), else its mod's name.
/** @param {HeadPane} pane */
export const getPlainTitle = (pane) => pane.name || (pane.title && pane.title !== pane.terminal ? pane.title : "") || pane.mod || "Terminal";

// A folder as ~/path (gh44-pane's header shows the same).
/** @param {{ cwd: string | null | undefined, home: string | null | undefined }} params */
export const getFolderText = ({ cwd, home }) => {
  if (!cwd) return null;
  return home && (cwd === home || cwd.startsWith(`${home}/`)) ? `~${cwd.slice(home.length)}` : cwd;
};

// The spine beside a lead's rows of sub agents (omnia-row --links --cols): omnia-spine:<lead>/<counts>.
export const SPINE_PREFIX = "omnia-spine:";

/**
 * @typedef {{ kind: "band", lead: string, row: number, from: number, count: number | null }
 *   | { kind: "spine", lead: string, counts: number[] }} LinksPane
 */

// What a pane of the team's lines is, from its id (a pane head gets only the id): a band over a row
// (omnia-links:<lead>/<row>/<from>/<count>, the sub agents from-th to from+count-th; a bare
// omnia-links:<lead> is one row of all), or the spine (its rows' counts), else null.
/** @param {HeadPane} pane @returns {LinksPane | null} */
export const getLinksPane = (pane) => {
  if (pane.terminal !== null || pane.mod !== SLOT_MOD) return null;
  if (pane.pane.startsWith(LINKS_PREFIX)) {
    const parts = pane.pane.slice(LINKS_PREFIX.length).split("/");
    if (parts.length < 4) return parts[0] ? { kind: "band", lead: parts.join("/"), row: 0, from: 0, count: null } : null;
    const [row, from, count] = parts.slice(-3).map(Number);
    const lead = parts.slice(0, -3).join("/");
    return lead ? { kind: "band", lead, row, from, count } : null;
  }
  if (pane.pane.startsWith(SPINE_PREFIX)) {
    const parts = pane.pane.slice(SPINE_PREFIX.length).split("/");
    const counts = (parts.length > 1 ? parts[parts.length - 1] : "").split(",").filter(Boolean).map(Number);
    const lead = parts.length > 1 ? parts.slice(0, -1).join("/") : parts[0];
    return lead ? { kind: "spine", lead, counts } : null;
  }
  return null;
};

// Where each row's branch leaves the spine, from the spine's top: every row sits under a band of
// `band` px, and the rows share what the bands leave (omnia-row gives each the same weight).
/** @param {{ height: number, rows: number, band: number }} params @returns {number[]} */
export const getBranchYs = ({ height, rows, band }) => {
  if (rows <= 0 || height <= 0) return [];
  const rowH = Math.max(0, (height - rows * band) / rows);
  return Array.from({ length: rows }, (_, k) => Math.round(k * (band + rowH) + band / 2));
};

// Where each sub agent's line meets its pane (round 8 item 1): the row under the links band splits
// the band's width into `count` equal panes `gap` apart (omnia-row), and each line drops into the
// middle of its pane's top edge. Whole px, so a 1px line stays sharp.
/** @param {{ width: number, count: number, gap: number }} params @returns {number[]} */
export const getLinkXs = ({ width, count, gap }) => {
  if (count <= 0 || width <= 0) return [];
  const paneW = (width - (count - 1) * gap) / count;
  return Array.from({ length: count }, (_, i) => Math.round(i * (paneW + gap) + paneW / 2));
};
