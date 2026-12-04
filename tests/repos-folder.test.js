import { test } from "node:test";
import assert from "node:assert/strict";
import { readReposFolder, setReposFolder } from "../gh44-omnia/mods/gh44-omnia/repos-folder.js";

test("the repos folder reads from new-agent.json, null when missing or broken", () => {
  assert.equal(readReposFolder('{ "reposFolder": "~/Programming" }'), "~/Programming");
  assert.equal(readReposFolder(null), null);
  assert.equal(readReposFolder("not json"), null);
  assert.equal(readReposFolder('{ "reposFolder": " " }'), null);
});

test("a picked folder is saved under ~ when in the home folder, other keys kept", () => {
  const text = setReposFolder({ text: '{ "other": 1 }', folder: "/Users/me/Code", userHome: "/Users/me" });
  assert.deepEqual(JSON.parse(text), { other: 1, reposFolder: "~/Code" });
  assert.equal(JSON.parse(setReposFolder({ text: null, folder: "/opt/repos", userHome: "/Users/me" })).reposFolder, "/opt/repos");
  assert.equal(JSON.parse(setReposFolder({ text: null, folder: "/Users/me", userHome: "/Users/me/" })).reposFolder, "~");
});
