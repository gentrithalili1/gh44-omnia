// Pure, so tests/ can load it.
// The empty desk's rows: the teams to go back to. A team that waits on you comes first, the oldest
// wait on top; the others follow, the latest change first.
import { getAttention } from "./attention.js";
import { getSeenState, PLAIN_LOGO } from "./logos.js";
import { getShortSpaceName } from "./sidebar.js";
import { getWaitText, STATE_WORDS } from "./states.js";
import { getWorst } from "./world.js";

/** @typedef {import("./world.js").DeskMember} DeskMember */
/**
 * openId: the agent a click opens: the one that waits, else the lead.
 * @typedef {{ id: string, openId: string, name: string, logo: import("./logos.js").DeskLogo, isLead: boolean, state: string,
 *   detail: string, isWaiting: boolean, time: string }} ResumeRow
 */

const MAX_ROWS = 5;

// unseen: agents whose last turn you have not seen; an idle team with one shows as done, as in the sidebar.
/** @param {{ world: import("./world.js").DeskWorld, unseen?: ReadonlySet<string> | null }} params @returns {{ rows: ResumeRow[], restCount: number }} */
export const getResumeRows = ({ world, unseen = null }) => {
  /** @type {Map<string, DeskMember>} */
  const waiting = new Map();
  for (const m of getAttention({ members: world.members })) if (!waiting.has(m.root)) waiting.set(m.root, m);
  const roots = world.members.filter((m) => m.root === m.id);
  /** @param {DeskMember} root */
  const teamOf = (root) => world.members.filter((m) => m.root === root.id);
  /** @param {DeskMember} root */
  const lastChange = (root) => Math.max(...teamOf(root).map((m) => m.since ?? 0));
  const waitOrder = [...waiting.keys()];
  const ordered = [
    ...roots.filter((r) => waiting.has(r.id)).sort((a, b) => waitOrder.indexOf(a.id) - waitOrder.indexOf(b.id)),
    ...roots.filter((r) => !waiting.has(r.id)).sort((a, b) => lastChange(b) - lastChange(a)),
  ];
  const rows = ordered.slice(0, MAX_ROWS).map((root) => {
    const team = teamOf(root);
    const waiter = waiting.get(root.id) ?? null;
    const space = world.spaces.find((s) => s.id === root.space);
    const reason = waiter ? waiter.reason ?? STATE_WORDS[/** @type {keyof typeof STATE_WORDS} */ (waiter.state)] : null;
    return {
      id: root.id,
      openId: waiter?.id ?? root.id,
      name: root.label,
      logo: root.logo ?? PLAIN_LOGO,
      isLead: team.length > 1,
      state: getSeenState({ state: (waiter ?? getWorst({ members: team }) ?? root).state, isUnseen: team.some((m) => unseen?.has(m.id)) }),
      detail: reason ?? (space ? getShortSpaceName(space.name) : ""),
      isWaiting: waiter !== null,
      time: getWaitText({ since: waiter ? waiter.since : lastChange(root) || null, now: world.now }),
    };
  });
  return { rows, restCount: ordered.length - rows.length };
};
