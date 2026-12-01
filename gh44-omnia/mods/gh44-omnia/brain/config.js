// The Brain setup the panel saves and the background watcher reads: whether it watches your work,
// which model judges what it finds, and where node, claude and gh live.
// Pure, so tests/ and the Node service can load it without Herdr.
import { MODELS } from "../ai/models.js";

/**
 * @typedef {{
 *   isOn: boolean,
 *   model: import("../ai/models.js").Model,
 *   nodePath: string | null,
 *   claudePath: string | null,
 *   ghPath: string | null,
 * }} BrainConfig
 */

// The name hc knows the watcher by: one per machine.
export const SERVICE_NAME = "gh44-brain";
// A verdict is a short, cheap call: the cheapest model is enough.
/** @type {import("../ai/models.js").Model} */
const DEFAULT_MODEL = "haiku";

/** @param {unknown} value @returns {Record<string, any>} */
const toRecord = (value) => (value && typeof value === "object" && !Array.isArray(value) ? /** @type {Record<string, any>} */ (value) : {});
/** @param {unknown} value @returns {value is string} */
const isText = (value) => typeof value === "string" && value.length > 0;

// A saved config read back safely: unknown or broken fields fall back to their defaults.
/** @param {unknown} saved @returns {BrainConfig} */
export function readBrainConfig(saved) {
  const s = toRecord(saved);
  return {
    isOn: s.isOn === true,
    model: MODELS.find((m) => m.id === s.model)?.id ?? DEFAULT_MODEL,
    nodePath: isText(s.nodePath) ? s.nodePath : null,
    claudePath: isText(s.claudePath) ? s.claudePath : null,
    ghPath: isText(s.ghPath) ? s.ghPath : null,
  };
}
