// The Agent icons setting (model/settings.js) as the drawing asks for it: several times a row, so it is
// read once per run (io/runCache.js; a store write forgets it). Thin.
import { isAstronauts, isLogos } from "../model/settings.js";
import { readStore } from "./shared.js";
import { keepForRun } from "./runCache.js";

export const isLogosOn = () => keepForRun("isLogos", () => isLogos(readStore("settings")));

export const isAstronautsOn = () => keepForRun("isAstronauts", () => isAstronauts(readStore("settings")));
