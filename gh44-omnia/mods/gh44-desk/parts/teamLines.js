// The lines from a lead to its sub agents (round 8): one tree. With one row of sub agents, an org
// chart's bracket: a line drops from the middle of the lead's bottom edge to a rail with rounded
// ends, and from the rail into the middle of each sub agent's head, all in the row's band. With
// more rows, as a file tree draws one: a trunk leaves the lead's bottom edge at its left, runs
// down the spine beside the sub agents' rows
// (omnia-row --links --cols: block omnia-spine:<lead>/<counts>) and branches into each row; over
// each row a band (omnia-links:<lead>/<row>/<from>/<count>) carries the branch on to the last sub
// agent of that row and drops into the middle of each one's top edge. The tree is the faint line
// grey; the route from the lead to a sub agent with the keyboard draws over it in lavender, to one
// that waits on you in ochre. Inside the strip nothing resizes (omnia-row), so the panes of a row are
// equal and its rows share the strip evenly: each piece measures its own pane and finds the others
// from that, on every resize. A pane cannot draw over a gap, so each pane draws its own part: a
// band's head is the whole band; the spine's head draws its first 40px and its body (parts/links.js)
// the rest.
import { div } from "gpui-kit";
import { checking, panes, layoutOptions } from "herdr";
import { getLinkColor, LINK_RADIUS } from "./head.js";
import { getLinkXs } from "../model/paneHead.js";
import { getRowMembers, getTeamGap, LINKS_BAND_PX } from "../model/arrange.js";
import { readWorld, isDemo } from "../io/live.js";
import { readPaneMember } from "../io/paneMember.js";

/** @typedef {import("../ui/kit.js").Ui} Ui */
/** @typedef {import("./head.js").LinkTone} LinkTone */
/** @typedef {import("../model/paneHead.js").HeadPane} HeadPane */

const TONE_RANK = { line: 0, lit: 1, needs: 2 };

// The lead's sub agents in its tab in row order, each line's tone, and the lead's pane.
/** @param {{ tab: string, lead: string }} params @returns {{ tones: LinkTone[], leadPane: string | null }} */
export const readTeamLines = ({ tab, lead }) => {
  const world = readWorld();
  const all = /** @type {HeadPane[]} */ (panes() ?? []);
  const team = all.filter((p) => p.tab === tab)
    .map((p) => ({ p, m: readPaneMember({ world, pane: p }) }))
    .filter((x) => x.m !== null)
    .map(({ p, m }) => ({ id: /** @type {any} */ (m).id, lead: /** @type {any} */ (m).lead, pane: p.pane, focused: p.focused, state: /** @type {any} */ (m).state }));
  const leadId = isDemo() || checking() ? team.find((m) => m.lead === null)?.id ?? lead : lead;
  const row = getRowMembers({ lead: leadId, tab, team, panes: all });
  const tones = row.map((m) => {
    const own = team.find((t) => t.id === m.id);
    return /** @type {LinkTone} */ (own?.state === "needs" ? "needs" : own?.focused ? "lit" : "line");
  });
  return { tones, leadPane: team.find((m) => m.id === leadId)?.pane ?? null };
};

// Each row's strongest tone (ochre over lavender over grey), from the rows' counts.
/** @param {{ tones: LinkTone[], counts: number[] }} params @returns {LinkTone[]} */
export const getRowTones = ({ tones, counts }) => {
  let from = 0;
  return counts.map((count) => {
    const row = tones.slice(from, from + count);
    from += count;
    return row.reduce((top, t) => (TONE_RANK[t] > TONE_RANK[top] ? t : top), /** @type {LinkTone} */ ("line"));
  });
};

// A band over one row: the branch comes in at its left edge halfway down, runs to the row's last
// sub agent and turns down into it, with a drop into each other one on the way. `count`: the row's
// panes; `tones`: their lines' tones (a pane with none, a plain terminal, gets the grey line).
/** @param {{ id: string, ui: Ui, width: number, count: number, tones: LinkTone[] }} params */
export const bandLines = ({ id, ui, width, count, tones }) => {
  const xs = getLinkXs({ width, count, gap: getTeamGap(layoutOptions()?.pane_gaps) });
  if (xs.length === 0) return [];
  const branchY = LINKS_BAND_PX / 2;
  /** @param {string} key @param {number} x @param {string} color */
  const route = (key, x, color) => div().id(`${id}-${key}`).absolute().left(0).top(branchY).bottom(0).w(x + 1)
    .border_t(1).border_r(1).rounded_tr(LINK_RADIUS).border_color(color);
  /** @param {string} key @param {number} x @param {string} color */
  const drop = (key, x, color) => div().id(`${id}-${key}`).absolute().left(x).top(branchY).bottom(0).w(1).bg(color);
  const line = getLinkColor({ ui, tone: "line" });
  const last = xs.length - 1;
  const lit = ["lit", "needs"].flatMap((tone) => xs.flatMap((x, i) => (tones[i] === tone
    ? [route(`route-${i}`, x, getLinkColor({ ui, tone: /** @type {LinkTone} */ (tone) }))] : [])));
  return [route("branch", xs[last], line), ...xs.slice(0, last).map((x, i) => drop(`drop-${i}`, x, line)), ...lit];
};

// The band of a lone row: the bracket from the middle of the lead (the band spans the lead's width)
// to each sub agent. One sub agent gets one straight line in its tone.
/** @param {{ id: string, ui: Ui, width: number, count: number, tones: LinkTone[] }} params */
export const bracketLines = ({ id, ui, width, count, tones }) => {
  const xs = getLinkXs({ width, count, gap: getTeamGap(layoutOptions()?.pane_gaps) });
  if (xs.length === 0) return [];
  const midX = Math.round(width / 2);
  const railY = LINKS_BAND_PX / 2;
  /** @param {{ key: string, x: number, top: number, color: string }} params */
  const drop = ({ key, x, top, color }) => div().id(`${id}-${key}`).absolute().left(x).top(top).bottom(0).w(1).bg(color);
  /** @param {LinkTone} tone */
  const colorOf = (tone) => getLinkColor({ ui, tone });
  if (xs.length === 1) return [drop({ key: "only", x: xs[0], top: 0, color: colorOf(tones[0] ?? "line") })];
  const line = colorOf("line");
  const first = xs[0];
  const last = xs[xs.length - 1];
  const trunkTone = tones.includes("needs") ? "needs" : tones.includes("lit") ? "lit" : "line";
  const base = [
    drop({ key: "trunk", x: midX, top: 0, color: line }).bottom(LINKS_BAND_PX - railY),
    div().id(`${id}-rail`).absolute().left(first).top(railY).bottom(0).w(last - first + 1)
      .border_t(1).border_l(1).border_r(1).rounded_tl(LINK_RADIUS).rounded_tr(LINK_RADIUS).border_color(line),
    ...xs.slice(1, -1).map((x, i) => drop({ key: `drop-${i + 1}`, x, top: railY, color: line })),
  ];
  // The route to a lit sub agent, then to one that waits on you, over the rest.
  const routes = ["lit", "needs"].flatMap((tone) => xs.flatMap((x, i) => {
    if (tones[i] !== tone) return [];
    const color = colorOf(/** @type {LinkTone} */ (tone));
    if (Math.abs(x - midX) < LINK_RADIUS) return [drop({ key: `route-${i}`, x, top: railY, color })];
    const isLeft = x < midX;
    const route = div().id(`${id}-route-${i}`).absolute().left(isLeft ? x : midX).top(railY).bottom(0).w(Math.abs(x - midX) + 1)
      .border_t(1).border_color(color);
    return [isLeft ? route.border_l(1).rounded_tl(LINK_RADIUS) : route.border_r(1).rounded_tr(LINK_RADIUS)];
  }));
  const trunk = trunkTone === "line" ? [] : [drop({ key: "trunk-lit", x: midX, top: 0, color: colorOf(trunkTone) }).bottom(LINKS_BAND_PX - railY)];
  return [...base, ...routes, ...trunk];
};

// A stretch of the spine, `top` px below its top edge and `height` tall: the trunk down its middle
// from the lead to the last row's branch, rounding into it, and a branch out to the right edge at
// each other row's (`ys`, from the spine's top). The route to a row with a lit or waiting sub agent
// rounds into that row's branch over the rest.
/** @param {{ id: string, ui: Ui, width: number, top: number, height: number, ys: number[], rowTones: LinkTone[] }} params */
export const spineLines = ({ id, ui, width, top, height, ys, rowTones }) => {
  if (ys.length === 0 || width <= 0 || height <= 0) return [];
  const x = Math.round(width / 2);
  /** @param {string} key @param {number} y @param {string} color */
  const toBranch = (key, y, color) => {
    if (y < top) return [];
    const el = div().id(`${id}-${key}`).absolute().left(x).top(0);
    return [y < top + height
      ? el.w(width - x).h(y - top + 1).border_l(1).border_b(1).rounded_bl(LINK_RADIUS).border_color(color)
      : el.bottom(0).w(1).bg(color)];
  };
  const line = getLinkColor({ ui, tone: "line" });
  const last = ys.length - 1;
  const branches = ys.slice(0, last).flatMap((y, k) => (y >= top && y < top + height
    ? [div().id(`${id}-branch-${k}`).absolute().left(x).top(y - top).w(width - x).h(1).bg(line)] : []));
  const lit = ["lit", "needs"].flatMap((tone) => ys.flatMap((y, k) => (rowTones[k] === tone
    ? toBranch(`route-${k}`, y, getLinkColor({ ui, tone: /** @type {LinkTone} */ (tone) })) : [])));
  return [...toBranch("trunk", ys[last], line), ...branches, ...lit];
};
