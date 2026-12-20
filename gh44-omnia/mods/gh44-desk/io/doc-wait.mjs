#!/usr/bin/env node
// Wait for the next change of an hc doc, then exit (spike C3, docs/redesign/spikes/data/doc-wait.mjs;
// io/docs.js runs it with node).
// Usage: node doc-wait.mjs <doc name or prefix*> [sinceVersion] [timeoutMs]
// Prints one doc event as a JSON line and exits 0, or exits 2 on timeout.
// With sinceVersion (exact names only) it first checks doc.get after the
// subscription is live, so a change between the caller's read and this wait
// is not missed. It speaks events.subscribe through `hc connect` and ends that
// process itself, because `hc events | grep -m1` only exits at hc's next write
// (a heartbeat, every 15s).
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const EXIT_TIMEOUT = 2;
const EXIT_FAILED = 1;
const DEFAULT_TIMEOUT_MS = 600_000;
const ID_SUBSCRIBE = 1;
const ID_GET = 2;

const [name, sinceArg, timeoutArg] = process.argv.slice(2);
if (!name) {
  console.error("usage: doc-wait.mjs <doc> [sinceVersion] [timeoutMs]");
  process.exit(EXIT_FAILED);
}
const since = sinceArg === undefined || sinceArg === "" ? null : Number(sinceArg);
const timeoutMs = Number(timeoutArg ?? DEFAULT_TIMEOUT_MS);
const isPrefix = name.endsWith("*");

const hc = spawn("hc", ["connect"], { stdio: ["pipe", "pipe", "inherit"] });
const send = (id, method, params) => hc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
const finish = (code, line) => {
  if (line) process.stdout.write(`${line}\n`);
  hc.kill();
  process.exit(code);
};
setTimeout(() => finish(EXIT_TIMEOUT), timeoutMs);
hc.on("error", (error) => {
  console.error(`hc connect failed: ${error.message}`);
  process.exit(EXIT_FAILED);
});

const handleLine = (line) => {
  let message;
  try {
    message = JSON.parse(line);
  } catch (error) {
    console.error(`not JSON from hc: ${line} (${error.message})`);
    return;
  }
  if (message.error) finish(EXIT_FAILED, line);
  if (message.id === ID_SUBSCRIBE && since !== null && !isPrefix) checkVersion();
  if (message.method === "event" && message.params?.type === "doc") finish(0, line);
};

// After events.subscribe a plain connection carries only notifications, so the
// version check needs its own short `hc connect`.
const checkVersion = () => {
  const get = spawn("hc", ["connect"], { stdio: ["pipe", "pipe", "inherit"] });
  createInterface({ input: get.stdout }).on("line", (line) => {
    const message = JSON.parse(line);
    if (message.error) finish(EXIT_FAILED, line);
    if (message.result.version === since) return;
    const event = { type: "doc", data: { name, version: message.result.version }, missed: true };
    finish(0, JSON.stringify({ jsonrpc: "2.0", method: "event", params: event }));
  });
  get.stdin.end(`${JSON.stringify({ jsonrpc: "2.0", id: ID_GET, method: "doc.get", params: { name } })}\n`);
};

createInterface({ input: hc.stdout }).on("line", handleLine);
send(ID_SUBSCRIBE, "events.subscribe", { docs: [name] });
