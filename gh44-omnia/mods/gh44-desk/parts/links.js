// The body of a pane of the team's lines (parts/teamLines.js), under its 40px head. A band is only
// its head, so its body is the gap's color, nothing on it. The spine's body draws the trunk on down
// from its head and a branch into each row after the first; it measures its own height to find
// where the rows are, on every resize.
import { div } from "gpui-kit";
import { props, panes, settings, run, checking } from "herdr";
import { readTeamLines, getRowTones, spineLines } from "./teamLines.js";
import { getBranchYs, SPINE_PREFIX } from "../model/paneHead.js";
import { LINKS_BAND_PX } from "../model/arrange.js";
import { isDemo } from "../io/live.js";

/** @param {{ view: any, ui: import("../ui/kit.js").Ui }} params */
export const render = ({ view, ui }) => {
  const p = /** @type {{ part?: string, lead?: string, counts?: number[] } | null} */ (props());
  if (p?.part !== "spine" || !p.lead) return div().id("links-body").size_full().bg(ui.c.chrome);
  const own = (panes() ?? []).find((x) => x.pane.startsWith(`${SPINE_PREFIX}${p.lead}/`));
  const counts = Array.isArray(p.counts) ? p.counts : [];
  const { tones, leadPane } = own ? readTeamLines({ tab: own.tab, lead: p.lead }) : { tones: [], leadPane: null };
  const width = view.spineW ?? 0;
  const height = view.spineH ?? 0;
  // The spine's full height is its head's 40px and this body.
  const ys = getBranchYs({ height: height + LINKS_BAND_PX, rows: counts.length, band: LINKS_BAND_PX });
  return div().id("spine-body").relative().size_full().bg(ui.c.chrome)
    .on_size_change(({ width: w, height: h }, cx) => {
      // Window points → layout units (spike 0.3).
      const zoom = Number(settings()?.zoom ?? 1) || 1;
      if (w / zoom === view.spineW && h / zoom === view.spineH) return;
      view.spineW = w / zoom;
      view.spineH = h / zoom;
      cx.notify();
    })
    .on_click(() => {
      if (leadPane && !isDemo() && !checking()) run("pane.focus", { pane: leadPane });
    })
    .children(spineLines({ id: "spine-body", ui, width, top: LINKS_BAND_PX, height, ys, rowTones: getRowTones({ tones, counts }) }));
};
