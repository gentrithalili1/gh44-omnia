// Saved shared() keys renamed to the omnia.* prefix: each new key and the key older versions saved
// it under. Keys a select writes each time it opens are renamed without a move: they hold no state.
/** @type {Record<string, string>} */
export const LEGACY_STORES = {
  "omnia.tab": "hub.tab",
  "omnia.tabOrder": "hub.tabOrder",
  "omnia.github.filters": "hub.github.filters",
  "omnia.linear.filters": "hub.linear.filters",
  "omnia.collapsed": "hub.collapsed",
  "omnia.dismissedMerged": "hub.dismissedMerged",
  "omnia.settings": "hub.settings",
  "omnia.savedFilters": "hub.savedFilters",
  "omnia.demo": "hub.demo",
  "omnia.oncall.filters": "hub.oncall.filters",
  "omnia.oncall.showToday": "hub.oncall.showToday",
  "omnia.oncall.seen": "hub.oncall.seen",
  "omnia.oncall.toastedAt": "hub.oncall.toastedAt",
  "omnia.oncall.rerunning": "hub.oncall.rerunning",
  "omnia.oncall.textSavedAt": "hub.oncall.textSavedAt",
  "omnia.update": "gh44-omnia.update",
};

/** @param {unknown} value */
const isMissing = (value) => value === undefined || value === null;

// The older key of a store, keeping a "|<id>" suffix ("omnia.github.filters|<repo id>"); null: never renamed.
/** @param {string} store @returns {string | null} */
export const getLegacyStore = (store) => {
  const [base, ...suffix] = store.split("|");
  return Object.hasOwn(LEGACY_STORES, base) ? [LEGACY_STORES[base], ...suffix].join("|") : null;
};

// Moves each older key's value to its new key once, then clears the older key, so a later run
// finds nothing to move. A new key that already holds a value keeps it.
/** @param {{ read: (key: string) => unknown, write: (key: string, value: unknown) => unknown }} params */
export const moveLegacyStores = ({ read, write }) => {
  for (const [key, legacyKey] of Object.entries(LEGACY_STORES)) {
    const legacy = read(legacyKey);
    if (isMissing(legacy)) continue;
    if (isMissing(read(key))) write(key, legacy);
    write(legacyKey, null);
  }
};
