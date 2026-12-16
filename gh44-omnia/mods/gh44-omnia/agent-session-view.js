// ⚙ › Agent session: how Claude Code draws the conversation in Herdr panes. A preset, then the Prompt,
// Reply, Child messages and Spacing rows of the decision grid. Each change is written to
// hub/agent-session.json at once; the gh44-conversation Claude Code mod reads it within 2 seconds.
import { h_flex, SliderState } from "gpui-base";
import { appHome, exec, readTextFile, writeTextFile, notify } from "herdr";
import { bay, controlRow, selectButton, segmented, slider, listTag } from "./controls.js";
import {
  SETTING_GROUPS, PALETTE, PRESETS, PRESET_IDS, getDefaultSettings, getPresetId, getPresetSettings, setSetting, isColorShown, getOption, MAX_LINES,
  getColorHex, getSettingsPath, parseSettingsFile, formatSettingsFile,
} from "./agent-session.js";

/** @typedef {import("./agent-session.js").AgentSessionSettings} AgentSessionSettings */
/** @typedef {import("./agent-session.js").SettingRow} SettingRow */
/** @typedef {import("./controls.js").OptionMark} OptionMark */
/** @typedef {import("./agent-session.js").SettingOption} SettingOption */
/** @typedef {{ store: string, title: string, value: string, options: { value: string, label: string, mark?: OptionMark }[], isPlain: boolean, anchor: import("./ui.js").Anchor | null, apply: (value: unknown) => void }} SettingSelect */

const SELECT_STORE_PREFIX = "omnia.agentSessionSelect.";
const CUSTOM_LABEL = "Custom mix";
const INTRO = "How Claude Code draws the conversation in Herdr panes: prompt and reply bands, a divider after each turn, chips for child reports. Durations, tool summaries and background-command lines are always dimmed.";
const COLOR_TITLE = "Color";

// A color option leads with its dot; a marker option with its glyph, in the row's color.
/** @param {{ option: SettingOption, color: string }} params @returns {OptionMark} */
const getMarkerMark = ({ option, color }) => ({ kind: "glyph", text: option.glyph ?? "", color });
/** @param {SettingOption} option @returns {OptionMark} */
const getColorMark = (option) => ({ kind: "dot", color: option.hex ?? "" });

export class AgentSessionView {
  /** @param {{ openSettingSelect: (params: SettingSelect) => void }} host */
  constructor({ openSettingSelect }) {
    this.openSettingSelect = openSettingSelect;
    /** @type {AgentSessionSettings} */
    this.settings = getDefaultSettings();
    // Saves run one after another, so a quick second click never writes over the first.
    /** @type {Promise<void>} */
    this.saving = Promise.resolve();
    // One slider state per spacing row, made once: a drag writes to it, and each new step is saved.
    /** @type {Map<keyof AgentSessionSettings, import("gpui-base").SliderState>} */
    this.sliders = new Map(SETTING_GROUPS.flatMap((g) => g.rows).filter((row) => row.isSlider).map((row) => {
      const state = SliderState.new({ min: 0, max: MAX_LINES, step: 1, value: Number(this.settings[row.key]) });
      state.on("change", (value, cx) => {
        this.set({ key: row.key, value });
        cx.notify();
      });
      return [row.key, state];
    }));
  }

  // Read again each time the section opens: another window or a hand edit may have changed it.
  /** @param {import("gpui-kit").Context} cx */
  load(cx) {
    cx.spawn(async (cx) => {
      this.settings = parseSettingsFile(await readTextFile(getSettingsPath(appHome())));
      cx.notify();
    });
  }

  /** @param {AgentSessionSettings} settings */
  save(settings) {
    this.settings = settings;
    const path = getSettingsPath(appHome());
    const text = formatSettingsFile(settings);
    this.saving = this.saving.then(async () => {
      try {
        await exec("mkdir", ["-p", `${appHome()}/hub`]);
        await writeTextFile(path, text, await readTextFile(path));
      } catch (error) {
        notify({ title: "Could not save the Agent session settings", body: String(error), level: "warning" });
      }
    });
  }

  /** @param {{ key: keyof AgentSessionSettings, value: unknown }} params */
  set({ key, value }) {
    // A slider reports every pixel of a drag: only a new step is saved.
    if (this.settings[key] === value) return;
    const next = setSetting({ settings: this.settings, key, value });
    if (next !== this.settings) this.save(next);
  }

  /** @param {{ id: string, title: string, key: keyof AgentSessionSettings, options: SettingOption[], getMark: (option: SettingOption) => OptionMark }} params */
  select({ id, title, key, options, getMark }) {
    const picked = getOption({ options, value: this.settings[key] });
    return selectButton({
      id: `agent-session-${id}`, text: picked.label, mark: getMark(picked),
      onOpen: ({ anchor }) => this.openSettingSelect({
        store: `${SELECT_STORE_PREFIX}${id}`, title, value: String(this.settings[key]), anchor, isPlain: true,
        options: options.map((o) => ({ value: String(o.value), label: o.label, mark: getMark(o) })),
        apply: (value) => {
          const option = options.find((o) => String(o.value) === value);
          if (option && option.value !== this.settings[key]) this.set({ key, value: option.value });
        },
      }),
    });
  }

  /** @param {{ groupName: string, row: SettingRow }} params */
  rowControl({ groupName, row }) {
    const s = this.settings;
    const id = String(row.key);
    const colorKey = row.colorKey;
    const markerColor = colorKey ? getColorHex(s[colorKey]) : getColorHex("neutral");
    const sliderState = this.sliders.get(row.key);
    if (sliderState) {
      // A preset or another window may have moved the value: the knob follows the settings.
      if (sliderState.value() !== s[row.key]) sliderState.set_value(Number(s[row.key]));
      return slider({ id: `agent-session-${id}`, state: sliderState, valueText: String(s[row.key]) });
    }
    const main = row.isMarker
      ? this.select({
        id, title: `${groupName} marker`, key: row.key, options: row.options,
        getMark: (option) => getMarkerMark({ option, color: markerColor }),
      })
      : segmented({
        id: `agent-session-${id}`, picked: String(s[row.key]),
        options: row.options.map((o) => ({ id: String(o.value), label: o.label })),
        onPick: (value) => this.set({ key: row.key, value: row.options.find((o) => String(o.value) === value)?.value }),
      });
    if (!colorKey || !isColorShown({ settings: s, row })) return main;
    return h_flex().gap(6).items_center()
      .child(main)
      .child(this.select({ id: String(colorKey), title: `${groupName} ${COLOR_TITLE.toLowerCase()}`, key: colorKey, options: PALETTE, getMark: getColorMark }));
  }

  groups() {
    const presetId = getPresetId(this.settings);
    return [
      bay({
        title: "Agent session", description: INTRO,
        children: [controlRow({
          id: "agent-session-preset", label: "Preset", help: null,
          control: h_flex().gap(6).items_center()
            .when(presetId === "custom", (el) => el.child(listTag({ kind: "repo", text: CUSTOM_LABEL, isDim: true })))
            .child(segmented({
              id: "agent-session-presets", picked: presetId,
              options: PRESET_IDS.map((id) => ({ id, label: PRESETS[id].name })),
              onPick: (id) => this.save(getPresetSettings(id)),
            })),
        })],
      }),
      ...SETTING_GROUPS.map((group) => bay({
        title: group.name,
        children: group.rows.map((row) => controlRow({
          id: `agent-session-${String(row.key)}`, label: row.label, help: row.unit ?? null,
          control: this.rowControl({ groupName: group.name, row }),
        })),
      })),
    ];
  }
}
