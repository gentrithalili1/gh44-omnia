// Pure, so tests/ can load it.
// The heads' words (desk.js island, 03 §4.2): a lead's "n sub agents", and the head width where the diff and shell heads drop pieces.

// The comp hides the head's quiet line and the mode labels below this island width (desk.css
// @container max-width 560px).
export const NARROW_HEAD_W = 560;

// "1 sub agent", "3 sub agents".
/** @param {number} n */
export const getChildrenText = (n) => `${n} ${n === 1 ? "sub agent" : "sub agents"}`;
