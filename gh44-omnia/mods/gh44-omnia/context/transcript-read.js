// Reading a growing Claude transcript (JSONL) in steps: each read scans only the bytes added since
// the last one, and mergeTranscriptChunk folds them into what earlier reads kept.

// The agent's lines among the file's last TAIL_LINES (readActivity), and the newest WORK_LINES of your
// prompts and the agent's lines, after up to OLDER_PROMPTS prompts before them (readWork: the Steps).
export const TAIL_LINES = 60;
export const WORK_LINES = 400;
export const OLDER_PROMPTS = 3;
const TAIL_MARK = "@@omnia-tail";
const OLDER_MARK = "@@omnia-older";
const WORK_MARK = "@@omnia-work";
const COUNT_MARK = "@@omnia-count";

// $1: the transcript, $2: the byte offset read up to. Prints "<size> <offset>"; offset 0 when the file
// shrank (a new file), size equal to $2 when nothing new is complete yet. Claude only appends to a transcript,
// so a file rewritten in place (same path, not shrunk) is not noticed; ↻ (forgetTranscript) reads it afresh. Then, for the bytes from offset to
// size: the lines links come from (your prompts, the calls that open a PR, tool results with a PR URL, and
// the agent's slack_read_thread calls and answers), then the marked sections as "<line number>\t<line>",
// work lines as "<line number>\t<p|a>\t<line>", and the chunk's line count.
export const READ_TRANSCRIPT = `off=$2
size=$(wc -c < "$1" | tr -d ' ')
[ "$size" -lt "$off" ] && off=0
# Nothing new, or a line still being written: read it once it is whole.
if [ "$size" = "$off" ] || ! tail -c +"$size" "$1" | head -c 1 | grep -q '^$'; then echo "$2 $2"; exit 0; fi
echo "$size $off"
tail -c +$((off + 1)) "$1" | head -c $((size - off)) | awk -v max=${WORK_LINES} -v tailMax=${TAIL_LINES} -v olderMax=${OLDER_PROMPTS} '
  index($0, "\\"message\\":{\\"role\\":\\"user\\",\\"content\\":\\"") ||
  ((index($0, "gh pr create") || index($0, "create_pull_request")) && index($0, "\\"tool_use\\"")) ||
  (index($0, "\\"tool_result\\"") && index($0, "github.com/")) ||
  (index($0, "slack_read_thread") && index($0, "\\"tool_use\\"")) ||
  (index($0, "\\"tool_result\\"") && index($0, "THREAD PARENT MESSAGE")) { print }
  { isAgent = index($0, "\\"type\\":\\"assistant\\"") > 0; recent[NR % tailMax] = isAgent ? $0 : ""; tag = "" }
  index($0, "\\"message\\":{\\"role\\":\\"user\\",\\"content\\":\\"") && !index($0, "\\"isMeta\\":true") { k++; prompt[k] = $0; promptAt[k] = NR; tag = "p" }
  isAgent && tag == "" { tag = "a" }
  tag != "" { m++; line[m % max] = $0; lineAt[m % max] = NR; lineTag[m % max] = tag }
  END {
    print "${TAIL_MARK}"
    for (i = NR > tailMax ? NR - tailMax + 1 : 1; i <= NR; i++) if (recent[i % tailMax] != "") print i "\\t" recent[i % tailMax]
    start = m > max ? m - max + 1 : 1; first = m > 0 ? lineAt[start % max] : NR + 1
    for (i = k; i >= 1 && c < olderMax; i--) if (promptAt[i] < first) older[++c] = i
    print "${OLDER_MARK}"
    for (i = c; i >= 1; i--) print promptAt[older[i]] "\\t" prompt[older[i]]
    print "${WORK_MARK}"
    for (i = start; i <= m; i++) print lineAt[i % max] "\\t" lineTag[i % max] "\\t" line[i % max]
    print "${COUNT_MARK}"
    print NR + 0
  }'`;

/** @typedef {{ at: number, line: string }} NumberedLine */
/** @typedef {NumberedLine & { isPrompt: boolean }} WorkLine */
// What the reads so far kept: the offset read up to, the file's line count there, and the lines each reader needs.
// callIds: the ids of the kept tool calls (a PR create, a Slack thread read), whose results links keeps.
/** @typedef {{ size: number, lineCount: number, links: string[], callIds: string[], tail: NumberedLine[], older: NumberedLine[], work: WorkLine[] }} TranscriptRead */

export const NO_READ = /** @type {TranscriptRead} */ ({ size: 0, lineCount: 0, links: [], callIds: [], tail: [], older: [], work: [] });

/** @param {unknown} line @returns {Record<string, any>[]} */
const toParts = (line) => {
  try {
    const content = JSON.parse(String(line))?.message?.content;
    return Array.isArray(content) ? content.filter((part) => part && typeof part === "object") : [];
  } catch {
    return [];
  }
};

// The link lines worth keeping: a tool result is kept only for a kept call (any github.com result
// matches the awk filter, a file read or gh output too), so the kept lines stay small.
/** @param {{ lines: string[], callIds: string[] }} params @returns {{ lines: string[], callIds: string[] }} */
const keepLinkLines = ({ lines, callIds }) => {
  const ids = new Set(callIds);
  const kept = lines.filter((line) => {
    const parts = toParts(line);
    for (const part of parts) if (part.type === "tool_use" && typeof part.id === "string") ids.add(part.id);
    const results = parts.filter((part) => part.type === "tool_result");
    return results.length === 0 || results.some((part) => ids.has(part.tool_use_id));
  });
  return { lines: kept, callIds: [...ids] };
};

/** @param {string} entry @returns {NumberedLine} */
const toNumbered = (entry) => {
  const at = entry.indexOf("\t");
  return { at: Number(entry.slice(0, at)), line: entry.slice(at + 1) };
};

/** @param {string} entry @returns {WorkLine} */
const toWorkLine = (entry) => {
  const { at, line } = toNumbered(entry);
  return { at, isPrompt: line.startsWith("p\t"), line: line.slice(2) };
};

// One READ_TRANSCRIPT output folded into the last read. null: the output is not one, or nothing new
// was read (its size is the offset).
/** @param {{ output: string, previous: TranscriptRead }} params @returns {TranscriptRead | null} */
export function mergeTranscriptChunk({ output, previous }) {
  const [head = "", ...lines] = output.replace(/\n$/, "").split("\n");
  const [size, offset] = head.split(" ").map(Number);
  if (!Number.isFinite(size) || !Number.isFinite(offset) || size === offset) return null;
  const tailAt = lines.indexOf(TAIL_MARK);
  const olderAt = lines.indexOf(OLDER_MARK);
  const workAt = lines.indexOf(WORK_MARK);
  const countAt = lines.indexOf(COUNT_MARK);
  if (tailAt === -1 || olderAt === -1 || workAt === -1 || countAt === -1) return null;
  // A shrunk file (offset 0 after a larger read) starts over.
  const base = offset === 0 ? NO_READ : previous;
  const shift = base.lineCount;
  /** @template {NumberedLine} T @param {T} entry @returns {T} */
  const shifted = (entry) => ({ ...entry, at: entry.at + shift });
  const lineCount = shift + Number(lines[countAt + 1] ?? 0);
  const tail = [...base.tail, ...lines.slice(tailAt + 1, olderAt).map(toNumbered).map(shifted)].filter((e) => e.at > lineCount - TAIL_LINES);
  const chunkOlder = lines.slice(olderAt + 1, workAt).map(toNumbered).map(shifted);
  const chunkWork = lines.slice(workAt + 1, countAt).map(toWorkLine).map(shifted);
  const work = [...base.work, ...chunkWork].slice(-WORK_LINES);
  const first = work[0]?.at ?? lineCount + 1;
  const prompts = [...base.older, ...base.work.filter((e) => e.isPrompt), ...chunkOlder, ...chunkWork.filter((e) => e.isPrompt)];
  const older = prompts.filter((e) => e.at < first).slice(-OLDER_PROMPTS).map(({ at, line }) => ({ at, line }));
  const links = keepLinkLines({ lines: lines.slice(0, tailAt), callIds: base.callIds });
  return { size, lineCount, links: [...base.links, ...links.lines], callIds: links.callIds, tail, older, work };
}

// The texts readTranscript, readActivity and readWork take.
/** @param {TranscriptRead} read */
export const getTranscriptTexts = (read) => ({
  links: read.links.join("\n"),
  tail: read.tail.map((e) => e.line).join("\n"),
  work: [...read.older, ...read.work].map((e) => e.line).join("\n"),
});
