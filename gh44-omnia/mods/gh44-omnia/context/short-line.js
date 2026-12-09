// One short line of text: control characters dropped, whitespace folded, capped with "…". Pure.

/** @param {{ text: string, max: number }} params */
export const toShortLine = ({ text, max }) => {
  // Control and format characters first (ESC, bidi overrides, zero-width): a row or a terminal
  // paste must not act on them.
  const line = text.replace(/[\p{Cc}\p{Cf}]+/gu, (chars) => (/[\t\n\r]/.test(chars) ? " " : "")).replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};
