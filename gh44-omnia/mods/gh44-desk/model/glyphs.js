// Pure, so tests/ can load it.
// The seven state glyphs (comps/shared/session.js glyph()): shape carries the state, color repeats
// it. svg() paints one color (spike 0.3), so a two-color glyph is two stacked layers, each an SVG
// file in ui/icons/ tinted with a token role. `spin` turns that layer (the working arc).

export const GLYPH_STATES = ["working", "quiet", "needs", "blocked", "done", "todo", "idle"];

export const GLYPH_LABELS = {
  working: "Working",
  quiet: "Working, quiet",
  needs: "Needs you",
  blocked: "Blocked",
  done: "Done",
  todo: "To do",
  idle: "Idle",
};

/** @type {Record<string, { file: string, role: string, isSpinning?: boolean }[]>} */
export const GLYPH_LAYERS = {
  working: [{ file: "glyph-ring", role: "border" }, { file: "glyph-arc", role: "working", isSpinning: true }],
  quiet: [{ file: "glyph-quiet", role: "working" }],
  needs: [{ file: "glyph-needs-disc", role: "needs" }, { file: "glyph-needs-mark", role: "island" }],
  blocked: [{ file: "glyph-blocked-box", role: "blocked" }, { file: "glyph-blocked-x", role: "island" }],
  done: [{ file: "glyph-done", role: "done" }],
  todo: [{ file: "glyph-todo", role: "todo" }],
  idle: [{ file: "glyph-ring", role: "idle" }],
};

// The layers of a state; an unknown state draws as idle (the comp's default branch).
/** @param {string} state */
export const getGlyphLayers = (state) => GLYPH_LAYERS[state] ?? GLYPH_LAYERS.idle;

/** @param {string} state */
export const getGlyphLabel = (state) => GLYPH_LABELS[state] ?? GLYPH_LABELS.idle;
