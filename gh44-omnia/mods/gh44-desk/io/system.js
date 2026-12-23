// The machine's own settings Desk follows. Thin: no logic worth testing.
import { exec, checking } from "herdr";
import { isReducedMotionOutput } from "../model/motion.js";

// macOS Reduce motion (spike 0.3, change 18). About 15 ms; read once per part init.
// Off when the read fails: motion is decoration, never a reason to stop.
export const readReducedMotion = async () => {
  if (checking()) return false;
  try {
    return isReducedMotionOutput(await exec("defaults", ["read", "com.apple.universalaccess", "reduceMotion"]));
  } catch (error) {
    console.log(`gh44-desk: reduce motion unread, motion stays on: ${error}`);
    return false;
  }
};
