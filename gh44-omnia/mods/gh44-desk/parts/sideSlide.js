// Round 5: the side no longer slides (io/side.js collapses and expands at once), so this wraps
// nothing. Kept as a pass-through only while parts/sidebar.js, rail.js and sidehead.js still call
// it; delete it with those calls.
/** @template T @param {T} el @param {{ id: string, isRail: boolean }} _params @returns {T} */
export const sideSlide = (el, _params) => el;
