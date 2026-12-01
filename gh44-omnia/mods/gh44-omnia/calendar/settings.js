// The settings' Calendar section: the secret ICS address the Brain watcher reads my calendar with,
// the calendar behind it, and my email (so events I declined stay out).
import { div } from "gpui-kit";
import { h_flex, InputState, Input } from "gpui-base";
import { theme, notify } from "herdr";
import { palette, stop } from "../ui.js";
import { bay, button, statusLine, fieldBox, linkLine } from "../controls.js";
import { loadBrainConfig, loadCalendarInfo, saveCalendarUrl, removeCalendarUrl, saveCalendarEmail } from "../data.js";

/** @typedef {"calendarUrl" | "calendarEmail"} CalendarInputId */

const GOOGLE_HELP_URL = "https://support.google.com/calendar/answer/37648";

export class CalendarSettings {
  /**
   * @param {{
   *   trackFocus: (params: { input: import("gpui-base").InputState, id: CalendarInputId }) => void,
   *   isFocused: (id: CalendarInputId) => boolean,
   *   onUrlChange: () => void,
   * }} host
   */
  constructor(host) {
    this.host = host;
    /** @type {{ status: "idle" | "checking" | "connected" | "missing" | "failed", name?: string | null, eventCount?: number, message?: string }} */
    this.calendar = { status: "idle" };
    /** @type {{ status: "idle" | "saving" | "failed", message?: string }} */
    this.urlSave = { status: "idle" };
    /** @type {{ status: "idle" | "saving" | "saved" | "failed", message?: string }} */
    this.emailSave = { status: "idle" };
    this.urlInput = InputState.new({ placeholder: "https://calendar.google.com/calendar/ical/…/basic.ics" });
    this.urlInput.set_masked(true);
    this.urlInput.on("submit", (_e, cx) => this.handleSaveUrl(cx));
    host.trackFocus({ input: this.urlInput, id: "calendarUrl" });
    this.emailInput = InputState.new({ placeholder: "you@company.com" });
    this.emailInput.on("submit", (_e, cx) => this.handleSaveEmail(cx));
    host.trackFocus({ input: this.emailInput, id: "calendarEmail" });
  }

  // The calendar behind the saved address and my email, read again each time the section opens.
  /** @param {import("gpui-kit").Context} cx */
  open(cx) {
    if (this.calendar.status === "checking") return;
    this.calendar = { status: "checking" };
    cx.spawn(async (cx) => {
      const [r, config] = await Promise.all([loadCalendarInfo(), loadBrainConfig()]);
      this.emailInput.set_value(config.calendarEmail ?? "");
      this.calendar = toCalendarState(r);
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleSaveUrl(cx) {
    const url = this.urlInput.value();
    if (!url.trim() || this.urlSave.status === "saving") return;
    this.urlSave = { status: "saving" };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await saveCalendarUrl(url);
      if (r.status === "success") {
        this.urlSave = { status: "idle" };
        this.urlInput.set_value("");
        this.calendar = { status: "connected", name: r.name, eventCount: r.eventCount };
        this.host.onUrlChange();
      } else {
        this.urlSave = { status: "failed", message: r.message ?? "This address gave no calendar" };
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleRemoveUrl(cx) {
    cx.spawn(async (cx) => {
      const r = await removeCalendarUrl();
      if (r.status === "success") {
        this.calendar = { status: "missing" };
        this.host.onUrlChange();
      } else {
        notify({ title: "Could not remove the calendar address", body: r.message, level: "warning" });
      }
      cx.notify();
    });
  }

  /** @param {import("gpui-kit").Context} cx */
  handleSaveEmail(cx) {
    if (this.emailSave.status === "saving") return;
    this.emailSave = { status: "saving" };
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await saveCalendarEmail(this.emailInput.value());
      this.emailSave = r.status === "success" ? { status: "saved" } : { status: "failed", message: r.message };
      cx.notify();
    });
  }

  /** @returns {ReturnType<typeof bay>[]} */
  groups() {
    return [
      bay({
        title: "Calendar address",
        description: "Your calendar's secret address in iCal format: Google › Settings › your calendar › Secret address in iCal format, or an Outlook published ICS link. It gives read access to your whole calendar: it stays on this machine, readable only by you. Only event titles and descriptions go to the model you picked in ⚙ General › AI, never who is invited.",
        children: this.calendarRows(),
      }),
      bay({
        title: "Your email",
        description: "Optional. The email your calendar invites you with, so events you declined stay out of the Calendar tab.",
        children: this.emailField(),
      }),
    ];
  }

  calendarRows() {
    const t = theme();
    const calendar = this.calendar;
    switch (calendar.status) {
      case "idle":
      case "checking": return [statusLine({ id: "calendar-checking", tone: "checking", text: "Reading the calendar…" })];
      case "connected": return [statusLine({
        id: "calendar-connected", tone: "connected", text: `Reading ${calendar.name ?? "your calendar"} · ${calendar.eventCount ?? 0} events`,
        action: button({ id: "calendar-remove", label: "Remove", onClick: (cx) => this.handleRemoveUrl(cx) }),
      })];
      case "missing": return this.urlField();
      case "failed": return [
        div().text_size(11.5).text_color(palette(t).warning).child(`Could not read the calendar: ${calendar.message ?? "unknown error"}`),
        h_flex().gap(6).child(button({ id: "calendar-remove-failed", label: "Remove the address", onClick: (cx) => this.handleRemoveUrl(cx) })),
        ...this.urlField(),
      ];
      default: {
        /** @type {never} */
        const unknownStatus = calendar.status;
        return unknownStatus;
      }
    }
  }

  // [https://…•••• ] [Save], why an address was turned down, and where to find one.
  urlField() {
    const t = theme();
    const isSaving = this.urlSave.status === "saving";
    return [
      h_flex().flex_none().gap(6).items_center().on_mouse_down("left", stop)
        .child(div().flex_1().min_w(0).child(fieldBox({
          id: "calendar-url", isFocused: this.host.isFocused("calendarUrl"), input: Input.new(this.urlInput).flex_1().text_size(12).text_color(t.foreground),
        })))
        .child(button({ id: "calendar-url-save", label: isSaving ? "Checking…" : "Save", variant: isSaving ? "busy" : "primary", onClick: (cx) => this.handleSaveUrl(cx) })),
      ...(this.urlSave.status === "failed" ? [div().text_size(11.5).text_color(palette(t).danger).child(this.urlSave.message ?? "")] : []),
      linkLine({ id: "calendar-google-link", label: "Find the secret address in Google Calendar ↗", url: GOOGLE_HELP_URL }),
    ];
  }

  // [you@company.com] [Save]
  emailField() {
    const t = theme();
    const isSaving = this.emailSave.status === "saving";
    const label = isSaving ? "Saving…" : this.emailSave.status === "saved" ? "Saved" : "Save";
    return [
      h_flex().flex_none().gap(6).items_center().on_mouse_down("left", stop)
        .child(div().flex_1().min_w(0).child(fieldBox({
          id: "calendar-email", isFocused: this.host.isFocused("calendarEmail"), input: Input.new(this.emailInput).flex_1().text_size(12).text_color(t.foreground),
        })))
        .child(button({ id: "calendar-email-save", label, variant: isSaving ? "busy" : "normal", onClick: (cx) => this.handleSaveEmail(cx) })),
      ...(this.emailSave.status === "failed" ? [div().text_size(11.5).text_color(palette(t).danger).child(this.emailSave.message ?? "")] : []),
    ];
  }
}

/** @param {{ status: string, name?: string | null, eventCount?: number, reason?: string, message?: string }} r @returns {CalendarSettings["calendar"]} */
function toCalendarState(r) {
  if (r.status === "success") return { status: "connected", name: r.name ?? null, eventCount: r.eventCount ?? 0 };
  return r.reason === "missing" ? { status: "missing" } : { status: "failed", message: r.message };
}
