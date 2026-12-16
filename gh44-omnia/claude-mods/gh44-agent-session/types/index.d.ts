export type ColorId = 'neutral' | 'slate' | 'accent' | 'orange' | 'amber' | 'green' | 'teal' | 'blue' | 'violet' | 'pink'
export type BackgroundId = 'none' | 'faint' | 'soft' | 'accent'
export type PlaceId = 'band' | 'strip' | 'top' | 'hidden'
export type ToneId = 'normal' | 'dim' | 'faint'

export type AgentSessionSettings = {
  prompt: string
  color: ColorId
  promptBg: BackgroundId
  promptEdge: 'off' | 'on'
  reply: string
  replyColor: ColorId
  tint: BackgroundId
  replyEdge: 'off' | 'on'
  time: 'inline' | 'right'
  chip: 'single' | 'status'
  chipColor: ColorId
  agents: PlaceId
  agentsTone: ToneId
  notices: PlaceId
  noticesTone: ToneId
  toolFirst: 'plain' | 'marker' | 'hidden'
  promptGap: number
  gap: number
}

// When each turn this session saw end, by its divider row's requestId; ends not yet claimed by a row.
export type TurnClocks = { byRow: Record<string, number>; unclaimed: number[] }

// The main loop's running turn: when it started (null between turns), the prompt it runs, whether
// a step of it has landed in the transcript, the reply text the current step has streamed so far,
// and the loading row's frame.
export type RunningTurn = { startedAt: number | null; text: string; hasText: boolean; stream: string; frame: number; tail: string | null }

// The tool calls that opened their reply, by id: their summary row carries the reply's dim marker.
declare module 'claude-code' {
  interface PluginState {
    'gh44-agent-session': {
      settings: Shaped<AgentSessionSettings>
      clocks: Shaped<TurnClocks>
      turn: Shaped<RunningTurn>
      firstTools: Shaped<string[]>
      openEnds: Shaped<string[]>
      joined: Shaped<string[]>
    }
  }
}
