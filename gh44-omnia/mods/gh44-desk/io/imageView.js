// Pasted images in Clean (round 8, docs/redesign/spikes/clean-images, variant A): each prompt image
// is copied once into the app's own folder, where GPUI's image() reads, with its size; the
// full-window viewer opens as a dialog overlay of gh44-desk ({ part: "imageView" }); Copy, Show in
// Finder and Open in Preview act on the file. Thin.
import { exec, openOverlay, closeOverlay, appHome, checking } from "herdr";
import { readStore, writeStore } from "./shared.js";

/**
 * A prompt image as Desk has it: loading, its copy in the app's folder (path for image()) with its
 * size in pixels and in points (a Retina screenshot is 144 dpi: half as many points), or gone (its
 * file was swept and never copied).
 * @typedef {{ status: "ready", file: string, path: string, width: number, height: number, points: { width: number, height: number } }
 *   | { status: "gone", file: string }} CleanImage
 */

// Under the app's home, as avatars (gh44-omnia github.js AVATAR_DIR).
const IMAGE_DIR = "data/desk/clean-images";
// Copies untouched this long go at the next sweep (a view of them touches them).
const KEEP_DAYS = 14;
const LOAD_MS = 10_000;
const ACT_MS = 10_000;
const POINT_DPI = 72;
// The viewer covers the whole window (FULL_BOX, as New work's full screen).
const VIEWER_BOX = { width: 1, height: 1 };
const GONE_EXIT = 3;
// $1 the image, $2 its copy: copied once while the image is there, then its size and dpi read from
// the copy. Exit GONE_EXIT when there is neither.
const LOAD_IMAGE = 'src=$1; dst=$2; '
  + 'if [ -s "$src" ] && [ ! -s "$dst" ]; then mkdir -p "${dst%/*}" && cp "$src" "$dst.part" && mv "$dst.part" "$dst" || exit 2; fi; '
  + `[ -s "$dst" ] || exit ${GONE_EXIT}; touch "$dst"; `
  + "sips -g pixelWidth -g pixelHeight -g dpiWidth \"$dst\" 2>/dev/null | awk '/pixelWidth/{w=$2}/pixelHeight/{h=$2}/dpiWidth/{d=$2}END{print w, h, d}'";
const SWEEP = `find "$1" -type f -mtime +${KEEP_DAYS} -delete 2>/dev/null; exit 0`;
// The clipboard gets the picture ($1 the file, $2 its AppleScript class).
/** @param {string} kind */
const getCopyScript = (kind) => `osascript -e 'on run argv' -e 'set the clipboard to (read (POSIX file (item 1 of argv)) as «class ${kind}»)' -e 'end run' "$1"`;
const CLIP_CLASS = { png: "PNGf", jpg: "JPEG", jpeg: "JPEG", gif: "GIFf", tif: "TIFF", tiff: "TIFF" };

/** @type {Map<string, CleanImage>} */
const loaded = new Map();
/** @type {Map<string, Promise<CleanImage>>} */
const loading = new Map();
let isSwept = false;

// A short stable name for a file's copy: FNV-1a of its path, then its own name.
/** @param {string} file */
const getCopyName = (file) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < file.length; i += 1) hash = Math.imul(hash ^ file.charCodeAt(i), 0x01000193) >>> 0;
  const name = (file.split("/").pop() ?? "image").replace(/[^\w.-]/g, "_");
  return `${hash.toString(16).padStart(8, "0")}-${name}`;
};

/** @param {string} file */
const getExtension = (file) => (/\.([a-z0-9]+)$/i.exec(file)?.[1] ?? "").toLowerCase();

// What this run of Herdr knows of a file: null until loadCleanImage settles.
/** @param {string} file @returns {CleanImage | null} */
export const readCleanImage = (file) => loaded.get(file) ?? null;

// Copies the file into the app's folder once and reads its size. Each file loads once per run.
/** @param {string} file @returns {Promise<CleanImage>} */
export const loadCleanImage = (file) => {
  const known = loaded.get(file) ?? loading.get(file);
  if (known) return Promise.resolve(known);
  const job = readImage(file).then((image) => {
    loaded.set(file, image);
    loading.delete(file);
    return image;
  });
  loading.set(file, job);
  return job;
};

/** @param {string} file @returns {Promise<CleanImage>} */
const readImage = async (file) => {
  if (checking()) return { status: "gone", file };
  sweepOnce();
  const path = `${IMAGE_DIR}/${getCopyName(file)}`;
  const r = await exec("sh", ["-c", LOAD_IMAGE, "sh", file, `${appHome()}/${path}`], { timeout: LOAD_MS }).catch(() => /** @type {null} */ (null));
  const [width = 0, height = 0, dpi = POINT_DPI] = String(r?.stdout ?? "").trim().split(/\s+/).map(Number);
  if (r?.code !== 0 || !(width > 0 && height > 0)) return { status: "gone", file };
  const scale = dpi > POINT_DPI ? dpi / POINT_DPI : 1;
  return { status: "ready", file, path, width, height, points: { width: Math.round(width / scale), height: Math.round(height / scale) } };
};

const sweepOnce = () => {
  if (isSwept) return;
  isSwept = true;
  void exec("sh", ["-c", SWEEP, "sh", `${appHome()}/${IMAGE_DIR}`]).catch(() => /** @type {null} */ (null));
};

// The file to act on: the pasted one while it is there, else Desk's copy.
/** @param {CleanImage & { status: "ready" }} image */
const getActFile = async (image) => {
  const r = await exec("test", ["-s", image.file]).catch(() => /** @type {null} */ (null));
  return r?.code === 0 ? image.file : `${appHome()}/${image.path}`;
};

/** @typedef {{ status: "done" } | { status: "failed", reason: string }} ImageActOutcome */

/** @param {{ command: string, args: string[] }} params @returns {Promise<ImageActOutcome>} */
const run = async ({ command, args }) => {
  const r = await exec(command, args, { timeout: ACT_MS }).catch((error) => ({ code: 1, stderr: String(error) }));
  if (r.code === 0) return { status: "done" };
  return { status: "failed", reason: String(r.stderr ?? "").trim() || `${command} exited ${r.code}` };
};

// The picture on the clipboard, as a screenshot's copy would put it.
/** @param {CleanImage & { status: "ready" }} image @returns {Promise<ImageActOutcome>} */
export const copyImage = async (image) => {
  const kind = CLIP_CLASS[/** @type {keyof typeof CLIP_CLASS} */ (getExtension(image.file))];
  if (!kind) return { status: "failed", reason: "unknownKind" };
  return run({ command: "sh", args: ["-c", getCopyScript(kind), "sh", await getActFile(image)] });
};

/** @param {CleanImage & { status: "ready" }} image @returns {Promise<ImageActOutcome>} */
export const revealImage = async (image) => run({ command: "open", args: ["-R", await getActFile(image)] });

/** @param {CleanImage & { status: "ready" }} image @returns {Promise<ImageActOutcome>} */
export const openImageInPreview = async (image) => run({ command: "open", args: ["-a", "Preview", await getActFile(image)] });

// The viewer over the whole window: the prompt's images (files), the one to show first (at) and
// what they belong to (from, its top bar's words). One viewer at a time.
/** @param {{ files: string[], at: number, from: string }} params */
export const openImageViewer = ({ files, at, from }) => {
  if (checking() || files.length === 0) return;
  closeImageViewer();
  const id = openOverlay({ mod: "gh44-desk", kind: "dialog", modal: true, frame: "none", ...VIEWER_BOX, props: { part: "imageView", files, at, from } });
  writeStore({ name: "imageViewOverlay", value: id });
};

export const closeImageViewer = () => {
  const open = readStore("imageViewOverlay");
  if (open) closeOverlay(String(open));
  writeStore({ name: "imageViewOverlay", value: null });
};

// The viewer went (esc, ×): forget its overlay id if it is still this one.
/** @param {string | null} id */
export const forgetImageViewer = (id) => {
  if (readStore("imageViewOverlay") === id) writeStore({ name: "imageViewOverlay", value: null });
};
