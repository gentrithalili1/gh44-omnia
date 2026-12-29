// Pure, so tests/ can load it.
// Where a section of the GitHub tab lands: dragged by its head over the list's stops, or moved one
// place with ⌥↑ ⌥↓. A move says which section on screen it goes beside, so the ones empty now keep their place.

/** @typedef {import("./githubPanel.js").GithubStop} GithubStop */
/** @typedef {import("./githubList.js").GithubGroupId} GithubGroupId */
/** @typedef {{ over: GithubGroupId, edge: "before" | "after" }} SectionMove */
// lineId: the section the drop line is over; null under the last one.
/** @typedef {SectionMove & { lineId: GithubGroupId | null }} SectionDrop */

/** @param {GithubStop} stop @returns {GithubGroupId} */
export const getStopSection = (stop) => (stop.kind === "group" ? stop.group.id : stop.row.group);

/** @param {GithubStop[]} stops */
const getSections = (stops) => stops.flatMap((s) => (s.kind === "group" ? [s.group.id] : []));

// Over a section's upper half it lands before it, over its lower half after it. Null where it is
// already, or once either section left the list. part: how far down the stop the pointer is, 0 to 1.
/** @param {{ stops: GithubStop[], id: GithubGroupId, over: string, part: number }} params over: a stop's key. @returns {SectionDrop | null} */
export const getSectionDrop = ({ stops, id, over, part }) => {
  const stop = stops.find((s) => s.key === over);
  if (!stop) return null;
  const section = getStopSection(stop);
  const own = stops.filter((s) => getStopSection(s) === section);
  const edge = (own.indexOf(stop) + part) / own.length < 0.5 ? "before" : "after";
  const sections = getSections(stops);
  const from = sections.indexOf(id);
  const slot = sections.indexOf(section) + (edge === "after" ? 1 : 0);
  if (from < 0 || slot === from || slot === from + 1) return null;
  return { over: section, edge, lineId: sections[slot] ?? null };
};

// One place up or down; null at the end.
/** @param {{ stops: GithubStop[], id: GithubGroupId, step: 1 | -1 }} params @returns {SectionMove | null} */
export const getSectionStep = ({ stops, id, step }) => {
  const sections = getSections(stops);
  const from = sections.indexOf(id);
  const over = from < 0 ? undefined : sections[from + step];
  return over ? { over, edge: step > 0 ? "after" : "before" } : null;
};
