// Agent icons on Logos (model/logos.js): which logo an agent shows, where a lead's crown sits, and its state's mark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { getLogo, getLogoRole, getCrownSeat, getStateMark, getSeenState, PLAIN_LOGO, CLOSED_LOGO, LOGO_SIZE } from "../gh44-omnia/mods/gh44-desk/model/logos.js";
import { DESK_STATES } from "../gh44-omnia/mods/gh44-desk/model/states.js";
import { getTokens, APPEARANCES } from "../gh44-omnia/mods/gh44-desk/model/tokens.js";
import { getDeskWorld } from "../gh44-omnia/mods/gh44-desk/model/world.js";
import { getTabInfo } from "../gh44-omnia/mods/gh44-desk/model/tabs.js";

const CODEX = { agent: true, key: "codex", name: "Codex", icon: "icons/codex.svg", tint: false };

test("an agent shows its program's icon; one Herdr does not know shows the plain agent", () => {
  assert.deepEqual(getLogo(CODEX), { key: "codex", icon: "icons/codex.svg", tint: false });
  assert.equal(getLogo({ agent: false, key: "shell", icon: "icons/shell.svg", tint: true }), PLAIN_LOGO);
  assert.equal(getLogo({ agent: true, icon: null }), PLAIN_LOGO);
  assert.equal(getLogo(null), PLAIN_LOGO);
});

test("a member's logo comes from its pane's agent, else its terminal; a team's tab wears its lead's", () => {
  const world = getDeskWorld({
    terminals: [
      { address: "t1", name: "lead", report: { state: "idle" }, status: "idle", program: { agent: false } },
      { address: "t2", name: "kid", parent: "t1", report: { state: "working" }, status: "working", program: { ...CODEX, key: "claude", icon: "icons/claude.svg" } },
    ],
    agents: [{ address: "t1", space: "s1", program: CODEX }], spaces: [{ id: "s1", name: "one" }], now: 0,
  });
  assert.deepEqual(world.members.map((m) => m.logo?.key), ["codex", "claude"]);
  const info = getTabInfo({ tab: { id: "team:t1", kind: "team", root: "t1", focus: "t1" }, members: world.members });
  assert.equal(info.logo?.key, "codex");
  assert.equal(info.state, "working");
});

test("a tinted logo and Claude's draw as shapes in a color both themes have; one with its own colors stays a picture", () => {
  assert.equal(getLogoRole(PLAIN_LOGO), "text");
  assert.equal(getLogoRole(CLOSED_LOGO), "claude");
  assert.equal(getLogoRole(getLogo(CODEX)), null);
  for (const appearance of APPEARANCES) assert.ok(getTokens({ appearance }).color.claude);
});

test("every logo's crown ends at the top of its art and stays inside a 28px row", () => {
  for (const key of ["claude", "codex", "gemini"]) {
    const { crownTop, drop } = getCrownSeat(key);
    const logoTop = (28 - LOGO_SIZE.logo) / 2;
    assert.ok(logoTop + crownTop >= 0, `${key}: crown inside the row`);
    assert.ok(logoTop + drop + LOGO_SIZE.logo <= 28, `${key}: logo inside the row`);
  }
  assert.equal(getCrownSeat("claude").crownTop, -2);
  assert.deepEqual(getCrownSeat("gemini"), getCrownSeat("codex"));
});

test("each state has its own mark, in colors both themes have; quiet reads as working", () => {
  const kinds = DESK_STATES.filter((s) => s !== "quiet").map((s) => getStateMark(s).kind);
  assert.equal(new Set(kinds).size, kinds.length);
  assert.deepEqual(getStateMark("quiet"), getStateMark("working"));
  assert.equal(getStateMark("unheard-of").kind, "ring");
  for (const appearance of APPEARANCES) {
    const { color } = getTokens({ appearance });
    for (const state of DESK_STATES) {
      const mark = getStateMark(state);
      assert.ok(color[mark.role], `${appearance} ${mark.role}`);
      if ("fill" in mark) assert.ok(color[mark.fill], `${appearance} ${mark.fill}`);
    }
  }
});

test("not seen yet reads as done only for an agent that finished", () => {
  assert.equal(getSeenState({ state: "idle", isUnseen: true }), "done");
  assert.equal(getSeenState({ state: "idle", isUnseen: false }), "idle");
  assert.equal(getSeenState({ state: "needs", isUnseen: true }), "needs");
});

const iconUrl = (/** @type {string} */ file) => new URL(`../gh44-omnia/mods/gh44-desk/ui/icons/${file}.svg`, import.meta.url);

test("the crown ships with the mod", () => {
  assert.ok(existsSync(iconUrl("logo-crown")));
});

test("the drawn state marks share one 10 grid, and the spinner is the idle ring's size and weight", () => {
  const [spinner, ring, bang, cross] = ["mark-turn", "mark-ring", "mark-needs", "mark-cross"].map((file) => readFileSync(iconUrl(file), "utf8"));
  for (const art of [ring, bang, cross]) assert.match(art, /viewBox="0 0 10 10"/);
  const { mark, spinPad } = LOGO_SIZE;
  assert.ok(mark / 2 + spinPad > (mark / 2) * Math.SQRT2, "the turning art's edge stays outside the clip box's corners");
  assert.ok(spinner.includes(`viewBox="${-spinPad} ${-spinPad} ${mark + 2 * spinPad} ${mark + 2 * spinPad}"`));
  for (const art of [spinner, ring]) assert.match(art, /stroke-width="1.5".*r="4.25"/);
});
