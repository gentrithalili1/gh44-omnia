// gh44-omnia's tools (omnia-row, omnia-pane), run from the checkout this mod lives in: the mod
// folder in the Herdr home links to gh44-omnia/mods/gh44-desk, so its tools sit at ../../bin
// there. A copied mod (a render home) has none and runs the ones on PATH. Off the UI thread. Thin.
import { appHome, exec } from "herdr";
import { timeAsync } from "./perf.js";

const MOD = "gh44-desk";
// $1 the mod folder, $2 the tool, the rest its arguments.
const RUN = 'bin="$(readlink -f "$1")/../../bin/$2"; tool=$2; shift 2; [ -x "$bin" ] && exec "$bin" "$@"; exec "$tool" "$@"';

/** @typedef {{ status: "done" } | { status: "failed", reason: string }} OmniaOutcome */

/** @param {{ tool: "omnia-row" | "omnia-pane", args: string[], timeoutMs: number }} params @returns {Promise<OmniaOutcome>} */
export const runOmnia = async ({ tool, args, timeoutMs }) => {
  const r = await timeAsync(`omnia.${tool}`, () => exec("zsh", ["-lc", RUN, tool, `${appHome()}/mods/${MOD}`, tool, ...args], { timeout: timeoutMs }));
  if (r.code === 0) return { status: "done" };
  return { status: "failed", reason: String(r.stderr ?? "").trim() || `exit ${r.code}` };
};
