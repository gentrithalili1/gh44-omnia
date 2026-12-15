import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  isOmniaIconsOn, getToggledOmniaIcons, getCrewState, getRawKidStatus, getCrewIcon, getStateColors, getCrewColors, getCrewOptions, getCrewPx,
  getLayerFile, getFamilyIcon, getFamilyColors, getFamilyTones, getCrownGold, CREW_PX, CREW_STYLES, CREW_TIERS, FAMILY_KINDS, getSpaceStates, PILOT_PALETTE, PILOT_MOTION,
} from "../gh44-omnia/mods/gh44-agents/crew.js";
import { readMasters, isStroked, getSizedSvg, SIZES, OMNIA_ICON_DIR } from "../tools/size-omnia-icons.mjs";
import { SHARED_FILES, MASTER_MOD, getCopyMods } from "../tools/sync-shared.mjs";
import { readdirSync } from "node:fs";

const MODS = new URL("../gh44-omnia/mods/", import.meta.url);
const APP_ROOT = new URL("../gh44-omnia/", import.meta.url);

test("Omnia icons are off until someone turns them on, and the switch flips them", () => {
  assert.equal(isOmniaIconsOn(undefined), false);
  assert.equal(isOmniaIconsOn(null), false);
  assert.equal(isOmniaIconsOn(false), false);
  assert.equal(isOmniaIconsOn(true), true);
  assert.equal(getToggledOmniaIcons(undefined), true);
  assert.equal(getToggledOmniaIcons(true), false);
  assert.equal(getToggledOmniaIcons(false), true);
});

test("Herdr's statuses map to agent icon states: blocked is needs you, anything unknown is idle", () => {
  assert.equal(getCrewState("working"), "working");
  assert.equal(getCrewState("blocked"), "needs");
  assert.equal(getCrewState("done"), "done");
  assert.equal(getCrewState("idle"), "idle");
  assert.equal(getCrewState("error"), "error");
  assert.equal(getCrewState("closed"), "closed");
  assert.equal(getCrewState(undefined), "idle");
  assert.equal(getCrewState("starting"), "idle");
});

test("a pane-less sub-agent's error is its own state with Omnia icons, blocked without; its done is idle", () => {
  assert.equal(getRawKidStatus({ status: "error", hasErrorState: true }), "error");
  assert.equal(getRawKidStatus({ status: "error", hasErrorState: false }), "blocked");
  assert.equal(getRawKidStatus({ status: "done", hasErrorState: true }), "idle");
  assert.equal(getRawKidStatus({ status: "done", hasErrorState: false }), "idle");
  assert.equal(getRawKidStatus({ status: "working", hasErrorState: false }), "working");
});

const STATES = ["idle", "working", "needs", "done", "error", "closed"];
const ROLES = ["agent", "lead", "child"];
const all = (icon) => [...icon.body, ...icon.front, ...icon.badge];
const names = (layers) => layers.map((l) => l.name);
const plain = (layers) => names(layers).map((n) => n.replace(/-error$/, ""));
const exists = (file) => existsSync(new URL(file, APP_ROOT));
const moving = (icon) => all(icon).filter((l) => l.motions.length > 0);

const STYLES = ["minimal", "astronaut"];
const astro = (params) => getCrewIcon({ style: "astronaut", ...params });
const ring = (params) => getCrewIcon({ style: "minimal", ...params });

test("every style, state, role and size draws only art that exists", () => {
  for (const style of STYLES) for (const state of STATES) for (const role of ROLES) for (const px of CREW_PX) {
    for (const l of all(getCrewIcon({ state, role, style }))) assert.ok(exists(getLayerFile({ layer: l, px })), `${style} ${state}/${role}: ${l.name}@${px}`);
  }
});

test("every family icon draws only art that exists", () => {
  for (const kind of FAMILY_KINDS) for (const isActive of [true, false]) for (const l of getFamilyIcon({ kind, isActive })) {
    for (const px of CREW_PX) assert.ok(exists(getLayerFile({ layer: l, px })), `${kind}: ${l.name}@${px}`);
  }
});

test("a layer is stroked exactly when its art has strokes, so fill-only art keeps one file", () => {
  const layers = [
    ...STYLES.flatMap((style) => STATES.flatMap((state) => ROLES.flatMap((role) => all(getCrewIcon({ state, role, style }))))),
    ...FAMILY_KINDS.flatMap((kind) => getFamilyIcon({ kind, isActive: true })),
  ];
  for (const l of layers) {
    const text = readFileSync(new URL(`mods/gh44-agents/icons/omnia/${l.name}.svg`, APP_ROOT), "utf8");
    assert.equal(l.isStroked, isStroked(text), l.name);
  }
});

test("Minimalist is the default: a muted ring idle, an arc spinning around a dot working, a solid disc with a white ! (pulsing), check or x, dashed closed", () => {
  assert.deepEqual(getCrewIcon({ state: "working", role: "agent" }), ring({ state: "working", role: "agent" }));
  const marks = { idle: ["ring"], working: ["ring", "ring-arc", "ring-dot"], needs: ["ring-disc", "ring-bang"], done: ["ring-disc", "ring-check"], error: ["ring-disc", "ring-x"], closed: ["ring-closed", "ring-core-closed"] };
  for (const state of STATES) for (const role of ROLES) {
    const icon = ring({ state, role });
    assert.deepEqual(names(icon.body), [...marks[state], ...(role === "lead" ? ["ring-crown"] : [])], `${state}/${role}`);
    assert.deepEqual([icon.front, icon.badge, icon.bodyMotion], [[], [], null], state);
  }
  assert.deepEqual(names(moving(ring({ state: "working", role: "agent" }))), ["ring-arc"]);
  assert.deepEqual(ring({ state: "working", role: "agent" }).body[1].motions, [{ prop: "spin", period: 1100 }]);
  assert.deepEqual(moving(ring({ state: "needs", role: "agent" })).map((l) => l.motions[0].prop), ["opacity", "opacity"]);
  for (const state of ["needs", "done", "error"]) assert.equal(ring({ state, role: "agent" }).body[1].tone, "ink", state);
  for (const state of ["idle", "done", "error", "closed"]) assert.deepEqual(moving(ring({ state, role: "lead" })), [], state);
  assert.equal(ring({ state: "closed", role: "lead" }).body.find((l) => l.name === "ring-crown").opacity, 0.5);
});

test("the Astronaut: suit, helmet, visor, face; a lead wears a crown; a sub-agent has no suit; nothing cleaned away comes back", () => {
  for (const state of STATES) {
    const agent = plain(astro({ state, role: "agent" }).body).map((n) => n.replace(/-notch$/, ""));
    for (const part of ["pilot-suit", "pilot-shell", "pilot-line", "pilot-visor"]) assert.ok(agent.includes(part), `${state}: ${part}`);
    const lead = plain(astro({ state, role: "lead" }).body);
    assert.ok(lead.includes("pilot-crown"), state);
    const child = names(astro({ state, role: "child" }).body);
    assert.ok(!child.some((n) => n.startsWith("pilot-suit")), state);
    for (const role of ROLES) assert.ok(!names(all(astro({ state, role }))).some((n) => /shine|stripes|pilot-arm|pilot-hand|sparks|keys|code|badge-rim|badge-cut|antenna|keyboard|typing/.test(n)), `${state}/${role}`);
  }
});

test("one solid badge for every state but idle, on top and never moving with the body; marks in ink", () => {
  const marks = { working: ["badge-track", "badge-arc"], needs: ["badge-bang"], done: ["badge-check"], error: ["badge-x"], closed: ["badge-minus"] };
  for (const role of ROLES) assert.deepEqual(astro({ state: "idle", role }).badge, [], role);
  for (const state of Object.keys(marks)) for (const role of ROLES) {
    const icon = astro({ state, role });
    assert.deepEqual(names(icon.badge), ["badge-disc", ...marks[state]], `${state}/${role}`);
    assert.equal(icon.badge[0].tone, "state");
    assert.ok(icon.badge.slice(1).every((l) => l.tone === "ink"), state);
    assert.ok(!names([...icon.body, ...icon.front]).some((n) => n.startsWith("badge-")), state);
  }
  const arc = astro({ state: "working", role: "agent" }).badge.find((l) => l.name === "badge-arc");
  assert.deepEqual(arc.motions, [{ prop: "spin", period: 900 }]);
  assert.ok(arc.box, "the loader turns around the badge's centre");
  for (const state of ["needs", "done", "error", "closed"]) assert.ok(astro({ state, role: "agent" }).badge.every((l) => l.motions.length === 0), state);
});

test("a badged Pilot's helmet, visor and suit have the badge's cutout; idle's are whole", () => {
  const cut = ["pilot-suit", "pilot-shell", "pilot-line", "pilot-visor"];
  for (const role of ["agent", "lead"]) {
    const idle = names(astro({ state: "idle", role }).body);
    for (const part of cut) assert.ok(idle.includes(part), `idle ${role}: ${part}`);
    for (const state of ["working", "needs", "done", "closed"]) {
      const body = names(astro({ state, role }).body);
      for (const part of cut) assert.ok(body.includes(`${part}-notch`), `${state} ${role}: ${part}`);
    }
  }
  for (const name of ["pilot-shell-notch", "pilot-shell-error", "pilot-suit-notch"]) {
    assert.match(readFileSync(new URL(`mods/gh44-agents/icons/omnia/${name}.svg`, APP_ROOT), "utf8"), /clip-path="url\(#notch\)"/, name);
  }
});

test("each state has its own face: idle dots, working dashes, needs you wide eyes, done ^^, error ><, closed idle's", () => {
  const face = (state) => astro({ state, role: "agent" }).body.find((l) => l.name.startsWith("pilot-face-")).name;
  assert.deepEqual(STATES.map(face), ["pilot-face-idle", "pilot-face-working", "pilot-face-needs", "pilot-face-done", "pilot-face-error", "pilot-face-idle"]);
  assert.deepEqual(astro({ state: "working", role: "agent" }).front, []);
  assert.equal(astro({ state: "working", role: "agent" }).bodyMotion, null);
});

test("needs you hops; done is still with its check badge; error tilts the head only and jitters", () => {
  assert.deepEqual(astro({ state: "needs", role: "agent" }).bodyMotion, PILOT_MOTION.needs);
  const done = astro({ state: "done", role: "agent" });
  assert.equal(done.bodyMotion, null);
  assert.deepEqual(done.front, []);
  assert.deepEqual(moving(done), []);
  for (const role of ROLES) {
    const error = astro({ state: "error", role });
    for (const n of names(error.body)) assert.equal(n.endsWith("-error") || n === "pilot-face-error", !n.startsWith("pilot-suit"), `${role}: ${n}`);
    assert.deepEqual(error.bodyMotion, PILOT_MOTION.error);
    assert.deepEqual(error.front, []);
  }
});

test("the badge, its loader and the cutout share one centre; the hop and the jitter stay inside the cutout's gap", () => {
  const master = (name) => readMasters().find((m) => m.name === name).text;
  const [, cx, cy, discR] = master("badge-disc").match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/).map(Number);
  assert.equal(cx, cy);
  for (const name of ["pilot-shell-notch", "pilot-line-notch", "pilot-visor-notch", "pilot-suit-notch", "pilot-face-working", "pilot-face-needs", "pilot-face-done"]) {
    const [, right, y, r] = master(name).match(/M([\d.]+) ([\d.]+)a([\d.]+) /).map(Number);
    assert.deepEqual([right - r, y], [cx, cy], name);
    for (const m of Object.values(PILOT_MOTION)) assert.ok(Math.max(Math.abs(m.from), Math.abs(m.to)) <= +(r - discR).toFixed(3), `${name}: ${m.prop}`);
  }
  const arc = all(astro({ state: "working", role: "agent" })).find((l) => l.name === "badge-arc");
  assert.deepEqual([arc.box.left + arc.box.size / 2, arc.box.top + arc.box.size / 2], [cx, cy]);
});

test("idle holds still in full colour with open eyes, only a lead's crown glinting; closed is idle's face, still; only working's loader spins", () => {
  const idle = astro({ state: "idle", role: "agent" });
  assert.equal(idle.bodyMotion, null);
  for (const role of ROLES) assert.ok(all(ring({ state: "idle", role })).every((l) => l.motions.length === 0), role);
  for (const role of ROLES) assert.deepEqual(names(moving(astro({ state: "idle", role }))), role === "lead" ? ["pilot-crown-glint"] : [], role);
  for (const role of ROLES) {
    const closed = astro({ state: "closed", role });
    assert.deepEqual(moving(closed), [], role);
    assert.ok(!names(closed.body).some((n) => /glint/.test(n)), role);
  }
  for (const state of STATES) for (const role of ROLES) {
    const spins = all(astro({ state, role })).filter((l) => l.motions.some((m) => m.prop === "spin"));
    assert.deepEqual(names(spins), state === "working" ? ["badge-arc"] : [], `${state}/${role}`);
  }
});

test("one eye weight in every state: dots r.9, line eyes 1.1, needs you's tall eyes as wide as a dot (1.8)", () => {
  const faces = { "pilot-face-idle": null, "pilot-face-working": "1.1", "pilot-face-needs": "1.8", "pilot-face-done": "1.1", "pilot-face-error": "1.1" };
  for (const [face, width] of Object.entries(faces)) {
    const text = readFileSync(new URL(`mods/gh44-agents/icons/omnia/${face}.svg`, APP_ROOT), "utf8").replace(/^<svg[^>]*>/, "").replace(/<defs>.*<\/defs>/, "");
    for (const [, r] of text.matchAll(/ r="([\d.]+)"/g)) assert.equal(r, ".9", face);
    for (const [, w] of text.matchAll(/stroke-width="([\d.]+)"/g)) assert.equal(w, width, face);
  }
});

test("motion is always on: a saved motion level is ignored and working always moves", () => {
  for (const style of STYLES) {
    const working = getCrewIcon({ state: "working", role: "agent", style });
    assert.ok(moving(working).length > 0 || working.bodyMotion !== null, style);
    assert.deepEqual(getCrewIcon(/** @type {any} */ ({ state: "working", role: "agent", style, motion: "off" })), working, style);
  }
});

test("the plain family: one colour each; only a reachable remote's light and a running terminal's cursor move", () => {
  for (const kind of FAMILY_KINDS) {
    const moves = getFamilyIcon({ kind, isActive: true }).filter((l) => l.motions.length > 0);
    assert.deepEqual(names(moves), kind === "remote" ? ["remote-light"] : kind === "terminal" ? ["terminal-cursor"] : [], kind);
    assert.ok(getFamilyIcon({ kind, isActive: false }).every((l) => l.motions.length === 0), kind);
  }
  assert.ok(!names(getFamilyIcon({ kind: "terminal", isActive: false })).includes("terminal-cursor"));
});

const SPACE_STATES = ["needs", "error", "working", "done", "idle", "none"];

test("a space's status is its loudest live agent's: needs you > error > working > done > idle; none without one", () => {
  const states = getSpaceStates({ agents: [
    { space: "a", status: "idle" }, { space: "a", status: "working" }, { space: "a", status: "done" },
    { space: "b", status: "working" }, { space: "b", status: "error" }, { space: "b", status: "blocked" },
    { space: "c", status: "done" }, { space: "c", status: "idle" },
    { space: "d", status: "closed" },
  ] });
  assert.deepEqual([...states], [["a", "working"], ["b", "needs"], ["c", "done"]]);
  assert.equal(getSpaceStates({ agents: [{ space: "e", status: "working" }, { space: "e", status: "error" }] }).get("e"), "error");
  assert.equal(getSpaceStates({ agents: [] }).get("a"), undefined);
});

test("a space's square keeps its colour; both styles draw one white ring for its status, Astronaut on a navy screen; only working and needs you move", () => {
  const rings = { idle: ["space-ring-idle"], working: ["space-ring-idle", "space-ring-arc"], needs: ["space-ring-bang"], done: ["space-ring-tick"], error: ["space-ring-x"], none: ["space-ring-none"] };
  const screens = { minimal: [], astronaut: ["space-screen"] };
  for (const style of STYLES) for (const spaceState of SPACE_STATES) {
    const layers = getFamilyIcon({ kind: "space", style, spaceState });
    assert.deepEqual(names(layers), ["space", ...screens[style], ...rings[spaceState]], `${style} ${spaceState}`);
    assert.equal(layers[0].tone, "main");
    assert.ok(layers.slice(1).every((l) => l.tone === (l.name === "space-screen" ? "navy" : "white")), `${style} ${spaceState}`);
    assert.deepEqual(names(layers.filter((l) => l.motions.length)), { working: ["space-ring-arc"], needs: ["space-ring-bang"] }[spaceState] ?? [], `${style} ${spaceState}`);
    for (const px of CREW_PX) for (const l of layers) assert.ok(exists(getLayerFile({ layer: l, px })), `${l.name}@${px}`);
  }
  const opacity = (spaceState) => getFamilyIcon({ kind: "space", style: "minimal", spaceState }).at(-1).opacity;
  assert.equal(opacity("idle"), 0.7);
  assert.equal(opacity("none"), 0.35);
  assert.deepEqual(getFamilyIcon({ kind: "space", style: "astronaut", spaceState: "working" })[3].motions, [{ prop: "spin", period: 1100 }]);
  assert.deepEqual(getFamilyIcon({ kind: "space" }), getFamilyIcon({ kind: "space", style: "minimal", spaceState: "none" }));
});

test("Astronaut's screen holds the whole ring, strokes included, at every list size", () => {
  const read = (file) => readFileSync(new URL(file, APP_ROOT), "utf8");
  const [x, y, w, h] = ["x", "y", "width", "height"].map((a) => +new RegExp(` ${a}="([\\d.]+)"`).exec(read(getLayerFile({ layer: getFamilyIcon({ kind: "space", style: "astronaut", spaceState: "idle" })[1], px: 16 })))[1]);
  for (const px of [12, 14, 16, 18, 20]) for (const spaceState of SPACE_STATES) {
    for (const l of getFamilyIcon({ kind: "space", style: "astronaut", spaceState }).slice(2)) {
      const svg = read(getLayerFile({ layer: l, px })).replace(/^<svg[^>]*>/, "");
      const stroke = Math.max(...[...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => +m[1]));
      // The ring is a circle of r 2.9 at (8, 8); the tick and x sit inside it.
      const reach = 2.9 + stroke / 2;
      assert.ok(8 - reach >= x && 8 + reach <= x + w && 8 - reach >= y && 8 + reach <= y + h, `${l.name}@${px}`);
    }
  }
});

test("options default to Minimalist; unknown values fall back", () => {
  assert.deepEqual(getCrewOptions(undefined), { style: "minimal" });
  // A size or motion saved before the option went away is left out.
  assert.deepEqual(getCrewOptions({ style: "astronaut", size: "large", motion: "off", isVisorTinted: true }), { style: "astronaut" });
  assert.deepEqual(getCrewOptions({ style: "pixel", size: "huge", motion: 3 }), { style: "minimal" });
  assert.deepEqual(CREW_STYLES.map((o) => o.label), ["Minimalist", "Astronaut"]);
});

test("every place has one fixed size, as Omnia's other icons there, each with its own drawn file", () => {
  assert.deepEqual(CREW_TIERS, { row: 16, header: 12, tab: 14, inline: 12, rail: 20 });
  for (const [tier, px] of Object.entries(CREW_TIERS)) {
    assert.equal(getCrewPx({ tier: /** @type {any} */ (tier) }), px);
    assert.ok(CREW_PX.includes(px), `${tier}: ${px}px has no drawn file`);
  }
});

test("a stroked layer takes the file drawn for the nearest pixel size, so its strokes keep their width; a fill-only one has one file", () => {
  const line = astro({ state: "idle", role: "agent" }).body.find((l) => l.name === "pilot-line");
  assert.equal(getLayerFile({ layer: line, px: 24 }), "mods/gh44-agents/icons/omnia/24/pilot-line.svg");
  assert.equal(getLayerFile({ layer: line, px: 21 }), "mods/gh44-agents/icons/omnia/20/pilot-line.svg");
  assert.equal(getLayerFile({ layer: line, px: 40 }), "mods/gh44-agents/icons/omnia/28/pilot-line.svg");
  const shell = astro({ state: "error", role: "agent" }).body.find((l) => l.name === "pilot-shell-error");
  assert.equal(getLayerFile({ layer: shell, px: 22 }), "mods/gh44-agents/icons/omnia/pilot-shell-error.svg");
  const width = (px) => +/stroke-width="([\d.]+)"/.exec(readFileSync(new URL(getLayerFile({ layer: line, px }), APP_ROOT), "utf8").replace(/^<svg[^>]*>/, ""))[1];
  // Drawn width in px: units * px / 16, the same at every size.
  assert.ok(Math.abs(width(14) * 14 / 16 - width(24) * 24 / 16) < 0.01);
});

const dark = { background: "#131619", foreground: "#DFE1E5", done: "#9EBF7A", unknown: "#5C5F66", ansi1: "#FD5D62", ansi3: "#D4B25E", ansi5: "#B48EF0", ansi6: "#5CB8A2", muted: "#A9ADB3", dim: "#8B8F95" };
const light = { ...dark, background: "#FAFAF8", foreground: "#2B2D30" };

// WCAG contrast of two #rrggbb colours.
const contrast = (a, b) => {
  const lum = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("states take fixed hex: working blue, needs you orange-amber, done green, error red; 4:1 on the panel; badge marks white in both themes", () => {
  assert.deepEqual(getStateColors(dark), { idle: "#DFE1E5", working: "#5b9cff", needs: "#ff8a3d", done: "#4fbf86", error: "#ef5d5d", closed: "#5C5F66" });
  assert.deepEqual(getStateColors(light), { idle: "#2B2D30", working: "#2563eb", needs: "#c85a00", done: "#1f7a4d", error: "#cf3535", closed: "#5C5F66" });
  for (const t of [dark, light]) for (const state of ["working", "needs", "done", "error"]) {
    const colors = getCrewColors(t, { state, style: "astronaut" });
    assert.ok(contrast(colors.state, t.background) >= 4, `${state} on ${t.background}`);
    assert.equal(colors.ink, "#ffffff", `ink on ${state}`);
  }
  assert.equal(getCrownGold(dark), "#f7c948");
  assert.equal(getCrownGold(light), "#c99a06");
});

test("a lead's crown is gold in both styles, the Astronaut's with a glint that twinkles", () => {
  const lead = astro({ state: "working", role: "lead" }).body;
  assert.equal(lead.find((l) => l.name === "pilot-crown")?.tone, "crown");
  assert.equal(lead.find((l) => l.name === "pilot-crown-glint")?.motions[0]?.prop, "opacity");
  for (const style of STYLES) assert.equal(getCrewColors(dark, { state: "idle", style }).crown, "#f7c948");
  assert.equal(getFamilyColors(light).leads, "#c99a06");
});

test("an Astronaut lead wears gold: its suit and helmet rim take the crown's tone; an agent's keep their own", () => {
  for (const state of STATES) {
    const lead = astro({ state, role: "lead" }).body;
    const agent = astro({ state, role: "agent" }).body;
    const tone = (/** @type {any[]} */ body, /** @type {string} */ part) => body.find((l) => l.name.startsWith(part))?.tone;
    assert.deepEqual([tone(lead, "pilot-suit"), tone(lead, "pilot-line")], ["crown", "crown"], state);
    assert.deepEqual([tone(agent, "pilot-suit"), tone(agent, "pilot-line")], ["suit", "line"], state);
  }
});

test("Minimalist's colours: the disc in the state's colour, its mark white, the idle ring muted", () => {
  assert.equal(getCrewColors(dark, { state: "idle", style: "minimal" }).rest, dark.muted);
  assert.equal(getCrewColors(dark, { state: "done", style: "minimal" }).ink, "#ffffff");
  assert.equal(getCrewColors(dark, { state: "working", style: "minimal" }).state, "#5b9cff");
  assert.equal(getCrewColors(light, { state: "needs", style: "minimal" }).state, "#c85a00");
  assert.equal(getCrewColors(dark, { state: "closed", style: "minimal" }).state, dark.unknown);
});

test("the Astronaut's palette: fixed, dark or light; a navy visor with pale eyes idle, the visor and badge in the state's colour otherwise; closed in greys", () => {
  const idle = getCrewColors(dark, { state: "idle", style: "astronaut" });
  assert.deepEqual([idle.shell, idle.line, idle.visor, idle.eye], ["#ffffff", "transparent", PILOT_PALETTE.navy, PILOT_PALETTE.eye]);
  assert.equal(getCrewColors(light, { state: "idle", style: "astronaut" }).shell, "#ffffff");
  for (const t of [dark, light]) for (const state of ["working", "needs", "done", "error"]) {
    const colors = getCrewColors(t, { state, style: "astronaut" });
    assert.equal(colors.visor, colors.state, state);
    assert.ok(contrast(colors.eye, colors.visor) >= 4, `eyes on ${state}'s ${colors.visor}`);
  }
  assert.deepEqual([getCrewColors(light, { state: "idle", style: "astronaut" }).visor, getCrewColors(light, { state: "idle", style: "astronaut" }).eye], [PILOT_PALETTE.navy, PILOT_PALETTE.eye]);
  const error = getCrewColors(light, { state: "error", style: "astronaut" });
  assert.deepEqual([error.shell, error.line, error.state, error.ink], ["#ffffff", "#b9c0cf", "#cf3535", "#ffffff"]);
  assert.equal(getCrewColors(dark, { state: "done", style: "astronaut" }).ink, "#ffffff");
  const closed = getCrewColors(dark, { state: "closed", style: "astronaut" });
  assert.deepEqual([closed.shell, closed.suit, closed.visor, closed.eye, closed.crown, closed.line, closed.state], ["#6b7076", "#4f545a", "#2a2e33", "#9aa0a6", "#4f545a", "transparent", "#5d636a"]);
  assert.equal(getCrewColors(light, { state: "closed", style: "astronaut" }).shell, "#d5d8dc");
});

test("every agent and family tone has a colour", () => {
  for (const style of STYLES) for (const state of STATES) for (const role of ROLES) {
    const colors = getCrewColors(dark, { state, style });
    for (const l of all(getCrewIcon({ state, role, style }))) assert.ok(colors[l.tone], `${style} ${state}/${role}: ${l.name} ${l.tone}`);
  }
  const tones = { main: "x", ...getFamilyTones(dark) };
  for (const kind of FAMILY_KINDS) {
    assert.ok(getFamilyColors(dark)[kind], kind);
    for (const l of getFamilyIcon({ kind, isActive: true })) assert.ok(tones[l.tone], `${kind}: ${l.name}`);
  }
});

test("the per-size art is what tools/size-omnia-icons.mjs makes from the masters, nothing more", () => {
  const masters = readMasters();
  const stroked = masters.filter((m) => isStroked(m.text));
  assert.ok(stroked.length > 0);
  assert.deepEqual(SIZES, CREW_PX);
  for (const px of SIZES) {
    assert.deepEqual(readdirSync(`${OMNIA_ICON_DIR}${px}`).sort(), stroked.map((m) => `${m.name}.svg`).sort(), String(px));
    for (const m of stroked) assert.equal(readFileSync(`${OMNIA_ICON_DIR}${px}/${m.name}.svg`, "utf8"), getSizedSvg({ text: m.text, px }), `${px}/${m.name}`);
  }
});

test("the copies of the shared files in the other mods match gh44-agents'", () => {
  const read = (path) => readFileSync(new URL(path, MODS), "utf8");
  const CREW_MODS = ["gh44-omnia", "gh44-omnia-tabs", "gh44-pane", "gh44-running", "gh44-spaces"];
  const SIDEBAR_MODS = ["gh44-running", "gh44-spaces"];
  const copies = { "crew.js": CREW_MODS, "crewIcon.js": CREW_MODS, "stores.js": ["gh44-omnia", "gh44-omnia-tabs", "gh44-pane", "gh44-running", "gh44-spaces", "gh44-toasts"], "ranks.js": ["gh44-running"],
    "demoWorld.js": SIDEBAR_MODS, "live.js": SIDEBAR_MODS };
  assert.deepEqual(Object.keys(copies), SHARED_FILES);
  for (const file of SHARED_FILES) {
    assert.deepEqual(getCopyMods(file), copies[file], file);
    for (const mod of copies[file]) assert.equal(read(`${mod}/${file}`), read(`${MASTER_MOD}/${file}`), `${mod}/${file}`);
  }
});
