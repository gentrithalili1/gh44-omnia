// Pure, so tests/ can load it.
// The collapsed rail: the sidebar folded, in the view it is on. Its cells are that view's groups:
// spaces (By space, and Merged, which has no views), states, leads or a custom view's sections,
// with Pinned first when something is pinned.
import { getShortSpaceName, getStatusGroups, isMerged, LENS, OTHER_SPACE, OTHER_SPACE_NAME, SIDEBAR_COPY } from "./sidebar.js";
import { getSectionOrder } from "./rules.js";
import { getView, getViewClaims, VIEW_COPY } from "./views.js";
import { getUrgentState } from "./urgent.js";
import { STATE_RANK } from "./states.js";
import { PLAIN_LOGO } from "./logos.js";

/** @typedef {import("./world.js").DeskMember} DeskMember */
/** @typedef {import("./world.js").DeskWorld} DeskWorld */
/**
 * What a cell's mark is: a space's square, a state, a lead's own icon, a section's dot or an icon.
 * @typedef {{ kind: "space" | "section", hue: string | null } | { kind: "state", state: string }
 *   | { kind: "agent", logo: import("./logos.js").DeskLogo } | { kind: "icon", icon: string }} RailMark
 */
/**
 * What a click opens: a space, an agent, or nothing (an empty section).
 * @typedef {{ kind: "space", space: string } | { kind: "agent", id: string } | null} RailTarget
 */
/**
 * @typedef {{ key: string, name: string, lines: string[], mark: RailMark, count: number | null, urgent: string | null, urgentCount: number,
 *   segments: string[], isCurrent: boolean, target: RailTarget, teams: DeskMember[][], isTeam: boolean, hasChip: boolean,
 *   space: string | null, newWork: { space: string } | { lead: string } | null }} RailGroup
 */

// A bar holds this many segments; with more teams the most urgent stay.
export const MAX_SEGMENTS = 8;
// About what fits a 54px line of 11px text: a longer name takes a second line where the view has one.
const LINE_CHARS = 9;
const RAIL_COPY = { unseen: "Not seen" };

// A name on up to two lines, broken at a space or after a hyphen; the cell cuts what is still too long.
/** @param {string} name @returns {string[]} */
export const getNameLines = (name) => {
  const parts = name.match(/[^\s-]*-+\s*|\S+\s*/g) ?? [name];
  if (name.length <= LINE_CHARS || parts.length === 1) return [name];
  let first = parts[0];
  let i = 1;
  while (i < parts.length && `${first}${parts[i]}`.trimEnd().length <= LINE_CHARS) {
    first = `${first}${parts[i]}`;
    i += 1;
  }
  return i === parts.length ? [name] : [first.trimEnd(), parts.slice(i).join("")];
};

/** @param {string} state */
const isWorkingState = (state) => state === "working" || state === "quiet";

// How many agents are in the state a cell shows.
/** @param {{ members: DeskMember[], state: string | null, unseen: ReadonlySet<string> | null }} params */
const countState = ({ members, state, unseen }) => {
  if (state === null) return 0;
  if (isWorkingState(state)) return members.filter((m) => isWorkingState(m.state)).length;
  return members.filter((m) => m.state === state && (state !== "done" || Boolean(unseen?.has(m.id)))).length;
};

/** @param {string[]} states */
const capSegments = (states) => (states.length <= MAX_SEGMENTS ? states : [...states].sort((a, b) => STATE_RANK[a] - STATE_RANK[b]).slice(0, MAX_SEGMENTS));

// The agent a group's click opens: the one that needs you, then a blocked one, then a working one.
/** @param {DeskMember[]} members @returns {RailTarget} */
const getUrgentTarget = (members) => {
  const [first] = [...members].sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state]);
  return first ? { kind: "agent", id: first.id } : null;
};

/**
 * @param {{ world: DeskWorld, tab?: { kind: string, root?: string | null } | null, unseen?: ReadonlySet<string> | null, side?: string, lens?: string,
 *   views?: import("./views.js").DeskView[] }} params
 * @returns {RailGroup[]}
 */
export const getRailGroups = ({ world, tab = null, unseen = null, side = "", lens = LENS.spaces, views = [] }) => {
  const shownRoot = tab?.kind === "team" ? tab.root ?? null : null;
  const roots = world.members.filter((m) => m.root === m.id);
  /** @param {DeskMember} root */
  const teamOf = (root) => [root, ...world.members.filter((m) => m.root === root.id && m.id !== root.id)];

  /**
   * @param {Partial<RailGroup> & { key: string, name: string, mark: RailMark, teams: DeskMember[][] }} group
   * @returns {RailGroup}
   */
  const makeGroup = (group) => {
    const members = group.teams.flat();
    const urgent = getUrgentState({ members, isOpen: false, unseen });
    return {
      lines: [group.name], count: null, urgent, urgentCount: countState({ members, state: urgent, unseen }),
      segments: capSegments(group.teams.map((team) => getUrgentState({ members: team, isOpen: false, unseen }) ?? "idle")),
      isCurrent: group.teams.some(([first]) => first.id === shownRoot),
      target: getUrgentTarget(members), isTeam: false, hasChip: true, space: null, newWork: null, ...group,
    };
  };

  const pinned = world.members.filter((m) => m.isPinned);
  const pinnedGroup = pinned.length > 0
    ? [makeGroup({ key: "pinned", name: SIDEBAR_COPY.pinned, mark: { kind: "icon", icon: "pin" }, teams: pinned.map((m) => [m]), isCurrent: false })]
    : [];

  const spaceGroups = () => {
    const spaces = world.spaces.map((sp) => makeGroup({
      key: `space:${sp.id}`, name: sp.name, lines: getNameLines(getShortSpaceName(sp.name)), mark: { kind: "space", hue: sp.hue },
      // An agent in another space than its lead still counts in the space it runs in.
      teams: [
        ...roots.filter((r) => r.space === sp.id).map((r) => teamOf(r).filter((m) => m.space === sp.id)),
        ...world.members.filter((m) => m.space === sp.id && m.root !== m.id && world.members.find((r) => r.id === m.root)?.space !== sp.id).map((m) => [m]),
      ],
      hasChip: false, space: sp.id, target: { kind: "space", space: sp.id }, newWork: { space: sp.id },
    }));
    const loose = roots.filter((r) => r.space === null);
    return loose.length === 0 ? spaces : [...spaces, makeGroup({
      key: `space:${OTHER_SPACE}`, name: OTHER_SPACE_NAME, lines: getNameLines(OTHER_SPACE_NAME), mark: { kind: "space", hue: null }, teams: loose.map(teamOf), hasChip: false,
    })];
  };

  const statusGroups = () => getStatusGroups({ world, unseen }).map((g) => makeGroup({
    key: `status:${g.key}`, name: g.name, lines: [g.key === "unseen" ? RAIL_COPY.unseen : g.name], mark: { kind: "state", state: g.mark },
    teams: g.roots.map(teamOf), count: g.members.length, segments: [],
    // Its teams come oldest wait first, so the first agent in the group's state is the one to open.
    target: { kind: "agent", id: (g.members.find((m) => m.state === g.key) ?? g.members[0]).id },
  }));

  const leadGroups = () => {
    const leads = roots.filter((r) => teamOf(r).length > 1 || r.isLeadRole);
    const lone = roots.filter((r) => !leads.includes(r));
    const groups = leads.map((r) => makeGroup({
      key: `lead:${r.id}`, name: r.label, lines: getNameLines(r.label), mark: { kind: "agent", logo: r.logo ?? PLAIN_LOGO }, teams: [teamOf(r)],
      segments: capSegments(teamOf(r).slice(1).map((m) => m.state)), isTeam: true, hasChip: false, target: { kind: "agent", id: r.id }, newWork: { lead: r.id },
    }));
    return lone.length === 0 ? groups : [...groups, makeGroup({ key: "lead:none", name: SIDEBAR_COPY.noLead, mark: { kind: "space", hue: null }, teams: lone.map(teamOf) })];
  };

  /** @param {import("./views.js").DeskView} view */
  const sectionGroups = (view) => {
    const claims = getViewClaims({ view, world, unseen });
    const sections = getSectionOrder(view).map(({ section }) => {
      const name = section.name || VIEW_COPY.untitled;
      return makeGroup({
        key: `section:${section.id}`, name, lines: getNameLines(name), mark: { kind: "section", hue: section.color },
        teams: roots.filter((r) => claims[r.id] === section.id).map(teamOf),
      });
    });
    const loose = view.rest === "hide" ? [] : roots.filter((r) => !claims[r.id]);
    return loose.length === 0 ? sections : [...sections, makeGroup({
      key: "section:unsorted", name: VIEW_COPY.unsorted, mark: { kind: "section", hue: null }, teams: loose.map(teamOf),
    })];
  };

  if (isMerged(side)) return [...pinnedGroup, ...spaceGroups()];
  const view = getView({ views, id: lens });
  if (view) return [...pinnedGroup, ...sectionGroups(view)];
  switch (lens) {
    case LENS.status:
      return [...pinnedGroup, ...statusGroups()];
    case LENS.lead:
      return [...pinnedGroup, ...leadGroups()];
    default:
      return [...pinnedGroup, ...spaceGroups()];
  }
};

// The icon of the view the rail is on, for its view button; null in Merged, which has no views.
/** @param {{ side: string, lens: string, views: import("./views.js").DeskView[] }} params */
export const getRailViewIcon = ({ side, lens, views }) => {
  if (isMerged(side)) return null;
  if (getView({ views, id: lens })) return "views";
  switch (lens) {
    case LENS.status:
      return "inbox";
    case LENS.lead:
      return "crown";
    default:
      return "folder";
  }
};
