import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAgentLinkAddress } from "../gh44-omnia/mods/gh44-agents/agentLink.js";

const MOD = JSON.parse(readFileSync(new URL("../gh44-omnia/mods/gh44-agents/mod.json", import.meta.url), "utf8"));
const RULE = new RegExp(MOD.link_handlers[0].pattern);

test("an agent link names its terminal address", () => {
  assert.equal(getAgentLinkAddress("http://omnia.localhost/agent/t4r"), "t4r");
  assert.equal(getAgentLinkAddress("https://omnia.localhost/agent/t4r/"), "t4r");
  assert.equal(getAgentLinkAddress("http://OMNIA.localhost/agent/t4r"), "t4r");
});

test("other URLs are not agent links", () => {
  for (const url of [
    "http://omnia.localhost/agent/",
    "http://omnia.localhost/agent/t4r/extra",
    "http://omnia.localhost/agents/t4r",
    "http://omnia.localhost:3000/agent/t4r",
    "http://example.com/agent/t4r",
    "http://omnia.localhost.evil.com/agent/t4r",
    "omnia://agent/t4r",
    "not a url",
  ]) assert.equal(getAgentLinkAddress(url), null, url);
});

test("mod.json's link rule sends agent links to the handler, not other URLs", () => {
  assert.equal(MOD.link_handlers[0].kind, "url");
  assert.match("http://omnia.localhost/agent/t4r", RULE);
  assert.match("https://omnia.localhost/agent/t4r", RULE);
  assert.doesNotMatch("https://github.com/omnia.localhost/agent/t4r", RULE);
  assert.doesNotMatch("http://omnia.localhost.evil.com/agent/t4r", RULE);
});
