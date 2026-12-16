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
}

// When each turn this session saw end, by its divider row's requestId; ends not yet claimed by a row.
export type TurnClocks = { byRow: Record<string, number>; unclaimed: number[] }

declare module 'claude-code' {
  interface PluginState {
    'gh44-conversation': {
      settings: Shaped<AgentSessionSettings>
      clocks: Shaped<TurnClocks>
    }
  }
}
