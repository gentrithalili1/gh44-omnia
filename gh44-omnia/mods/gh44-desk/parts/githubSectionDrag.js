// Dragging a section of the GitHub tab by its head, as the sidebar drags its rows (sidebarDrag.js):
// past DRAG_THRESHOLD the press is a drag, the section dims, a line shows where it lands, the list
// scrolls at its edges, and the click that ends it folds nothing. Escape or a release off the list
// leaves the order. The rules are model/githubSectionDrag.js; the keys are github.js's.
import { div } from "gpui-kit";
import { settings } from "herdr";
import { DRAG_DIM, EDGE_STEP_MS, getEdgeDir, isDragStart, isInside } from "../model/drop.js";
import { getSectionDrop, getStopSection } from "../model/githubSectionDrag.js";
import { moveGithubSection } from "../io/github.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../model/githubPanel.js").GithubStop} GithubStop */
/** @typedef {import("../model/githubList.js").GithubGroupId} GithubGroupId */
/** @typedef {import("./github.js").GithubState} GithubState */
// press: the head pressed (window px); id: the section dragged; over, part: the stop under the pointer and how far
// down it (0 to 1); dir: the edge scroll; stops, offset: the list as last drawn, with what it has before its first stop. isScene: held by a render check, whatever the pointer does.
/**
 * @typedef {{ press: { id: GithubGroupId, x: number, y: number } | null, id: GithubGroupId | null, over: string | null, part: number, dir: -1 | 0 | 1,
 *   stops: GithubStop[], offset: number, endedAt: number, isScene: boolean }} SectionDrag
 */

// A click this soon after a drag's end is its release (ms).
const CLICK_AFTER_DRAG_MS = 400;
const LINE_H = 2;

/** @returns {SectionDrag} */
export const emptySectionDrag = () => ({ press: null, id: null, over: null, part: 0, dir: 0, stops: [], offset: 0, endedAt: 0, isScene: false });

const zoomOf = () => Number(settings()?.zoom ?? 1) || 1;

/** @param {SectionDrag} drag */
const readDrop = ({ stops, id, over, part }) => (id !== null && over !== null ? getSectionDrop({ stops, id, over, part }) : null);

/** @param {SectionDrag} drag */
const endDrag = (drag) => {
  drag.press = null;
  drag.id = null;
  drag.over = null;
  drag.dir = 0;
  drag.endedAt = Date.now();
};

// True: a drag was on, and the order stays.
/** @param {GithubState} gh */
export const cancelSectionDrag = (gh) => {
  if (gh.sectionDrag.id === null) return false;
  endDrag(gh.sectionDrag);
  return true;
};

// The head's click that is a drag's release.
/** @param {GithubState | null} gh */
export const isSectionDragClick = (gh) => Boolean(gh && (gh.sectionDrag.id !== null || Date.now() - gh.sectionDrag.endedAt < CLICK_AFTER_DRAG_MS));

// Every EDGE_STEP_MS near the list's top or bottom the next stop comes on screen. It is then what the
// pointer is on: a list that moves under a resting pointer sends no event.
/** @param {{ gh: GithubState, id: GithubGroupId, cx: any }} params */
const scrollAtEdges = async ({ gh, id, cx }) => {
  const drag = gh.sectionDrag;
  while (drag.id === id) {
    const at = drag.stops.findIndex((s) => s.key === drag.over);
    const next = drag.stops[at + drag.dir];
    if (drag.dir !== 0 && at >= 0 && next) {
      drag.over = next.key;
      drag.part = drag.dir > 0 ? 1 : 0;
      gh.scroll.scroll_to_item(drag.offset + at + drag.dir);
      cx.notify();
    }
    await cx.sleep(EDGE_STEP_MS);
  }
};

/** @param {{ gh: GithubState, e: any, cx: any }} params */
const handleMove = ({ gh, e, cx }) => {
  const drag = gh.sectionDrag;
  if ((!drag.press && drag.id === null) || drag.isScene) return;
  // The button came up outside the window.
  if (e.pressed_button !== "left") {
    endDrag(drag);
    cx.notify();
    return;
  }
  const zoom = zoomOf();
  if (drag.id === null && drag.press) {
    if (!isDragStart({ press: drag.press, at: e.position, zoom })) return;
    const { id } = drag.press;
    drag.id = id;
    cx.spawn((/** @type {any} */ cx) => scrollAtEdges({ gh, id, cx }));
    cx.notify();
  }
  if (!e.local_position || !e.bounds) return;
  const at = { x: e.local_position.x / zoom, y: e.local_position.y / zoom, width: e.bounds.width / zoom, height: e.bounds.height / zoom };
  drag.dir = at.x >= 0 && at.x <= at.width ? getEdgeDir({ y: at.y, height: at.height }) : 0;
  // Off the list nothing lands.
  if (!isInside(at) && drag.dir === 0 && drag.over !== null) {
    drag.over = null;
    cx.notify();
  }
};

/** @param {{ gh: GithubState, cx: any }} params */
const handleUp = ({ gh, cx }) => {
  const drag = gh.sectionDrag;
  drag.press = null;
  if (drag.id === null || drag.isScene) return;
  const { id } = drag;
  const drop = readDrop(drag);
  endDrag(drag);
  if (drop) moveGithubSection({ id, over: drop.over, edge: drop.edge });
  cx.notify();
};

// The scroll list: follows the pointer anywhere in the window. offset: its children before the first stop.
/** @param {any} el @param {{ gh: GithubState | null, stops: GithubStop[], offset: number }} params */
export const withListDrag = (el, { gh, stops, offset }) => {
  if (!gh) return el;
  gh.sectionDrag.stops = stops;
  gh.sectionDrag.offset = offset;
  return el.on_window_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => handleMove({ gh, e, cx }))
    .on_window_mouse_up("left", (/** @type {any} */ _e, /** @type {any} */ cx) => handleUp({ gh, cx }));
};

// A section's head: its press may become a drag.
/** @param {any} el @param {{ gh: GithubState | null, id: GithubGroupId }} params */
export const sectionGrip = (el, { gh, id }) => (gh
  ? el.on_mouse_down("left", (/** @type {any} */ e) => {
    gh.sectionDrag.press = { id, x: e.position.x, y: e.position.y };
    gh.sectionDrag.endedAt = 0;
  })
  : el);

// A child of the list: dim in the dragged section, and while a drag is on it says how far down it the pointer is.
/** @param {any} el @param {{ gh: GithubState | null, stop: GithubStop }} params */
export const sectionTarget = (el, { gh, stop }) => {
  const drag = gh?.sectionDrag;
  if (!drag || drag.id === null) return el;
  const target = el.cursor_grabbing().on_mouse_move((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (drag.id === null || !e.local_position || !e.bounds?.height) return;
    const before = readDrop(drag);
    drag.over = stop.key;
    drag.part = e.local_position.y / e.bounds.height;
    const drop = readDrop(drag);
    if (drop?.lineId !== before?.lineId || (drop === null) !== (before === null)) cx.notify();
  });
  return getStopSection(stop) === drag.id ? target.opacity(DRAG_DIM) : target;
};

// The line where the section lands, for .children(): over a head (top: its place in the gap there), or
// with id null under the last section.
/** @param {{ gh: GithubState | null, ui: Ui, id: GithubGroupId | null, top?: number }} params */
export const sectionDropLine = ({ gh, ui, id, top = 0 }) => {
  const drop = gh ? readDrop(gh.sectionDrag) : null;
  if (!drop || drop.lineId !== id) return [];
  const line = div().id(`gh-dropline-${id ?? "end"}`).absolute().left(0).right(0).h(LINE_H).rounded(LINE_H / 2).bg(ui.c.focus).top(top);
  return [id === null ? div().relative().flex_none().w_full().h(0).child(line) : line];
};
