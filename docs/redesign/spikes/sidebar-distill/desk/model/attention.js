// Pure, so tests/ can load it.
// The agents that wait on the person, oldest wait first (desk.js attention): the order of By
// status's Needs you and Blocked groups, the attention line and ⌘⇧A. A wait with no known start
// goes last; equal waits keep the world's order.
import { isAttention } from "./states.js";

/**
 * @template {{ id: string, state: string, since: number | null }} M
 * @param {{ members: M[] }} params
 * @returns {M[]}
 */
export const getAttention = ({ members }) => members
  .map((m, i) => ({ m, i }))
  .filter(({ m }) => isAttention(m.state))
  .sort((a, b) => (a.m.since ?? Infinity) - (b.m.since ?? Infinity) || a.i - b.i)
  .map(({ m }) => m);
