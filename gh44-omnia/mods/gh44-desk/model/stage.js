// Pure, so tests/ can load it.
// The stage island's head (desk.js island, 03 §4.2): where the member sits in its team ("child of
// <lead>", "n children" or "agent") and how full its context is ("83k ctx").
import { getChildren } from "./team.js";

const THOUSAND = 1000;
// The comp hides the head's context line and the mode labels below this island width (desk.css
// @container max-width 560px).
export const NARROW_HEAD_W = 560;

/** @typedef {{ kind: "child", lead: string } | { kind: "lead", n: number } | { kind: "agent" }} StagePlace */

// A member's place in its team: a child of its lead, a lead of n children, or a lone agent.
/** @param {{ members: { id: string, lead: string | null }[], id: string }} params @returns {StagePlace} */
export const getStagePlace = ({ members, id }) => {
  const member = members.find((m) => m.id === id);
  if (member?.lead && members.some((m) => m.id === member.lead)) return { kind: "child", lead: member.lead };
  const n = getChildren({ members: /** @type {any[]} */ (members), id }).length;
  return n > 0 ? { kind: "lead", n } : { kind: "agent" };
};

// "1 child", "3 children".
/** @param {number} n */
export const getChildrenText = (n) => `${n} ${n === 1 ? "child" : "children"}`;

// "83k ctx" from a token count (lib/pane/context.js getContextTokens); under a thousand the count.
/** @param {number | null} tokens */
export const getContextText = (tokens) => {
  if (tokens === null || !Number.isFinite(tokens) || tokens <= 0) return null;
  return tokens < THOUSAND ? `${tokens} ctx` : `${Math.round(tokens / THOUSAND)}k ctx`;
};

// The demo world's context as the comp writes it ("61k") → "61k ctx".
/** @param {string | null | undefined} ctx */
export const getDemoContextText = (ctx) => (ctx ? `${ctx} ctx` : null);
