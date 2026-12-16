// Types for agent-session.js, a copy of gh44-omnia/mods/gh44-omnia/agent-session.js.
import type { AgentSessionSettings, BackgroundId, ColorId } from '../types'

export type SettingOption = { value: string | number; label: string; glyph?: string; hex?: string }
export type PresetId = 'quiet' | 'balanced' | 'clear'

export const PALETTE: SettingOption[]
export const PROMPT_MARKERS: SettingOption[]
export const REPLY_MARKERS: SettingOption[]
export const PRESET_IDS: PresetId[]
export function getDefaultSettings(): AgentSessionSettings
export function sanitizeSettings(saved: unknown): AgentSessionSettings
export function getPresetId(settings: AgentSessionSettings): PresetId | 'custom'
export function getSettingsPath(appHome: string): string
export function parseSettingsFile(text: string | null | undefined): AgentSessionSettings
export function formatSettingsFile(settings: AgentSessionSettings): string
export function getOption(params: { options: SettingOption[]; value: unknown }): SettingOption
export function getColorHex(value: ColorId | string): string
export function mixColors(params: { color: string; base: string; share: number }): string
export function getPromptBackground(settings: AgentSessionSettings): string | null
export function getReplyBackground(settings: AgentSessionSettings): string | null
export type OtherRowColors = { text: string; from: string; marker: string }
export const OTHER_ROW_COLORS: OtherRowColors
export function getOtherRowChip(params: { background: string; text: string }): { background: string; text: string }
export type { BackgroundId }
