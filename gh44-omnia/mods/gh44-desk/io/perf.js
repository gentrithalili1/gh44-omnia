// Desk's own timings (round 5 item 4): how long each part renders and how often, how often the
// world is built, what the canvas writes and how often the loops wake. Off until `gh44-desk.perf:on`;
// then the tab row writes the record to data/gh44-desk/perf.json every 2s (docs/redesign/feedback/
// round-5-perf.md reads it). Module scope is shared by every copy (AGENTS.md), so one record covers
// the window. Off, each hook is one boolean check. Thin.
import { appHome, writeTextFile, readTextFile, checking } from "herdr";

const clock = typeof globalThis.performance?.now === "function" ? () => globalThis.performance.now() : () => Date.now();
// Renders closer than this to the previous one belong to the same burst: one change re-renders
// every copy back to back.
const BURST_GAP_MS = 8;
export const PERF_DUMP_MS = 2_000;
const PERF_FILE = "data/gh44-desk/perf.json";

/** @typedef {{ n: number, ms: number, max: number }} Tally */
/** @returns {{ since: number, parts: Record<string, Tally>, calls: Record<string, Tally>, bursts: { n: number, ms: number, max: number, renders: number } }} */
const freshRecord = () => ({ since: Date.now(), parts: {}, calls: {}, bursts: { n: 0, ms: 0, max: 0, renders: 0 } });

let isOn = false;
let record = freshRecord();
let burst = { end: -Infinity, ms: 0, renders: 0 };
/** @type {string | null} */
let lastText = null;

export const isPerfOn = () => isOn;

/** @param {boolean} on */
export const setPerfOn = (on) => {
  if (on && !isOn) record = freshRecord();
  isOn = on;
};

export const resetPerf = () => {
  record = freshRecord();
  burst = { end: -Infinity, ms: 0, renders: 0 };
};

/** @param {Record<string, Tally>} into @param {string} name @param {number} ms */
const tally = (into, name, ms) => {
  const t = (into[name] ??= { n: 0, ms: 0, max: 0 });
  t.n += 1;
  t.ms += ms;
  if (ms > t.max) t.max = ms;
};

/** @param {number} start @param {number} ms */
const addToBurst = (start, ms) => {
  if (start - burst.end > BURST_GAP_MS) {
    if (burst.renders > 0) closeBurst();
    burst = { end: start, ms: 0, renders: 0 };
  }
  burst.ms += ms;
  burst.renders += 1;
  burst.end = start + ms;
};

const closeBurst = () => {
  const b = record.bursts;
  b.n += 1;
  b.ms += burst.ms;
  b.renders += burst.renders;
  if (burst.ms > b.max) b.max = burst.ms;
};

// One part's render, timed when on.
/** @template T @param {string} part @param {() => T} fn @returns {T} */
export const timeRender = (part, fn) => {
  if (!isOn) return fn();
  const start = clock();
  try {
    return fn();
  } finally {
    const ms = clock() - start;
    tally(record.parts, part, ms);
    addToBurst(start, ms);
  }
};

// A synchronous call (a world build, a canvas tree), timed when on.
/** @template T @param {string} name @param {() => T} fn @returns {T} */
export const timeCall = (name, fn) => {
  if (!isOn) return fn();
  const start = clock();
  try {
    return fn();
  } finally {
    tally(record.calls, name, clock() - start);
  }
};

// An event worth counting (a layout write, a loop's wake, an exec), with its time if known.
/** @param {string} name @param {number} [ms] */
export const countCall = (name, ms = 0) => {
  if (isOn) tally(record.calls, name, ms);
};

// An async call, timed from start to answer when on.
/** @template T @param {string} name @param {() => Promise<T>} fn @returns {Promise<T>} */
export const timeAsync = async (name, fn) => {
  if (!isOn) return fn();
  const start = clock();
  try {
    return await fn();
  } finally {
    tally(record.calls, name, clock() - start);
  }
};

const round = (/** @type {number} */ x) => Math.round(x * 100) / 100;

/** @param {Record<string, Tally>} tallies @param {number} seconds */
const summarize = (tallies, seconds) => Object.fromEntries(Object.entries(tallies)
  .sort(([, a], [, b]) => b.ms - a.ms)
  .map(([name, t]) => [name, { n: t.n, perSec: round(t.n / seconds), meanMs: round(t.ms / t.n), maxMs: round(t.max), totalMs: round(t.ms) }]));

// The record as written: per part and per call, how often, mean, max and total ms.
export const getPerfSummary = () => {
  const seconds = Math.max(1, (Date.now() - record.since) / 1000);
  const b = record.bursts;
  return {
    seconds: round(seconds),
    clock: typeof globalThis.performance?.now === "function" ? "performance.now" : "Date.now",
    bursts: { n: b.n, perSec: round(b.n / seconds), meanMs: b.n ? round(b.ms / b.n) : 0, maxMs: round(b.max), rendersPerBurst: b.n ? round(b.renders / b.n) : 0 },
    parts: summarize(record.parts, seconds),
    calls: summarize(record.calls, seconds),
  };
};

const writePerf = async () => {
  const path = `${appHome()}/${PERF_FILE}`;
  const text = `${JSON.stringify(getPerfSummary(), null, 2)}\n`;
  try {
    await writeTextFile(path, text, lastText);
  } catch {
    // Another writer, or the first write over an old file: write over what is there.
    await writeTextFile(path, text, await readTextFile(path));
  }
  lastText = text;
};

// From the tab row's init: while on, write the record every PERF_DUMP_MS.
/** @param {{ cx: any }} params */
export const startPerfDump = ({ cx }) => {
  if (checking()) return;
  cx.spawn(async (/** @type {any} */ cx) => {
    for (;;) {
      await cx.sleep(PERF_DUMP_MS);
      if (!isOn) continue;
      try {
        await writePerf();
      } catch (error) {
        console.log(`gh44-desk: perf record not written: ${error}`);
      }
    }
  });
};
