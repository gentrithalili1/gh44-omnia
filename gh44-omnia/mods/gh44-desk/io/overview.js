// What Overview reads from a lead's Claude transcript (slice 5.2, 05 Q20): the child reports
// ("[omnia] child …" lines omnia-alert types into the lead) for Recent activity, and the first
// prompt, the objective of a team or agent without a plan. The transcript is found from the
// revive.session label. grep picks the lines and a small node script turns the JSONL into the
// texts the model parses (model/overview.js), so large tool results never cross exec. Agents on
// another machine (machine/ prefix) are skipped. Never in demo mode or under `herdr-app check`.
import { exec, checking } from "herdr";
import { getChildReports, getFirstPrompt } from "../model/overview.js";
import { isDemo } from "./live.js";

const SESSION_LABEL = "revive.session";
const SCRIPT_TIMEOUT_MS = 5_000;
// The report lines looked at, newest last.
const REPORT_LINES = 300;
// User entries looked at for the first prompt.
const PROMPT_LINES = 40;

// $1 the session id, $2 a grep pattern (fixed string), $3 how many lines (head when "first"), $4
// first or last, $5 the node script.
const READ_LINES = `dir=\${CLAUDE_CONFIG_DIR:-$HOME/.claude}
f=$(ls "$dir"/projects/*/"$1".jsonl 2>/dev/null | head -1)
[ -n "$f" ] || { echo "[]"; exit 0; }
if [ "$4" = first ]; then grep -F -m "$3" "$2" "$f"; else grep -F "$2" "$f" | tail -n "$3"; fi | node -e "$5"`;

// Each JSONL line → { at, text, isMeta } with the line's strings joined: user-typed text only for
// prompts (role user, no tool results), every string for reports (they arrive wrapped in several shapes).
/** @param {"prompt" | "reports"} mode */
const toEntries = (mode) => `const mode = ${JSON.stringify(mode)};
let input = "";
process.stdin.on("data", (d) => { input += d; });
process.stdin.on("end", () => {
  const out = [];
  for (const line of input.split("\\n")) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (mode === "prompt") {
      if (o.type !== "user" || o.message?.role !== "user") continue;
      const c = o.message.content;
      const text = typeof c === "string" ? c : Array.isArray(c) && c.every((p) => p?.type === "text") ? c.map((p) => p.text).join("\\n") : null;
      if (text !== null) out.push({ at: o.timestamp ?? null, text, isMeta: Boolean(o.isMeta) });
      continue;
    }
    const texts = [];
    const walk = (v) => {
      if (typeof v === "string") { if (v.includes("[omnia] child ")) texts.push(v); return; }
      if (v && typeof v === "object") for (const k of Object.keys(v)) walk(v[k]);
    };
    walk(o);
    if (texts.length) out.push({ at: o.timestamp ?? null, text: texts.join("\\n") });
  }
  process.stdout.write(JSON.stringify(out));
});`;

/** @typedef {import("../model/world.js").DeskMember} DeskMember */

/** @param {DeskMember | null | undefined} member */
const sessionOf = (member) => {
  if (!member || member.id.includes("/")) return null;
  const session = member.labels?.[SESSION_LABEL];
  return session && /^[A-Za-z0-9-]+$/.test(session) ? session : null;
};

/** @param {{ session: string, pattern: string, lines: number, end: "first" | "last", mode: "prompt" | "reports" }} params @returns {Promise<any[]>} */
const readEntries = async ({ session, pattern, lines, end, mode }) => {
  const result = await exec("sh", ["-c", READ_LINES, "sh", session, pattern, String(lines), end, toEntries(mode)], { timeout: SCRIPT_TIMEOUT_MS });
  if ((result.code ?? 0) !== 0) throw new Error(`transcript read failed (${result.code}): ${String(result.stderr ?? "").trim()}`);
  const parsed = JSON.parse(String(result.stdout ?? "[]") || "[]");
  return Array.isArray(parsed) ? parsed : [];
};

// The lead's child reports, oldest first; [] when its transcript is not here.
/** @param {{ member: DeskMember | null }} params @returns {Promise<import("../model/overview.js").ChildReport[]>} */
export const readChildReports = async ({ member }) => {
  const session = sessionOf(member);
  if (checking() || isDemo() || !session) return [];
  return getChildReports({ entries: await readEntries({ session, pattern: "[omnia] child ", lines: REPORT_LINES, end: "last", mode: "reports" }) });
};

// The member's first prompt, or null.
/** @param {{ member: DeskMember | null }} params @returns {Promise<string | null>} */
export const readFirstPrompt = async ({ member }) => {
  const session = sessionOf(member);
  if (checking() || isDemo() || !session) return null;
  return getFirstPrompt({ entries: await readEntries({ session, pattern: '"type":"user"', lines: PROMPT_LINES, end: "first", mode: "prompt" }) });
};
