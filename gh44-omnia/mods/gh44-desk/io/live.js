// The world Desk shows (05 §3.3): Herdr's live lists, or the prototype's world in demo mode
// (omnia.desk.demo). Every part reads it here; mods re-render when terminals, agents, spaces or
// shared() change, so nothing polls. Thin: the model is in model/world.js.
import { terminals, agents, spaces, panes, shared, checking } from "herdr";
import { getDeskWorld, isProbeTerminal, isProbeSpace } from "../model/world.js";
import { getDemoInput } from "../model/demo.js";
import { withSlotAgents } from "../model/cleanPane.js";
import { withDemoStarts } from "../model/newWork.js";
import { withDemoAnswers, withDemoAsks } from "../model/permission.js";
import { withDemoMenu } from "../model/menus.js";
import { withDemoViews } from "../model/views.js";
import { withDemoDrop } from "../model/drop.js";
import { DEMO_B } from "../model/demo.js";
import { readStore } from "./shared.js";
import { readUnseen } from "./seen.js";
import { withSeenDone } from "../model/unseen.js";
import { timeCall } from "./perf.js";
import { keepForRun } from "./runCache.js";

// gh44-spaces keeps each space's color here (lib/spaces/spaceColors.js).
const SPACE_COLORS_KEY = "space.colors";

// `herdr-app check` renders every part with the demo world, so check runs every builder (05 §4).
export const isDemo = () => checking() || readStore("demo") === true;

// The last agents() entry of each agent, kept while Herdr runs (module scope is the mod's, shared by
// every copy): model/cleanPane.js withSlotAgents lists a member in Clean from it.
/** @type {Record<string, any>} */
const lastAgents = {};

// The model input: the demo world, or Herdr's lists plus the quiet tracker's result. Kept for the
// run (io/runCache.js): every part reads it, often more than once a render. Read-only.
/** @returns {import("../model/world.js").LiveInput} */
export const readInput = () => keepForRun("input", buildInput);

/** @returns {import("../model/world.js").LiveInput} */
const buildInput = () => {
  const now = Date.now();
  // Agents started with New work in demo mode join the demo world (slice 6.1).
  // Permissions answered in demo mode play out there (slice 3.5).
  // Renames, pins, stops and closes from the menus show there too (slice 2.5).
  if (isDemo()) {
    const input = withDemoAnswers({ input: withDemoStarts({ input: getDemoInput({ now }), started: readStore("nwDemo") }), answers: /** @type {any} */ (readStore("answerDemo")) });
    // Questions and messages from clean mode play out there too (slice 4.2).
    const asked = withDemoAsks({ input, questions: /** @type {any} */ (readStore("questionDemo")), sends: /** @type {any} */ (readStore("sendDemo")), now });
    // Slice 2.8: teams carry their sections as omnia.section.<view> labels, as live.
    const viewed = withDemoViews({ input: withDemoMenu({ input: asked, menu: readStore("menuDemo") }), base: DEMO_B.membership, demo: readStore("viewsDemo") });
    // Slice 2.9: drags move demo agents through labels, as live.
    return withDemoDrop({ input: viewed, demo: readStore("dropDemo") });
  }
  const livePanes = /** @type {any[]} */ (panes() ?? []);
  const listed = /** @type {any[]} */ (agents() ?? []);
  for (const a of listed) lastAgents[a.address] = a;
  return {
    // Probe agents of the render checks stay out of the live sidebar (round 6), and so do their
    // scratch spaces (round 8).
    terminals: /** @type {any} */ ((terminals() ?? []).filter((t) => !isProbeTerminal(t))),
    // A member in Clean shows through its slot and has no pane: listed as Herdr last showed it.
    agents: /** @type {any} */ (withSlotAgents({ agents: listed, panes: livePanes, last: lastAgents }).filter((a) => !isProbeTerminal(a))),
    spaces: /** @type {any} */ ((spaces() ?? []).filter((s) => !isProbeSpace({ space: s, panes: livePanes }))),
    panes: /** @type {any} */ (livePanes),
    spaceColors: /** @type {Record<string, string> | null} */ (shared(SPACE_COLORS_KEY) ?? null),
    quiet: /** @type {string[]} */ (readStore("quiet")),
    now,
  };
};

// Built once per run (io/runCache.js, round 5): one change re-renders every copy, and building it
// in each read cost 13 builds an event. Read-only: callers never change it.
// Under `herdr-app check` the store never changes, so the demo world is built once: every part
// reads it many times, and rebuilding it each time ran past check's time budget (slice 2.8).
/** @type {import("../model/world.js").DeskWorld | null} */
let checkWorld = null;
// The world as hc reports it, done for good: io/seen.js reads its agents' turns from it.
export const readRawWorld = () => {
  if (!checking()) return keepForRun("rawWorld", () => timeCall("world.build", () => getDeskWorld(readInput())));
  checkWorld ??= getDeskWorld(readInput());
  return checkWorld;
};

// The world Desk draws: a done agent stays done only until it is seen (model/unseen.js withSeenDone).
export const readWorld = () => (checking() ? readRawWorld() : keepForRun("world", () => withSeenDone({ world: readRawWorld(), unseen: readUnseen() })));
