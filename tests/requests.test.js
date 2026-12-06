import { test } from "node:test";
import assert from "node:assert/strict";
import { readRequests, addRequest, getNewRequests, REQUEST_KEEP_MS } from "../gh44-omnia/mods/gh44-agents/requests.js";

test("requests queue up in order: two sent at once both reach the list", () => {
  const one = addRequest({ saved: undefined, action: { kind: "clearSectionLabels", sectionId: "s1" }, id: "a", now: 1000 });
  const two = addRequest({ saved: one, action: { kind: "clearSectionLabels", sectionId: "s2" }, id: "b", now: 1010 });
  assert.deepEqual(getNewRequests({ saved: two, handled: new Set() }).map((r) => [r.id, r.sectionId]), [["a", "s1"], ["b", "s2"]]);
  assert.deepEqual(getNewRequests({ saved: two, handled: new Set(["a"]) }).map((r) => r.id), ["b"]);
});

test("old requests drop off when a new one comes; anything that isn't a queue reads as empty", () => {
  const old = addRequest({ saved: undefined, action: { kind: "rename" }, id: "a", now: 0 });
  assert.deepEqual(readRequests(addRequest({ saved: old, action: { kind: "rename" }, id: "b", now: REQUEST_KEEP_MS + 1 })).map((r) => r.id), ["b"]);
  assert.deepEqual(readRequests({ id: "x", kind: "rename" }), []);
  assert.deepEqual(readRequests([{ kind: "no id" }, null]), []);
});
