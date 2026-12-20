// Spike 0.2 probe (C3a, C5, exec costs). Open with `herdr-app do mod.open '{"name":"desk-data-probe"}'`.
// It logs, with Date.now(), every render where a watched terminal's (label desk.spike=c10) status or report changed,
// as agents() and terminals() show it, and writes the log to <appHome>/hub/desk-data-probe.json.
// In init it also times exec calls (true, hc ls, hc connect through sh) and checks whether a
// long exec (doc-wait.mjs) blocks other exec calls.
import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { agents, terminals, theme, themes, exec, hc, appHome, checking, writeTextFile } from "herdr";

const WATCH_LABEL = "desk.spike";
const WATCH_VALUE = "c10";
const PROBE_THEME = "desk-probe-c5";
const LOG_FILE = "hub/desk-data-probe.json";
const DOC_WAIT = "/Users/gentrithalili/.herdr/worktrees/gh44-omnia/omnia-v2/docs/redesign/spikes/data/doc-wait.mjs";
const RUNS = 5;
const DOC_WAIT_TIMEOUT_MS = 20_000;

const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];

const timeCalls = async (call) => {
  const all = [];
  for (let i = 0; i < RUNS; i += 1) {
    const start = Date.now();
    await call();
    all.push(Date.now() - start);
  }
  return { median: median(all), all };
};

export default class Probe extends View {
  init(props, cx) {
    this.log = [];
    this.renders = 0;
    this.last = "";
    this.written = null;
    this.results = {};
    if (checking()) return;
    cx.spawn(async (cx) => {
      this.results.execTrue = await timeCalls(() => exec("true"));
      this.results.hcLs = await timeCalls(() => hc(["ls", "--json"]));
      const request = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "doc.get", params: { name: "omnia.probe" } });
      this.results.hcConnectDocGet = await timeCalls(() =>
        exec("sh", ["-c", 'printf "%s\\n" "$1" | hc connect', "sh", request]));
      const sample = await exec("sh", ["-c", 'printf "%s\\n" "$1" | hc connect', "sh", request]);
      this.results.hcConnectSample = sample.stdout.trim();
      // Is exec concurrent? Start a long doc-wait, then time short execs while it waits.
      const waitStart = Date.now();
      const waiting = exec("node", [DOC_WAIT, "omnia.probe", "", String(DOC_WAIT_TIMEOUT_MS)], { timeout: DOC_WAIT_TIMEOUT_MS + 5000 })
        .then((result) => {
          this.results.docWait = { returnedAt: Date.now(), afterMs: Date.now() - waitStart, code: result.code, stdout: result.stdout.trim() };
          this.flush();
          cx.notify();
        });
      this.results.execTrueDuringWait = await timeCalls(() => exec("true"));
      this.results.docWaitStartedAt = waitStart;
      this.flush();
      cx.notify();
      await waiting;
    });
  }

  flush() {
    if (checking()) return;
    const text = JSON.stringify({ renders: this.renders, results: this.results, log: this.log }, null, 1);
    const path = `${appHome()}/${LOG_FILE}`;
    const expected = this.written;
    this.written = text;
    void writeTextFile(path, text, expected).catch((error) => {
      this.results.writeError = String(error);
    });
  }

  render(cx) {
    this.renders += 1;
    const watched = terminals().filter((t) => t.labels?.[WATCH_LABEL] === WATCH_VALUE);
    const allAgents = agents();
    const snapshot = JSON.stringify(watched.map((terminal) => {
      const agent = allAgents.find((a) => a.address === terminal.address);
      return {
        address: terminal.address,
        name: terminal.name,
        agent: agent ? { status: agent.status, since: agent.since, app: agent.app, pane: agent.pane } : null,
        terminal: { status: terminal.status, report: terminal.report, report_label: terminal.labels?.["omnia.report"] ?? null },
      };
    }));
    if (snapshot !== this.last) {
      this.last = snapshot;
      if (this.log.length === 0 && watched[0]) this.results.terminalKeys = Object.keys(watched[0]).sort();
      this.log.push({ at: Date.now(), watched: JSON.parse(snapshot) });
      const colors = theme();
      const probeTheme = themes().find((t) => t.name === PROBE_THEME);
      this.results.c5 = {
        themeKeys: Object.keys(colors).filter((k) => !k.startsWith("ansi")).sort(),
        needs_you: colors.needs_you ?? null,
        probeThemeNeedsYou: probeTheme ? probeTheme.colors.needs_you ?? null : "theme not listed",
        probeThemeKeys: probeTheme ? Object.keys(probeTheme.colors).filter((k) => !k.startsWith("ansi")).sort() : null,
      };
      this.flush();
    }
    const t = theme();
    return v_flex()
      .size_full()
      .p(12)
      .gap(4)
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(12)
      .child(div().child(`desk-data-probe · renders ${this.renders} · changes ${this.log.length}`))
      .child(div().text_color(t.muted).child(this.last.slice(0, 300)));
  }
}
