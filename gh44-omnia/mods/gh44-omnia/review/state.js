// The Review tab's pure part, re-exported from the files beside it: diff.js (parse and filter),
// agent.js (the followed agent and its edited files), blocks.js (a block as a patch), syntax.js (diff rows' syntax colors),
// comments.js (draft comments and the review message), feedback.js (sending to a busy agent, new blocks),
// editor.js (Open in editor), commit.js (Commit staged).
// Pure, so tests/ can load it without Herdr.
export { parseDiff, filterFiles, filterPaths, countBlocks, toHunkRange } from "./diff.js";
export { nextAgent, readEditedFiles, EDIT_CALL } from "./agent.js";
export { toBlockPatch, toUndoPatch, toFilesPatch, needsRejectConfirm } from "./blocks.js";
export { lexLines, getSyntaxColors, getRowTokens, shouldColorFile, toFileDiffKey, MAX_SOURCE_BYTES } from "./syntax.js";
export { toAnchor, findRow, locateAnchor, isOutdated, isInAnchor, toRowKey, placeDrafts, toReviewMessage, pickReviewSend, settleReviewSend, toSendSummary } from "./comments.js";
export { getSendStep, restoreReview, toBlockKey, findNewBlocks, getReviewBadge } from "./feedback.js";
export { pickEditor, getEditorLabel, toOpenCommand, readEditorEnv, getOpenLine, AUTO_EDITOR, KNOWN_EDITORS, EDITOR_ENV_MARKS, CLI_NAME } from "./editor.js";
export { toCommitMessage, toTicketId, toOpenPrSend } from "./commit.js";

/** @typedef {import("./diff.js").DiffFile} DiffFile */
/** @typedef {import("./diff.js").DiffRow} DiffRow */
/** @typedef {import("./diff.js").ChangeBlock} ChangeBlock */
/** @typedef {import("./agent.js").ReviewAgent} ReviewAgent */
/** @typedef {import("./blocks.js").ApplyAction} ApplyAction */
/** @typedef {import("./blocks.js").RejectScope} RejectScope */
/** @typedef {import("./syntax.js").SyntaxToken} SyntaxToken */
/** @typedef {import("./syntax.js").SourceLines} SourceLines */
/** @typedef {import("./syntax.js").SyntaxLine} SyntaxLine */
/** @typedef {import("./comments.js").CommentAnchor} CommentAnchor */
/** @typedef {import("./comments.js").DraftComment} DraftComment */
/** @typedef {import("./comments.js").RejectedNote} RejectedNote */
/** @typedef {import("./feedback.js").SendStep} SendStep */
