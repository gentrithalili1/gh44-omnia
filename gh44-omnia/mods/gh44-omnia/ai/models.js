// The Claude models the AI services offer in their settings. Each service keeps its own default.
// Pure, so tests/ and the Node services can load it without Herdr.

/** @typedef {"haiku" | "sonnet" | "opus"} Model */

/** @type {{ id: Model, label: string, description: string }[]} */
export const MODELS = [
  { id: "haiku", label: "Haiku", description: "fastest and cheapest" },
  { id: "sonnet", label: "Sonnet", description: "balanced" },
  { id: "opus", label: "Opus", description: "most thorough, slowest" },
];
