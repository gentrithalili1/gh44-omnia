// Pure, so tests/ can load it.
// The right island (desk.js renderRight): Overview, Changes or Factory for the shown team, or
// closed. Its icon tab and key toggle it: the shown one closes, another one switches to it.

export const RIGHT_KINDS = ["overview", "changes", "factory"];
export const RIGHT_CLOSED = "closed";
export const RIGHT_TITLES = { overview: "Overview", changes: "Changes", factory: "Factory" };

/** @param {string | null | undefined} right */
export const isRightOpen = (right) => RIGHT_KINDS.includes(right ?? "");

// The island after a click on `pick`'s icon tab, ⌘⇧O or ⌘⇧D.
/** @param {{ right: string | null | undefined, pick: string }} params */
export const getNextRight = ({ right, pick }) => {
  if (!RIGHT_KINDS.includes(pick)) throw new Error(`unknown right island: ${pick}`);
  return right === pick ? RIGHT_CLOSED : pick;
};
