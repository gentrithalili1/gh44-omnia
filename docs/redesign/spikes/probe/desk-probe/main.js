// desk-probe: a throwaway mod for the phase 0 spikes (05 §8, slice 0.1).
// Each copy is a colored box that shows its props, how long it has lived and
// a 1s tick counter, so a shot tells whether a layout change kept its state.
// Every copy gets `desk-probe.<command>` (it reaches all shown copies); "ctl" runs the
// layout commands under test through run(), then logs what happened to
// <appHome>/hub/desk-probe-<part>-<born>.json for the spike scripts to read.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, run, theme, appHome, checking, readTextFile, writeTextFile, nextCommand, agents, focused, layout, shared } from "herdr";
import { INTERACT_PARTS, initInteract, renderInteract, handleInteractCommand } from "./interact.js";

const TICK_MS = 1000;
const POLL_MS = 25;
const APPLY_TIMEOUT_MS = 5000;
const REWRITES = 20;
const STAGE_CHILDREN = ["term", "clean"];
const RIGHT_WIDTHS = [200, 344];
const SIDE_WIDTHS = [120, 240];
const PART_COLORS = {
  side: "#3a3f5a",
  ctl: "#2a3448",
  stagehead: "#2f3b4a",
  clean: "#2d4a3a",
  right: "#4a3a2d",
  status: "#262a33",
  cell: "#3d2d4a",
};

const findNode = (node, id) => {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
};

export default class Probe extends View {
  init(_props, cx) {
    // props() rather than init's argument: that one came back empty in a live window.
    const p = props() ?? {};
    this.part = p.part ?? "box";
    this.born = Date.now();
    this.ticks = 0;
    this.events = [];
    this.written = null;
    this.last = "";
    this.stageIndex = 0;
    this.rightIndex = 0;
    this.sideIndex = 0;
    // Slice 0.3: interaction parts have their own init and no tick (a re-render a second would hide motion bugs).
    this.isInteract = INTERACT_PARTS.has(this.part);
    if (this.isInteract) initInteract(this, cx);
    if (!this.isInteract) cx.timer.every(TICK_MS, (cx) => {
      this.ticks += 1;
      cx.notify();
    });
    if (checking()) return;
    void this.log({ event: "init", part: this.part, props: p });
    // A `desk-probe.<command>` reaches every shown copy: each logs it, only "ctl" acts.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        try {
          await this.handleCommand(command, cx);
        } catch (error) {
          await this.log({ event: "error", command, error: String(error) });
        }
        cx.notify();
      }
    });
  }

  // One file per copy and load, rewritten whole: `fs/promises` appends
  // failed silently in a live window, writeTextFile works.
  async log(entry) {
    this.events.push({ at: Date.now(), ...entry });
    const path = `${appHome()}/hub/desk-probe-${this.part}-${this.born}.json`;
    const text = `${JSON.stringify({ part: this.part, born: this.born, ticks: this.ticks, events: this.events }, null, 1)}\n`;
    try {
      await writeTextFile(path, text, this.written);
      this.written = text;
    } catch (error) {
      console.log(`desk-probe log failed: ${error}`);
    }
  }

  async handleCommand(command, cx) {
    const [name, arg] = command.split(":");
    this.last = command;
    await this.log({ event: "command", command, part: this.part });
    if (this.isInteract) {
      await handleInteractCommand(this, command, cx);
      return;
    }
    if (this.part !== "ctl") return;
    switch (name) {
      case "swap": {
        this.stageIndex = (this.stageIndex + 1) % STAGE_CHILDREN.length;
        const child = STAGE_CHILDREN[this.stageIndex];
        run("layout.select", { stack: "stage-body", child });
        await this.log({ event: "swap", child });
        return;
      }
      case "toggle":
        run("layout.toggle", { id: arg });
        await this.log({ event: "toggle", id: arg });
        return;
      case "show":
      case "hide":
        run(`layout.${name}`, { id: arg });
        await this.log({ event: name, id: arg });
        return;
      case "resize-right": {
        this.rightIndex = (this.rightIndex + 1) % RIGHT_WIDTHS.length;
        run("layout.resize", { id: "right-isl", px: RIGHT_WIDTHS[this.rightIndex] });
        await this.log({ event: "resize", id: "right-isl", px: RIGHT_WIDTHS[this.rightIndex] });
        return;
      }
      case "resize-side": {
        this.sideIndex = (this.sideIndex + 1) % SIDE_WIDTHS.length;
        run("layout.resize", { id: "side", px: SIDE_WIDTHS[this.sideIndex] });
        await this.log({ event: "resize", id: "side", px: SIDE_WIDTHS[this.sideIndex] });
        return;
      }
      case "focus": {
        const before = focused();
        run("agent.focus", { terminal: arg });
        await cx.sleep(200);
        await this.log({ event: "focus", terminal: arg, before, after: focused() });
        return;
      }
      case "rewrite-file":
        await this.rewrite({ via: "file", cx });
        return;
      case "rewrite-set":
        await this.rewrite({ via: "set", cx });
        return;
      default:
        await this.log({ event: "unknown", command });
    }
  }

  // Rewrites the shown layout REWRITES times, each with a new root title, and
  // times how long until layout() reports the new title.
  async rewrite({ via, cx }) {
    const name = shared("layout");
    const path = `${appHome()}/layouts/${name}.json`;
    const times = [];
    for (let i = 0; i < REWRITES; i += 1) {
      const current = await readTextFile(path);
      const tree = JSON.parse(current);
      const marker = `probe-${via}-${Date.now()}-${i}`;
      tree.title = marker;
      // Odd rounds drop the last grid cell, even rounds put it back, so the
      // structure changes too, not only a field.
      const cells = findNode(tree, "cells");
      if (cells && !this.allCells) this.allCells = cells.children;
      if (cells) cells.children = i % 2 === 1 ? this.allCells.slice(0, -1) : this.allCells;
      const start = Date.now();
      if (via === "file") await writeTextFile(path, `${JSON.stringify(tree, null, 2)}\n`, current);
      else run("layout.set", { layout: tree });
      let applied = null;
      while (Date.now() - start < APPLY_TIMEOUT_MS) {
        if (layout()?.title === marker) {
          applied = Date.now() - start;
          break;
        }
        await cx.sleep(POLL_MS);
      }
      times.push(applied);
    }
    await this.log({ event: "rewrite", via, layout: name, times });
  }

  render() {
    if (this.isInteract) return renderInteract(this);
    const t = theme();
    const p = props() ?? {};
    const age = Math.round((Date.now() - this.born) / 1000);
    const agent = focused()?.agent ?? "-";
    return v_flex()
      .id("root")
      .size_full()
      .p(8)
      .gap(2)
      .bg(PART_COLORS[this.part] ?? t.surface)
      .overflow_hidden()
      .text_size(12)
      .text_color(t.foreground)
      .child(h_flex().gap(8)
        .child(div().font_semibold().child(`part ${this.part}`))
        .child(div().text_color(t.muted).child(`ticks ${this.ticks} · age ${age}s · events ${this.events.length}`))
        .child(div().text_color(t.muted).child(`agent ${agent} · agents ${agents().length} · last ${this.last || "-"}`)))
      .child(div().text_color(t.muted).child(JSON.stringify(p)));
  }
}
