import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { DESK_COPIES, MODS_DIR } from "../tools/sync-shared.mjs";

const LIB = `${MODS_DIR}gh44-desk/lib/`;

test("every DESK_COPIES file is byte-identical to its master (run node tools/sync-shared.mjs)", () => {
  assert.ok(DESK_COPIES.length > 0);
  for (const [master, copy] of DESK_COPIES) {
    assert.ok(existsSync(`${MODS_DIR}${copy}`), `${copy} is missing`);
    assert.equal(readFileSync(`${MODS_DIR}${copy}`, "utf8"), readFileSync(`${MODS_DIR}${master}`, "utf8"), `${copy} differs from ${master}`);
  }
});

// Herdr writes this typings file into mod folders; .gitignore keeps it out of the repo.
const GENERATED = "gpui-kit.d.ts";

// Every file under lib/, relative to it.
const listLib = (dir = LIB, prefix = "") => readdirSync(dir).filter((name) => name !== GENERATED).flatMap((name) => (statSync(`${dir}${name}`).isDirectory()
  ? listLib(`${dir}${name}/`, `${prefix}${name}/`)
  : [`${prefix}${name}`]));

test("lib/ holds only manifest copies, and every relative import of a copy is a copy too", () => {
  const copies = new Set(DESK_COPIES.map(([, copy]) => copy.replace("gh44-desk/lib/", "")));
  for (const file of listLib()) assert.ok(copies.has(file), `lib/${file} is not in DESK_COPIES`);
  for (const file of copies) {
    const text = readFileSync(`${LIB}${file}`, "utf8");
    for (const [, spec] of text.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) {
      const target = new URL(spec, `file://${LIB}${file}`).pathname.replace(LIB, "");
      assert.ok(copies.has(target), `lib/${file} imports ${spec}, which is not copied`);
    }
  }
});
