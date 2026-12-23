// Pure, so tests/ can load it.
// What Default means in New work's model menu: the model and effort Claude starts with when Start
// passes none. Read from Claude's own files: settings.json, and the model catalog Claude keeps in its
// cache (each model's name and default effort). The catalog marks no default model: with none in the
// settings, Claude starts its first main one. Anything missing or unknown gives null, and the menu
// says plain Default.

/**
 * @typedef {{ id: string, name: string, effort: string | null, isMain: boolean }} ClaudeModel
 * aliases: a model alias (opus) to the model it starts. efforts: the settings' effort per model;
 * effort: for every other one.
 * @typedef {{ model: string | null, effort: string | null, efforts: Record<string, string>, models: ClaudeModel[], aliases: Record<string, string> }} ClaudeDefaults
 */

// Between the two files in what io/newWork.js reads.
export const CLAUDE_FILES_MARK = "\u001e";
// A long-context model's suffix in the settings: opus[1m].
const CONTEXT_SUFFIX = /\[[^\]]*\]$/;

/** @param {string} text @returns {any} */
const parse = (text) => {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
};

/** @param {unknown} value @returns {string | null} */
const textOf = (value) => (typeof value === "string" && value.trim() ? value.trim() : null);

/** @param {string} stdout settings.json, the mark, the catalog @returns {ClaudeDefaults} */
export const readClaudeDefaults = (stdout) => {
  const [settings, cache] = [0, 1].map((i) => parse(stdout.split(CLAUDE_FILES_MARK)[i] ?? ""));
  const config = cache.catalog?.config ?? {};
  const models = (Array.isArray(config.models) ? config.models : []).flatMap((/** @type {any} */ m) => (textOf(m?.id) && textOf(m?.name)
    ? [{ id: m.id, name: m.name, effort: textOf(m.runtime?.default_effort), isMain: m.section === "main" }]
    : []));
  /** @param {any} from @param {(value: any) => unknown} pick @returns {Record<string, string>} */
  const mapOf = (from, pick) => Object.fromEntries(Object.entries(from ?? {}).flatMap(([key, value]) => {
    const text = textOf(pick(value));
    return text ? [[key, text]] : [];
  }));
  return {
    model: textOf(settings.env?.ANTHROPIC_MODEL) ?? textOf(settings.model),
    effort: textOf(settings.effortLevel),
    efforts: mapOf(settings.modelSettings, (s) => s?.effortLevel),
    models,
    aliases: mapOf(config.provider_alias_targets, (a) => a?.default),
  };
};

// The model a start with `model` (null: Default) runs; null when Claude's files do not say.
/** @param {{ claude: ClaudeDefaults | null, model?: string | null }} params @returns {ClaudeModel | null} */
const getStartModel = ({ claude, model = null }) => {
  if (!claude) return null;
  const wanted = (model ?? claude.model)?.replace(CONTEXT_SUFFIX, "") ?? null;
  if (!wanted || wanted === "default") return claude.models.find((m) => m.isMain) ?? null;
  return claude.models.find((m) => m.id === (claude.aliases[wanted] ?? wanted)) ?? null;
};

// The name of the model Default starts: "Opus 5.6".
/** @param {ClaudeDefaults | null} claude @returns {string | null} */
export const getDefaultModelName = (claude) => getStartModel({ claude })?.name ?? null;

// The effort Default starts with, on the picked model: each model has its own.
/** @param {{ claude: ClaudeDefaults | null, model?: string | null }} params @returns {string | null} */
export const getDefaultEffort = ({ claude, model = null }) => {
  const started = getStartModel({ claude, model });
  if (!claude || !started) return null;
  return claude.efforts[started.id] ?? claude.effort ?? started.effort;
};

// Demo mode's: no settings, the first main model.
/** @type {ClaudeDefaults} */
export const DEMO_CLAUDE_DEFAULTS = {
  model: null, effort: null, efforts: {}, aliases: { opus: "claude-opus-5-6" }, models: [{ id: "claude-opus-5-6", name: "Opus 5.6", effort: "medium", isMain: true }],
};
