// Pure value guards and text helpers the panel and its node services share. No herdr import, so the
// .mjs services and tests/ can load it.

// The value when it is a plain object (not an array), else {}. The same object, not a copy.
/** @param {unknown} value @returns {Record<string, any>} */
export const toRecord = (value) => (value && typeof value === "object" && !Array.isArray(value) ? /** @type {Record<string, any>} */ (value) : {});

/** @param {unknown} value */
export const toText = (value) => (typeof value === "string" ? value : "");

// A count from a number field: a finite number of 0 or more, else 0.
/** @param {unknown} value */
export const toCount = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);

// A number from a field that may hold a numeric string ("42"); not finite reads as 0.
/** @param {unknown} value */
export const toNumber = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** @param {unknown} error */
export const toMessage = (error) => (error instanceof Error ? error.message : String(error));

// "1 run", "3 runs".
/** @param {{ count: number, word: string }} params */
export const plural = ({ count, word }) => `${count} ${word}${count === 1 ? "" : "s"}`;
