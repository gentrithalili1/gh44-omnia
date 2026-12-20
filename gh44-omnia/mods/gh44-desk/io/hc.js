// hc (herdr-core) access for Desk. Thin: no logic worth testing. JSON-RPC goes through
// `hc connect` (spike 0.2: one request per line on stdin, one response per line, no hello);
// everything else is the hc CLI. Nothing runs under `herdr-app check`.
import { exec, hc, checking } from "herdr";

/** @typedef {{ code?: number | null, stdout?: string | null, stderr?: string | null }} ExecResult */

// Permission answers Claude Code's menu takes (03 §2.3): 1 allow once, 2 allow for the session, 3 deny.
export const PERMISSION_KEYS = { once: "1", session: "2", deny: "3" };

let nextId = 1;

/** @param {string} what @param {ExecResult} result */
const failed = (what, result) => new Error(`${what} failed (${result.code}): ${String(result.stderr ?? "").trim()}`);

// Several JSON-RPC calls in one `hc connect`: results in request order. A call that hc answers
// with an error rejects the whole batch.
/** @param {{ method: string, params?: Record<string, unknown> }[]} calls @returns {Promise<any[]>} */
export const rpcBatch = async (calls) => {
  if (checking() || calls.length === 0) return [];
  const requests = calls.map(({ method, params = {} }) => ({ jsonrpc: "2.0", id: nextId++, method, params }));
  const result = await exec("sh", ["-c", 'printf "%s\\n" "$1" | hc connect', "sh", requests.map((r) => JSON.stringify(r)).join("\n")]);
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

/** @param {{ all?: boolean }} [params] */
export const listTerminals = async ({ all = false } = {}) => (await rpc("terminal.list", { all }))?.terminals ?? [];

/** @param {string[]} args */
const runHc = async (args) => {
  if (checking()) return null;
  const result = await hc(args);
  if ((result.code ?? 0) !== 0) throw failed(`hc ${args[0]}`, result);
  return result;
};

// labels: { key: value }; an empty value removes the label.
/** @param {{ terminal: string, labels: Record<string, string> }} params */
export const setLabels = ({ terminal, labels }) => runHc(["label", terminal, ...Object.entries(labels).map(([k, v]) => `${k}=${v}`)]);

/** @param {{ terminal: string, text: string }} params */
export const send = ({ terminal, text }) => runHc(["send", terminal, text]);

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

// Answer a Claude Code permission prompt with its menu key.
/** @param {{ terminal: string, choice: keyof typeof PERMISSION_KEYS }} params */
export const answerPermission = ({ terminal, choice }) => {
  const key = PERMISSION_KEYS[choice];
  if (!key) throw new Error(`unknown permission answer: ${choice}`);
  return keys({ terminal, keys: [key] });
};
