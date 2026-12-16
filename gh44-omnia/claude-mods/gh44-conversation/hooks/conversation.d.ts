// Types for conversation.js.
export type ChildStatus = 'done' | 'blocked' | 'needs-permission'
export type ChildReport = { name: string; id: string; status: ChildStatus; summary: string }
export type GroupCall = { tool: string; isErrored: boolean; isInterrupted: boolean; isRunning: boolean }

export const NOISE_COLOR: string
export const DIVIDER_COLOR: string
export function unwrapMessage(text: string): { from: string | null; body: string }
export function parseChildReport(body: string): ChildReport | null
export function getChipColors(params: { chip: 'single' | 'status'; chipHex: string; status: ChildStatus }): { background: string; text: string }
export type Half = { band: string | null; edge: string | null }
export type Cell = { glyph: string; color: string | null; background: string | null }
export type HalfRow = Cell & { edgeCell: Cell | null; corner: Cell | null }
export function getClosingHalves(params: { gap: number; band: string | null; replyBand: string | null; replyEdge: string | null }): Half[]
export function getHalvesAbove(params: { gap: number; band: string | null; edge: string | null; replyBand: string | null }): Half[]
export function getHalvesBelow(params: {
  promptGap: number
  band: string | null
  edge: string | null
  replyBand: string | null
  replyEdge: string | null
}): Half[]
export function getEdgeCell(params: { top: Half; bottom: Half }): Cell | null
export function getCornerCell(params: { top: string | null; bottom: string | null; prev: string | null; next: string | null }): Cell | null
export function packHalves(params: { halves: Half[]; before?: string | null; after?: string | null; isRounded?: boolean }): HalfRow[]
export type PilotState = 'working' | 'done'
export function getPilotHead(state: PilotState): { glyph: string; color: string; background: string }
export function formatDuration(ms: number): string
export function getToolSummary(calls: readonly GroupCall[]): string | null
export function getDividerText(params: { word: string; durationMs: number; clock: string | null; time: 'inline' | 'right' }): {
  label: string
  right: string | null
}
