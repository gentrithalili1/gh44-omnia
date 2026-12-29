// Memory every build of Desk shares. Herdr loads a module once per build, and a save in a linked mod
// starts a new build without reloading the copies on screen: a dialog opened after it runs the new one
// beside the tab row's old one. What one copy loads and another reads lives here, on globalThis, not in
// module scope. A value may come from older code: a new field is filled in, and one whose shape changes
// needs a new name. Thin.
const KEY = "gh44DeskShared";

/** @template {Record<string, any>} T @param {string} name @param {() => T} make @returns {T} */
export const keepShared = (name, make) => {
  const scope = /** @type {any} */ (globalThis);
  const all = (scope[KEY] ??= {});
  const fresh = make();
  all[name] ??= fresh;
  for (const key of Object.keys(fresh)) if (!(key in all[name])) all[name][key] = fresh[key];
  return all[name];
};
