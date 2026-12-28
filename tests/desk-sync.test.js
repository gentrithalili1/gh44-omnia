import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// sync.sh copies the live setup into the checkout it sits in, so each test runs a copy of it in a
// temp checkout (the gallery entry's layouts and mod names, a no-op sync-shared) against a temp app home.
const REPO = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const LAYOUTS = join(REPO, "gh44-omnia", "layouts");
const MODS = readdirSync(join(REPO, "gh44-omnia", "mods"));
/** @param {string} file */
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const SHIPPED_DESK = readJson(join(LAYOUTS, "gh44-desk.json"));
const DESK_KEYS = readJson(join(LAYOUTS, "gh44-desk.keys.json"));

/** Every mod a layout names. @param {unknown} node @returns {string[]} */
const listMods = (node) => {
  if (!node || typeof node !== "object") return [];
  const own = typeof (/** @type {any} */ (node).mod) === "string" ? [/** @type {any} */ (node).mod] : [];
  return [...own, ...Object.values(node).flatMap(listMods)];
};

/** The first node with this id. @param {{ node: any, id: string }} params @returns {any} */
const findNode = ({ node, id }) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const value of Object.values(node)) {
    const found = findNode({ node: value, id });
    if (found) return found;
  }
  return null;
};

/** The shipped Desk frame as the conductor leaves it: a grid canvas with real terminals, the rail shown, a dragged sidebar, and the right panel open at a dragged width. */
const makeLiveDesk = () => {
  const live = structuredClone(SHIPPED_DESK);
  const side = findNode({ node: live, id: "side" });
  side.active = "rail";
  side.size = { px: 300 };
  Object.assign(findNode({ node: live, id: "right" }), { hidden: false, size: { px: 420 } });
  const canvas = findNode({ node: live, id: "canvas" });
  canvas.children = [{ id: "grid-1", type: "block", content: { terminal: "t9z" } }];
  return live;
};

/** @param {{ liveDesk?: object | null, keys?: object }} params */
const makeCheckout = ({ liveDesk = makeLiveDesk(), keys = { global: { "cmd-t": "tab.new" } } } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "desk-sync-"));
  const repo = join(root, "repo");
  const appHome = join(root, "app");
  mkdirSync(join(repo, "gh44-omnia", "layouts"), { recursive: true });
  mkdirSync(join(repo, "tools"));
  for (const mod of MODS) mkdirSync(join(repo, "gh44-omnia", "mods", mod), { recursive: true });
  copyFileSync(join(REPO, "sync.sh"), join(repo, "sync.sh"));
  writeFileSync(join(repo, "tools", "sync-shared.mjs"), "");
  for (const name of ["gh44-omnia.json", "gh44-desk.json", "gh44-desk.keys.json"]) copyFileSync(join(LAYOUTS, name), join(repo, "gh44-omnia", "layouts", name));
  mkdirSync(join(appHome, "layouts"), { recursive: true });
  const omnia = readFileSync(join(LAYOUTS, "gh44-omnia.json"), "utf8");
  writeFileSync(join(appHome, "layouts", "gh44-omnia.json"), omnia.split("$HOME").join(root));
  if (liveDesk) writeFileSync(join(appHome, "layouts", "gh44-desk.json"), JSON.stringify(liveDesk, null, 2));
  writeFileSync(join(appHome, "keys.json"), JSON.stringify(keys, null, 2));
  writeFileSync(join(appHome, "settings.json"), "{}\n");
  // Herdr's shipped mods: every mod the layouts name that is not one of ours.
  const shipped = [...listMods(JSON.parse(omnia)), ...listMods(SHIPPED_DESK)].filter((name) => !MODS.includes(name));
  writeFileSync(join(appHome, "installed.json"), JSON.stringify(Object.fromEntries(shipped.map((name) => [name, {}]))));
  return { root, repo, appHome };
};

/** @param {ReturnType<typeof makeCheckout>} checkout */
const runSync = (checkout) => spawnSync("bash", [join(checkout.repo, "sync.sh")], {
  encoding: "utf8", env: { ...process.env, HOME: checkout.root, HERDR_APP_HOME: checkout.appHome },
});

test("sync copies the Desk layout back with the conductor's canvas and rail reset to the frame, and the right panel closed at its live width", () => {
  const checkout = makeCheckout({ keys: { global: {}, ...DESK_KEYS, "layout:gh44-desk": { ...DESK_KEYS["layout:gh44-desk"], "cmd-j": "gh44-desk.mine" } } });
  const r = runSync(checkout);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const desk = readJson(join(checkout.repo, "gh44-omnia", "layouts", "gh44-desk.json"));
  assert.deepEqual(findNode({ node: desk, id: "canvas" }), findNode({ node: SHIPPED_DESK, id: "canvas" }));
  assert.equal(findNode({ node: desk, id: "side" }).active, "sidebar");
  assert.deepEqual(findNode({ node: desk, id: "side" }).size, { px: 300 }, "sizes stay as they are live");
  assert.deepEqual(findNode({ node: desk, id: "right" }), { ...findNode({ node: SHIPPED_DESK, id: "right" }), size: { px: 420 } });
  assert.doesNotMatch(JSON.stringify(desk), /t9z/, "no live terminal address reaches the checkout");
  const keys = readJson(join(checkout.repo, "gh44-omnia", "layouts", "gh44-desk.keys.json"));
  assert.equal(keys["layout:gh44-desk"]["cmd-j"], "gh44-desk.mine");
  assert.deepEqual(keys["mod:gh44-desk"], DESK_KEYS["mod:gh44-desk"]);
  assert.deepEqual(Object.keys(keys), ["layout:gh44-desk", "mod:gh44-desk"]);
  assert.ok(!readdirSync(join(checkout.repo, "gh44-omnia", "layouts")).some((name) => /\.(live|tmp)$/.test(name)), "no temp files are left");
  assert.match(r.stdout, /synced: layouts\/gh44-omnia.json layouts\/gh44-desk.json layouts\/gh44-desk.keys.json/);
  rmSync(checkout.root, { recursive: true, force: true });
});

test("sync from a live layout older than the right panel keeps the checkout's panel", () => {
  const live = makeLiveDesk();
  const row = findNode({ node: live, id: "desk" });
  row.children = row.children.filter((/** @type {any} */ c) => c.id !== "right");
  const checkout = makeCheckout({ liveDesk: live });
  const r = runSync(checkout);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const desk = readJson(join(checkout.repo, "gh44-omnia", "layouts", "gh44-desk.json"));
  assert.deepEqual(findNode({ node: desk, id: "desk" }), findNode({ node: SHIPPED_DESK, id: "desk" }));
  rmSync(checkout.root, { recursive: true, force: true });
});

test("sync without Desk installed keeps the checkout's Desk files", () => {
  const checkout = makeCheckout({ liveDesk: null });
  const r = runSync(checkout);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /skipped layouts\/gh44-desk.json: not installed/);
  assert.deepEqual(readJson(join(checkout.repo, "gh44-omnia", "layouts", "gh44-desk.json")), SHIPPED_DESK);
  assert.deepEqual(readJson(join(checkout.repo, "gh44-omnia", "layouts", "gh44-desk.keys.json")), DESK_KEYS);
  rmSync(checkout.root, { recursive: true, force: true });
});

test("sync fails when the Desk layout uses a mod the gallery entry does not carry", () => {
  const live = makeLiveDesk();
  findNode({ node: live, id: "status" }).content = { mod: "their-status" };
  const checkout = makeCheckout({ liveDesk: live });
  const r = runSync(checkout);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /does not carry: their-status/);
  assert.ok(existsSync(join(checkout.repo, "gh44-omnia", "layouts", "gh44-desk.json")));
  rmSync(checkout.root, { recursive: true, force: true });
});
