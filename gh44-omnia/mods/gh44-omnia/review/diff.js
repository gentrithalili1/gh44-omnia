// A unified diff (git diff) read into files, hunks, rows and change blocks, and the files the
// Review tab lists. Pure, so tests/ can load it without Herdr.

/** @typedef {" " | "+" | "-"} RowKind */
// A diff line. oldNo / newNo: its line in the old and new file (null on the side it is not on).
// block: the index of its change block in the file, null for context. isEndless: "\ No newline at end of file" follows it.
/** @typedef {{ kind: RowKind, text: string, oldNo: number | null, newNo: number | null, block: number | null, isEndless: boolean }} DiffRow */
/** @typedef {{ header: string, symbol: string, rows: DiffRow[] }} Hunk */
// A change block: one run of - and + lines. oldAt / newAt: the old and new line the run starts at
// (for a side with no lines, the line after it). id: the same while the block is unchanged.
/**
 * @typedef {{ id: string, hunk: number, oldAt: number, newAt: number, oldLines: string[], newLines: string[],
 *   isOldEndless: boolean, isNewEndless: boolean }} ChangeBlock
 */
/** @typedef {"M" | "A" | "D"} FileStatus */
/** @typedef {{ path: string, status: FileStatus, mode: string, isBinary: boolean, hunks: Hunk[], blocks: ChangeBlock[], add: number, del: number }} DiffFile */

const FILE_START = "diff --git ";
const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@ ?(.*)$/;
const ENDLESS = "\\ No newline at end of file";
const DEFAULT_MODE = "100644";

// "a/src/x.js" -> "src/x.js"; a quoted path (a quote, backslash or control character) read as
// git's C string. git ends a ---/+++ path holding a space with a tab, which goes.
/** @param {string} raw */
const toPath = (raw) => {
  const trimmed = raw.replace(/\t$/, "");
  const text = trimmed.startsWith('"') ? readQuoted(trimmed) : trimmed;
  return text.replace(/^[ab]\//, "");
};

/** @param {string} raw */
const readQuoted = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return raw.slice(1, -1);
  }
};

// A run of - and + rows becomes a block; at: the old and new line numbers where the run started.
/** @param {{ file: DiffFile, run: DiffRow[], hunk: number, at: { old: number, new: number } }} params */
const addBlock = ({ file, run, hunk, at }) => {
  if (run.length === 0) return;
  const olds = run.filter((r) => r.kind === "-");
  const news = run.filter((r) => r.kind === "+");
  const block = {
    id: `${file.path}:${at.old},${olds.length}:${at.new},${news.length}:${hashLines(run.map((r) => r.kind + r.text))}`,
    hunk, oldAt: at.old, newAt: at.new, oldLines: olds.map((r) => r.text), newLines: news.map((r) => r.text),
    isOldEndless: olds.at(-1)?.isEndless ?? false, isNewEndless: news.at(-1)?.isEndless ?? false,
  };
  const index = file.blocks.length;
  for (const row of run) row.block = index;
  file.blocks.push(block);
};

// A short content hash, so a block edited in place gets a new id.
/** @param {string[]} lines */
export const hashLines = (lines) => {
  let hash = 0;
  for (const char of lines.join("\n")) hash = (Math.imul(hash, 31) + (char.codePointAt(0) ?? 0)) | 0;
  return (hash >>> 0).toString(36);
};

/** @param {string} header @returns {DiffFile} */
const startFile = (header) => {
  const match = / b\/(.*)$/.exec(header) ?? / ("b\/.*")$/.exec(header);
  return { path: match ? toPath(match[1]) : header, status: "M", mode: DEFAULT_MODE, isBinary: false, hunks: [], blocks: [], add: 0, del: 0 };
};

/** @param {string} text @returns {DiffFile[]} */
export function parseDiff(text) {
  /** @type {DiffFile[]} */
  const files = [];
  /** @type {DiffFile | null} */
  let file = null;
  /** @type {Hunk | null} */
  let hunk = null;
  /** @type {DiffRow[]} */
  let run = [];
  const at = { old: 0, new: 0 };
  let oldNo = 0;
  let newNo = 0;
  const endRun = () => {
    if (file && hunk) addBlock({ file, run, hunk: file.hunks.length - 1, at: { ...at } });
    run = [];
  };
  for (const line of text.split("\n")) {
    if (line.startsWith(FILE_START)) {
      endRun();
      hunk = null;
      file = startFile(line.slice(FILE_START.length));
      files.push(file);
      continue;
    }
    if (!file) continue;
    const header = HUNK_HEADER.exec(line);
    if (header) {
      endRun();
      // A side with no lines names the line before it: its next line is one past.
      oldNo = Number(header[1]) + Number(header[2] === "0");
      newNo = Number(header[3]) + Number(header[4] === "0");
      hunk = { header: line, symbol: header[5].trim(), rows: [] };
      file.hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      readFileLine({ file, line });
      continue;
    }
    if (line === ENDLESS) {
      const last = hunk.rows.at(-1);
      if (last) last.isEndless = true;
      continue;
    }
    const kind = line[0];
    const rowText = line.slice(1);
    if (kind === "-" || kind === "+") {
      if (run.length === 0) {
        at.old = oldNo;
        at.new = newNo;
      }
      const isOld = kind === "-";
      /** @type {DiffRow} */
      const row = { kind, text: rowText, oldNo: isOld ? oldNo++ : null, newNo: isOld ? null : newNo++, block: null, isEndless: false };
      hunk.rows.push(row);
      run.push(row);
      if (isOld) file.del += 1;
      else file.add += 1;
      continue;
    }
    // Every row has its mark; a bare empty line is only the diff's own last newline.
    if (kind === " ") {
      endRun();
      hunk.rows.push({ kind: " ", text: rowText, oldNo: oldNo++, newNo: newNo++, block: null, isEndless: false });
    }
  }
  endRun();
  return files.filter((f) => f.hunks.length > 0 || f.isBinary);
}

// A line between "diff --git" and the first hunk: new or deleted, its mode, its path, binary.
/** @param {{ file: DiffFile, line: string }} params */
const readFileLine = ({ file, line }) => {
  if (line.startsWith("new file mode ")) file.status = "A";
  if (line.startsWith("deleted file mode ")) file.status = "D";
  const mode = /^(?:new file|deleted file|new) mode (\d+)$/.exec(line);
  if (mode) file.mode = mode[1];
  if (line.startsWith("+++ ") && line !== "+++ /dev/null") file.path = toPath(line.slice(4));
  if (line.startsWith("Binary files ")) file.isBinary = true;
};

/** @param {DiffFile[]} files */
// A hunk header's short label: its new-side line range, "L35–42" ("L35" for one line, or where a
// delete-only hunk's lines were). The raw header when it is not a hunk header.
/** @param {Hunk} hunk @returns {string} */
export function toHunkRange(hunk) {
  const match = HUNK_HEADER.exec(hunk.header);
  if (!match) return hunk.header;
  const start = Number(match[3]);
  const count = match[4] === undefined ? 1 : Number(match[4]);
  // A side with no lines names the line before it: the lines were after it.
  if (count === 0) return `L${start + 1}`;
  return count === 1 ? `L${start}` : `L${start}–${start + count - 1}`;
}

export const countBlocks = (files) => files.reduce((n, f) => n + f.blocks.length, 0);

// A reviewIgnore glob as a test on a repo path: * stays in a folder, ** spans folders, and a glob
// without a slash matches the name in any folder (like .gitignore).
/** @param {string} glob @returns {(path: string) => boolean} */
const toGlobTest = (glob) => {
  const source = glob.split("**").map((part) => part.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")).join(".*");
  const pattern = new RegExp(`^${source}$`);
  if (glob.includes("/")) return (path) => pattern.test(path);
  return (path) => pattern.test(path.split("/").pop() ?? path);
};

// Paths to review, as filterFiles keeps files: the edited ones (all with All files on or no
// transcript), without the ignored ones. New files are filtered by it before their diff is read.
/** @param {{ paths: string[], edited: string[] | null, isAll: boolean, ignore: string[] }} params */
export function filterPaths({ paths, edited, isAll, ignore }) {
  const tests = ignore.map(toGlobTest);
  return paths.filter((path) => !tests.some((isIgnored) => isIgnored(path)) && (edited === null || isAll || edited.includes(path)));
}

// The files to review: the ones the agent edited (edited null: no transcript, every file), without
// the ignored ones. others: with All files on, the rest, read-only. hiddenCount: how many All files would add.
/**
 * @param {{ files: DiffFile[], edited: string[] | null, isAll: boolean, ignore: string[] }} params
 * @returns {{ files: DiffFile[], others: DiffFile[], hiddenCount: number }}
 */
export function filterFiles({ files, edited, isAll, ignore }) {
  const tests = ignore.map(toGlobTest);
  const kept = files.filter((f) => !tests.some((isIgnored) => isIgnored(f.path)));
  if (edited === null) return { files: kept, others: [], hiddenCount: 0 };
  const own = kept.filter((f) => edited.includes(f.path));
  const rest = kept.filter((f) => !edited.includes(f.path));
  return { files: own, others: isAll ? rest : [], hiddenCount: isAll ? 0 : rest.length };
}
