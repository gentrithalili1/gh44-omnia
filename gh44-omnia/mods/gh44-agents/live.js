// Herdr's live lists as the sidebar reads them: the real ones, or demoWorld.js's made-up Orbit team
// while demo mode is on (`herdr-app do gh44-omnia.demo-on`). Only the sidebar's reads go through here;
// tabs, panes and terminals themselves stay real. The master lives in gh44-agents;
// tools/sync-shared.mjs copies it into the other mods and tests/crew.test.js checks the copies match.
import { spaces, agents, terminals, panes, machines, shared } from "herdr";
import { DEMO_STORE, DEMO_PROGRAM_KEYS, isDemoOn, getDemoWorld } from "./demoWorld.js";

export const isDemo = () => isDemoOn(shared(DEMO_STORE));

// Herdr's own Program for a key, from a live pane, so demo rows draw the same icons as real ones.
/** @param {string} key */
const findProgram = (key) => /** @type {any} */ (panes().find((p) => p.program?.key === key)?.program ?? null);

// One world per second: the lists below read it several times a render, and ages only move by minutes.
const WORLD_TTL_MS = 1000;
/** @type {{ at: number, world: ReturnType<typeof getDemoWorld> } | null} */
let cached = null;
export const getWorld = () => {
  const now = Date.now();
  if (cached && now - cached.at < WORLD_TTL_MS) return cached.world;
  const known = Object.fromEntries(DEMO_PROGRAM_KEYS.map((key) => [key, findProgram(key)]));
  cached = { at: now, world: getDemoWorld({ now, programOf: (key) => known[key] ?? null }) };
  return cached.world;
};

/** @returns {ReturnType<typeof spaces>} */
export const listSpaces = () => (isDemo() ? /** @type {any} */ (getWorld().spaces) : spaces());
/** @returns {ReturnType<typeof agents>} */
export const listAgents = () => (isDemo() ? /** @type {any} */ (getWorld().agents) : agents());
/** @returns {ReturnType<typeof terminals>} */
export const listTerminals = () => (isDemo() ? /** @type {any} */ (getWorld().terminals) : terminals());
/** @returns {ReturnType<typeof panes>} */
export const listPanes = () => (isDemo() ? /** @type {any} */ (getWorld().panes) : panes());
/** @returns {ReturnType<typeof machines>} */
export const listMachines = () => (isDemo() ? /** @type {any} */ (getWorld().machines) : machines());
