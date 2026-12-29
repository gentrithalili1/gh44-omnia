import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { findOpenSpace } from "../gh44-omnia/mods/gh44-desk/model/openSpaces.js";

const SPACES = [
  { id: "sp1", folder: "/c/Join/frontend", machine: null },
  { id: "sp2", folder: "/c/Join/frontend/", machine: null },
  { id: "wt1", folder: "/w/frontend/thu-1", machine: null },
  { id: "mini", folder: "/c/Join/gateway", machine: "mini" },
  { id: "home", folder: "", machine: null },
];
const find = (folder, machine) => findOpenSpace({ spaces: SPACES, folder, machine })?.id ?? null;

test("a folder that is open gives its space, the first when it is open twice, slash or not", () => {
  assert.equal(find("/c/Join/frontend"), "sp1");
  assert.equal(find("/c/Join/frontend/"), "sp1");
  assert.equal(find("/w/frontend/thu-1", ""), "wt1");
});

test("a folder inside a space, another machine's folder and no folder are not open", () => {
  assert.equal(find("/c/Join/frontend/src"), null);
  assert.equal(find("/c/Join/gateway"), null);
  assert.equal(find("/c/Join/gateway", "mini"), "mini");
  assert.equal(find("/c/Join/frontend", "mini"), null);
  assert.equal(find(""), null);
});

// These start an agent or a new space on purpose, or wait for the space they add.
const OWN_SPACE_NEW = ["githubRun.js", "mainSpaces.js", "newPicker.js", "newWork.js", "openSpaces.js", "rowActions.js"];

test("only openFolderAsSpace adds a plain space by its folder", () => {
  const io = new URL("../gh44-omnia/mods/gh44-desk/io/", import.meta.url);
  const calls = readdirSync(io).filter((f) => f.endsWith(".js") && !f.endsWith(".d.ts"))
    .flatMap((f) => [...readFileSync(new URL(f, io), "utf8").matchAll(/run\("space\.new", (\{.*\})\)/g)].map((m) => ({ f, args: m[1] })));
  assert.deepEqual([...new Set(calls.map((c) => c.f))].sort(), OWN_SPACE_NEW);
  for (const { f, args } of calls.filter((c) => ["newPicker.js", "rowActions.js"].includes(c.f))) {
    assert.ok(!args.includes("folder") || args.includes("argv"), `${f}: ${args}`);
  }
});
