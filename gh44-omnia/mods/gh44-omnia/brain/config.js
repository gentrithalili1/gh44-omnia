// The Brain setup the panel saves and the background service reads: whether it watches my work,
// which model judges it, how often it checks, my rule line per source, and where node, claude and gh live.
// Pure, so tests/ and the Node service can load it without Herdr.
import { MODELS } from "../ai/models.js";

// A place the Brain reads my work from, with its own rule line.
/** @typedef {"github" | "linear"} RuleSource */
/**
 * @typedef {{
 *   isOn: boolean,
 *   model: import("../ai/models.js").Model,
 *   checkMinutes: number,
 *   rules: Record<RuleSource, string>,
 *   nodePath: string | null,
 *   claudePath: string | null,
 *   ghPath: string | null,
 * }} BrainConfig
 */
// rules: one plain-text line per source the model follows when it judges that source's items
// ("ignore dependabot PRs"); empty: none.

// The name hc knows the service by: one per machine.
export const SERVICE_NAME = "gh44-brain";
/** @type {RuleSource[]} */
export const RULE_SOURCES = ["github", "linear"];
// How often a settled check runs; while CI runs or items wait for the model, it checks sooner.
export const CHECK_MINUTES = [5, 10, 15, 30];
const DEFAULT_CHECK_MINUTES = 15;
const MAX_RULE_CHARS = 200;
// A verdict is a short, cheap call: the cheapest model is enough.
/** @type {import("../ai/models.js").Model} */
const DEFAULT_MODEL = "haiku";

/** @param {unknown} value @returns {Record<string, any>} */
const toRecord = (value) => (value && typeof value === "object" && !Array.isArray(value) ? /** @type {Record<string, any>} */ (value) : {});
/** @param {unknown} value @returns {value is string} */
const isText = (value) => typeof value === "string" && value.length > 0;

// A rule as the prompt reads it: one line, trimmed, cut to MAX_RULE_CHARS.
/** @param {unknown} value */
const toRuleLine = (value) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_RULE_CHARS) : "");

/** @param {unknown} saved @returns {Record<RuleSource, string>} */
const readRules = (saved) => {
  const s = toRecord(saved);
  return { github: toRuleLine(s.github), linear: toRuleLine(s.linear) };
};

// A saved config read back safely: unknown or broken fields fall back to their defaults.
/** @param {unknown} saved @returns {BrainConfig} */
export function readBrainConfig(saved) {
  const s = toRecord(saved);
  return {
    isOn: s.isOn === true,
    model: MODELS.find((m) => m.id === s.model)?.id ?? DEFAULT_MODEL,
    checkMinutes: CHECK_MINUTES.includes(s.checkMinutes) ? s.checkMinutes : DEFAULT_CHECK_MINUTES,
    rules: readRules(s.rules),
    nodePath: isText(s.nodePath) ? s.nodePath : null,
    claudePath: isText(s.claudePath) ? s.claudePath : null,
    ghPath: isText(s.ghPath) ? s.ghPath : null,
  };
}

/** @param {{ config: BrainConfig, source: RuleSource, text: string }} params @returns {BrainConfig} */
export const setBrainRule = ({ config, source, text }) => ({ ...config, rules: { ...config.rules, [source]: toRuleLine(text) } });
