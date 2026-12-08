import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  isOmniaIconsOn, getToggledOmniaIcons, getCrewState, getRawKidStatus, getCrewIcon, getStateColors, getCrewColors, getCrewOptions, getCrewPx,
  getLayerFile, getFamilyIcon, getFamilyColors, getFamilyTones, getCrownGold, CREW_PX, CREW_STYLES, CREW_SIZES, CREW_TIERS, FAMILY_KINDS, getSpaceStates, PILOT_PALETTE, PILOT_MOTION,
} from "../gh44-omnia/mods/gh44-agents/crew.js";
import { readMasters, isStroked, getSizedSvg, SIZES, OMNIA_ICON_DIR } from "../tools/size-omnia-icons.mjs";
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
const LEVELS = ["full", "calm", "off"];
const all = (icon) => [...icon.body, ...icon.front, ...icon.badge];
const names = (layers) => layers.map((l) => l.name);
const plain = (layers) => names(layers).map((n) => n.replace(/-error$/, ""));
const exists = (file) => existsSync(new URL(file, APP_ROOT));
const moving = (icon) => all(icon).filter((l) => l.motions.length > 0);

const STYLES = ["minimal", "astronaut"];
const astro = (params) => getCrewIcon({ style: "astronaut", ...params });
const ring = (params) => getCrewIcon({ style: "minimal", ...params });

test("every style, state, role, motion level and size draws only art that exists", () => {
  for (const style of STYLES) for (const state of STATES) for (const role of ROLES) for (const motion of LEVELS) for (const px of CREW_PX) {
    for (const l of all(getCrewIcon({ state, role, style, motion, px }))) assert.ok(exists(getLayerFile({ layer: l, px })), `${style} ${state}/${role}: ${l.name}@${px}`);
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

test("Minimalist is the default: a ring around a core; the arc spins working, the ring pulses needs you, a check done, an x error, dashed closed", () => {
  assert.deepEqual(getCrewIcon({ state: "working", role: "agent" }), ring({ state: "working", role: "agent" }));
  const marks = { idle: ["ring-idle", "ring-core"], working: ["ring", "ring-arc", "ring-core"], needs: ["ring-needs", "ring-core"], done: ["ring", "ring-check"], error: ["ring", "ring-x"], closed: ["ring-closed", "ring-core-closed"] };
  for (const state of STATES) for (const role of ROLES) {
    const icon = ring({ state, role });
    assert.deepEqual(names(icon.body), [...marks[state], ...(role === "lead" ? ["ring-crown"] : [])], `${state}/${role}`);
    assert.deepEqual([icon.front, icon.badge, icon.bodyMotion], [[], [], null], state);
  }
  assert.deepEqual(names(moving(ring({ state: "working", role: "agent" }))), ["ring-arc"]);
  assert.deepEqual(ring({ state: "working", role: "agent" }).body[1].motions, [{ prop: "spin", period: 1100 }]);
  assert.equal(moving(ring({ state: "needs", role: "agent" }))[0].motions[0].prop, "opacity");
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

test("the hop and the jitter stay inside the badge's cutout gap (4.5 - 3.6)", () => {
  for (const m of Object.values(PILOT_MOTION)) assert.ok(Math.max(Math.abs(m.from), Math.abs(m.to)) <= 0.9, m.prop);
});

test("idle holds still in full colour with open eyes, only its light breathing (opacity); closed is idle's face, still, without the light; only working's loader spins", () => {
  const idle = astro({ state: "idle", role: "agent" });
  assert.equal(idle.bodyMotion, null);
  assert.ok(moving(idle).every((l) => l.motions.every((m) => m.prop === "opacity")));
  for (const role of ROLES) assert.ok(all(ring({ state: "idle", role })).every((l) => l.motions.length === 0), role);
  assert.deepEqual(names(moving(idle)), ["pilot-bulb"]);
  for (const role of ROLES) {
    const closed = astro({ state: "closed", role });
    assert.deepEqual(moving(closed), [], role);
    assert.ok(!names(closed.body).some((n) => /glint|bulb/.test(n)), role);
  }
  for (const state of STATES.filter((s) => s !== "idle")) assert.ok(!names(astro({ state, role: "agent" }).body).includes("pilot-bulb"), state);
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

test("motion levels: calm keeps only working's motion, off keeps none; the layers stay the same", () => {
  for (const style of STYLES) for (const state of STATES) {
    const full = getCrewIcon({ state, role: "agent", style });
    const off = getCrewIcon({ state, role: "agent", style, motion: "off" });
    assert.equal(off.bodyMotion, null, state);
    assert.deepEqual(moving(off), [], state);
    assert.deepEqual(names(all(off)), names(all(full)), state);
    assert.deepEqual(getCrewIcon({ state, role: "agent", style, motion: "calm" }), state === "working" ? full : off, `${style} ${state}`);
  }
});

test("the plain family: one colour each; only a reachable remote's light and a running terminal's cursor move", () => {
  for (const kind of FAMILY_KINDS) {
    const moves = getFamilyIcon({ kind, isActive: true }).filter((l) => l.motions.length > 0);
    assert.deepEqual(names(moves), kind === "remote" ? ["remote-light"] : kind === "terminal" ? ["terminal-cursor"] : [], kind);
    assert.ok(getFamilyIcon({ kind, isActive: false }).every((l) => l.motions.length === 0), kind);
    for (const motion of ["calm", "off"]) assert.ok(getFamilyIcon({ kind, motion, isActive: true }).every((l) => l.motions.length === 0), `${kind}/${motion}`);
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

test("a space's square keeps its colour; a white mark shows its status in the picked style; only working and needs you move", () => {
  const marks = {
    minimal: { idle: ["space-ring-idle"], working: ["space-ring-idle", "space-ring-arc"], needs: ["space-ring-needs"], done: ["space-ring-tick"], error: ["space-ring-x"], none: ["space-ring-none"] },
    astronaut: { idle: ["space-screen", "space-line"], working: ["space-screen", "space-line", "space-blip"], needs: ["space-screen", "space-line-needs"], done: ["space-screen", "space-console-tick"], error: ["space-screen", "space-zigzag"], none: ["space-screen", "space-line"] },
  };
  for (const style of STYLES) for (const spaceState of SPACE_STATES) {
    const layers = getFamilyIcon({ kind: "space", style, spaceState });
    assert.deepEqual(names(layers), ["space", ...marks[style][spaceState]], `${style} ${spaceState}`);
    assert.equal(layers[0].tone, "main");
    assert.ok(layers.slice(1).every((l) => l.tone === (l.name === "space-screen" ? "navy" : "white")), `${style} ${spaceState}`);
    assert.deepEqual(names(layers.filter((l) => l.motions.length)), { working: [style === "minimal" ? "space-ring-arc" : "space-blip"], needs: [marks[style].needs.at(-1)] }[spaceState] ?? [], `${style} ${spaceState}`);
    for (const px of CREW_PX) for (const l of layers) assert.ok(exists(getLayerFile({ layer: l, px })), `${l.name}@${px}`);
    const calm = getFamilyIcon({ kind: "space", style, spaceState, motion: "calm" });
    assert.deepEqual(calm, spaceState === "working" ? layers : getFamilyIcon({ kind: "space", style, spaceState, motion: "off" }), `${style} ${spaceState} calm`);
    assert.ok(getFamilyIcon({ kind: "space", style, spaceState, motion: "off" }).every((l) => l.motions.length === 0));
  }
  assert.deepEqual(getFamilyIcon({ kind: "space", style: "minimal", spaceState: "working" })[2].motions, [{ prop: "spin", period: 1100 }]);
  assert.deepEqual(getFamilyIcon({ kind: "space", style: "astronaut", spaceState: "working" })[3].motions, [{ prop: "left", from: 0, to: 2.4, period: 1400 }]);
  assert.deepEqual(getFamilyIcon({ kind: "space" }), getFamilyIcon({ kind: "space", style: "minimal", spaceState: "none" }));
});

test("options default to Minimalist, medium and full motion; unknown values fall back", () => {
  assert.deepEqual(getCrewOptions(undefined), { style: "minimal", size: "medium", motion: "full" });
  assert.deepEqual(getCrewOptions({ style: "astronaut", size: "large", motion: "off", isVisorTinted: true }), { style: "astronaut", size: "large", motion: "off" });
  assert.deepEqual(getCrewOptions({ style: "pixel", size: "huge", motion: 3 }), { style: "minimal", size: "medium", motion: "full" });
  assert.deepEqual(CREW_STYLES.map((o) => o.label), ["Minimalist", "Astronaut"]);
});

test("every place takes its tier's size: a row 14, 18, 22, medium by default", () => {
  assert.equal(getCrewPx({ tier: "row", size: "small" }), 14);
  assert.equal(getCrewPx({ tier: "row", size: getCrewOptions(undefined).size }), 18);
  assert.equal(getCrewPx({ tier: "row", size: "large" }), 22);
});

test("each tier grows from small to large, every size has its own drawn file, and the tiers keep their order", () => {
  const order = ["inline", "header", "tab", "row", "rail"];
  assert.deepEqual(Object.keys(CREW_TIERS).sort(), [...order].sort());
  for (const size of CREW_SIZES.map((o) => o.id)) {
    const sizes = order.map((tier) => getCrewPx({ tier: /** @type {any} */ (tier), size }));
    for (const px of sizes) assert.ok(CREW_PX.includes(px), `${size}: ${px}px has no drawn file`);
    assert.deepEqual([...sizes].sort((a, b) => a - b), sizes, `${size}: tiers out of order`);
  }
  for (const [tier, s] of Object.entries(CREW_TIERS)) {
    assert.ok(s.small < s.medium && s.medium < s.large, tier);
    // About the same growth everywhere: large is 1.15 to 1.3 times medium.
    const ratio = s.large / s.medium;
    assert.ok(ratio >= 1.15 && ratio <= 1.3, `${tier}: large/medium ${ratio}`);
  }
});

test("a stroked layer takes the file drawn for the nearest pixel size, so its strokes keep their width; a fill-only one has one file", () => {
  const line = astro({ state: "idle", role: "agent" }).body.find((l) => l.name === "pilot-line");
  assert.equal(getLayerFile({ layer: line, px: 22 }), "mods/gh44-agents/icons/omnia/22/pilot-line.svg");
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

test("a lead's crown is gold in both styles, the Astronaut's with a glint that twinkles, still with motion off", () => {
  const lead = astro({ state: "working", role: "lead" }).body;
  assert.equal(lead.find((l) => l.name === "pilot-crown")?.tone, "crown");
  assert.equal(lead.find((l) => l.name === "pilot-crown-glint")?.motions[0]?.prop, "opacity");
  assert.deepEqual(astro({ state: "idle", role: "lead", motion: "off" }).body.find((l) => l.name === "pilot-crown-glint")?.motions, []);
  for (const style of STYLES) assert.equal(getCrewColors(dark, { state: "idle", style }).crown, "#f7c948");
  assert.equal(getFamilyColors(light).leads, "#c99a06");
});

test("Minimalist's colours: the ring in the state's colour; the core muted idle, the foreground working, orange needs you", () => {
  assert.equal(getCrewColors(dark, { state: "idle", style: "minimal" }).core, dark.muted);
  assert.equal(getCrewColors(dark, { state: "working", style: "minimal" }).core, dark.foreground);
  assert.equal(getCrewColors(dark, { state: "working", style: "minimal" }).state, "#5b9cff");
  assert.equal(getCrewColors(light, { state: "needs", style: "minimal" }).core, "#c85a00");
  assert.equal(getCrewColors(dark, { state: "closed", style: "minimal" }).state, dark.unknown);
});

test("the Astronaut's palette: fixed, dark or light; a navy visor with pale eyes in every state, only the badge in the state's colour; idle's light cyan; closed in greys", () => {
  const idle = getCrewColors(dark, { state: "idle", style: "astronaut" });
  assert.deepEqual([idle.shell, idle.line, idle.visor, idle.eye, idle.light], ["#ffffff", "transparent", PILOT_PALETTE.navy, PILOT_PALETTE.eye, "#4fd8e6"]);
  assert.deepEqual([getCrewColors(light, { state: "idle", style: "astronaut" }).shell, getCrewColors(light, { state: "idle", style: "astronaut" }).light], ["#ffffff", "#0e93a8"]);
  for (const t of [dark, light]) for (const state of ["working", "needs", "done", "error"]) {
    const colors = getCrewColors(t, { state, style: "astronaut" });
    assert.deepEqual([colors.visor, colors.eye], [PILOT_PALETTE.navy, PILOT_PALETTE.eye], state);
  }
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

test("the copies of crew.js and crewIcon.js in the other mods match gh44-agents'", () => {
  const read = (path) => readFileSync(new URL(path, MODS), "utf8");
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces", "gh44-running"]) assert.equal(read(`${mod}/crew.js`), read("gh44-agents/crew.js"), mod);
  for (const mod of ["gh44-omnia", "gh44-omnia-tabs", "gh44-spaces", "gh44-running"]) assert.equal(read(`${mod}/crewIcon.js`), read("gh44-agents/crewIcon.js"), mod);
});
