// The Agents section's lens (omnia.desk.lens): ⌥1 By space, ⌥2 By status (slice 2.2); the lens menu
// and custom views at ⌥3… arrive in 2.8. Thin.
import { getLensAt } from "../model/sidebar.js";
import { readStore, writeStore } from "./shared.js";

// ⌥n, from the tab row's `view` command. Merged has no lens: nothing happens there.
/** @param {{ n: number }} params */
export const setLensAt = ({ n }) => {
  const lens = getLensAt({ n, side: String(readStore("side")) });
  if (lens) writeStore({ name: "lens", value: lens });
};
