#!/usr/bin/env node
// Spike C6: time transcript tail reads the way a mod's exec would run them.
// Usage: node tail-bench.mjs <transcript.jsonl>
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";

const RUNS = 7;
const TAIL_BYTES = 256 * 1024;
const STEP_BYTES = 4 * 1024;
const file = process.argv[2];
const size = statSync(file).size;

const time = (label, args) => {
  const all = [];
  let bytes = 0;
  for (let i = 0; i < RUNS; i += 1) {
    const start = process.hrtime.bigint();
    bytes = execFileSync(args[0], args.slice(1), { maxBuffer: 64 * 1024 * 1024 }).length;
    all.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  all.sort((a, b) => a - b);
  console.log(`${label}: median ${all[RUNS >> 1].toFixed(1)} ms, max ${all.at(-1).toFixed(1)} ms, ${bytes} bytes`);
};

console.log(`file ${file} (${(size / 1e6).toFixed(1)} MB)`);
time("last 256 KB (tail -c +offset)", ["tail", "-c", `+${size - TAIL_BYTES + 1}`, file]);
time("4 KB increment (tail -c +offset | head -c 4096)", ["sh", "-c", `tail -c +${size - STEP_BYTES + 1} "$0" | head -c ${STEP_BYTES}`, file]);
time("4 KB increment (dd skip, no shell pipe)", ["dd", `if=${file}`, "bs=4096", `skip=${Math.floor((size - STEP_BYTES) / 4096)}`, "count=1", "status=none"]);
time("whole file (cat), for scale", ["cat", file]);
