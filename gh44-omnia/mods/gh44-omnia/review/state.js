// The Review tab's pure part, re-exported from the files beside it: diff.js (parse and filter),
// agent.js (the followed agent and its edited files), blocks.js (a block as a patch), syntax.js (diff rows' syntax colors). Pure, so tests/ can load it without Herdr.
export { parseDiff, filterFiles, filterPaths, countBlocks } from "./diff.js";
export { nextAgent, readEditedFiles, EDIT_CALL } from "./agent.js";
export { toBlockPatch, toUndoPatch, toFilesPatch, needsRejectConfirm } from "./blocks.js";
export { lexLines, getSyntaxColors, getRowTokens, shouldColorFile, toFileDiffKey, MAX_SOURCE_BYTES } from "./syntax.js";

/** @typedef {import("./diff.js").DiffFile} DiffFile */
/** @typedef {import("./diff.js").DiffRow} DiffRow */
/** @typedef {import("./diff.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./agent.js").ReviewAgent} ReviewAgent */
/** @typedef {import("./blocks.js").ApplyAction} ApplyAction */
/** @typedef {import("./blocks.js").RejectScope} RejectScope */
/** @typedef {import("./syntax.js").SyntaxToken} SyntaxToken */
/** @typedef {import("./syntax.js").SourceLines} SourceLines */
/** @typedef {import("./syntax.js").SyntaxLine} SyntaxLine */
