import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseVersionTags, compareVersions, getLatestVersion, isCheckDue, getUpdateState, shouldToastUpdate, getSwapPlan, isFreshlyUpdated, readOmniaVersion, UPDATE_CHECK_INTERVAL_MS,
} from "../gh44-omnia/mods/gh44-omnia/update.js";

const LS_REMOTE = [
  "a1\trefs/tags/v1.0.0",
  "b2\trefs/tags/v1.10.0",
  "c3\trefs/tags/v1.9.2",
  "d4\trefs/tags/v1.9.2^{}",
  "e5\trefs/tags/nightly",
  "",
].join("\n");

test("release tags are read from git ls-remote, other tags skipped", () => {
  assert.deepEqual(parseVersionTags(LS_REMOTE), ["1.0.0", "1.10.0", "1.9.2"]);
  assert.deepEqual(parseVersionTags(""), []);
});

test("versions compare by number, not as text", () => {
  assert.ok(compareVersions({ a: "1.10.0", b: "1.9.2" }) > 0);
  assert.ok(compareVersions({ a: "1.0.0", b: "1.0.1" }) < 0);
  assert.equal(compareVersions({ a: "2.0.0", b: "2.0.0" }), 0);
});

test("the newest release wins", () => {
  assert.equal(getLatestVersion(parseVersionTags(LS_REMOTE)), "1.10.0");
  assert.equal(getLatestVersion([]), null);
});

test("a check is due once a day", () => {
  assert.equal(isCheckDue({ checkedAt: null, now: 0 }), true);
  assert.equal(isCheckDue({ checkedAt: 1000, now: 1000 + UPDATE_CHECK_INTERVAL_MS - 1 }), false);
  assert.equal(isCheckDue({ checkedAt: 1000, now: 1000 + UPDATE_CHECK_INTERVAL_MS }), true);
});

test("a newer release is available; the same or older one is not", () => {
  assert.deepEqual(getUpdateState({ current: "1.0.0", latest: "1.1.0", isLinked: false }), { status: "available", latest: "1.1.0" });
  assert.deepEqual(getUpdateState({ current: "1.1.0", latest: "1.1.0", isLinked: false }), { status: "upToDate" });
  assert.deepEqual(getUpdateState({ current: "1.2.0", latest: "1.1.0", isLinked: false }), { status: "upToDate" });
  assert.deepEqual(getUpdateState({ current: "1.0.0", latest: null, isLinked: false }), { status: "unknown" });
});

test("a linked checkout updates with git, never from a release", () => {
  assert.deepEqual(getUpdateState({ current: "1.0.0", latest: "2.0.0", isLinked: true }), { status: "linked" });
});

test("a new release toasts once", () => {
  const state = getUpdateState({ current: "1.0.0", latest: "1.1.0", isLinked: false });
  assert.equal(shouldToastUpdate({ state, toastedVersion: null }), true);
  assert.equal(shouldToastUpdate({ state, toastedVersion: "1.1.0" }), false);
  assert.equal(shouldToastUpdate({ state: { status: "upToDate" }, toastedVersion: null }), false);
});

test("the first start after an update says so, a first install or the same version does not", () => {
  assert.equal(isFreshlyUpdated({ lastRunVersion: "1.0.0", current: "1.1.0" }), true);
  assert.equal(isFreshlyUpdated({ lastRunVersion: null, current: "1.1.0" }), false);
  assert.equal(isFreshlyUpdated({ lastRunVersion: "1.1.0", current: "1.1.0" }), false);
});

test("a release replaces only our installed mods, this one last, and adds none", () => {
  assert.deepEqual(
    getSwapPlan({ releaseMods: ["gh44-omnia", "gh44-agents", "gh44-toasts", "gh44-new"], ourInstalledMods: ["gh44-agents", "gh44-omnia"] }),
    ["gh44-agents", "gh44-omnia"],
  );
});

test("the version a release ships is read from its version.js", () => {
  assert.equal(readOmniaVersion('export const OMNIA_VERSION = "1.4.0";\n'), "1.4.0");
  assert.equal(readOmniaVersion("nothing here"), null);
});
