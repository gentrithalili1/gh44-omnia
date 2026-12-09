// A machine's header in the spaces list: fold chevron, icon, name, connected dot, the rebuilt
// machine's Connect, and the login guidance. Methods of the Spaces view (main.js), mixed into its prototype.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { run, openOverlay, hc, shared } from "herdr";
import { familyIcon } from "./crewIcon.js";
import { SHARED_KEYS } from "./stores.js";
import { getMachineLabel } from "./machineNames.js";
import { RECONNECTING_STORE, FOLDED_STORE, icon, chromeIcon, MONO_FONT, RAIL_CELL, isCrewOn } from "./spaceParts.js";

export const machineHeader = {
  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  },

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem(RECONNECTING_STORE, JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem(RECONNECTING_STORE, JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folded.delete(name);
        localStorage.setItem(FOLDED_STORE, JSON.stringify([...this.folded]));
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem(RECONNECTING_STORE, JSON.stringify(this.reconnecting));
      this.refreshMachines(cx, { isAfterChange: true });
      cx.notify();
    });
  },

  /** @param {{ t: any, m: string | null, collapsed: boolean, machine: any, repair: any, connected: boolean, rebuilt: boolean, login: string | null, folded: boolean }} params */
  machineHead({ t, m, collapsed, machine, repair, connected, rebuilt, login, folded }) {
    const machineIcon = isCrewOn() ? familyIcon(t, { kind: m ? "remote" : "machine", tier: "header", isActive: connected }) : svg(icon(m ? "server" : "laptop")).size(13).flex_none().text_color(t.dim);
    const label = getMachineLabel({ names: shared(SHARED_KEYS.machineNames), machine: m });
    const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.background).bg(connected ? t.ansi2 : t.dim);
    // A machine's header: fold chevron, its icon, its name (the address beside a given name),
    // connected dot. Click folds; right-click: New space, New agent and Rename machine.
    return h_flex().id(`machine-${m ?? "local"}`).h(26).mt(2).flex_none().px(collapsed ? 0 : 8).pl(collapsed ? 0 : 10).gap(7).items_center().rounded(6)
      .text_size(12).text_color(t.muted)
      .when(collapsed, el => el.w(RAIL_CELL).justify_center().hover(s => s.bg(t.hover)).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : m ? `${label.name} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}` : label.name))
      .when(!collapsed, el => el.hover(s => s.bg(t.hover)))
      .cursor_pointer()
      .on_mouse_down("right", () => this.openMachineMenu(m))
      .on_click((_e, cx) => {
        if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
        folded ? this.folded.delete(m) : this.folded.add(m);
        localStorage.setItem(FOLDED_STORE, JSON.stringify([...this.folded]));
        cx.notify();
      })
      .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
        .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
        .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
      .when(collapsed, el => el.child(div().relative().flex_none().child(machineIcon).when(Boolean(m), el => el.child(badge))))
      .when(!collapsed, el => el
        .child(svg(icon(folded ? "chevron-right" : "chevron")).size(12).flex_none().text_color(t.unknown))
        .child(machineIcon)
        .child(div().flex_initial().min_w(0).truncate().font_semibold().child(label.name))
        .when(Boolean(label.host), el => el.child(div().flex_none().max_w(110).truncate().font_family(MONO_FONT).text_size(11).text_color(t.unknown).child(label.host ?? "")))
        .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.unknown))
        .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
        .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
          .child(div().max_w(120).truncate().child(repair?.error || "rebuilt ·"))
          .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
            .hover(s => s.text_color(t.foreground))
            .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
            .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
            .child(repair?.busy ? "Connecting…" : "Connect"))))
        .child(div().flex_1()));
  },

  // The row under an empty machine: New space there.
  /** @param {{ t: any, m: string | null, collapsed: boolean }} params */
  machineEmpty({ t, m, collapsed }) {
    return h_flex().id(`machine-new-${m ?? "local"}`).h(26).flex_none().px(collapsed ? 0 : 28).gap(7).items_center().rounded(6)
      .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => run("space.new", { machine: m ?? "" }))
      .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m ?? "this computer"}`)
        .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
          .child(svg(chromeIcon("plus")).size(10))))
      .when(!collapsed, el => el.child(svg(chromeIcon("plus")).size(12)).child("New space there"));
  },

  // Under a machine that needs a login: the command to run, with Copy.
  /** @param {{ t: any, m: string | null, collapsed: boolean, login: string | null }} params */
  machineLoginGuidance({ t, m, collapsed, login }) {
    return !collapsed && login ? [v_flex().px(16).pb(6).gap(3).flex_none()
      .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
      .child(h_flex().gap(5).items_center()
        .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
        .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
          .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
          .child(this.copiedLogin === login ? "Copied" : "Copy")))] : [];
  },
};
