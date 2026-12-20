// What a prompt field with chips shares (New work's field, the Clean view's input): the token chip
// it draws in its text, and how the field takes a chip (a pick, a pasted image, a dropped or picked
// file, a pasted PR or issue link) and opens one on a click. One module, so a skill, PR or image
// reads and behaves the same in both.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { exec, pickFiles } from "herdr";
import { getTokenKind, toToken, findPastedGithubLink, getNextImageNumber } from "../lib/agents/triggers.js";
import { isWebUrl } from "../lib/agents/newAgent.js";
import { getTokenIcon } from "../model/newWork.js";
import { makeImageFolder, writeClipboardImage, readPathKinds } from "../io/newWork.js";
import { showToast } from "../io/toasts.js";
import { icon } from "../ui/icons.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("../lib/agents/triggers.js").LinkState} LinkState */
/** @typedef {import("gpui-base").InlineToken} InlineToken */
/** @typedef {import("gpui-base").InputRange} InputRange */
/**
 * A field that takes chips: its input; its pasted images' folder (made at the first paste) and the
 * last image number taken; its text before the last change (to find a pasted link).
 * @typedef {{ input: any, imageDir: Promise<string | null> | null, lastImageNumber: number, lastValue: string }} PromptField
 */

// Kinds whose label is a path or a #number: drawn in mono.
const MONO_TOKENS = ["file", "folder", "pr", "issue", "number"];
// A PR's or issue's state dot.
const TOKEN_DOT = 5;
const PROMPT_COPY = { imageFailed: "Could not read the pasted image" };

// ── The chip ──

// A PR's or issue's state dot color: open, merged, closed; null when its state is unknown.
/** @param {{ ui: Ui, state: LinkState | null | undefined }} params */
export const getLinkDotColor = ({ ui, state }) => {
  switch (state) {
    case "open": return ui.c.done;
    case "merged": return ui.c.action;
    case "closed": return ui.c.textSubtle;
    case null:
    case undefined:
      return null;
    default: {
      /** @type {never} */
      const unknown = state;
      throw new Error(`unknown link state: ${unknown}`);
    }
  }
};

// A PR's or issue's state from the # lists read so far: open, merged or closed; null unknown.
/** @param {{ lists: ({ status: string, value?: any })[], url: string }} params @returns {LinkState | null} */
export const readLinkState = ({ lists, url }) => {
  for (const list of lists) {
    if (list.status !== "success" || !Array.isArray(list.value)) continue;
    const item = list.value.find((/** @type {any} */ i) => i.value === url);
    if (item) return item.state ?? null;
  }
  return null;
};

// A token in the field: its kind's icon and its label on a quiet chip (a path or #number in mono), a
// PR's or issue's state dot once a # list knows it; a ring while it is selected.
/** @param {{ ui: Ui, ctx: import("gpui-base").InlineTokenContext, state: LinkState | null }} params */
export const tokenChip = ({ ui, ctx, state }) => {
  const { tokens, c } = ui;
  const kind = getTokenKind(ctx.token);
  const dot = getLinkDotColor({ ui, state });
  return h_flex().h(Math.min(tokens.size.chipH, ctx.line_height)).px(tokens.space.s2).gap(tokens.space.s2).items_center().rounded(tokens.radius.sm).bg(c.selected)
    .border(1).border_color(ctx.selected ? c.focus : c.selected)
    .when(Boolean(kind), (/** @type {any} */ el) => el.child(icon({ name: getTokenIcon(ctx.token), size: tokens.size.iconSm, color: c.textMuted })))
    .child(div().when(MONO_TOKENS.includes(kind ?? ""), (/** @type {any} */ el) => el.font_family(ui.mono)).text_size(tokens.type.sm).text_color(c.text)
      .child(ctx.token.label ?? ctx.token.text))
    .when(dot !== null, (/** @type {any} */ el) => el.child(div().flex_none().size(TOKEN_DOT).rounded(TOKEN_DOT).bg(dot ?? c.textSubtle)));
};

// ── Taking chips ──

// Where the field's chips sit in its text.
/** @param {any} input @returns {InputRange[]} */
export const readTokenRanges = (input) => /** @type {import("gpui-base").InlineTokenSpan[]} */ (input.tokens()).map((x) => x.range);

// Puts a chip in the field: over range (a trigger word, a pasted link), else at the cursor; with a
// space around it where text touches it. The field gets the keyboard back.
/** @param {{ field: PromptField, token: InlineToken, range?: InputRange | null }} params */
export const insertToken = ({ field, token, range = null }) => {
  const { input } = field;
  if (range) input.replace_range_with_token(range, token);
  else {
    const before = input.value().slice(0, input.selected_range().start);
    if (before && !/\s$/.test(before)) input.replace(" ");
    input.replace_with_token(token);
  }
  if (!/^\s/.test(input.value().slice(input.selected_range().end))) input.replace(" ");
  field.lastValue = input.value();
  input.focus();
};

// A pick from a / or # list: the chip over the typed word and the word characters right after the
// cursor (start: where the trigger is).
/** @param {{ field: PromptField, start: number, token: InlineToken }} params */
export const insertPickedToken = ({ field, start, token }) => {
  const { input } = field;
  const cursor = input.selected_range().end;
  const rest = /^\S*/.exec(input.value().slice(cursor))?.[0].length ?? 0;
  insertToken({ field, token, range: { start, end: cursor + rest } });
};

// A pick that stays text (a path, a bare #12): over the typed word and the word characters right
// after the cursor, with a space after it. Chips in the field stay chips.
/** @param {{ field: PromptField, start: number, text: string }} params */
export const insertPickedText = ({ field, start, text }) => {
  const { input } = field;
  const cursor = input.selected_range().end;
  const rest = /^\S*/.exec(input.value().slice(cursor))?.[0].length ?? 0;
  input.set_selected_range({ start, end: cursor + rest });
  input.replace(text);
  if (!/^\s/.test(input.value().slice(input.selected_range().end))) input.replace(" ");
  else input.set_selected_range({ start: input.selected_range().end + 1, end: input.selected_range().end + 1 });
  field.lastValue = input.value();
  input.focus();
};

// The field's image folder, made once at its first paste; null (and a toast) when it can't be.
/** @param {PromptField} field @returns {Promise<string | null>} */
const ensureImageFolder = (field) => {
  field.imageDir ??= makeImageFolder().then((made) => {
    if (made.status === "success") return made.dir;
    field.imageDir = null;
    showToast({ text: `${PROMPT_COPY.imageFailed}: ${made.reason}` });
    return null;
  });
  return field.imageDir;
};

// A paste with no text: the clipboard's image written to the field's image folder at once, and an
// [Image #n] chip naming the file at the cursor. No image pastes nothing; a failure says why.
/** @param {{ field: PromptField, cx: any }} params */
export const attachPastedImage = ({ field, cx }) => {
  // Taken before the wait, past the last one taken: two quick pastes get a number each.
  const number = Math.max(getNextImageNumber(field.input.value()), field.lastImageNumber + 1);
  field.lastImageNumber = number;
  cx.spawn(async (/** @type {any} */ acx) => {
    const dir = await ensureImageFolder(field);
    if (!dir) return;
    const file = `${dir}/image-${number}.png`;
    const written = await writeClipboardImage(file);
    if (written.status === "none") return;
    if (written.status === "error") {
      // The folder may be gone (a day-old sweep): the next paste makes a new one.
      field.imageDir = null;
      showToast({ text: `${PROMPT_COPY.imageFailed}: ${written.reason}` });
      return;
    }
    insertToken({ field, token: toToken({ kind: "image", value: file, number }) });
    acx.notify();
  });
};

// Files and folders dropped on the field: each a chip (a folder's from a look at the disk). root:
// the repo's folder, so its files read as repo paths.
/** @param {{ field: PromptField, paths: string[], root: string | null, cx: any }} params */
export const attachPaths = ({ field, paths, root, cx }) => {
  if (paths.length === 0) return;
  cx.spawn(async (/** @type {any} */ acx) => {
    const kinds = await readPathKinds(paths);
    paths.forEach((path, i) => insertToken({ field, token: toToken({ kind: kinds[i], value: path, root }) }));
    acx.notify();
  });
};

// ⌘O: the system's file picker; each file a chip.
/** @param {{ field: PromptField, root: string | null, cx: any }} params */
export const attachPickedFiles = ({ field, root, cx }) => {
  cx.spawn(async (/** @type {any} */ acx) => {
    const paths = await pickFiles({ multiple: true }).catch(() => null);
    for (const path of paths ?? []) insertToken({ field, token: toToken({ kind: "file", value: path, root }) });
    acx.notify();
  });
};

// A GitHub PR or issue link just pasted becomes a chip (#171 shown, its link sent). repo: the
// field's repo, so its own links read as #171.
/** @param {{ field: PromptField, repo: string | null }} params */
export const attachPastedLink = ({ field, repo }) => {
  const before = field.lastValue;
  const after = field.input.value();
  field.lastValue = after;
  const link = findPastedGithubLink({ before, after, cursor: field.input.selected_range().end, taken: readTokenRanges(field.input) });
  if (!link) return;
  insertToken({ field, token: toToken({ kind: link.kind, value: link.url, repo }), range: link.range });
};

// ── A click on a chip ──

// A file or folder chip's path on this computer: a repo path under root.
/** @param {{ token: InlineToken, root: string | null }} params */
const readTokenPath = ({ token, root }) => {
  const path = token.text.replace(/^@/, "");
  if (path.startsWith("/") || !root) return path;
  return `${root.replace(/\/+$/, "")}/${path}`;
};

// A PR, issue or docs link opens in the browser (http(s) only: a Recent chip comes from a file
// anyone could edit); a file, folder or pasted image shows in Finder.
/** @param {{ token: InlineToken, root: string | null, cx: any }} params */
export const openToken = ({ token, root, cx }) => {
  const kind = getTokenKind(token);
  switch (kind) {
    case "pr":
    case "issue":
    case "docs":
      if (isWebUrl(token.text)) cx.open_url(token.text);
      return;
    case "file":
    case "folder":
      void exec("open", ["-R", readTokenPath({ token, root })]).catch(() => null);
      return;
    case "image": {
      const file = /: ([^\]]+)\]$/.exec(token.text)?.[1];
      if (file) void exec("open", ["-R", file]).catch(() => null);
      return;
    }
    case "skill":
    case "number":
    case "note":
    case null:
      return;
    default: {
      /** @type {never} */
      const unknownKind = kind;
      throw new Error(`unknown token kind: ${unknownKind}`);
    }
  }
};
