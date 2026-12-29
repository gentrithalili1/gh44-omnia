// People's pictures in the GitHub panel tab, in gh44-omnia's own folder under its own names, one download
// each. The tab row's copy (io/githubLoad.js) loads them a few at a time. gh44-omnia's loader runs about
// seven programs per picture; here one curl fetches a batch and each picture is one move. Thin.
import { appHome, exec } from "herdr";
import { keepShared } from "./buildShared.js";
import { GITHUB_URL } from "../lib/omnia/github.js";

/** @typedef {{ login: string, url: string | null }} Person */

// Where gh44-omnia's loadAvatar keeps them, relative to the app's home as image() reads it.
const AVATAR_DIR = "data/hub/avatars";
const CONCURRENCY = 4;
// People per run: whoever is on screen by the next one goes first.
const BATCH = 12;
const DOWNLOAD_S = 10;
const TIMEOUT_MS = 60_000;
/** @type {Record<string, string>} */
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp" };
const PICTURE_FILE = new RegExp(`\\.(${Object.values(EXTENSIONS).join("|")})$`);
// A half-loaded picture; gh44-omnia's own has another ending.
const PART = ".desk.part";
// A picture that did not come may be a network that was away: again soon, later after each try.
const RETRY_FIRST_MS = 60_000;
const RETRY_MAX_MS = 6 * 3_600_000;
const PIXELS = 40;

// For every build of Desk (io/buildShared.js). avatars: by login in lower case; path null: tried at `at`, and it did not
// come `failures` times. files: the ones there before, by their name without the ending; null: not listed yet.
const mem = keepShared("githubAvatars1", () => /** @type {{ avatars: Map<string, { path: string | null, at: number, failures: number }>, files: Map<string, string> | null, shownPeople: string[] }} */ ({
  avatars: new Map(), files: null, shownPeople: [],
}));
const { avatars } = mem;

// The picture's image() path; null while it loads or when there is none.
/** @param {string} login */
export const getAvatar = (login) => avatars.get(login.toLowerCase())?.path ?? null;

/** @param {Person[]} people @returns {Person[]} */
export const getMissingPeople = (people) => {
  const missing = new Map();
  for (const person of people) {
    const key = person.login.toLowerCase();
    const known = avatars.get(key);
    if (person.login && !missing.has(key) && !(known && (known.path || Date.now() - known.at < Math.min(RETRY_MAX_MS, RETRY_FIRST_MS * 2 ** (known.failures - 1))))) missing.set(key, person);
  }
  return [...missing.values()];
};

const listFiles = async () => {
  const r = await exec("ls", [`${appHome()}/${AVATAR_DIR}`]);
  const names = r.code === 0 ? r.stdout.split("\n").filter((/** @type {string} */ n) => PICTURE_FILE.test(n)) : [];
  return new Map(names.map((/** @type {string} */ n) => [n.replace(/\.\w+$/, ""), `${AVATAR_DIR}/${n}`]));
};

/** @param {string} login */
const getFileName = (login) => login.replace(/[^\w.-]/g, "_");

/** @param {Person[]} people @returns {Promise<Map<string, string>>} each one's path, by login; those without a picture left out. */
const download = async (people) => {
  const folder = `${appHome()}/${AVATAR_DIR}`;
  await exec("mkdir", ["-p", folder]);
  /** @param {Person} person */
  const getPart = ({ login }) => `${folder}/${getFileName(login)}${PART}`;
  const r = await exec("curl", [
    "-sfLg", "--proto", "=https", "--parallel", "--parallel-max", String(CONCURRENCY), "--max-time", String(DOWNLOAD_S), "-w", "%{filename_effective}\\t%{http_code}\\t%{content_type}\\n",
    ...people.flatMap((person) => ["-o", getPart(person), "--url", person.url ?? `${GITHUB_URL}/${encodeURIComponent(person.login)}.png?size=${PIXELS}`]),
  ], { timeout: TIMEOUT_MS });
  // curl fails when any of them does; each one's line says how it went.
  const lines = new Map(r.stdout.split("\n").map((/** @type {string} */ line) => line.split("\t")).map(([part, code, type = ""]) => [part, code === "200" ? EXTENSIONS[type.split(";")[0]] : undefined]));
  /** @type {Map<string, string>} */
  const paths = new Map();
  for (const person of people) {
    const extension = lines.get(getPart(person));
    if (!extension) continue;
    const path = `${AVATAR_DIR}/${getFileName(person.login)}.${extension}`;
    if ((await exec("mv", ["-f", getPart(person), `${appHome()}/${path}`])).code === 0) paths.set(person.login, path);
  }
  if (paths.size < people.length) await exec("rm", ["-f", ...people.filter((p) => !paths.has(p.login)).map(getPart)]);
  return paths;
};

// The first of them: those on disk, and a batch of the others.
/** @param {Person[]} people getMissingPeople's. */
export const loadAvatars = async (people) => {
  mem.files ??= await listFiles();
  /** @param {{ login: string, path: string | null }} params */
  const note = ({ login, path }) => {
    const key = login.toLowerCase();
    avatars.set(key, { path, at: Date.now(), failures: path ? 0 : (avatars.get(key)?.failures ?? 0) + 1 });
  };
  const missing = people.filter(({ login }) => {
    const path = mem.files?.get(getFileName(login));
    if (path) note({ login, path });
    return !path;
  }).slice(0, BATCH);
  if (missing.length === 0) return;
  /** @type {Map<string, string>} */
  let paths = new Map();
  try {
    paths = await download(missing);
  } finally {
    for (const { login } of missing) note({ login, path: paths.get(login) ?? null });
  }
};

// ── The people of an open list ──

// More are never on screen at once: a search brings the others up.
const SHOWN_MAX = 40;
/** @param {string[]} logins */
export const setShownPeople = (logins) => { mem.shownPeople = logins.slice(0, SHOWN_MAX); };
export const getShownPeople = () => mem.shownPeople;
