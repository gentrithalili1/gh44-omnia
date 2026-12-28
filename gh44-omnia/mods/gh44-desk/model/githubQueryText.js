// Pure, so tests/ can load it.
// GitHub's search syntax in the GitHub panel tab's search field: which parts of the text are the value
// of a qualifier (label:"needs design", -author:ana), and how far a long text is moved to show the caret.

// GitHub's qualifiers for issues and pull requests. An unknown word before a colon is only text.
const QUALIFIERS = [
  "archived", "assignee", "author", "base", "closed", "commenter", "comments", "created", "draft", "head", "in", "interactions", "involves", "is", "label",
  "language", "linked", "mentions", "merged", "milestone", "no", "org", "project", "reactions", "reason", "repo", "review", "review-requested", "reviewed-by",
  "sort", "state", "status", "team", "team-review-requested", "type", "updated", "user", "user-review-requested",
];
// After a space, a bracket or the start, with an optional -; the value may be a list and hold quotes,
// the last of them not closed yet.
const QUALIFIED = /(^|[\s(])(-?)([a-z-]+):((?:"[^"]*(?:"|$)|[^\s"()])+)/gi;

/** @typedef {{ text: string, isValue: boolean, start: number }} QueryPiece */
// The text in pieces, each with its place in it.
/** @param {string} text @returns {QueryPiece[]} */
export const getQueryPieces = (text) => {
  /** @type {QueryPiece[]} */
  const pieces = [];
  let at = 0;
  /** @param {{ end: number, isValue: boolean }} params */
  const add = ({ end, isValue }) => {
    if (end > at) pieces.push({ text: text.slice(at, end), isValue, start: at });
    at = end;
  };
  for (const match of text.matchAll(QUALIFIED)) {
    if (!QUALIFIERS.includes(match[3].toLowerCase())) continue;
    const end = match.index + match[0].length;
    add({ end: end - match[4].length, isValue: false });
    add({ end, isValue: true });
  }
  add({ end: text.length, isValue: false });
  return pieces;
};

/** @param {string} text */
export const hasQueryValue = (text) => getQueryPieces(text).some((p) => p.isValue);

// How far left the text moves so the caret stays in the field: as little as it takes, and no more room
// at its end than the caret needs.
/** @param {{ offset: number, caret: number, text: number, field: number, room: number }} params in points; room: kept on the caret's sides. */
export const getTextOffset = ({ offset, caret, text, field, room }) => {
  if (field <= 0) return 0;
  const shown = Math.min(Math.max(offset, caret + room - field), Math.max(0, caret - room));
  return Math.max(0, Math.min(shown, text + room - field));
};

/** @typedef {{ start: number, end: number }} TextRange */
// The end of a selection that the caret is at: the one that moved. A field tells its range, not its direction.
/** @param {{ range: TextRange, before: TextRange, caret: number }} params caret: where it was. */
export const getCaretIndex = ({ range, before, caret }) => {
  if (range.start === before.start && range.end === before.end) return Math.min(Math.max(caret, range.start), range.end);
  return range.start !== before.start && range.end === before.end ? range.start : range.end;
};
