// The GitHub panel tab's Tab stops (model/githubFocus.js): a focus handle per control, the ring, and
// ↵ or space to press. Each is a stop of the window too, so Tab goes on past the panel's ends.
import { HANDLE_STOPS, SEARCH_STOP } from "../model/githubFocus.js";

/** @typedef {import("./github.js").GithubState} GithubState */

/** @param {any} cx @returns {Record<string, any>} */
export const makeFocusHandles = (cx) => Object.fromEntries(HANDLE_STOPS.map((name) => [name, cx.focus_handle()]));

// The stop with the keyboard; null in the search field and the menus, whose keys are their own.
/** @param {GithubState} gh @returns {string | null} */
export const getFocusedStop = (gh) => HANDLE_STOPS.find((name) => gh.handles[name].is_focused()) ?? null;

/** @param {{ gh: GithubState, name: string }} params */
export const focusStop = ({ gh, name }) => (name === SEARCH_STOP ? gh.search : gh.handles[name]).focus();

// The ring shows for the keyboard only, not after a click.
/** @param {{ gh: GithubState | null, name: string }} params */
export const hasRing = ({ gh, name }) => Boolean(gh?.isKeyboard && gh.handles[name].is_focused());

// A row of the list: its keys are the panel's.
/** @param {any} el @param {{ gh: GithubState | null, name: string }} params */
export const trackStop = (el, { gh, name }) => (gh ? el.track_focus(gh.handles[name]).tab_index(0) : el);

/** @param {any} el @param {{ gh: GithubState | null, name: string, onPress: (cx: any) => void }} params */
export const asStop = (el, { gh, name, onPress }) => (gh
  ? trackStop(el, { gh, name }).on_key_down((/** @type {any} */ e, /** @type {any} */ cx) => {
    if (!gh.handles[name].is_focused() || (e.key !== "enter" && e.key !== "space")) return;
    cx.stop_propagation();
    gh.isKeyboard = true;
    onPress(cx);
    cx.notify();
  })
  : el);
