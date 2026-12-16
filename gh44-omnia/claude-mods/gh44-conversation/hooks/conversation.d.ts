// Types for conversation.js.
export type ChildStatus = 'done' | 'blocked' | 'needs-permission'
export type ChildReport = { name: string; id: string; status: ChildStatus; summary: string }
export type GroupCall = { tool: string; isErrored: boolean; isInterrupted: boolean; isRunning: boolean }

export const NOISE_COLOR: string
export const DIVIDER_COLOR: string
export function unwrapMessage(text: string): { from: string | null; body: string }
export function parseChildReport(body: string): ChildReport | null
export function getChipColors(params: { chip: 'single' | 'status'; chipHex: string; status: ChildStatus }): { background: string; text: string }
export type Half = string | null
export type HalfRow = { glyph: ' ' | '▀' | '▄'; color: string | null; background: string | null }
export function getHalvesAbove(params: { gap: number; band: Half }): Half[]
export function getHalvesBelow(params: { promptGap: number; band: Half; replyBand: Half }): Half[]
export function packHalves(halves: Half[]): HalfRow[]
export function formatDuration(ms: number): string
export function getToolSummary(calls: readonly GroupCall[]): string | null
export function getDividerText(params: { word: string; durationMs: number; clock: string | null; time: 'inline' | 'right' }): {
  label: string
  right: string | null
}
