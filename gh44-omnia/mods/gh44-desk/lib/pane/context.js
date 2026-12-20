// How full an agent's context is: the token counts of the last main-thread reply in its Claude
// transcript. Pure, so tests/ can load it without Herdr.

const THOUSAND = 1000;

// The last assistant line not from a sub-agent, as transcript JSON lines (oldest first).
/** @param {string[]} lines @returns {number | null} */
export const getContextTokens = (lines) => {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim();
    if (!line) continue;
    /** @type {unknown} */
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    if (!entry || typeof entry !== "object") continue;
    const e = /** @type {Record<string, any>} */ (entry);
    if (e.type !== "assistant" || e.isSidechain === true) continue;
    const usage = e.message?.usage;
    if (!usage || typeof usage !== "object") continue;
    const counts = [usage.input_tokens, usage.cache_creation_input_tokens, usage.cache_read_input_tokens, usage.output_tokens];
    const total = counts.reduce((sum, n) => sum + (typeof n === "number" && Number.isFinite(n) ? n : 0), 0);
    return total > 0 ? total : null;
  }
  return null;
};

// "83k context"; under a thousand the plain count.
/** @param {number} tokens */
export const formatContext = (tokens) => (tokens < THOUSAND ? `${tokens} context` : `${Math.round(tokens / THOUSAND)}k context`);
