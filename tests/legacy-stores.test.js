import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { LEGACY_STORES, getLegacyStore, moveLegacyStores } from "../gh44-omnia/mods/gh44-omnia/legacy-stores.js";

const MOD = fileURLToPath(new URL("../gh44-omnia/mods/gh44-omnia/", import.meta.url));

// shared() over a plain object, as Herdr keeps it in shared.json.
const sharedOf = (initial) => {
  const state = { ...initial };
  return { state, read: (key) => state[key], write: (key, value) => { state[key] = value; } };
};

test("moveLegacyStores moves a saved hub.* value to its omnia.* key and clears the old key", () => {
  const settings = { skills: { github: { list: [] } } };
  const shared = sharedOf({ "hub.settings": settings, "hub.oncall.showToday": false, "gh44-omnia.update": { lastRunVersion: "1.2.0" } });
  moveLegacyStores(shared);
  assert.deepEqual(shared.state["omnia.settings"], settings);
  assert.equal(shared.state["omnia.oncall.showToday"], false);
  assert.deepEqual(shared.state["omnia.update"], { lastRunVersion: "1.2.0" });
  assert.equal(shared.state["hub.settings"], null);
  assert.equal(shared.state["gh44-omnia.update"], null);
});

test("moveLegacyStores keeps a value the new key already holds", () => {
  const shared = sharedOf({ "hub.tab": "linear", "omnia.tab": "oncall" });
  moveLegacyStores(shared);
  assert.equal(shared.state["omnia.tab"], "oncall");
  assert.equal(shared.state["hub.tab"], null);
});

test("moveLegacyStores moves once: a later run leaves the new value alone", () => {
  const shared = sharedOf({ "hub.collapsed": ["a"] });
  moveLegacyStores(shared);
  shared.write("omnia.collapsed", null);
  moveLegacyStores(shared);
  assert.equal(shared.state["omnia.collapsed"], null);
});

test("moveLegacyStores writes nothing when no old key is saved", () => {
  const writes = [];
  moveLegacyStores({ read: () => undefined, write: (key) => writes.push(key) });
  assert.deepEqual(writes, []);
});

test("getLegacyStore keeps a per-repo suffix and knows only renamed keys", () => {
  assert.equal(getLegacyStore("omnia.github.filters|/r/.git"), "hub.github.filters|/r/.git");
  assert.equal(getLegacyStore("omnia.linear.filters"), "hub.linear.filters");
  assert.equal(getLegacyStore("omnia.oncall.orgSelect"), null);
  assert.equal(getLegacyStore("omnia.sidebar"), null);
});

const modSources = (dir = MOD) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return modSources(path);
  return entry.name.endsWith(".js") && entry.name !== "legacy-stores.js" ? [readFileSync(path, "utf8")] : [];
});

test("the panel reads only omnia.* keys, and every moved key is one it uses", () => {
  const source = modSources().join("\n");
  assert.doesNotMatch(source, /["'`]hub\./);
  assert.doesNotMatch(source, /["'`]gh44-omnia\.update["'`]/);
  for (const key of Object.keys(LEGACY_STORES)) assert.ok(source.includes(`"${key}"`), `${key} is not used`);
});
