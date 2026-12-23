// Draws one Desk sidebar from the mod's own row model (../sidebar-distill/desk). "current" follows
// parts/sidebar.js; "stock" and "dots" move the state to the row's end, as Herdr's own agents list; "left" puts
// it right after the agent's icon, so the row's end stays free.
import { getSidebarTree, getShownCount, getTreePanes } from "../sidebar-distill/desk/model/sidebar.js";
import { withTreeGuides as currentGuides } from "../sidebar-distill/desk/model/treeGuides.js";
import { getTokens, getSpaceColors } from "../sidebar-distill/desk/model/tokens.js";
import { getTeamState } from "../sidebar-distill/desk/model/urgent.js";
import { getViewClaims } from "../sidebar-distill/desk/model/views.js";
import { tokenText, getRuleFieldItems, getRuleValueItems } from "../sidebar-distill/desk/model/rules.js";
import { SEARCH_COPY } from "../sidebar-distill/desk/model/search.js";
import { getLensMenu } from "../sidebar-distill/desk/model/menus.js";
import { getCrewIcon, getCrewColors, getFamilyIcon, getFamilyTones, getFamilyColors, getLayerFile } from "../sidebar-distill/desk/lib/agents/crew.js";
import { ICONS } from "../sidebar-distill/desk/icons.js";
import { WORLD, VIEW, UNSEEN, EXTRAS, PROGRAMS } from "./data.js";

export const SPEC = {
  current: {
    guides: currentGuides, topOrder: ["search", "new"], topGap: 4, searchPad: 8, searchGap: 8, headIndent: 4, headGap: 6,
    bodyPad: 16, searchBodyPad: 8, itemGap: 8, emptyPad: 20, statusPad: 12, statusGap: 4, headPr: 8, ringUp: 0,
  },
};

// Filled, 10 by 6: a stroked crown blurs at this size.
const CROWN_H = 6;
const CROWN = '<svg viewBox="0 0 10 6" fill="currentColor"><path d="M.9 6 0 1.3 2.7 3 5 0l2.3 3L10 1.3 9.1 6z"/></svg>';
const FULL_SEAT = { top: 0, drop: 2 };
const SEATS = { claude: { top: 3, drop: 1 }, codex: FULL_SEAT };
const SPINNER = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round">
  <circle cx="12" cy="12" r="9.4" stroke-opacity="0.24"/>
  <path d="M12 2.6a9.4 9.4 0 0 1 9.4 9.4"/>
</svg>`;

export const LENSES = [
  { id: "spaces", label: "By space" }, { id: "status", label: "By status" }, { id: "lead", label: "By leader" }, { id: VIEW.id, label: VIEW.name },
];

const el = (tag, attrs = {}, kids = []) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "style") Object.assign(node.style, Object.fromEntries(Object.entries(v).map(([p, x]) => [p, typeof x === "number" && !["opacity", "flex", "fontWeight", "zIndex"].includes(p) ? `${x}px` : x])));
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...[kids].flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return node;
};

const svg = (key, { size, color = "currentColor", style = {}, col = null, cls = "" }) => {
  const node = el("span", { class: `svg ${cls}`, style: { width: size, height: size, color, ...style }, "data-col": col, "aria-hidden": "true" });
  node.innerHTML = ICONS[key];
  return node;
};

export const makeDrawer = ({ variant, appearance, state, lens, act, newWork }) => {
  const S = SPEC.current;
  const isNew = false;
  const isStock = variant !== "current";
  const isLeft = variant === "left"; // C: the state sits between the icon and the name
  const hasMarks = variant === "stock" || isLeft;
  const t = getTokens({ appearance });
  const c = t.color;
  const theme = { background: c.palette.bg, foreground: c.palette.fg, muted: c.palette.fgMuted, unknown: c.palette.fgSubtle };
  const icon = (name, size = 14, color = c.textSubtle, col = null) => svg(name, { size, color, col });
  const button = (attrs, kids) => el("div", { role: "button", tabindex: "0", ...attrs }, kids);

  const layerEl = (layer, px, color, dy = 0) => {
    const key = `crew/${getLayerFile({ layer, px }).split("icons/omnia/")[1].replace(".svg", "")}`;
    const box = layer.box ?? { size: 16, left: 0, top: 0 };
    const u = px / 16;
    const [m] = layer.motions;
    const cls = m?.prop === "spin" ? "spin" : m?.prop === "opacity" ? "pulse" : "";
    return svg(key, { size: box.size * u, color, cls: `abs ${cls}`, style: { left: box.left * u, top: box.top * u + dy, opacity: layer.opacity } });
  };
  const markBox = (kids, col) => el("span", { class: "mark", "data-col": col, style: { width: 14, height: 14 } }, kids);
  const CREW = { working: "working", quiet: "working", needs: "needs", blocked: "error", done: "done", idle: "idle", closed: "closed" };
  const crew = ({ state: st, isLead = false, isBare = false, col = null }) => {
    const s = CREW[st];
    const look = getCrewIcon({ state: s, role: isLead ? "lead" : "agent" });
    const colors = getCrewColors(theme, { state: s });
    // The ring's art is centered on 9 of 16, 0.9px under the row's middle: proposed lifts it.
    return markBox(look.body.filter((l) => !isBare || l.name === "ring-crown").map((l) => layerEl(l, 14, colors[l.tone], -S.ringUp)), col);
  };
  // The state at a row's end, centered in a 14px cell. stock: Herdr's own marks (mods/agents
  // status()) in Desk's colors. dots: the same places, a dot for every state.
  const STATE_TITLE = { working: "Working", quiet: "Working, quiet", needs: "Needs you", blocked: "Blocked", done: "Done", idle: "Idle" };
  const status = (st, col = "trail") => {
    const color = c[st === "quiet" ? "working" : st] ?? c.idle;
    const cell = (kids) => el("span", { class: "mark center", role: "img", "aria-label": STATE_TITLE[st], title: STATE_TITLE[st], "data-col": col, style: { width: 14, height: 14 } }, kids);
    if (st === "idle") return cell(el("i", { class: "dot", style: { width: 7, height: 7, border: `1.5px solid ${color}` } }));
    if (hasMarks && st === "working") {
      const spin = el("span", { class: "svg spin", style: { width: 12, height: 12, color } });
      spin.innerHTML = SPINNER;
      return cell(spin);
    }
    if (hasMarks && (st === "needs" || st === "blocked")) {
      return cell(el("span", { class: "badge", style: { background: c[`${st}Subtle`], color: c[`${st}Text`] } }, st === "needs" ? "!" : icon("x", 10, c.blockedText)));
    }
    return cell(el("i", { class: `dot${st === "working" ? " pulse" : ""}`, style: { width: 7, height: 7, background: color } }));
  };
  const program = (id, { isClosed = false, col = null } = {}) => el("img", { class: `program${isClosed ? " closed" : ""}`, src: `icons/${PROGRAMS[id] ?? "claude"}.svg`, width: 16, height: 16, alt: PROGRAMS[id] === "codex" ? "Codex" : "Claude Code", "data-col": col });
  const withState = (lead, st) => (isLeft && st ? el("span", { class: "leadstate" }, [lead, status(st, null)]) : lead);
  const endState = (st) => isStock && !isLeft && st && status(st);
  // C: a lead's crown sits on its agent's icon. SEATS: where each logo's top edge is in its 16px box,
  // and how far the logo moves down to make room; a logo not listed counts as full height.
  const crowned = (id, opts = {}) => {
    const seat = SEATS[PROGRAMS[id] ?? "claude"] ?? FULL_SEAT;
    const crown = el("span", { class: "svg crown", title: "Lead agent", style: { top: seat.top + seat.drop - CROWN_H, color: opts.isClosed ? c.textSubtle : c.crown } });
    crown.innerHTML = CROWN;
    const pic = program(id, opts);
    pic.style.transform = `translateY(${seat.drop}px)`;
    return el("span", { class: "crowned" }, [pic, crown]);
  };
  const agentIcon = ({ id, isLead, ...opts }) => (isLeft && isLead ? crowned(id, opts) : program(id, opts));
  const legend = () => el("div", { class: "legend" }, ["working", "needs", "blocked", "done", "idle"].map((st) => el("span", {}, [isStock ? status(st, null) : crew({ state: st }), STATE_TITLE[st]])));
  const square = ({ color, state: st, isBare = false, col = null }) => {
    const colors = { main: color, ...getFamilyTones(theme) };
    return markBox(getFamilyIcon({ kind: "space", style: "minimal", spaceState: st ? CREW[st] : "none" })
      .filter((l) => !isBare || !l.name.startsWith("space-ring")).map((l) => layerEl(l, 14, colors[l.tone])), col);
  };
  const family = (kind, col) => markBox(getFamilyIcon({ kind, style: "minimal" }).map((l) => layerEl(l, 14, getFamilyColors(theme)[kind])), col);
  const hue = (h) => getSpaceColors({ hue: h, appearance }).color;
  const chevron = (isOpen, col = null, color = c.textSubtle) => icon(isOpen ? "down" : "right", 12, color, col);
  const mono = (text, color = c.textSubtle) => el("span", { class: "mono", style: { color } }, text);
  const badge = (n) => el("span", { class: "mono sub" }, String(n));

  // ── Rows ──
  const elbow = ({ x, w, h }) => {
    const node = el("i", { class: "elbow", style: { left: x - 1, top: 0, width: w + 1, height: h + 1 } });
    node.innerHTML = `<svg width="${w + 1}" height="${h + 1}" fill="none" stroke="${c.treeLine}" stroke-width="1.5"><path d="M1 0V${h - 7}Q1 ${h} 8 ${h}H${w + 1}"/></svg>`;
    return node;
  };
  const lines = (g, padTop) => {
    const L = 1.5; const h = L / 2;
    const v = (x) => el("i", { class: "tl", style: { left: x - h, top: 0, bottom: 0, width: L } });
    return [
      ...g.rails.map(v),
      ...(g.elbow && !g.elbow.isLast ? [v(g.elbow.x)] : []),
      ...(g.elbow ? [elbow({ x: g.elbow.x, w: g.elbow.toX - g.elbow.x, h: padTop + 14 })] : []),
      ...(g.stub ? [el("i", { class: "tl", style: { left: g.stub.x - h, top: padTop + g.stub.fromY, bottom: 0, width: L } })] : []),
    ];
  };
  const fold = (key) => act({ kind: "fold", key });
  const isRoot = (r) => (r.guide?.inset ?? 0) === 0;

  const group = ({ r, lead, tail = null, color = c.text, size = 13, after = null }) => {
    const shown = getShownCount({ count: r.count ?? null, isOpen: r.isOpen });
    return button({ class: "row", id: `${variant}-${r.key}`, "aria-expanded": String(r.isOpen), title: r.tooltip, style: { marginLeft: r.guide.inset, paddingLeft: 4, gap: 6 }, onclick: () => fold(r.foldKey) }, [
      el("span", { class: "leadpair" }, [chevron(r.isOpen, isRoot(r) ? "fold" : null), lead]),
      el("span", { class: "name", style: { color, fontSize: size } }, r.name), after, shown !== null && badge(shown), el("span", { class: "grow" }), tail,
    ]);
  };
  const item = ({ r, lead, name, tail = [], sub = null, isCurrent = false, twisty = false, onclick = null, title = null }) => el("div", { class: "rw", style: { marginLeft: r.guide.inset } }, [
    button({ class: `row item${isCurrent ? " cur" : ""}`, id: `${variant}-${r.key}`, "aria-current": isCurrent ? "true" : null, title, style: { paddingLeft: r.guide.iconPad }, onclick }, [
      el("div", { class: "line", style: { gap: S.itemGap } }, [lead, el("span", { class: "nm" }, name), tail.length > 0 && el("span", { class: "tail" }, tail)]), sub,
    ]),
    twisty && button({ class: "twisty", "aria-label": r.isOpen ? `Fold ${r.label ?? r.name}` : `Unfold ${r.label ?? r.name}`, onclick: () => fold(r.foldKey) }, chevron(r.isOpen, isRoot(r) ? "fold" : null)),
  ]);

  const claims = getViewClaims({ view: VIEW, world: WORLD, unseen: UNSEEN });
  const rowOf = (r) => {
    const col = isRoot(r) ? "mark" : null;
    switch (r.kind) {
      case "machine":
        return group({ r, lead: icon(r.icon, 14, c.textSubtle, col), color: isNew ? c.text : c.textMuted, size: isNew ? 13 : 12, after: r.sub && mono(r.sub),
          tail: r.isOnline && el("i", { class: "dot", "data-col": "trail", style: { width: 6, height: 6, background: c.done, margin: isNew ? "0 4px" : 0 } }) });
      case "group":
        return group({ r, lead: withState(r.isWorktree ? icon("branch", 14, hue(r.hue)) : r.hue ? square({ color: hue(r.hue), state: r.mark, isBare: isStock || r.isBare, col }) : icon("server", 14, c.textSubtle, col), r.urgent),
          tail: r.urgent && (isStock ? endState(r.urgent) : crew({ state: r.urgent, col: "trail" })) });
      case "stateGroup": {
        const tone = { needs: c.needsText, blocked: c.blockedText }[r.tone] ?? (isNew ? c.text : c.textMuted);
        const lead = r.key === "grp-pinned" ? (isLeft && r.urgent ? status(r.urgent, null) : null)
          : r.family ? family(r.family, col) : isStock ? (r.mark ? status(r.mark, col) : square({ color: c.textSubtle, state: null, isBare: true, col })) : square({ color: c.textSubtle, state: r.mark, col });
        return group({ r, lead, color: tone, tail: r.urgent && (isStock ? r.key === "grp-pinned" && endState(r.urgent) : crew({ state: r.urgent, col: "trail" })) });
      }
      case "viewSection": {
        const own = WORLD.members.filter((m) => claims[m.root] === r.sectionId);
        const st = getTeamState({ members: own });
        const lead = isNew ? square({ color: hue(r.hue), state: st, isBare: !r.isOpen && st === "idle", col })
          : el("i", { class: "dot", "data-col": col, style: { width: 8, height: 8, background: hue(r.hue) } });
        return group({ r, lead: withState(lead, r.urgent), after: !isNew && r.rules && icon("filter", 12), tail: r.urgent && (isStock ? endState(r.urgent) : crew({ state: r.urgent, col: "trail" })) });
      }
      case "space":
        return item({ r, isCurrent: r.isCurrent, title: r.tooltip, lead: withState(square({ color: hue(r.hue), state: r.mark, isBare: isStock }), r.mark), twisty: r.hasTwisty,
          name: [el("span", { class: "name" }, r.name), r.count > 0 && badge(r.count)], tail: [r.behind > 0 && mono(`↓${r.behind}`), endState(r.mark)].filter(Boolean) });
      case "worktree":
        return item({ r, title: r.tooltip, lead: icon("branch", 14), name: [el("span", { class: "name mono12" }, r.branch)] });
      case "agent": {
        const isCurrent = r.id === state.current;
        const mark = r.isUnseen && r.mark === "idle" ? "done" : r.mark;
        const count = r.count !== undefined && (!isNew || !r.isOpen) ? r.count : null;
        return item({ r, isCurrent, title: r.tooltip, twisty: r.hasTwisty, onclick: () => act({ kind: "open", id: r.id }),
          lead: isStock ? withState(agentIcon({ id: r.id, isLead: r.isLead, col }), mark) : crew({ state: r.mark, isLead: r.isLead, isBare: r.isBare, col }),
          name: [el("span", { class: "name ag", style: { fontWeight: r.isLead ? 600 : 400, color: isCurrent || r.isOnDesk ? c.text : null } }, r.label),
            isStock && !isLeft && r.isLead && el("span", { title: "Lead agent" }, icon("crown", 12, c.crown)), r.isUnseen && !isStock && el("i", { class: "dot", title: "Not seen yet", style: { width: 6, height: 6, background: c.action } }), count !== null && badge(count)],
          tail: [r.since && mono(r.since, r.sinceTone === "blocked" ? c.blockedText : c.needsText), r.chip && el("span", { class: "chiptext" }, r.chip), endState(mark)].filter(Boolean),
          sub: r.sub && el("div", { class: "subline", style: { paddingLeft: 14 + S.itemGap + (isLeft ? 20 : 0) } }, [el("span", { class: "tag" }, r.sub.reason), el("span", { class: "msg" }, r.sub.msg)]) });
      }
      case "terminal":
        return item({ r, title: r.cmd, lead: icon("terminal", 14, c.textSubtle, col), name: [el("span", { class: "name mono12 ag" }, r.name)],
          tail: r.ports.map((p) => el("span", { class: "port" }, `:${p}`)) });
      case "closed":
        return item({ r, lead: isStock ? agentIcon({ id: r.id, isLead: r.isLead, isClosed: true, col }) : crew({ state: "closed", col }), name: [el("span", { class: "name", style: { fontSize: 12, fontWeight: r.isLead ? 600 : 400, color: c.textSubtle } }, r.name)],
          tail: [mono(r.ago), button({ class: "ib sm", "aria-label": `Restore ${r.name}`, title: "Restore with claude --resume", style: { margin: isNew ? "-5px -5px -5px -4px" : "-5px 0" } }, icon("restore", 14, "currentColor", "trail"))] });
      case "empty":
        return el("div", { class: `empty${r.runs ? " wrap" : ""}`, title: r.tooltip, style: { marginLeft: r.guide.inset, paddingLeft: S.emptyPad } }, r.text);
      case "resultHead":
        return el("div", { class: "result", style: { paddingLeft: isNew ? 16 : 4 } }, [el("span", { class: "grow" }, r.text), r.hasSave && button({ class: "btn sm", title: SEARCH_COPY.saveTip }, [icon("views", 14, "currentColor"), SEARCH_COPY.saveAsView])]);
      case "resultGroup":
        return el("div", { class: "result", style: { paddingLeft: isNew ? 16 : 4, fontSize: 13 } }, [el("span", { class: "grow" }, r.name), r.count !== null && mono(String(r.count))]);
      case "start":
        return button({ class: "row", style: { paddingLeft: isNew ? 16 : 8, gap: isNew ? 6 : 8 } }, [icon("plus", 14, c.action, "mark"), el("span", { class: "name", style: { fontSize: 12 } }, r.text)]);
      case "rest":
        return button({ class: "row", style: { paddingLeft: S.emptyPad } }, [el("span", { class: "grow sub" }, r.text), el("span", { style: { fontSize: 11, color: c.action } }, r.action)]);
      default:
        throw new Error(`unknown sidebar row ${r.kind}`);
    }
  };

  const sectionHead = (r, isEnd) => el("div", { class: "sec", style: { paddingBottom: isEnd ? 6 : 2, borderTopWidth: r.isFirst ? 0 : 1 } }, [
    button({ class: "row grow", id: `${variant}-${r.key}`, "aria-expanded": String(r.isOpen), style: { paddingLeft: S.headIndent, gap: S.headGap }, onclick: () => fold(r.foldKey) }, [
      chevron(r.isOpen, "head"), el("span", { class: "title" }, r.title), !isNew && r.sub && el("span", { class: "name sub", style: { fontSize: 13 } }, `· ${r.sub}`),
    ]),
    r.hasViewMenu && (isNew
      ? button({ class: `viewpick${state.menu === "view" ? " on" : ""}`, id: `${variant}-viewpick`, "aria-haspopup": "menu", "aria-expanded": String(state.menu === "view"), "aria-label": `Agents view: ${r.sub}`, title: "View  ⌥1 – ⌥9", onclick: () => act({ kind: "menu", menu: "view" }) },
        [el("span", { class: "name" }, r.sub), icon("down", 12, "currentColor", "trail")])
      : button({ class: "ib sm", id: `${variant}-viewpick`, style: { marginLeft: 4 }, "aria-haspopup": "menu", "aria-label": `Agents view: ${r.sub}`, title: "View  ⌥1 – ⌥9", onclick: () => act({ kind: "menu", menu: "view" }) }, icon("lines", 14, "currentColor", "trail"))),
  ]);

  const tree = () => {
    const isSearch = Boolean(state.query || state.tokens.length);
    let rows = getSidebarTree({ side: "sections", world: WORLD, ...EXTRAS, fold: state.fold, tab: { kind: "team", root: WORLD.members.find((m) => m.id === state.current)?.root, focus: state.current },
      unseen: UNSEEN, lens, views: [VIEW], search: { query: state.query, tokens: state.tokens } });
    // Pinned gets a mark in proposed, so its rows hang on a line as every other group's.
    if (isNew) rows = rows.map((r) => (r.key === "grp-pinned" ? { ...r, hasTile: true } : r));
    rows = S.guides(rows);
    const panes = getTreePanes(rows);
    const cellsOf = (list) => list.map((r, i) => {
      const isStart = ["group", "machine", "viewSection", ...(isNew ? ["stateGroup"] : [])].includes(r.kind) && i > 0;
      return el("div", { class: "cell", style: { paddingTop: isStart ? 2 : 0 } }, [rowOf(r), ...lines(r.guide, isStart ? 2 : 0)]);
    });
    return el("div", { class: "tree", role: "group", "aria-label": "Agents, spaces and terminals", style: { paddingTop: isSearch ? 0 : 4 } }, panes.flatMap((p) => [
      p.head && el("div", { class: "phead" }, sectionHead(p.head, !p.isOpen || p.rows.length === 0)),
      p.isOpen && el("div", { class: `pbody${p.isLastOpen || !p.head ? " last" : ""}`, style: { paddingLeft: p.head ? S.bodyPad : S.searchBodyPad, paddingTop: p.head ? 0 : 12, paddingBottom: 6 } }, cellsOf(p.rows)),
    ]));
  };

  // ── Top: New work and search ──
  const plusRow = () => {
    if (!isNew) return button({ class: "row", id: `${variant}-new`, style: { paddingLeft: 8, gap: 8 } }, [icon("plus", 14, c.action, "head"), el("span", { class: "grow", style: { fontSize: 12, fontWeight: 500 } }, "New work"), mono("⌘⇧N")]);
    return button({ class: `newwork ${newWork}`, id: `${variant}-new` }, [icon("plus", 16, "currentColor", "head"), el("span", { class: "grow" }, "New work"), el("span", { class: "mono" }, "⌘⇧N")]);
  };
  const search = () => {
    const hasTok = state.tokens.length > 0;
    const isOn = state.menu?.startsWith("filter") || (isNew && hasTok);
    const input = el("input", { id: `${variant}-search`, placeholder: SEARCH_COPY.placeholder, value: state.query, "aria-label": SEARCH_COPY.fieldLabel, autocomplete: "off", spellcheck: "false",
      oninput: (e) => act({ kind: "query", query: e.target.value, focus: `${variant}-search` }) });
    const funnel = button({ class: `ib sm funnel${isOn ? (isNew ? " lit" : "") : ""}`, id: `${variant}-filter`, "aria-haspopup": "menu", "aria-label": SEARCH_COPY.filterLabel, title: SEARCH_COPY.filterTip, onclick: () => act({ kind: "menu", menu: "filter" }) }, icon("filter", 14, "currentColor", "trail"));
    const chips = state.tokens.map((rule, i) => el("span", { class: `tok${rule.op === "not" ? " not" : ""}` }, [
      button({ class: "tt", onclick: () => act({ kind: "flip", index: i }) }, tokenText({ rule, world: WORLD })),
      button({ class: "tx", "aria-label": `Remove filter ${tokenText({ rule, world: WORLD })}`, onclick: () => act({ kind: "drop", index: i }) }, icon("x", 10, "currentColor")),
    ]));
    return el("div", { class: `search ${variant}${hasTok ? " hastok" : ""}`, style: { paddingLeft: S.searchPad } }, [
      el("span", { class: "glass", style: { marginRight: S.searchGap } }, icon("search", 14, c.textSubtle, "head")),
      el("span", { class: "fieldin" }, [...chips, input]),
      !hasTok && !state.query && mono("⌘K"), funnel,
    ]);
  };

  // ── Menus ──
  const menu = () => {
    if (!state.menu) return null;
    const isView = state.menu === "view";
    const [, field] = state.menu.split(":");
    const items = isView ? getLensMenu({ lens, views: [VIEW] }) : field ? getRuleValueItems({ field, world: WORLD }) : getRuleFieldItems({ hasClosed: true });
    const pre = (e) => {
      if (!e.pre) return icon(e.icon, 14, e.isChecked ? c.action : c.textMuted);
      if (e.pre.kind === "glyph" && isStock) return e.pre.role === "lead" ? icon("crown", 14, c.crown) : status(e.pre.state, null);
      if (e.pre.kind === "glyph") return crew({ state: e.pre.state, isLead: e.pre.role === "lead" });
      return el("span", { class: "mark center", style: { width: 14, height: 14 } }, el("i", { class: "dot", style: { width: e.pre.kind === "spaceDot" ? 8 : 6, height: e.pre.kind === "spaceDot" ? 8 : 6, background: e.pre.hue ? hue(e.pre.hue) : c.action } }));
    };
    return el("div", { class: "menu", role: "menu", "data-anchor": `${variant}-${isView ? "viewpick" : "filter"}` }, items.map((e) => {
      if (e.kind === "head") return el("div", { class: "mhead" }, e.label);
      if (e.kind === "rule") return el("div", { class: "mrule" });
      return button({ class: "mitem", role: "menuitem", onclick: () => act({ kind: "pick", action: e.action }) }, [
        pre(e), el("span", { class: "name grow", style: { fontWeight: e.isChecked ? 600 : 400 } }, e.label),
        e.trail && el("span", { class: "pen", title: e.trail.label }, icon(e.trail.icon, 12, "currentColor")), e.kbd && mono(e.kbd, c.textMuted),
      ]);
    }));
  };

  const header = () => el("div", { class: "sidehead", style: { paddingRight: S.headPr } }, [
    el("span", { class: "lights" }, [el("i"), el("i"), el("i")]),
    icon("brand", 18, c.brand), el("b", {}, "Omnia"), el("span", { class: "grow" }),
    el("span", { class: "seg" }, [button({ class: "on", "aria-label": "Sections", title: "Sections" }, icon("sections", 14, "currentColor")), button({ "aria-label": "Merged", title: "Merged" }, icon("tree", 14, "currentColor"))]),
    button({ class: "ib", "aria-label": "Collapse sidebar", title: "Collapse sidebar  ⌘B" }, icon("sidebar", 16, "currentColor", "trail")),
  ]);
  const statusBar = () => el("div", { class: "status", style: { paddingLeft: S.statusPad } }, [
    el("i", { class: "dot", "data-col": "head", style: { width: 8, height: 8, background: c.done, marginRight: S.statusGap } }), "This computer",
    el("span", { class: "place" }, [icon("branch", 12), el("span", { class: "mono" }, "storefront · cart-steps")]), el("span", {}, "10 agents · 5 working"),
  ]);
  const stage = () => {
    const m = WORLD.members.find((x) => x.id === state.current);
    return el("div", { class: "stage", "aria-hidden": "true" }, [el("div", { class: "shead" }, isStock
      ? [withState(agentIcon({ id: m.id, isLead: WORLD.members.some((x) => x.lead === m.id) }), m.state), el("b", { class: "name grow" }, m.label), !isLeft && status(m.state, null)]
      : [crew({ state: m.state, isLead: WORLD.members.some((x) => x.lead === m.id) }), el("b", { class: "name" }, m.label)]), el("div", { class: "sbody" })]);
  };

  const draw = () => {
    const vars = Object.fromEntries(Object.entries(c).filter(([, v]) => typeof v === "string").map(([k, v]) => [`--${k}`, v]));
    const top = { search, new: plusRow };
    const frame = el("div", { class: `frame ${variant} ${appearance}` }, [
      header(), el("div", { class: "main" }, [
        el("div", { class: "side" }, [el("div", { class: "sidetop", style: { gap: S.topGap } }, S.topOrder.map((k) => top[k]())), tree()]), stage(),
      ]), statusBar(), menu(),
    ]);
    for (const [k, v] of Object.entries(vars)) frame.style.setProperty(k, v);
    return frame;
  };
  return { draw, legend };
};
