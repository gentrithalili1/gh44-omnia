// Pure, so tests/ can load it.
// The heads' words (desk.js island, 03 §4.2): a lead's "n sub agents" and how full a context is
// ("83k ctx") and the head width where the diff and shell heads drop pieces.

const THOUSAND = 1000;
// The comp hides the head's context line and the mode labels below this island width (desk.css
// @container max-width 560px).
export const NARROW_HEAD_W = 560;

// "1 sub agent", "3 sub agents".
/** @param {number} n */
export const getChildrenText = (n) => `${n} ${n === 1 ? "sub agent" : "sub agents"}`;

// "83k ctx" from a token count (lib/pane/context.js getContextTokens); under a thousand the count.
/** @param {number | null} tokens */
export const getContextText = (tokens) => {
  if (tokens === null || !Number.isFinite(tokens) || tokens <= 0) return null;
  return tokens < THOUSAND ? `${tokens} ctx` : `${Math.round(tokens / THOUSAND)}k ctx`;
};

// The demo world's context as the comp writes it ("61k") → "61k ctx".
/** @param {string | null | undefined} ctx */
export const getDemoContextText = (ctx) => (ctx ? `${ctx} ctx` : null);
