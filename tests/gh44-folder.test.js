import { test } from "node:test";
import assert from "node:assert/strict";
import { getCheckoutFolder, getGh44ReposFolder } from "../gh44-omnia/mods/gh44-omnia/gh44-folder.js";

const LINK = "/Users/me/code/gh44-omnia/gh44-omnia/mods/gh44-omnia";

test("a linked mod points at its gh44-omnia checkout", () => {
  assert.equal(getCheckoutFolder(LINK), "/Users/me/code/gh44-omnia");
  assert.equal(getCheckoutFolder(`${LINK}/\n`), "/Users/me/code/gh44-omnia");
});

test("a mod copied from the gallery, or linked from elsewhere, has no checkout", () => {
  assert.equal(getCheckoutFolder(null), null);
  assert.equal(getCheckoutFolder(""), null);
  assert.equal(getCheckoutFolder("/Users/me/code/gh44-omnia/mods/hub"), null);
});

test("the gh44 repos are cloned next to the checkout", () => {
  assert.equal(getGh44ReposFolder({ linkTarget: LINK, home: "/Users/me" }), "/Users/me/code");
});

test("without a checkout, the gh44 repos are cloned into the home folder", () => {
  assert.equal(getGh44ReposFolder({ linkTarget: null, home: "/Users/me" }), "/Users/me/.herdr/gh44");
});
