import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { TurnClocks } from '../types'
import {
  PROMPT_MARKERS,
  REPLY_MARKERS,
  getColorHex,
  getDefaultSettings,
  getOption,
  getPromptBackground,
  getReplyBackground,
  getSettingsPath,
  parseSettingsFile,
} from './agent-session.js'
import {
  DIVIDER_COLOR,
  NOISE_COLOR,
  getChipColors,
  getDividerText,
  getSpacer,
  getToolSummary,
  parseChildReport,
  unwrapMessage,
} from './conversation.js'

const NO_CLOCKS: TurnClocks = { byRow: {}, unclaimed: [] }
// Change a tag when its value's fields change: it declines what an earlier version stored.
const settingsAtom = atom({ plugin: 'gh44-conversation', key: 'settings' } as const, getDefaultSettings(), {
  shape: 'settings-1',
})
const clocksAtom = atom({ plugin: 'gh44-conversation', key: 'clocks' } as const, NO_CLOCKS, {
  shape: 'clocks-1',
})
// How often the settings file is checked for a change Omnia's ⚙ › Agent session made.
const POLL_MS = 1500
// A turn's end is given to the next divider row drawn within this time.
const CLAIM_WINDOW_MS = 15_000
const KEPT_CLOCKS = 500
// Wider than any pane: a rule or half-block row is cut to the width it gets.
const FILL_WIDTH = 512
const SHORT_RULE_WIDTH = 6
const EDGE_GLYPH = '▎'
const CHILD_GLYPH = '↳'
const NOTICE_GLYPH = '●'

const formatClock = (ms: number) => {
  try {
    return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  } catch {
    const date = new Date(ms)
    return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
  }
}

// The file as last read, so a poll that finds it unchanged does nothing.
let settingsText: string | null = null
let settingsMtime = -1

// Set at session start: hub/agent-session.json in the Herdr app's folder.
let settingsPath = ''

// Takes $ alone: the mod engine refuses $ inside an object.
async function loadSettings($: EngineInterface) {
  const path = settingsPath
  try {
    const { mtimeMs } = await $.fs.stat(path)
    if (mtimeMs === settingsMtime) return
    settingsMtime = mtimeMs
    const text = await $.fs.read(path)
    if (text === settingsText) return
    settingsText = text
    await update($, settingsAtom, () => parseSettingsFile(text))
  } catch {
    // No file yet, or it is being written: keep what is shown.
  }
}

export const register: Register = on => {
  // Divider rows given a turn's end since this module loaded; written to clocksAtom at each turn end.
  const claimed = new Map<string, number>()
  on('session.start', async ($, e, next) => {
    const appHome = (await $.env.get('HERDR_APP_HOME')) ?? `${(await $.env.get('HOME')) ?? ''}/.config/herdr-app`
    settingsPath = getSettingsPath(appHome)
    await loadSettings($)
    $.clock.every(POLL_MS, () => void loadSettings($))

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, clocksAtom, clocks => ({
      byRow: Object.fromEntries([...Object.entries(clocks.byRow), ...claimed].slice(-KEPT_CLOCKS)),
      unclaimed: [...clocks.unclaimed.filter(at => now - at < CLAIM_WINDOW_MS), now],
    }))

    return next(e)
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.props.isExpanded || e.surface !== 'terminal') {
      return next(e)
    }

    const s = await read($, settingsAtom)
    const { Box, Text } = $.ui.resolve(e)
    const promptBg = getPromptBackground(s)
    const replyBg = getReplyBackground(s)
    const fill = ({ glyph, color }: { glyph: string; color: string }) => (
      <Box width="100%" height={1} overflow="hidden">
        <Text color={color}>{glyph.repeat(FILL_WIDTH)}</Text>
      </Box>
    )
    const spacer = ({ lines, above, below }: { lines: number; above: string | null; below: string | null }) => {
      const gap = getSpacer({ lines, above, below })
      return (
        <Box flexDirection="column" width="100%">
          {gap.blankRows > 0 ? <Box height={gap.blankRows} /> : null}
          {gap.half ? fill(gap.half) : null}
        </Box>
      )
    }
    const turnRow = ({ band, row }: { band: string | null; row: ReturnType<typeof Box> }) => (
      <Box flexDirection="column" width="100%">
        {spacer({ lines: s.gap, above: null, below: band })}
        {row}
        {spacer({ lines: s.promptGap, above: band, below: replyBg })}
      </Box>
    )

    if (e.props.origin.kind === 'task-notification') {
      return turnRow({
        band: null,
        row: (
          <Box width="100%" flexDirection="row">
            <Text color={NOISE_COLOR}>{NOTICE_GLYPH} </Text>
            <Box flexGrow={1}>
              <Text color={NOISE_COLOR}>{e.props.text}</Text>
            </Box>
          </Box>
        ),
      })
    }

    const message = unwrapMessage(e.props.text)
    const report = parseChildReport(message.body)
    if (report) {
      const chip = getChipColors({ chip: s.chip, chipHex: getColorHex(s.chipColor), status: report.status })
      return turnRow({
        band: null,
        row: (
          <Box width="100%" flexDirection="row">
            <Text color={NOISE_COLOR}>{CHILD_GLYPH} </Text>
            <Box flexShrink={0}>
              <Text backgroundColor={chip.background} color={chip.text} bold>
                {` ${report.id} ${report.status} `}
              </Text>
            </Box>
            <Box flexGrow={1} paddingLeft={1}>
              <Text>{report.summary}</Text>
            </Box>
          </Box>
        ),
      })
    }
    // Another agent's words: an hc message, or one the engine names a sender for (a teammate, a session).
    const sender = message.from ?? e.props.from?.name ?? null
    if (sender !== null) {
      return turnRow({
        band: null,
        row: (
          <Box width="100%" flexDirection="row">
            <Box flexShrink={0}>
              <Text color={NOISE_COLOR}>
                {CHILD_GLYPH} {sender}{' '}
              </Text>
            </Box>
            <Box flexGrow={1}>
              <Text>{message.body}</Text>
            </Box>
          </Box>
        ),
      })
    }

    const markerHex = getColorHex(s.color)
    return turnRow({
      band: promptBg,
      row: (
        <Box width="100%" flexDirection="row" backgroundColor={promptBg ?? undefined}>
          {s.promptEdge === 'on' ? <Text color={markerHex}>{EDGE_GLYPH}</Text> : null}
          <Text color={markerHex} bold>
            {getOption({ options: PROMPT_MARKERS, value: s.prompt }).glyph}{' '}
          </Text>
          <Box flexGrow={1} paddingRight={1}>
            <Text bold>{e.props.text}</Text>
          </Box>
        </Box>
      ),
    })
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.isSummary) {
      return next(e)
    }

    const s = await read($, settingsAtom)
    const { Box, Text, Markdown } = $.ui.resolve(e)
    const replyBg = getReplyBackground(s)
    const markerHex = getColorHex(s.replyColor)
    const glyph = getOption({ options: REPLY_MARKERS, value: s.reply }).glyph ?? ''

    return (
      <Box width="100%" flexDirection="row" backgroundColor={replyBg ?? undefined} paddingBottom={1}>
        {s.replyEdge === 'on' ? (
          <Box flexShrink={0} borderStyle="quote" borderColor={markerHex} />
        ) : null}
        <Box flexShrink={0} width={2}>
          <Text color={markerHex}>{e.props.isFirstOfReply ? glyph : ''}</Text>
        </Box>
        <Box flexGrow={1} paddingRight={1}>
          <Markdown text={e.props.text} />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (e.props.isExpanded || e.props.isActive || e.props.isCallsOnly === false || e.surface !== 'terminal') {
      return next(e)
    }
    const summary = getToolSummary(e.props.calls)
    if (summary === null) {
      return next(e)
    }

    const s = await read($, settingsAtom)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box width="100%" backgroundColor={getReplyBackground(s) ?? undefined} paddingLeft={2} paddingBottom={1}>
        <Text color={NOISE_COLOR}>{summary}</Text>
      </Box>
    )
  })

  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    if (e.props.isExpanded || e.props.waitingFor || e.surface !== 'terminal') {
      return next(e)
    }

    const s = await read($, settingsAtom)
    const clocks = await read($, clocksAtom)
    const now = await $.clock.now()
    let endedAt = claimed.get(e.requestId) ?? clocks.byRow[e.requestId] ?? null
    if (endedAt === null) {
      const claimedEnds = new Set(claimed.values())
      endedAt = clocks.unclaimed.find(at => now - at < CLAIM_WINDOW_MS && !claimedEnds.has(at)) ?? null
      if (endedAt !== null) claimed.set(e.requestId, endedAt)
    }
    const text = getDividerText({
      word: e.props.word,
      durationMs: e.props.durationMs,
      clock: endedAt === null ? null : formatClock(endedAt),
      time: s.time,
    })
    const { Box, Text } = $.ui.resolve(e)
    const rule = (width?: number) => (
      <Box flexGrow={width ? 0 : 1} flexShrink={width ? 0 : 1} width={width} height={1} overflow="hidden">
        <Text color={DIVIDER_COLOR}>{'─'.repeat(width ?? FILL_WIDTH)}</Text>
      </Box>
    )
    const label = (
      <Box flexShrink={0} paddingLeft={s.divider === 'center' ? 1 : 0} paddingRight={1}>
        <Text color={NOISE_COLOR}>{text.label}</Text>
      </Box>
    )
    const right = text.right ? (
      <Box flexShrink={0} paddingLeft={1}>
        <Text color={NOISE_COLOR}>{text.right}</Text>
      </Box>
    ) : null

    switch (s.divider) {
      case 'full':
        return (
          <Box width="100%" flexDirection="row">
            {label}
            {rule()}
            {right}
          </Box>
        )
      case 'short':
        return (
          <Box width="100%" flexDirection="row">
            {label}
            {rule(SHORT_RULE_WIDTH)}
            <Box flexGrow={1} />
            {right}
          </Box>
        )
      case 'center':
        return (
          <Box width="100%" flexDirection="row">
            {rule()}
            {label}
            {rule()}
            {right}
          </Box>
        )
      default: {
        const unknown: never = s.divider
        return unknown
      }
    }
  })
}
