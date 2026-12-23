// hc docs for Desk (decision T, spike C3): read one with doc.get, and wait for its next change with
// the long-poll helper io/doc-wait.mjs run by node (it returns about 25 ms after a doc.set). When
// node or the helper fails, callers poll doc.get every 2 s instead (05 Q22). Thin. Nothing runs
// under `herdr-app check`.
import { exec, appHome, checking } from "herdr";
import { rpc } from "./hc.js";
import { updateDoc } from "../model/views.js";

// A wait ends after this long even when nothing changed, so a waiter nobody needs goes soon.
export const DOC_WAIT_MS = 30_000;
// The fallback poll while the long-poll does not work.
export const DOC_POLL_MS = 2_000;
const WAIT_SLACK_MS = 5_000;
const EXIT_CHANGED = 0;
const EXIT_TIMEOUT = 2;
const HELPER = "mods/gh44-desk/io/doc-wait.mjs";

/** @typedef {{ value: unknown, version: number }} DocRead */
/** @typedef {"changed" | "timeout" | "failed"} DocWait */

/** @param {{ name: string }} params @returns {Promise<DocRead>} */
export const getDoc = async ({ name }) => {
  if (checking()) return { value: null, version: 0 };
  const result = await rpc("doc.get", { name });
  return { value: result?.value ?? null, version: Number(result?.version ?? 0) };
};

// Wait until the doc is past `version`: changed, timed out, or failed (no node, no helper).
/** @param {{ name: string, version: number, ms?: number }} params @returns {Promise<DocWait>} */
export const waitDoc = async ({ name, version, ms = DOC_WAIT_MS }) => {
  if (checking()) return "timeout";
  try {
    const result = await exec("node", [`${appHome()}/${HELPER}`, name, String(version), String(ms)], { timeout: ms + WAIT_SLACK_MS });
    if (result.code === EXIT_CHANGED) return "changed";
    if (result.code === EXIT_TIMEOUT) return "timeout";
    console.log(`gh44-desk: doc wait on ${name} failed (${result.code}): ${String(result.stderr ?? "").trim()}`);
    return "failed";
  } catch (error) {
    console.log(`gh44-desk: doc wait on ${name} failed: ${error}`);
    return "failed";
  }
};

// Change a doc with compare-and-set (doc.set with the version read), retrying when another writer
// got there first (slice 2.8, model/views.js updateDoc). Returns the written value and version.
/** @param {{ name: string, change: (value: unknown) => unknown }} params */
export const writeDoc = async ({ name, change }) => {
  if (checking()) return { value: null, version: 0 };
  return updateDoc({ name, change, call: rpc });
};
