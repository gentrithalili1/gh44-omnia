// hc (herdr-core) access for Desk. Thin: no logic worth testing. JSON-RPC goes through
// `hc connect` (spike 0.2: one request per line on stdin, one response per line, no hello);
// everything else is the hc CLI. Nothing runs under `herdr-app check`.
import { exec, hc, checking } from "herdr";
import { timeAsync } from "./perf.js";

/** @typedef {{ code?: number | null, stdout?: string | null, stderr?: string | null }} ExecResult */

let nextId = 1;

/** @param {string} what @param {ExecResult} result */
const failed = (what, result) => new Error(`${what} failed (${result.code}): ${String(result.stderr ?? "").trim()}`);

// Several JSON-RPC calls in one `hc connect`: results in request order. A call that hc answers
// with an error rejects the whole batch.
/** @param {{ method: string, params?: Record<string, unknown> }[]} calls @returns {Promise<any[]>} */
export const rpcBatch = async (calls) => {
  if (checking() || calls.length === 0) return [];
  const requests = calls.map(({ method, params = {} }) => ({ jsonrpc: "2.0", id: nextId++, method, params }));
  const result = await timeAsync(`hc.connect ${calls[0].method}`, () => exec("sh", ["-c", 'printf "%s\\n" "$1" | hc connect', "sh", requests.map((r) => JSON.stringify(r)).join("\n")]));
  if ((result.code ?? 0) !== 0) throw failed("hc connect", result);
  const byId = new Map(String(result.stdout ?? "").split("\n").filter(Boolean).map((line) => {
    const response = JSON.parse(line);
    return [response.id, response];
  }));
  return requests.map((r) => {
    const response = byId.get(r.id);
    if (!response) throw new Error(`hc connect: no answer to ${r.method}`);
    if (response.error) throw new Error(`hc ${r.method}: ${response.error.message}`);
    return response.result;
  });
};

/** @param {string} method @param {Record<string, unknown>} [params] */
export const rpc = async (method, params = {}) => (await rpcBatch([{ method, params }]))[0] ?? null;

/** @param {string[]} args */
const runHc = async (args) => {
  if (checking()) return null;
  const result = await timeAsync(`hc ${args[0]}`, () => hc(args));
  if ((result.code ?? 0) !== 0) throw failed(`hc ${args[0]}`, result);
  return result;
};

// labels: { key: value }; an empty value removes the label.
/** @param {{ terminal: string, labels: Record<string, string> }} params */
export const setLabels = ({ terminal, labels }) => runHc(["label", terminal, ...Object.entries(labels).map(([k, v]) => `${k}=${v}`)]);

// hc send wraps the text in <hc from="tN …"> when the sender runs inside an hc terminal
// (HC_TERMINAL_ID), and a Herdr window started from an agent's shell carries that variable. Desk
// sends what the person typed, so the agent receives it plainly (slice 4.2, 06 change 139).
// isForced types into a dialog the agent waits on (hc refuses that otherwise): Clean's answer dock
// typing a deny's reason or your own answer.
/** @param {{ terminal: string, text: string, isForced?: boolean }} params */
export const send = async ({ terminal, text, isForced = false }) => {
  if (checking()) return null;
  const result = await exec("env", ["-u", "HC_TERMINAL_ID", "hc", "send", ...(isForced ? ["--force"] : []), terminal, text]);
  if ((result.code ?? 0) !== 0) throw failed("hc send", result);
  return result;
};

/** @param {{ terminal: string, keys: string[] }} params */
export const keys = ({ terminal, keys: names }) => runHc(["keys", terminal, ...names]);

// Its screen plus `lines` of history, as text.
/** @param {{ terminal: string, lines?: number }} params */
export const read = async ({ terminal, lines = 0 }) => String((await runHc(["read", terminal, "--lines", String(lines)]))?.stdout ?? "");

// The last lines of several terminals in one hc connect: { address: text }.
/** @param {{ terminals: string[], lines: number }} params @returns {Promise<Record<string, string>>} */
export const readMany = async ({ terminals, lines }) => {
  const results = await rpcBatch(terminals.map((terminal) => ({ method: "terminal.read", params: { terminal, lines } })));
  return Object.fromEntries(terminals.map((terminal, i) => [terminal, String(results[i]?.text ?? "")]));
};

/** @param {{ terminal: string }} params */
export const interrupt = ({ terminal }) => runHc(["interrupt", terminal]);
