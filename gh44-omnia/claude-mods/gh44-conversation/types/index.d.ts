export type ColorId = 'neutral' | 'slate' | 'accent' | 'orange' | 'amber' | 'green' | 'teal' | 'blue' | 'violet' | 'pink'
export type BackgroundId = 'none' | 'faint' | 'soft' | 'accent'

export type AgentSessionSettings = {
  prompt: string
  color: ColorId
  promptBg: BackgroundId
  promptEdge: 'off' | 'on'
  reply: string
  replyColor: ColorId
  tint: BackgroundId
  replyEdge: 'off' | 'on'
  divider: 'full' | 'short' | 'center'
  time: 'inline' | 'right'
  chip: 'single' | 'status'
  chipColor: ColorId
  promptGap: number
  gap: number
  corners: 'square' | 'rounded'
}

// When each turn this session saw end, by its divider row's requestId; ends not yet claimed by a row.
export type TurnClocks = { byRow: Record<string, number>; unclaimed: number[] }

// The main loop's running turn: when it started (null between turns), the prompt it runs, whether
// a step of it has landed in the transcript, the reply text the current step has streamed so far,
// and the loading row's frame.
export type RunningTurn = { startedAt: number | null; text: string; hasOutput: boolean; stream: string; frame: number }

declare module 'claude-code' {
  interface PluginState {
    'gh44-conversation': {
      settings: Shaped<AgentSessionSettings>
      clocks: Shaped<TurnClocks>
      turn: Shaped<RunningTurn>
    }
  }
}
