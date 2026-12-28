import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import {
  APPEARANCES, PALETTE, ROLES, SIZE, TYPE, SPACE, RADIUS, getTokens, getRoleSource, mixColors, withAlpha, getSpaceColors, getAppearance, SPACE_HUES,
} from "../gh44-omnia/mods/gh44-desk/model/tokens.js";

const DESK = new URL("../gh44-omnia/mods/gh44-desk/", import.meta.url);
const HEX = /#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/gi;

// The value a role source gives in one appearance, from the palette only.
const expectFor = ({ role, appearance }) => {
  const source = getRoleSource({ role, appearance });
  const palette = PALETTE[appearance];
  if ("from" in source) return palette[source.from];
  if ("alpha" in source) return withAlpha({ color: palette[source.alpha], amount: source.amount });
  return mixColors({ a: palette[source.mix[0]], b: palette[source.mix[1]], amount: source.amount });
};

test("dark and light palettes name the same colors", () => {
  assert.deepEqual(Object.keys(PALETTE.dark).sort(), Object.keys(PALETTE.light).sort());
});

test("every role resolves to a palette value, or a blend of two palette values, in both appearances", () => {
  for (const appearance of APPEARANCES) {
    const { color } = getTokens({ appearance });
    for (const role of Object.keys(ROLES)) {
      const source = getRoleSource({ role, appearance });
      const names = "from" in source ? [source.from] : "alpha" in source ? [source.alpha] : source.mix;
      for (const name of names) assert.ok(name in PALETTE[appearance], `${role} (${appearance}) names unknown palette color ${name}`);
      assert.equal(color[role], expectFor({ role, appearance }), `${role} (${appearance})`);
    }
  }
});

test("plain roles are exactly the gh44 palette value: no new hex", () => {
  const dark = getTokens({ appearance: "dark" }).color;
  const light = getTokens({ appearance: "light" }).color;
  assert.equal(dark.island, "#101114");
  assert.equal(dark.chrome, "#17181C");
  assert.equal(dark.action, "#C1A0F4");
  assert.equal(light.action, "#744DB8");
  assert.equal(dark.needs, "#D4B25E");
  assert.equal(dark.working, "#75ADDB");
  assert.equal(light.idle, PALETTE.light.fgSubtle);
  // Appearance-specific roles (desk.css .light block)
  assert.equal(dark.needsText, PALETTE.dark.ochre);
  assert.equal(light.needsText, mixColors({ a: PALETTE.light.ochre, b: PALETTE.light.fg, amount: 0.6 }));
  assert.equal(dark.onActive, PALETTE.dark.fgMuted);
  assert.equal(light.onActive, PALETTE.light.fg);
});

// WCAG contrast of two opaque colors.
/** @param {{ a: string, b: string }} p */
const contrastOf = ({ a, b }) => {
  const [hi, lo] = [a, b].map((hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  }).sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("text stays readable (4.5:1) on a sidebar row at rest and on the current one", () => {
  for (const appearance of APPEARANCES) {
    const { color } = getTokens({ appearance });
    const pairs = { rowRest: ["textMuted", "rowSubtle", "needsText", "blockedText"], rowCurrent: ["text", "onActive", "needsText", "blockedText"] };
    for (const [fill, texts] of Object.entries(pairs)) {
      for (const text of texts) assert.ok(contrastOf({ a: color[text], b: color[fill] }) >= 4.5, `${appearance} ${text} on ${fill}`);
    }
  }
});

test("text stays readable (4.5:1) on a panel's card, also under the pointer", () => {
  for (const appearance of APPEARANCES) {
    const { color } = getTokens({ appearance });
    for (const fill of ["card", "cardHover"]) {
      for (const text of ["text", "cardMuted", "needsText", "blockedText", "doneText", "workingText"]) {
        assert.ok(contrastOf({ a: color[text], b: color[fill] }) >= 4.5, `${appearance} ${text} on ${fill}`);
      }
    }
  }
});

test("an agent's or terminal's row at rest is 30% of the selected fill", () => {
  assert.equal(getTokens({ appearance: "dark" }).color.rowRest, "#1D1E23");
  assert.equal(getTokens({ appearance: "light" }).color.rowRest, "#EAE3DA");
});

test("blends follow CSS color-mix in srgb", () => {
  assert.equal(mixColors({ a: "#000000", b: "#FFFFFF", amount: 0.5 }), "#808080");
  assert.equal(mixColors({ a: "#FF0000", b: "#0000FF", amount: 1 }), "#FF0000");
  assert.equal(withAlpha({ color: "#C1A0F4", amount: 0.16 }), "#C1A0F429");
});

test("unknown or missing appearance falls back to dark; settings().dark wins over appearance", () => {
  assert.equal(getTokens({}).appearance, "dark");
  assert.equal(getTokens({ appearance: "sepia" }).appearance, "dark");
  assert.equal(getTokens({ appearance: "light" }).appearance, "light");
  assert.equal(getAppearance({ dark: false, appearance: "dark" }), "light");
  assert.equal(getAppearance({ appearance: "light" }), "light");
  assert.equal(getAppearance(null), "dark");
});

test("space colors come from the palette, unknown hues fall back to seafoam", () => {
  assert.deepEqual(getSpaceColors({ hue: "sky", appearance: "dark" }), { color: PALETTE.dark.sky, subtle: PALETTE.dark.skySubtle });
  assert.deepEqual(getSpaceColors({ hue: "nope", appearance: "light" }), { color: PALETTE.light.seafoam, subtle: PALETTE.light.seafoamSubtle });
  for (const hue of SPACE_HUES) assert.ok(PALETTE.dark[hue] && PALETTE.dark[`${hue}Subtle`], hue);
});

test("the 03 §4.17 sizes and the base.css scales", () => {
  assert.equal(SIZE.headH, 40);
  assert.equal(SIZE.rowH, 28);
  assert.equal(SIZE.ctlH, 28);
  assert.equal(SIZE.ctlHSm, 24);
  assert.equal(SIZE.tagH, 18);
  assert.deepEqual([SIZE.iconLg, SIZE.icon, SIZE.iconSm], [16, 14, 12]);
  assert.equal(SIZE.gutter, 8);
  assert.equal(SIZE.gutterIsland, 16);
  assert.equal(SIZE.sideW, 272);
  assert.equal(SIZE.railW, 70);
  assert.equal(SIZE.rightW, 344);
  assert.equal(SIZE.statusH, 28);
  assert.equal(SIZE.gap, 8);
  assert.deepEqual([SIZE.switchW, SIZE.ctlHSm, SIZE.switchKnob], [40, 24, 20]);
  assert.deepEqual(TYPE, { xs: 11, sm: 12, base: 13, md: 15, lg: 18 });
  assert.deepEqual(Object.values(SPACE), [2, 4, 6, 8, 12, 16, 24, 32]);
  assert.deepEqual(RADIUS, { sm: 4, md: 6, lg: 8 });
});

// Every .js file under gh44-desk except the lib/ copies, as paths relative to the mod.
const listOwnScripts = (dir = DESK, prefix = "") => readdirSync(dir).flatMap((name) => {
  const url = new URL(name, dir);
  if (statSync(url).isDirectory()) return name === "lib" && prefix === "" ? [] : listOwnScripts(new URL(`${name}/`, dir), `${prefix}${name}/`);
  return name.endsWith(".js") ? [`${prefix}${name}`] : [];
});

test("no hex color outside model/tokens.js (05 §7 rule 6)", () => {
  const files = listOwnScripts();
  assert.ok(files.includes("main.js") && files.includes("ui/kit.js"), "scans the mod");
  for (const file of files) {
    if (file === "model/tokens.js") continue;
    const found = readFileSync(new URL(file, DESK), "utf8").match(HEX);
    assert.equal(found, null, `${file} has hex ${found}`);
  }
});

test("the layout names theme colors only, so it follows light and dark", () => {
  const layout = readFileSync(new URL("../gh44-omnia/layouts/gh44-desk.json", import.meta.url), "utf8");
  const hex = (layout.match(HEX) ?? []).filter((h) => !/^#[0-9a-f]{6}00$/i.test(h));
  assert.deepEqual(hex, [], "only fully transparent hex is allowed in the layout");
});
