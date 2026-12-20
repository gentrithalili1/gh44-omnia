// The TCP ports each plain terminal listens on (the sidebar's port chips), the gh44-running way:
// each terminal's shell pid from `hc get`, then `ps` for parents and `lsof` for listeners
// (lib/running/running.js getPortsByTerminal). This computer's terminals only. Thin.
import { exec, hc, checking } from "herdr";
import { parseParents, parseListening, getPortsByTerminal } from "../lib/running/running.js";
import { timeAsync } from "./perf.js";

// How often the sidebar looks again (05 slice 2.1).
export const PORTS_EVERY_MS = 5_000;

/**
 * Ports by terminal address. roots: the shell pids already known, by address; kept across calls
 * (a terminal's pid never changes) and pruned to the terminals given.
 * @param {{ terminals: { id: string, machine: string | null }[], roots: Map<string, number> }} params
 * @returns {Promise<Record<string, number[]>>}
 */
export const readPorts = async ({ terminals, roots }) => {
  if (checking()) return {};
  const local = terminals.filter((t) => !t.machine);
  const ids = new Set(local.map((t) => t.id));
  for (const id of [...roots.keys()]) if (!ids.has(id)) roots.delete(id);
  for (const t of local) {
    if (roots.has(t.id)) continue;
    const got = await hc(["get", t.id, "--json"]);
    const pid = got.code === 0 ? Number(JSON.parse(String(got.stdout ?? "{}"))?.pid) : 0;
    if (pid > 0) roots.set(t.id, pid);
  }
  if (roots.size === 0) return {};
  const [ps, lsof] = await timeAsync("ports.ps+lsof", () => Promise.all([
    exec("ps", ["-axo", "pid=,ppid="]),
    exec("lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn"]),
  ]));
  return getPortsByTerminal({
    roots: Object.fromEntries(roots),
    parents: parseParents(String(ps.stdout ?? "")),
    listening: parseListening(String(lsof.stdout ?? "")),
  });
};
