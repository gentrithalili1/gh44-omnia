// Syntax colors for the Review tab's diff rows: a small JS/TS lexer over a whole file, split into
// lines, and the colors for its token kinds (gh44's Zed colors on a gh44 theme, else the Files
// mod's ANSI map). Pure, so tests/ can load it without Herdr.
import { gh44Syntax } from "./gh44-syntax.js";

/** @typedef {import("./diff.js").DiffRow} DiffRow */
/** @typedef {import("./diff.js").DiffFile} DiffFile */
// Zed's syntax keys, so a gh44 theme's colors map one to one.
/**
 * @typedef {"keyword" | "string" | "string.regex" | "comment" | "number" | "constant.builtin" | "function" | "type" | "tag"
 *   | "tag.component" | "property" | "operator" | "punctuation"} SyntaxKind
 */
// kind null: plain text.
/** @typedef {{ text: string, kind: SyntaxKind | null }} SyntaxToken */
// A line's text and its tokens; text is kept so a row is matched with one ===.
/** @typedef {{ text: string, tokens: SyntaxToken[] }} SyntaxLine */
// A file's lines per side: old (the diff's - side), new (+ and context). null: not read or not colored.
/** @typedef {{ old: SyntaxLine[] | null, new: SyntaxLine[] | null }} SourceLines */

const KEYWORDS = new Set([
  "abstract", "as", "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger", "declare", "default",
  "delete", "do", "else", "enum", "export", "extends", "finally", "for", "from", "function", "if", "implements", "import", "in",
  "instanceof", "interface", "keyof", "let", "namespace", "new", "of", "private", "protected", "public", "readonly", "return",
  "satisfies", "static", "super", "switch", "this", "throw", "try", "type", "typeof", "var", "void", "while", "with", "yield",
]);
const CONSTANTS = new Set(["true", "false", "null", "undefined"]);
// Keywords after which a / starts a regex and a < a JSX tag.
const EXPRESSION_KEYWORDS = new Set(["return", "typeof", "instanceof", "in", "of", "new", "delete", "void", "throw", "case", "do", "else", "yield", "await"]);
// A JSX element's last > or /> ends an expression too.
const CLOSERS = new Set([")", "]", "}", ">", "/>"]);

const SPACE = /\s+/y;
const NUMBER = /(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?|\.\d[\d_]*(?:[eE][+-]?\d+)?)n?/y;
const IDENTIFIER = /[A-Za-z_$#À-￿][\w$À-￿]*/y;
const TAG_NAME = /[A-Za-z_$][\w$.-]*/y;
// One operator at a time, so >< in JSX (a tag's end, the next tag's start) is two tokens.
const OPERATOR = /=>|\+\+|--|\?\.(?!\d)|>>>=?|>>=?|<<=?|\*\*=?|&&=?|\|\|=?|\?\?=?|[!=]=?=?|[+\-*\/%&|^<>]=?|[~?:!]/y;
const MEMBER_ACCESS = new Set([".", "?."]);
const PUNCTUATION = "(){}[];,.";
const SPREAD = "...";
const PASCAL_CASE = /^[A-Z].*[a-z]/;
const NEXT_CALL = /\s*\(/y;
const SYNTAX_EXTENSIONS = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"]);
// No JSX here, so <T>(x) is a generic or a cast, never a tag.
const NO_JSX_EXTENSIONS = new Set(["ts", "mts", "cts"]);
// A tag-like <T, or <T extends in a .tsx file is a generic.
const GENERIC_AFTER = /\s*(?:,|extends\b)/y;
// JSX text runs to the next tag or {.
const JSX_TEXT = /[^<{]+/y;
const TAG_START = /[A-Za-z>]/;
// Either side over this many bytes (1 MiB) leaves the whole file plain.
export const MAX_SOURCE_BYTES = 1024 * 1024;

/** @param {{ re: RegExp, text: string, at: number }} params @returns {number} the end, or at when it does not match */
const matchAt = ({ re, text, at }) => {
  re.lastIndex = at;
  return re.test(text) ? re.lastIndex : at;
};

/** @param {SyntaxToken | null} prev */
const isExpressionStart = (prev) => {
  if (!prev) return true;
  if (prev.kind === "operator") return true;
  if (prev.kind === "keyword") return EXPRESSION_KEYWORDS.has(prev.text);
  if (prev.kind === "punctuation") return !CLOSERS.has(prev.text);
  return false;
};

// A quoted string's end: past its closing quote, or at the line's end when it is not closed.
/** @param {{ text: string, at: number }} params */
const readQuote = ({ text, at }) => {
  const quote = text[at];
  let i = at + 1;
  while (i < text.length && text[i] !== quote && text[i] !== "\n") i += text[i] === "\\" ? 2 : 1;
  return Math.min(text.length, i + 1);
};

// A template's text from at: ends past its closing ` (isOpen false), or at a ${ (isOpen true).
/** @param {{ text: string, at: number }} params */
const readTemplate = ({ text, at }) => {
  let i = at;
  while (i < text.length) {
    if (text[i] === "\\") i += 2;
    else if (text[i] === "`") return { end: i + 1, isOpen: false };
    else if (text[i] === "$" && text[i + 1] === "{") return { end: i, isOpen: true };
    else i += 1;
  }
  return { end: text.length, isOpen: false };
};

// A regex literal's end from its opening /, or null when the line ends first (then it is a division).
/** @param {{ text: string, at: number }} params */
const readRegex = ({ text, at }) => {
  let i = at + 1;
  let isInClass = false;
  while (i < text.length && text[i] !== "\n") {
    const c = text[i];
    if (c === "\\") i += 2;
    else {
      if (c === "[") isInClass = true;
      else if (c === "]") isInClass = false;
      else if (c === "/" && !isInClass) return matchAt({ re: /[a-z]*/y, text, at: i + 1 });
      i += 1;
    }
  }
  return null;
};

/** @param {string} path */
const getExtension = (path) => {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1);
};

// <T, or <T extends: a generic's type parameter, not a tag. at: just past the <.
/** @param {{ text: string, at: number }} params */
const isGenericAt = ({ text, at }) => {
  const nameEnd = matchAt({ re: TAG_NAME, text, at });
  return nameEnd > at && matchAt({ re: GENERIC_AFTER, text, at: nameEnd }) > nameEnd;
};

// What the lexer is inside, innermost last: a { (brace), a template's ${ (template), a JSX opening tag's
// attributes (tag), a closing tag (closeTag), an element's children (children, JSX text).
/** @typedef {"brace" | "template" | "tag" | "closeTag" | "children"} LexFrame */

// The whole text as tokens; a block comment, template or JSX element keeps going across lines.
/** @param {{ text: string, isJsx: boolean }} params @returns {SyntaxToken[]} */
const lexTokens = ({ text, isJsx }) => {
  /** @type {SyntaxToken[]} */
  const tokens = [];
  /** @type {SyntaxToken | null} */
  let prev = null;
  /** @type {LexFrame[]} */
  const frames = [];
  let i = 0;
  /** @param {{ end: number, kind: SyntaxKind | null }} params */
  const push = ({ end, kind }) => {
    if (end <= i) return;
    const token = { text: text.slice(i, end), kind };
    tokens.push(token);
    if (kind !== "comment") prev = token;
    i = end;
  };
  // A template's text from i, read from "from" (past the ` or the }); a ${ opens an expression.
  /** @param {number} from */
  const pushTemplate = (from) => {
    const part = readTemplate({ text, at: from });
    push({ end: part.end, kind: "string" });
    if (!part.isOpen) return;
    frames.push("template");
    push({ end: part.end + 2, kind: "punctuation" });
  };
  // <name or </name (no name: a fragment), then its attributes up to > or />.
  /** @param {{ isClose: boolean }} params */
  const pushTag = ({ isClose }) => {
    push({ end: i + (isClose ? 2 : 1), kind: "punctuation" });
    const end = matchAt({ re: TAG_NAME, text, at: i });
    const name = text.slice(i, end);
    push({ end, kind: /^[A-Z]/.test(name) || name.includes(".") ? "tag.component" : "tag" });
    frames.push(isClose ? "closeTag" : "tag");
  };
  // A tag's > or />: an opening tag's > starts its children; a closing tag's, or a />, ends the element.
  /** @param {{ frame: "tag" | "closeTag", isSelfClosing: boolean }} params */
  const endTag = ({ frame, isSelfClosing }) => {
    push({ end: i + (isSelfClosing ? 2 : 1), kind: "punctuation" });
    frames.pop();
    if (frame === "tag" && !isSelfClosing) frames.push("children");
    if (frame === "closeTag" && frames.at(-1) === "children") frames.pop();
  };
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    const frame = frames.at(-1);
    if (frame === "children") {
      if (c === "{") {
        frames.push("brace");
        push({ end: i + 1, kind: "punctuation" });
      } else if (c === "<") {
        pushTag({ isClose: next === "/" });
      } else {
        push({ end: matchAt({ re: JSX_TEXT, text, at: i }), kind: null });
      }
      continue;
    }
    if ((frame === "tag" || frame === "closeTag") && c === ">") {
      endTag({ frame, isSelfClosing: false });
      continue;
    }
    if (frame === "tag" && c === "/" && next === ">") {
      endTag({ frame, isSelfClosing: true });
      continue;
    }
    const space = matchAt({ re: SPACE, text, at: i });
    if (space > i) {
      tokens.push({ text: text.slice(i, space), kind: null });
      i = space;
      continue;
    }
    if (c === "/" && next === "/") {
      const end = text.indexOf("\n", i);
      push({ end: end === -1 ? text.length : end, kind: "comment" });
      continue;
    }
    if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      push({ end: end === -1 ? text.length : end + 2, kind: "comment" });
      continue;
    }
    if (c === '"' || c === "'") {
      push({ end: readQuote({ text, at: i }), kind: "string" });
      continue;
    }
    if (c === "`") {
      pushTemplate(i + 1);
      continue;
    }
    if (c === "{") {
      frames.push("brace");
      push({ end: i + 1, kind: "punctuation" });
      continue;
    }
    if (c === "}") {
      const isTemplate = frame === "template";
      if (frame === "brace" || isTemplate) frames.pop();
      push({ end: i + 1, kind: "punctuation" });
      if (isTemplate) pushTemplate(i);
      continue;
    }
    // <name opens a tag where an expression starts (a < b compares), unless it reads as a generic.
    if (isJsx && c === "<" && TAG_START.test(next ?? "") && isExpressionStart(prev) && !isGenericAt({ text, at: i + 1 })) {
      pushTag({ isClose: false });
      continue;
    }
    if (c === "/" && isExpressionStart(prev)) {
      const end = readRegex({ text, at: i });
      if (end !== null) {
        push({ end, kind: "string.regex" });
        continue;
      }
    }
    const number = matchAt({ re: NUMBER, text, at: i });
    if (number > i && !(c === "." && !/\d/.test(next ?? ""))) {
      push({ end: number, kind: "number" });
      continue;
    }
    const word = matchAt({ re: IDENTIFIER, text, at: i });
    if (word > i) {
      push({ end: word, kind: getWordKind({ word: text.slice(i, word), isCall: matchAt({ re: NEXT_CALL, text, at: word }) > word, prev }) });
      continue;
    }
    if (text.startsWith(SPREAD, i)) {
      push({ end: i + SPREAD.length, kind: "punctuation" });
      continue;
    }
    if (PUNCTUATION.includes(c)) {
      push({ end: i + 1, kind: "punctuation" });
      continue;
    }
    const operator = matchAt({ re: OPERATOR, text, at: i });
    push({ end: operator > i ? operator : i + 1, kind: operator > i ? "operator" : null });
  }
  return tokens;
};

/** @param {{ word: string, isCall: boolean, prev: SyntaxToken | null }} params @returns {SyntaxKind | null} */
const getWordKind = ({ word, isCall, prev }) => {
  if (prev && MEMBER_ACCESS.has(prev.text) && prev.kind !== "string") return isCall ? "function" : "property";
  if (CONSTANTS.has(word)) return "constant.builtin";
  if (KEYWORDS.has(word)) return "keyword";
  if (isCall) return "function";
  if (PASCAL_CASE.test(word)) return "type";
  return null;
};

// A file's text as lines of tokens; a token that spans lines (a block comment, a template, JSX text)
// is cut at each line break. Neighbors of one kind merge, so a row draws few spans. path: its
// extension turns JSX off in .ts, .mts and .cts files.
/** @param {{ text: string, path: string }} params @returns {SyntaxLine[]} */
export const lexLines = ({ text, path }) => {
  /** @type {SyntaxToken[][]} */
  const lines = [[]];
  for (const token of lexTokens({ text, isJsx: !NO_JSX_EXTENSIONS.has(getExtension(path)) })) {
    token.text.split("\n").forEach((piece, index) => {
      if (index > 0) lines.push([]);
      if (!piece) return;
      const line = lines[lines.length - 1];
      const last = line.at(-1);
      if (last && last.kind === token.kind) last.text += piece;
      else line.push({ text: piece, kind: token.kind });
    });
  }
  const texts = text.split("\n");
  return lines.map((tokens, index) => ({ text: texts[index] ?? "", tokens }));
};

// Each kind's color: gh44's Zed colors on a gh44 theme, else the Files mod's ANSI map; a kind without
// one is plain text (t.foreground).
/**
 * @param {{ background: string, foreground: `#${string}`, dim: `#${string}`, ansi1: `#${string}`, ansi2: `#${string}`,
 *   ansi3: `#${string}`, ansi4: `#${string}`, ansi5: `#${string}`, ansi6: `#${string}` }} t
 * @returns {Record<SyntaxKind, string>}
 */
export const getSyntaxColors = (t) => {
  /** @type {Record<string, string | undefined>} */
  const map = gh44Syntax(t) ?? {
    keyword: t.ansi5, string: t.ansi2, "string.regex": t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1,
    "constant.builtin": t.ansi6,
  };
  /** @param {SyntaxKind} kind */
  const pick = (kind) => map[kind] ?? t.foreground;
  return {
    keyword: pick("keyword"), string: pick("string"), "string.regex": pick("string.regex"), comment: pick("comment"), number: pick("number"),
    "constant.builtin": pick("constant.builtin"), function: pick("function"), type: pick("type"), tag: pick("tag"),
    "tag.component": pick("tag.component"), property: pick("property"), operator: pick("operator"), punctuation: pick("punctuation"),
  };
};

// Whether a file's rows get syntax colors: the setting is on and it is JS/TS. Size: loadSources (client.js).
/** @param {{ path: string, isOn: boolean }} params */
export const shouldColorFile = ({ path, isOn }) => isOn && SYNTAX_EXTENSIONS.has(getExtension(path));

// A file's diff as one key: the same while its diff is, so its sources are read again only when it changed.
/** @param {DiffFile} file */
export const toFileDiffKey = (file) => [file.mode, ...file.hunks.map((hunk) => hunk.header), ...file.blocks.map((block) => block.id)].join("\n");

// A diff row's tokens: a - row from the old side, a + or context row from the new one, by its line
// number. null (plain) when that side is not read or its line is not the row's text (read before the file changed).
/** @param {{ row: DiffRow, lines: SourceLines }} params @returns {SyntaxToken[] | null} */
export const getRowTokens = ({ row, lines }) => {
  const side = row.kind === "-" ? lines.old : lines.new;
  const lineNo = row.kind === "-" ? row.oldNo : row.newNo;
  if (!side || lineNo === null) return null;
  const line = side[lineNo - 1];
  return line && line.text === row.text ? line.tokens : null;
};
