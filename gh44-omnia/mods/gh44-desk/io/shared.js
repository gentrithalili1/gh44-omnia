// Desk's shared() state with its defaults (store.js). Thin: no logic worth testing.
import { shared, setShared } from "herdr";
import { getStoreKey, withStoreDefault } from "../store.js";
import { forgetRun } from "./runCache.js";

/** @param {string} name */
export const readStore = (name) => withStoreDefault({ name, value: shared(getStoreKey(name)) });

// Every mod re-renders after a write: write only on a real change.
/** @param {{ name: string, value: unknown }} params */
export const writeStore = ({ name, value }) => {
  const key = getStoreKey(name);
  if (JSON.stringify(shared(key)) === JSON.stringify(value)) return;
  setShared(key, value);
  // What this run derived from the store (the demo world, the tabs) is out of date now.
  forgetRun();
};
