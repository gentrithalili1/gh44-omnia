// A function made inside another one that calls itself points at itself, so only the engine's cycle
// cleanup frees it and all it uses. Herdr's engine stops that cleanup for good once a window's script
// memory was nearly full, and from then on each call keeps some, until the window crashes. So a
// function that calls itself sits at module level.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DESK_DIR = fileURLToPath(new URL("../gh44-omnia/mods/gh44-desk/", import.meta.url));
// Copies of other mods' files (tools/sync-shared.mjs). Desk runs those of theirs that call themselves on a click only.
const COPIES = "lib/";

const LOCAL_FUNCTION = /^(\s+)(?:const|let|function|async function) (\w+)(?: = (?:\/\*\*.*?\*\/ )?(?:async )?(?=\(|\w+ =>|function))?/;

/** @param {string} line */
const withoutComment = (line) => line.replace(/\/\*.*?\*\//g, "").replace(/(^|\s)\/\/.*$/, "");

// "<line>: <name>" of each function made inside another one that names itself in its body.
/** @param {string} text @returns {string[]} */
const getSelfCalls = (text) => {
  const lines = text.split("\n").map(withoutComment);
  return lines.flatMap((line, i) => {
    const match = LOCAL_FUNCTION.exec(line);
    if (!match || !(line.includes("=>") || line.includes("function"))) return [];
    const [start, indent, name] = match;
    // Its body: the lines further in, up to the first one back at its own indent.
    let end = i + 1;
    while (end < lines.length && (lines[end].trim() === "" || lines[end].startsWith(`${indent} `))) end += 1;
    const body = [line.slice(start.length), ...lines.slice(i + 1, end)].join("\n");
    const isNamed = new RegExp(`(?<!\\w|(?<!\\.\\.)\\.)${name}\\(|\\.\\w+\\(${name}\\)`).test(body);
    return isNamed ? [`${i + 1}: ${name}`] : [];
  });
};

test("a local function that calls itself is found, by a call or passed on", () => {
  assert.deepEqual(getSelfCalls("const a = (n) => {\n  const walk = (m) => {\n    if (m) walk(m - 1);\n  };\n  walk(n);\n};"), ["2: walk"]);
  assert.deepEqual(getSelfCalls("const a = (n) => {\n  const flat = (r) => [r, ...r.kids.flatMap(flat)];\n  return flat(n);\n};"), ["2: flat"]);
  assert.deepEqual(getSelfCalls("const a = (n) => {\n  const under = (id) => n.list\n    .flatMap((x) => [x, ...under(x.id)]);\n  return under(n);\n};"), ["2: under"]);
  assert.deepEqual(getSelfCalls("const a = (n) => {\n  function walk(m) {\n    return walk(m);\n  }\n};"), ["2: walk"]);
});

test("a module-level function that calls itself is fine, and so is a local one called beside itself", () => {
  assert.deepEqual(getSelfCalls("const walk = (n) => (n ? walk(n - 1) : 0);"), []);
  assert.deepEqual(getSelfCalls("const a = (n) => {\n  const read = () => n.read();\n  return read();\n};"), []);
  assert.deepEqual(getSelfCalls("const a = (n) => {\n  const step = (m) => m + 1;\n  return step(n);\n};"), []);
});

test("no local function in Desk calls itself", () => {
  const files = readdirSync(DESK_DIR, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith(".js") && !path.startsWith(COPIES));
  assert.ok(files.length > 100);
  assert.deepEqual(files.flatMap((path) => getSelfCalls(readFileSync(`${DESK_DIR}${path}`, "utf8")).map((at) => `${path}:${at}`)), []);
});
