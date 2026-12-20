// Spike C6: time today's READ_TRANSCRIPT (gh44-omnia) on a first open and on increments.
// Usage: node read-transcript-bench.mjs <transcript.jsonl>
import { READ_TRANSCRIPT } from "../../../../gh44-omnia/mods/gh44-omnia/context/transcript-read.js";
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
const f = process.argv[2]; const size = statSync(f).size;
for (const off of [0, size - 262144, size - 4096]) {
  const t = process.hrtime.bigint();
  const out = execFileSync("sh", ["-c", READ_TRANSCRIPT, "sh", f, String(off)], { maxBuffer: 64 << 20 });
  console.log(`READ_TRANSCRIPT from offset ${off === 0 ? "0 (first open)" : size - off + " bytes before end"}: ${(Number(process.hrtime.bigint() - t) / 1e6).toFixed(1)} ms, ${out.length} bytes out`);
}
