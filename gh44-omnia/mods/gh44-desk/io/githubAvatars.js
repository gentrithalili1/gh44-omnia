// People's pictures in the GitHub panel tab: gh44-omnia's own folder and loader, one download each, a
// few at a time, run by the tab row's copy (io/githubLoad.js). Thin.
import { appHome, exec } from "herdr";
import { GITHUB_URL, loadAvatar } from "../lib/omnia/github.js";

/** @typedef {{ login: string, url: string | null }} Person */

// Where loadAvatar keeps them, relative to the app's home as image() reads it.
const AVATAR_DIR = "data/hub/avatars";
const CONCURRENCY = 4;
// A picture that did not come may be a network that was away: again soon, later after each try.
const RETRY_FIRST_MS = 60_000;
const RETRY_MAX_MS = 6 * 3_600_000;
// Pictures that land one after another draw together.
const DRAW_MS = 1_000;
const PIXELS = 40;

// By login in lower case. path null: tried at `at`, and it did not come `failures` times.
/** @type {Map<string, { path: string | null, at: number, failures: number }>} */
const avatars = new Map();
// The files there before, by their name without the ending; null: not listed yet.
/** @type {Map<string, string> | null} */
let files = null;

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
  const names = r.code === 0 ? r.stdout.split("\n").filter((/** @type {string} */ n) => /\.(jpg|png|gif|webp)$/.test(n)) : [];
  return new Map(names.map((/** @type {string} */ n) => [n.replace(/\.\w+$/, ""), `${AVATAR_DIR}/${n}`]));
};

/** @param {{ people: Person[], onDraw: () => void }} params people: getMissingPeople's. */
export const loadAvatars = async ({ people, onDraw }) => {
  files ??= await listFiles();
  const queue = people.filter(({ login }) => {
    const path = files?.get(login.replace(/[^\w.-]/g, "_"));
    if (path) avatars.set(login.toLowerCase(), { path, at: Date.now(), failures: 0 });
    return !path;
  });
  if (queue.length < people.length) onDraw();
  let drawnAt = Date.now();
  const work = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const { login, url } = next;
      const path = await loadAvatar({ login, url: url ?? `${GITHUB_URL}/${encodeURIComponent(login)}.png?size=${PIXELS}` });
      avatars.set(login.toLowerCase(), { path, at: Date.now(), failures: path ? 0 : (avatars.get(login.toLowerCase())?.failures ?? 0) + 1 });
      if (Date.now() - drawnAt < DRAW_MS) continue;
      drawnAt = Date.now();
      onDraw();
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, work));
};
