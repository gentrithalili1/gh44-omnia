// Shell tabs (slice 3.6, desk.js shellIsland): a plain terminal alone on the stage.
// - shellHead: the stage head while a shell tab shows: the terminal icon, its name, "terminal in
//   <space> · <command>", then its port as a chip and Open, which opens localhost on that port.
//   No Terminal / Clean switch and no ⤢ (a shell tab has no layouts).
// - render (part shell, props().term): demo mode's stand-in for the terminal, the comp's shell output
//   (desk.css .shell) over the comp's command line ($, "Type a command"; ↵ toasts "Sent to the
//   terminal."). Demo ids can match real terminals, so demo shells are drawn, never shown live (06
//   change 30); live shell tabs show the real terminal and never draw this part.
import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, checking } from "herdr";
import { islandHead, chip, hoverLayer, trackHover, isHovered } from "../ui/kit.js";
import { icon } from "../ui/icons.js";
import { getShellHead, getShellLines } from "../model/shell.js";
import { getShellTerm } from "../model/tabs.js";
import { getDeskTerminals } from "../model/sidebar.js";
import { DEMO_B, DEMO_SHARED } from "../model/demoData.js";
import { getDemoSidebar } from "../model/demo.js";
import { readTabs } from "../io/tabs.js";
import { readInput, readWorld, isDemo } from "../io/live.js";
import { readShellPorts, openUrl, SHELL_PORTS_MS } from "../io/shell.js";
import { showToast } from "../io/toasts.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */

// desk.css .shell: mono 13px at line-height 1.5, padding s5 s6; .b-input under it.
const SHELL_TEXT = 13;
const LINE_HEIGHT = 1.5;
// .b-input: a 2ch caret column and 1ch between it and the field.
const CARET_W = 16;
const COPY = {
  placeholder: "Type a command",
  sent: "Sent to the terminal.",
  open: "Open",
  /** @param {string} url @param {string} reason */
  openFailed: (url, reason) => `Could not open ${url}: ${reason}`,
};
const INPUT_CONTEXT = "DeskShell";
const KEYS = [{ keystroke: "enter", action: "shell-send", context: `${INPUT_CONTEXT} > Input` }];

// The shown shell tab's terminal, or null on a team tab.
const readShownTerm = () => getShellTerm(readTabs());

// Its port: the comp's in demo mode, else the head's last read (io/shell.js).
/** @param {{ view: any, term: string }} params @returns {Record<string, number[]>} */
const readPorts = ({ view, term }) => (isDemo() ? getDemoSidebar().ports : view.shellPorts?.term === term ? { [term]: view.shellPorts.ports } : {});

// Open (desk.js a.btn.ghost): opens localhost on the terminal's port in the browser.
/** @param {{ url: string, cx: any }} params */
const handleOpen = ({ url, cx }) => {
  cx.spawn(async () => {
    const outcome = await openUrl({ url });
    switch (outcome.status) {
      case "opened":
      case "skipped":
        return;
      case "failed":
        showToast({ text: COPY.openFailed(url, outcome.reason) });
        return;
      default:
        throw new Error(`unknown open outcome ${JSON.stringify(outcome)}`);
    }
  });
};

// desk.css .btn.ghost in an island head: 24px, sm text, s5 padding, the label then the external icon.
/** @param {{ ui: Ui, id: string, url: string }} params */
const openButton = ({ ui, id, url }) => {
  const { tokens, c } = ui;
  const isHover = isHovered({ ui, id });
  const color = isHover ? c.text : c.textMuted;
  const radius = tokens.radius.md;
  return trackHover(div().id(id).relative().flex_none().h(tokens.size.ctlHSm).rounded(radius).cursor_pointer()
    .child(hoverLayer({ id: `${id}-hover`, ui, isOn: isHover, color: c.hover, radius }))
    .child(h_flex().relative().h_full().items_center().gap(tokens.space.s3).px(tokens.space.s5)
      .text_size(tokens.type.sm).font_weight(500).text_color(color).whitespace_nowrap()
      .child(div().child(COPY.open))
      .child(icon({ name: "external", size: tokens.size.icon, color })))
    .tooltip(url)
    .on_click((_e, cx) => {
      cx.stop_propagation();
      handleOpen({ url, cx });
    }), { ui, id });
};

// The stage head of a shell tab, or null when the shown tab is not one.
/** @param {{ view: any, ui: Ui }} params */
export const shellHead = ({ view, ui }) => {
  const term = readShownTerm();
  if (!term) return null;
  const { tokens, c } = ui;
  const head = getShellHead({ term, terminals: getDeskTerminals(readInput()), spaces: readWorld().spaces, ports: readPorts({ view, term }) });
  const isNarrow = view.isNarrow === true;
  return islandHead({ id: "shellhead", ui, children: [
    icon({ name: "terminal", size: tokens.size.icon, color: c.textSubtle }),
    div().flex_shrink(1).min_w(0).truncate().text_size(tokens.type.base).font_weight(600).text_color(c.text).child(head.name),
    ...(isNarrow ? [] : [h_flex().flex_shrink(1).min_w(0).items_center().gap(tokens.space.s2).text_size(tokens.type.xs).text_color(c.textSubtle)
      .whitespace_nowrap().overflow_hidden()
      .child(div().flex_none().child(head.place))
      .when(Boolean(head.cmd), (el) => el.child(div().flex_none().child("·")).child(div().min_w(0).truncate().font_family(ui.mono).child(head.cmd)))]),
    div().flex_1().min_w(tokens.space.s3),
    ...(head.port !== null && head.url !== null ? [chip({ ui, label: `:${head.port}`, isMono: true }), openButton({ ui, id: "shellhead-open", url: head.url })] : []),
  ] });
};

// Read the shown shell's port now and every 5s while a shell tab shows (live only).
/** @param {{ view: any, cx: any }} params */
export const startShellPorts = ({ view, cx }) => {
  if (checking()) return;
  view.shellRoots ??= new Map();
  cx.spawn(async (cx) => {
    for (;;) {
      const term = readShownTerm();
      if (term && !isDemo()) {
        try {
          const terminal = getDeskTerminals(readInput()).find((t) => t.id === term) ?? null;
          const ports = await readShellPorts({ term, machine: terminal?.machine ?? null, roots: view.shellRoots });
          if (view.shellPorts?.term !== term || JSON.stringify(view.shellPorts.ports) !== JSON.stringify(ports)) {
            view.shellPorts = { term, ports };
            cx.notify();
          }
        } catch (error) {
          // hc busy, lsof missing, the terminal gone: keep the last read, look again next round.
          console.log(`gh44-desk: shell ports: ${error}`);
        }
      }
      await cx.sleep(SHELL_PORTS_MS);
    }
  });
};

// Demo mode's command line: ↵ clears it and toasts (desk.js data-shell keydown).
/** @param {{ view: any, cx: any }} params */
const handleSend = ({ view, cx }) => {
  const input = view.shellInput;
  if (!input || input.value() === "") return;
  input.set_value("");
  showToast({ text: COPY.sent });
  cx.notify();
};

/** @param {{ view: any, cx: any }} params */
export const init = ({ view, cx }) => {
  if (checking() || view.part !== "shell") return;
  // No placeholder of its own: an input paints it in the text color, so render draws it (06 change 57).
  const input = InputState.new({ value: "" });
  view.shellInput = input;
  cx.bind_keys(KEYS);
  input.on("change", (_e, cx) => cx.notify());
  input.on("submit", (_e, cx) => handleSend({ view, cx }));
};

// desk.css .b-input: a hairline over it (brighter while it has the keyboard), the caret column.
/** @param {{ view: any, ui: Ui, name: string }} params */
const commandLine = ({ view, ui, name }) => {
  const { tokens, c } = ui;
  const input = view.shellInput ?? null;
  const field = input
    ? div().relative().flex_1().min_w(0)
      .child(Input.new(input).w_full().text_size(SHELL_TEXT).text_color(c.text))
      .when(input.value() === "", (el) => el.child(div().absolute().top(0).left(0).text_color(c.textSubtle).child(COPY.placeholder)))
    : div().flex_1().min_w(0).text_color(c.textSubtle).child(COPY.placeholder);
  return h_flex().id("shell-input").flex_none().mx(tokens.space.s6).mb(tokens.space.s4).pt(tokens.space.s4).border_t(1).border_color(c.hairline)
    .items_center().gap(tokens.space.s2).font_family(ui.mono).text_size(SHELL_TEXT)
    .key_context(INPUT_CONTEXT)
    .on_action("shell-send", (/** @type {any} */ _e, /** @type {any} */ cx) => handleSend({ view, cx }))
    .child(div().flex_none().w(CARET_W).text_color(c.textSubtle).child("$"))
    .child(field)
    .tooltip(`Command for ${name}`);
};

/** @param {{ view: any, ui: Ui }} params */
export const render = ({ view, ui }) => {
  const { tokens, c } = ui;
  const shells = /** @type {Record<string, string[]>} */ (DEMO_B.shells ?? {});
  const term = String(props()?.term ?? (checking() ? Object.keys(shells)[0] ?? "" : ""));
  const name = DEMO_SHARED.terminals.find((t) => t.id === term)?.name ?? term;
  const lines = getShellLines(shells[term]);
  // Scrolled to the end (desk.js sets scrollTop to scrollHeight): the output hangs from the bottom
  // of a clipping box, at least its height so a short output starts at the top (parts/term.js).
  return v_flex().id("shell").size_full().bg(c.island)
    .child(div().id("shell-out").relative().flex_1().min_h(0).overflow_hidden()
      .child(v_flex().absolute().left(0).right(0).bottom(0).min_h_full().py(tokens.space.s5).px(tokens.space.s6)
        .font_family(ui.mono).text_size(SHELL_TEXT).line_height(LINE_HEIGHT).text_color(c.textCode)
        .children(lines.map((line) => div().w_full().text_color(line.isCommand ? c.text : c.textCode).child(line.text || " ")))))
    .child(commandLine({ view, ui, name }));
};
