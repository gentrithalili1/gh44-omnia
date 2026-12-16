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
  getHalvesAbove,
  getHalvesBelow,
  getToolSummary,
  packHalves,
  parseChildReport,
  unwrapMessage,
} from './conversation.js'
import type { Half } from './conversation.js'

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
// Bands stop one column short of the right edge: Herdr paints a row that spans the whole width
// into the terminal padding and the pane header.
const BAND_GAP = 1
// Text inside a band, and rows without one, start this far in.
const ROW_INSET = 2
const MARKER_WIDTH = 2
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
// When each divider row's turn ended, by the row's requestId: claimed while drawing, kept in
// clocksAtom by the next poll so a reload or a redraw shows the same time.
const claimed = new Map<string, number>()
let keptClaims = 0

// Takes $ alone: the mod engine refuses $ inside an object.
async function loadSettings($: EngineInterface) {
  try {
    const { mtimeMs } = await $.fs.stat(settingsPath)
    if (mtimeMs === settingsMtime) return
    settingsMtime = mtimeMs
    const text = await $.fs.read(settingsPath)
    if (text === settingsText) return
    settingsText = text
    await update($, settingsAtom, () => parseSettingsFile(text))
  } catch {
    // No file yet, or it is being written: keep what is shown.
  }
}

async function keepClaims($: EngineInterface) {
  if (claimed.size === keptClaims) return
  keptClaims = claimed.size
  await update($, clocksAtom, clocks => ({
    byRow: Object.fromEntries([...Object.entries(clocks.byRow), ...claimed].slice(-KEPT_CLOCKS)),
    unclaimed: clocks.unclaimed,
  }))
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const appHome = (await $.env.get('HERDR_APP_HOME')) ?? `${(await $.env.get('HOME')) ?? ''}/.config/herdr-app`
    settingsPath = getSettingsPath(appHome)
    await loadSettings($)
    $.clock.every(POLL_MS, () => {
      void loadSettings($)
      void keepClaims($)
    })

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    await update($, clocksAtom, clocks => ({
      byRow: clocks.byRow,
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
    const halfRows = (halves: Half[]) => (
      <Box flexDirection="column" width="100%">
        {packHalves(halves).map(row => (
          <Box marginRight={BAND_GAP} height={1} overflow="hidden" backgroundColor={row.background ?? undefined}>
            <Text color={row.color ?? undefined}>{row.glyph.repeat(FILL_WIDTH)}</Text>
          </Box>
        ))}
      </Box>
    )
    const turnRow = ({ band, row }: { band: string | null; row: ReturnType<typeof Box> }) => (
      <Box flexDirection="column" width="100%">
        {halfRows(getHalvesAbove({ gap: s.gap, band }))}
        {row}
        {halfRows(getHalvesBelow({ promptGap: s.promptGap, band, replyBand: replyBg }))}
      </Box>
    )
    // A row of quiet words: a glyph, then the text wrapping under itself.
    const quietRow = ({ glyph, lead, body }: { glyph: string; lead: string | null; body: string }) => (
      <Box width="100%" flexDirection="row" paddingLeft={ROW_INSET} paddingRight={ROW_INSET}>
        <Box flexShrink={0}>
          <Text color={NOISE_COLOR}>
            {glyph} {lead === null ? '' : `${lead} `}
          </Text>
        </Box>
        <Box flexGrow={1}>
          <Text color={lead === null ? NOISE_COLOR : undefined}>{body}</Text>
        </Box>
      </Box>
    )

    if (e.props.origin.kind === 'task-notification') {
      return turnRow({ band: null, row: quietRow({ glyph: NOTICE_GLYPH, lead: null, body: e.props.text }) })
    }

    const message = unwrapMessage(e.props.text)
    const report = parseChildReport(message.body)
    if (report) {
      const chip = getChipColors({ chip: s.chip, chipHex: getColorHex(s.chipColor), status: report.status })
      return turnRow({
        band: null,
        row: (
          <Box width="100%" flexDirection="row" paddingLeft={ROW_INSET} paddingRight={ROW_INSET}>
            <Box flexShrink={0}>
              <Text color={NOISE_COLOR}>{CHILD_GLYPH} </Text>
            </Box>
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
      return turnRow({ band: null, row: quietRow({ glyph: CHILD_GLYPH, lead: sender, body: message.body }) })
    }

    const markerHex = getColorHex(s.color)
    const isEdge = s.promptEdge === 'on'
    return turnRow({
      band: promptBg,
      row: (
        <Box
          marginRight={BAND_GAP}
          flexDirection="row"
          backgroundColor={promptBg ?? undefined}
          paddingLeft={isEdge ? ROW_INSET - EDGE_GLYPH.length : ROW_INSET}
          paddingRight={ROW_INSET - BAND_GAP}
        >
          {isEdge ? <Text color={markerHex}>{EDGE_GLYPH}</Text> : null}
          <Box flexShrink={0} width={MARKER_WIDTH}>
            <Text color={markerHex} bold>
              {getOption({ options: PROMPT_MARKERS, value: s.prompt }).glyph}
            </Text>
          </Box>
          <Box flexGrow={1}>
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
    const markerHex = getColorHex(s.replyColor)
    const glyph = getOption({ options: REPLY_MARKERS, value: s.reply }).glyph ?? ''

    return (
      <Box
        marginRight={BAND_GAP}
        flexDirection="row"
        backgroundColor={getReplyBackground(s) ?? undefined}
        paddingLeft={ROW_INSET}
        paddingRight={ROW_INSET - BAND_GAP}
        paddingBottom={1}
      >
        {s.replyEdge === 'on' ? <Box flexShrink={0} borderStyle="quote" borderColor={markerHex} /> : null}
        <Box flexShrink={0} width={MARKER_WIDTH}>
          <Text color={markerHex}>{e.props.isFirstOfReply ? glyph : ''}</Text>
        </Box>
        <Box flexGrow={1}>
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
      <Box
        marginRight={BAND_GAP}
        flexDirection="row"
        backgroundColor={getReplyBackground(s) ?? undefined}
        paddingLeft={ROW_INSET + MARKER_WIDTH}
        paddingRight={ROW_INSET - BAND_GAP}
        paddingBottom={1}
      >
        <Box flexGrow={1}>
          <Text color={NOISE_COLOR}>{summary}</Text>
        </Box>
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
    // The turn's end as the engine reported it; else when this row first drew, kept per row.
    let endedAt = claimed.get(e.requestId) ?? clocks.byRow[e.requestId] ?? null
    if (endedAt === null) {
      const claimedEnds = new Set(claimed.values())
      endedAt = clocks.unclaimed.find(at => now - at < CLAIM_WINDOW_MS && !claimedEnds.has(at)) ?? now
      claimed.set(e.requestId, endedAt)
    }
    const text = getDividerText({
      word: e.props.word,
      durationMs: e.props.durationMs,
      clock: formatClock(endedAt),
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
    const replyBg = getReplyBackground(s)
    // The last row of the reply band, then a half row that closes it.
    const row = (children: ReturnType<typeof Box>[]) => (
      <Box flexDirection="column" width="100%">
        <Box
          marginRight={BAND_GAP}
          flexDirection="row"
          backgroundColor={replyBg ?? undefined}
          paddingLeft={ROW_INSET}
          paddingRight={ROW_INSET - BAND_GAP}
        >
          {children}
        </Box>
        {replyBg ? (
          <Box marginRight={BAND_GAP} height={1} overflow="hidden">
            <Text color={replyBg}>{'▀'.repeat(FILL_WIDTH)}</Text>
          </Box>
        ) : null}
      </Box>
    )

    switch (s.divider) {
      case 'full':
        return row([label, rule(), ...(right ? [right] : [])])
      case 'short':
        return row([label, rule(SHORT_RULE_WIDTH), <Box flexGrow={1} />, ...(right ? [right] : [])])
      case 'center':
        return row([rule(), label, rule(), ...(right ? [right] : [])])
      default: {
        const unknown: never = s.divider
        return unknown
      }
    }
  })
}
