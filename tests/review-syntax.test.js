import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lexLines, getSyntaxColors, getRowTokens, shouldColorFile, toFileDiffKey, parseDiff } from "../gh44-omnia/mods/gh44-omnia/review/state.js";

const WORKTREE_DIFF = readFileSync(new URL("./fixtures/review-worktree.diff", import.meta.url), "utf8");

/** @param {{ tokens: { text: string, kind: string | null }[] }} line @param {string} text */
const kindOf = (line, text) => line.tokens.find((token) => token.text === text)?.kind;

// A theme as themeColors() gives it: gh44 dark's background, ANSI colors that differ from gh44's.
const GH44_DARK = { background: "#101114", foreground: "#cccccc", dim: "#777777", ansi1: "#ff0001", ansi2: "#ff0002", ansi3: "#ff0003", ansi4: "#ff0004", ansi5: "#ff0005", ansi6: "#ff0006" };
const OTHER_THEME = { ...GH44_DARK, background: "#000000" };

test("a block comment and a template string that span hunks color right on lines far below where they start", () => {
  const filler = Array.from({ length: 30 }, (_, i) => ` * note ${i}`).join("\n");
  const text = [
    "/*", filler, " const x = 1; */",
    "const s = `start", "middle ${name} line", "if (x) return", "end`;",
    "const y = 2;",
  ].join("\n");
  const lines = lexLines({ text, path: "a.ts" });
  assert.equal(lines.length, 37);
  // Line 31: inside the comment, code-looking text is still comment.
  assert.deepEqual(lines[30], { text: " * note 29", tokens: [{ text: " * note 29", kind: "comment" }] });
  assert.deepEqual(lines[31].tokens, [{ text: " const x = 1; */", kind: "comment" }]);
  // The template's later lines: text is string, ${name} an expression.
  assert.equal(kindOf(lines[33], "middle "), "string");
  assert.equal(kindOf(lines[33], "name"), null);
  assert.equal(kindOf(lines[34], "if (x) return"), "string");
  assert.equal(kindOf(lines[35], "end`"), "string");
  // After both close, code is code again.
  assert.equal(kindOf(lines[36], "const"), "keyword");
  assert.equal(kindOf(lines[36], "2"), "number");
  // A diff row far below the start gets its line's tokens by its line number.
  const row = { kind: " ", text: "if (x) return", oldNo: 35, newNo: 35, block: null, isEndless: false };
  assert.deepEqual(getRowTokens({ row, lines: { old: null, new: lines } }), [{ text: "if (x) return", kind: "string" }]);
});

test("JSX tags and components, keywords, strings, functions, types, properties and regex literals get their kinds", () => {
  const [line] = lexLines({ path: "App.tsx", text: `export const App = () => <Card title="Hi" onClick={handleClick}><div>{user.name}</div></Card>;` });
  assert.equal(kindOf(line, "export"), "keyword");
  assert.equal(kindOf(line, "App"), "type");
  assert.equal(kindOf(line, "Card"), "tag.component");
  assert.equal(kindOf(line, "div"), "tag");
  assert.equal(kindOf(line, '"Hi"'), "string");
  assert.equal(kindOf(line, "name"), "property");
  const [call] = lexLines({ path: "a.ts", text: "const n = parseInt(s, 10) / 2 + items.at(-1) ?? null; const re = /a\\/b/g;" });
  assert.equal(kindOf(call, "parseInt"), "function");
  assert.equal(kindOf(call, "at"), "function");
  assert.equal(kindOf(call, "null"), "constant.builtin");
  assert.equal(kindOf(call, "/a\\/b/g"), "string.regex");
  // A / after a value divides.
  assert.equal(kindOf(call, "/"), "operator");
  // a < b compares; it opens no tag.
  const [compare] = lexLines({ path: "a.tsx", text: "if (a < b) x = 1;" });
  assert.deepEqual(compare.tokens.filter((token) => token.kind === "tag"), []);
  assert.equal(kindOf(compare, "<"), "operator");
});

test("a - row reads the old side, a + or context row the new side; a row whose text differs stays plain", () => {
  const lines = { old: lexLines({ text: "const a = 1;", path: "a.js" }), new: lexLines({ text: "let a = 1;", path: "a.js" }) };
  const removed = { kind: "-", text: "const a = 1;", oldNo: 1, newNo: null, block: 0, isEndless: false };
  const added = { kind: "+", text: "let a = 1;", oldNo: null, newNo: 1, block: 0, isEndless: false };
  assert.equal(getRowTokens({ row: removed, lines })?.[0]?.text, "const");
  assert.equal(getRowTokens({ row: added, lines })?.[0]?.text, "let");
  // Stale source (the file changed since it was read): plain.
  assert.equal(getRowTokens({ row: { ...added, text: "var a = 1;" }, lines }), null);
  assert.equal(getRowTokens({ row: removed, lines: { old: null, new: lines.new } }), null);
});

test("a gh44 theme gets the Zed colors; any other theme the Files mod's ANSI map", () => {
  const gh44 = getSyntaxColors(GH44_DARK);
  assert.equal(gh44.keyword, "#C59172");
  assert.equal(gh44.string, "#9EBF7A");
  assert.equal(gh44["tag.component"], "#5CB8A2");
  assert.equal(gh44["string.regex"], "#F08BA2");
  assert.equal(getSyntaxColors({ ...GH44_DARK, background: "#FAF7F3" }).keyword, "#B64309");
  const other = getSyntaxColors(OTHER_THEME);
  assert.deepEqual(
    [other.keyword, other.string, other.comment, other.function, other.type, other.number, other["constant.builtin"]],
    ["#ff0005", "#ff0002", "#777777", "#ff0004", "#ff0003", "#ff0001", "#ff0006"],
  );
  // A regex has no ANSI color of its own: string's.
  assert.equal(other["string.regex"], "#ff0002");
  // Kinds the ANSI map has no color for read as plain text.
  assert.equal(other.property, "#cccccc");
});

test("only JS/TS files get colors; others, or with the setting off, stay plain", () => {
  for (const path of ["a.ts", "src/b.tsx", "c.js", "d.jsx", "e.mjs", "f.cjs", "g.mts", "h.cts"]) {
    assert.equal(shouldColorFile({ path, isOn: true }), true, path);
  }
  for (const path of ["README.md", "styles.css", "data.json", "Makefile", "ts", "src.ts/notes"]) {
    assert.equal(shouldColorFile({ path, isOn: true }), false, path);
  }
  assert.equal(shouldColorFile({ path: "a.ts", isOn: false }), false);
});

test("a file's diff key stays while its diff does and changes when a block changes, so sources are read again only then", () => {
  const [app] = parseDiff(WORKTREE_DIFF);
  const [same] = parseDiff(WORKTREE_DIFF);
  assert.equal(toFileDiffKey(same), toFileDiffKey(app));
  const [edited] = parseDiff(WORKTREE_DIFF.replace("+E2", "+E3"));
  assert.notEqual(toFileDiffKey(edited), toFileDiffKey(app));
});

/** @param {string} text */
const lexTsx = (text) => lexLines({ text, path: "View.tsx" });

test("JSX text is plain, never a string or a comment, and code in { } inside it is code again", () => {
  const [quote] = lexTsx("const a = <p>Don't stop</p>;");
  assert.deepEqual(quote.tokens.filter((token) => token.kind === "string"), []);
  assert.equal(kindOf(quote, "Don't stop"), null);
  assert.equal(kindOf(quote, "const"), "keyword");
  const [url] = lexTsx('const b = <a href="https://x">https://x</a>; const c = 1;');
  assert.equal(kindOf(url, "https://x"), null);
  assert.deepEqual(url.tokens.filter((token) => token.kind === "comment"), []);
  // After the element closes, code again.
  assert.equal(kindOf(url, "1"), "number");
  const [expression] = lexTsx("const d = <b>{a}<i>x</i> and {'y'}</b>;");
  assert.equal(kindOf(expression, "i"), "tag");
  assert.equal(kindOf(expression, "'y'"), "string");
  assert.equal(kindOf(expression, " and "), null);
  const [hello] = lexTsx("const e = <p>Hello <b>you</b> 'x'</p>;");
  assert.equal(kindOf(hello, "b"), "tag");
  assert.equal(kindOf(hello, " 'x'"), null);
});

test("a multi-line JSX element keeps its text plain across lines and returns to code after its outermost closing tag", () => {
  const lines = lexTsx([
    "return (",
    "  <Card>",
    "    <p>It's a // note",
    "    </p>",
    "    {isOpen ? <Icon /> : null}",
    "    /* still text */",
    "  </Card>",
    ");",
    "const n = 2 < 3;",
  ].join("\n"));
  assert.equal(kindOf(lines[1], "Card"), "tag.component");
  assert.deepEqual(lines[2].tokens.filter((token) => token.kind === "string" || token.kind === "comment"), []);
  assert.equal(kindOf(lines[4], "null"), "constant.builtin");
  assert.equal(kindOf(lines[4], "Icon"), "tag.component");
  assert.equal(kindOf(lines[5], "    /* still text */"), null);
  assert.equal(kindOf(lines[6], "Card"), "tag.component");
  assert.equal(kindOf(lines[8], "const"), "keyword");
  assert.equal(kindOf(lines[8], "<"), "operator");
});

test("generics stay code: <T,> in .tsx, and <T> in a .ts file, where there is no JSX", () => {
  const [tsx] = lexTsx("const f = <T,>(x: T) => x; const y = 1;");
  assert.deepEqual(tsx.tokens.filter((token) => token.kind === "tag"), []);
  assert.equal(kindOf(tsx, "1"), "number");
  const [ts] = lexLines({ path: "a.ts", text: "const g = <T>(x: T) => x; const y = 1;" });
  assert.deepEqual(ts.tokens.filter((token) => token.kind === "tag"), []);
  assert.equal(kindOf(ts, "1"), "number");
});
