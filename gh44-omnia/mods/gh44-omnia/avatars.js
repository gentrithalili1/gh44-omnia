// People's avatars for the Omnia panel: downloaded a few at a time, drawn as a round chip or as a
// GitHub-style pill with the login.
import { div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme } from "herdr";
import { loadAvatar } from "./github.js";
import { stop } from "./ui.js";

export const GITHUB_URL = "https://github.com";
// login -> its avatar's image() path; null while loading or when it failed.
/** @type {Map<string, string | null>} */
const avatars = new Map();
export const AVATAR_SIZE = 16;
// Avatar downloads at a time: a repo's people can be hundreds on the first load.
const AVATAR_CONCURRENCY = 4;
/** @type {{ login: string, url: string }[]} */
const avatarQueue = [];
let avatarsLoading = 0;

// Queues each person's avatar once; downloads a few at a time and redraws as each lands.
/** @param {{ people: { login: string, avatarUrl: string | null | undefined }[], cx: import("gpui-kit").Context }} params */
export function requestAvatars({ people, cx }) {
  for (const { login, avatarUrl } of people) {
    if (!login || !avatarUrl || avatars.has(login)) continue;
    avatars.set(login, null);
    avatarQueue.push({ login, url: avatarUrl });
  }
  while (avatarsLoading < AVATAR_CONCURRENCY && avatarQueue.length > 0) {
    const next = avatarQueue.shift();
    if (!next) break;
    avatarsLoading += 1;
    cx.spawn(async (/** @type {import("gpui-kit").Context} */ cx) => {
      avatars.set(next.login, await loadAvatar(next));
      avatarsLoading -= 1;
      requestAvatars({ people: [], cx });
      cx.notify();
    });
  }
}

// A person's round avatar, their name on hover; their initial until the picture lands.
/** @param {{ id: string, login: string, tip: string }} params */
export function avatarChip({ id, login, tip }) {
  const t = theme();
  const path = avatars.get(login) ?? null;
  return div().id(id).flex_none().size(AVATAR_SIZE).rounded_full().border_1().border_color(t.border).bg(t.hover).tooltip(tip)
    .flex().items_center().justify_center().text_size(9).font_bold().text_color(t.muted)
    .when(path !== null, (el) => el.child(image(path ?? "").size_full().rounded_full()))
    .when(path === null, (el) => el.child(login.slice(0, 1).toUpperCase()));
}

// A person as a pill, the way GitHub shows an author: avatar and login, their full name on hover.
// A click opens their GitHub profile; hover fills it like a ref chip.
/** @param {{ id: string, login: string, tip: string }} params */
export function personChip({ id, login, tip }) {
  const t = theme();
  return h_flex().id(id).flex_none().h(AVATAR_SIZE + 4).pl(2).pr(7).gap(5).items_center().rounded_full()
    .border_1().border_color(t.border).bg(t.raised).text_size(11.5).text_color(t.muted).tooltip(`${tip} · Open profile on GitHub`)
    .cursor_pointer().hover((s) => s.bg(t.border).text_color(t.foreground))
    .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); cx.open_url(`${GITHUB_URL}/${login}`); })
    .child(avatarChip({ id: `${id}-avatar`, login, tip }))
    // The login takes the pill's color, so hover lights it like a ref chip's text.
    .child(div().child(login));
}
