import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { AgentSessionSettings, RunningTurn, TurnClocks } from '../types'
import {
  PROMPT_MARKERS,
  REPLY_MARKERS,
  getColorHex,
  getDefaultSettings,
  getOption,
  getPromptBackground,
  getReplyBackground,
  getSettingsPath,
  getOtherRowChip,
  OTHER_ROW_COLORS,
  mixColors,
  parseSettingsFile,
} from './agent-session.js'
import {
  DIVIDER_COLOR,
  NOISE_COLOR,
  getChipColors,
  getDividerText,
  formatDuration,
  getToolSummary,
  getOtherMessageText,
  parseChildReport,
  unwrapMessage,
} from './conversation.js'

const NO_CLOCKS: TurnClocks = { byRow: {}, unclaimed: [] }
// Change a tag when its value's fields change: it declines what an earlier version stored.
const settingsAtom = atom({ plugin: 'gh44-agent-session', key: 'settings' } as const, getDefaultSettings(), {
  shape: 'settings-3',
})
const clocksAtom = atom({ plugin: 'gh44-agent-session', key: 'clocks' } as const, NO_CLOCKS, {
  shape: 'clocks-1',
})
const NO_TURN: RunningTurn = { startedAt: null, text: '', hasText: false, stream: '', frame: 0, tail: null }
const turnAtom = atom({ plugin: 'gh44-agent-session', key: 'turn' } as const, NO_TURN, { shape: 'turn-5' })
const NO_FIRST_TOOLS: string[] = []
const firstToolsAtom = atom({ plugin: 'gh44-agent-session', key: 'firstTools' } as const, NO_FIRST_TOOLS, {
  shape: 'first-tools-1',
})
// The last rows of finished replies the engine closed with no divider (an interrupt, a queued
// message): each keeps its padding row.
const NO_OPEN_ENDS: string[] = []
const openEndsAtom = atom({ plugin: 'gh44-agent-session', key: 'openEnds' } as const, NO_OPEN_ENDS, {
  shape: 'open-ends-1',
})
// Enough for a long session's scrollback.
const KEPT_FIRST_TOOLS = 500
const KEPT_OPEN_ENDS = 500
// Agent messages and notices the engine delivered into a running reply: rows inside its block.
const NO_JOINED: string[] = []
const joinedAtom = atom({ plugin: 'gh44-agent-session', key: 'joined' } as const, NO_JOINED, { shape: 'joined-1' })
const KEPT_JOINED = 500
// The words of messages queued while a reply runs and not delivered yet: the engine previews each
// above the input.
const NO_PREVIEWS: string[] = []
const previewsAtom = atom({ plugin: 'gh44-agent-session', key: 'previews' } as const, NO_PREVIEWS, { shape: 'previews-1' })
const getJoinedTail = (text: string) => `joined:${text.trim()}`
// A row's text blocks, whatever shape its content came in.
const getTextParts = (content: unknown): string[] =>
  (Array.isArray(content) ? content : []).flatMap((part: unknown) =>
    typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string' ? [part.text] : [],
  )
// The engine's row that writes the divider.
const DIVIDER_NOTICE = 'turn_duration'
// The engine's row that delivers a message queued while a reply ran.
const QUEUED_NOTICE = 'queued_command'
// The reply marker on a tool summary that opens its reply, mixed toward the background.
const FIRST_TOOL_MARKER_SHARE = 0.55
// How often the streamed text so far is drawn.
const STREAM_DRAW_MS = 120
// Drawn before the engine's spinner line has said its word.
const LOADING_WORD = 'Working…'
// The loading row's marker pulses between its color and the band, one step per frame.
const FRAME_MS = 500
const PULSE_SHARES = [1, 0.7, 0.4, 0.7]
// What the pulse fades into where the reply has no band: a dark terminal's background.
const QUIET_BASE = '#141414'
// How often the settings file is checked for a change Omnia's ⚙ › Agent session made.
const POLL_MS = 1500
// A turn's end is given to the next divider row drawn within this time.
const CLAIM_WINDOW_MS = 15_000
const KEPT_CLOCKS = 500
// Wider than any pane: a rule or an edge column is cut to the size it gets.
const FILL_WIDTH = 512
// Bands stop one column short of the right edge: Herdr paints a row that spans the whole width
// into the terminal padding and the pane header.
const BAND_GAP = 1
// One grid for every row, banded or not: the marker in column ROW_INSET, the text MARKER_WIDTH after it.
const ROW_INSET = 4
const MARKER_WIDTH = 2
// Whole rows only. A block's padding, equal above and below; the blank row before each part of a reply
// (the engine leads its own tool rows with one, so text, loading and divider rows do the same).
const BAND_PADDING = 1
const PART_GAP = 1
// An edge is a thin bar at the left of column 0, flush with the pane, on every row of its block:
// a CSS border-left. A whole cell, so no half-block glyph can show out of place.
const EDGE_GLYPH = '▏'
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

// Set at session start: hub/agent-session.json in the Herdr app's folder.
// The running reply's last row as its turn ended, and the one its divider was written for.
let closedTail: string | null = null
// The messages the engine queued in the running turn and has not delivered yet, in order: the row
// an agent message or notice will draw, or null for the person's own words. Then the delivered ones
// whose queued row the engine has yet to write again.
let queued: { text: string; tail: string | null }[] = []
let deliveredTexts: string[] = []
let dividedTail: string | null = null
let settingsPath = ''
// The engine's spinner word as its line last drew it ("Baking…"), for the loading row under the prompt.
let spinnerWord = LOADING_WORD
// When each divider row's turn ended, by the row's requestId: claimed while drawing, kept in
// clocksAtom by the next poll so a reload or a redraw shows the same time.
const claimed = new Map<string, number>()
let keptClaims = 0

// A pane keeps the code it loaded until /reload-plugins, so a reinstall leaves open panes on the old
// look. The mod's own files are read at start and on each poll; once they change, the pane says so.
const CODE_FILES = ['hooks/register.tsx', 'hooks/conversation.js', 'hooks/agent-session.js'] as const
const STALE_NOTICE = 'Agent session updated: run /reload-plugins to see the new look.'
// A bar line lasts at most a minute: it comes back every STALE_REPEAT_MS until the pane reloads.
const STALE_NOTICE_MS = 60_000
const STALE_REPEAT_MS = 600_000
let loadedCode: string | null = null
let staleShownAt: number | null = null

async function checkCode($: EngineInterface) {
  const now = await $.clock.now()
  if (staleShownAt !== null && now - staleShownAt < STALE_REPEAT_MS) return
  try {
    const code = (await Promise.all(CODE_FILES.map(file => $.fs.read(`${$.plugin.root}/${file}`)))).join('\n')
    if (loadedCode === null) loadedCode = code
    if (code === loadedCode) return
    staleShownAt = now
    $.ui.toast(STALE_NOTICE, { place: 'bar', key: 'stale-code', timeoutMs: STALE_NOTICE_MS })
  } catch {
    // Mid-reinstall the files are gone for a moment: the next poll reads them.
  }
}

// Takes $ alone: the mod engine refuses $ inside an object.
async function loadSettings($: EngineInterface) {
  try {
    // Compared with the state, not with the last read: /clear starts the state over at the defaults.
    const settings = parseSettingsFile(await $.fs.read(settingsPath))
    const shown = await read($, settingsAtom)
    if (JSON.stringify(settings) !== JSON.stringify(shown)) await update($, settingsAtom, () => settings)
  } catch {
    // No file yet, or it is being written: keep what is shown.
  }
}

async function stepFrame($: EngineInterface) {
  const turn = await read($, turnAtom)
  if (turn.startedAt === null) return
  await update($, turnAtom, running => ({ ...running, frame: running.frame + 1 }))
}

async function keepClaims($: EngineInterface) {
  if (claimed.size === keptClaims) return
  keptClaims = claimed.size
  await update($, clocksAtom, clocks => ({
    byRow: Object.fromEntries([...Object.entries(clocks.byRow), ...claimed].slice(-KEPT_CLOCKS)),
    unclaimed: clocks.unclaimed,
  }))
}

// The loading row: the reply marker pulsing in its color, then the engine's word and the time so far.
const getLoadingParts = ({ s, turn, now, word }: { s: AgentSessionSettings; turn: RunningTurn; now: number; word: string }) => {
  const replyBg = getReplyBackground(s)
  const markerHex = getColorHex(s.replyColor)
  const share = PULSE_SHARES[turn.frame % PULSE_SHARES.length] ?? 1
  return {
    replyBg,
    markerHex,
    glyph: getOption({ options: REPLY_MARKERS, value: s.reply }).glyph ?? '',
    glyphColor: mixColors({ color: markerHex, base: replyBg ?? QUIET_BASE, share }),
    words: turn.startedAt === null ? word : `${word} ${formatDuration(now - turn.startedAt)}`,
  }
}

type Ui = ReturnType<EngineInterface['ui']['resolve']>
type Node = ReturnType<Ui['Box']>

// One band row: the edge column when the block has an edge, then the band with the text inset.
// The edge spans every row the band takes, over the band's color, as a CSS border-left would.
const bandRow = ({ ui, edge, background, paddingTop = 0, paddingBottom = 0, children }: {
  ui: Ui
  edge: string | null
  background: string | null
  paddingTop?: number
  paddingBottom?: number
  children: Node[]
}) => {
  const { Box, Text } = ui
  return (
    <Box marginRight={BAND_GAP} flexDirection="row">
      {edge ? (
        <Box width={1} flexShrink={0} backgroundColor={background ?? undefined}>
          <Box position="absolute" top={0} bottom={0} left={0} width={1} overflow="hidden">
            <Text color={edge}>{EDGE_GLYPH.repeat(FILL_WIDTH)}</Text>
          </Box>
        </Box>
      ) : null}
      <Box
        flexGrow={1}
        flexDirection="row"
        backgroundColor={background ?? undefined}
        paddingLeft={edge ? ROW_INSET - 1 : ROW_INSET}
        paddingRight={ROW_INSET - BAND_GAP}
        paddingTop={paddingTop}
        paddingBottom={paddingBottom}
      >
        {children}
      </Box>
    </Box>
  )
}

// Whole blank rows on the terminal's background: the gap between blocks.
const gapRows = ({ ui, rows }: { ui: Ui; rows: number }) => (rows > 0 ? <ui.Box height={rows} /> : null)

const getReplyEdge = (s: AgentSessionSettings) => (s.replyEdge === 'on' ? getColorHex(s.replyColor) : null)

// A reply row, as the AssistantMessage hook draws the finished one: the streamed text so far draws
// the same, so the finished row takes its place without a jump.
// The running reply's last transcript row: a tool call by its id, or a text step by its words. While
// the turn runs that row closes the reply block with a padding row: the engine's line above the input
// sits at the window's bottom on a short screen, away from the block.
const getToolTail = (toolUseId: string) => `tool:${toolUseId}`
const getTextTail = (text: string) => `text:${text.trim()}`
const isTail = ({ turn, tail }: { turn: RunningTurn; tail: string }) => turn.startedAt !== null && turn.tail === tail
// A reply block's last row: the running reply's, or a finished one's with no divider under it.
const isBlockEnd = ({ turn, openEnds, tail }: { turn: RunningTurn; openEnds: string[]; tail: string }) =>
  isTail({ turn, tail }) || openEnds.includes(tail)

// A row from someone other than the person: an agent's message or a notice, dim. It draws inside the
// reply block it belongs to, with the block's tint and edge. The row's padding is the caller's.
const otherRow = ({
  ui,
  s,
  glyph,
  lead,
  body,
  paddingTop,
  paddingBottom,
}: {
  ui: Ui
  s: AgentSessionSettings
  glyph: string
  lead: Node | null
  body: string
  paddingTop: number
  paddingBottom: number
}) => {
  const { Box, Text } = ui
  const colors = OTHER_ROW_COLORS
  return bandRow({
    ui,
    edge: getReplyEdge(s),
    background: getReplyBackground(s),
    paddingTop,
    paddingBottom,
    children: [
      <Box key="marker" flexShrink={0} width={MARKER_WIDTH}>
        <Text color={colors.marker}>{glyph}</Text>
      </Box>,
      ...(lead === null
        ? []
        : [
            <Box key="lead" flexShrink={0} paddingRight={1}>
              {lead}
            </Box>,
          ]),
      <Box key="body" flexGrow={1}>
        <Text color={colors.text}>{body}</Text>
      </Box>,
    ],
  })
}

// One empty row of the reply band: the running block's bottom padding.
const closingRow = ({ ui, s }: { ui: Ui; s: AgentSessionSettings }) =>
  bandRow({ ui, edge: getReplyEdge(s), background: getReplyBackground(s), children: [<ui.Box key="pad" height={BAND_PADDING} />] })

const replyRow = ({
  ui,
  s,
  text,
  isFirst,
  paddingTop = PART_GAP,
  paddingBottom = 0,
}: {
  ui: Ui
  s: AgentSessionSettings
  text: string
  isFirst: boolean
  paddingTop?: number
  paddingBottom?: number
}) => {
  const { Box, Text, Markdown } = ui
  return bandRow({
    ui,
    edge: getReplyEdge(s),
    background: getReplyBackground(s),
    paddingTop,
    paddingBottom,
    children: [
      <Box key="marker" flexShrink={0} width={MARKER_WIDTH}>
        <Text color={getColorHex(s.replyColor)}>
          {isFirst ? (getOption({ options: REPLY_MARKERS, value: s.reply }).glyph ?? '') : ''}
        </Text>
      </Box>,
      <Box key="body" flexGrow={1}>
        <Markdown text={text} />
      </Box>,
    ],
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const appHome = (await $.env.get('HERDR_APP_HOME')) ?? `${(await $.env.get('HOME')) ?? ''}/.config/herdr-app`
    settingsPath = getSettingsPath(appHome)
    await loadSettings($)
    await checkCode($)
    $.clock.every(POLL_MS, () => {
      void loadSettings($)
      void checkCode($)
      void keepClaims($)
    })
    $.clock.every(FRAME_MS, () => void stepFrame($))

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const now = await $.clock.now()
      spinnerWord = LOADING_WORD
      queued = []
      deliveredTexts = []
      await update($, previewsAtom, () => NO_PREVIEWS).catch(() => undefined)
      await update($, turnAtom, () => ({ startedAt: now, text: e.text, hasText: false, stream: '', frame: 0, tail: null }))
    }

    return next(e)
  })

  // The engine draws a streaming reply plain, with no hook. So the main loop's response is held
  // back while it streams and passed on whole, in order, as the step ends: the engine then draws the
  // finished, styled rows at once. Meanwhile the mod draws the text so far in the reply block.
  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) {
      return yield* next(e)
    }
    // A call the step makes claims the tail before the step ends: its text then sits above that call.
    const tailBefore = (await read($, turnAtom)).tail
    const stream = next(e)
    const held = []
    let text = ''
    let drawnAt = 0
    try {
      while (true) {
        const step = await stream.next()
        if (step.done) {
          for (const chunk of held) yield chunk
          return step.value
        }
        held.push(step.value)
        if (step.value.kind !== 'text') continue
        text += step.value.text
        const now = await $.clock.now()
        if (now - drawnAt < STREAM_DRAW_MS) continue
        drawnAt = now
        const drawn = text
        await update($, turnAtom, running => ({ ...running, stream: drawn }))
      }
    } finally {
      await update($, turnAtom, running => ({
        ...running,
        stream: '',
        hasText: running.hasText || text.length > 0,
        tail: text.trim() && running.tail === tailBefore ? getTextTail(text) : running.tail,
      }))
    }
  })

  // The running reply's last transcript row is the call the model just made, until its next text.
  on('tool.call', async ($, e, next) => {
    if (e.agentId === undefined && e.tool_use_id !== undefined) {
      const tail = getToolTail(e.tool_use_id)
      // Drawing only: a failed read or write must never fail the call.
      const turn = await read($, turnAtom).catch(() => NO_TURN)
      if (turn.startedAt !== null && turn.tail === null && !turn.hasText) {
        const id = e.tool_use_id
        await update($, firstToolsAtom, ids => [...ids.slice(1 - KEPT_FIRST_TOOLS), id]).catch(() => undefined)
      }
      await update($, turnAtom, running => (running.startedAt === null ? running : { ...running, tail })).catch(() => undefined)
    }
    return next(e)
  })

  // A prompt submitted over a running reply waits in the engine's queue, previewed above the input.
  on('prompt.submit', async ($, e, next) => {
    if (e.turnId !== undefined && e.origin.kind === 'composer' && !e.isMeta && e.command === undefined) {
      const text = e.text.trim()
      await update($, previewsAtom, previews => [...previews.filter(preview => preview !== text), text]).catch(() => undefined)
    }
    return next(e)
  })

  // The divider the engine writes as a reply ends: before or after turn.complete. A message queued
  // while the reply ran is delivered into the same turn: it closes the block so far, with no divider.
  // An agent message or a notice delivered mid-turn joins the block instead, as its last row so far.
  on('session.append', async ($, e, next) => {
    if (e.agentId === undefined && e.door === 'queue' && (await read($, turnAtom).catch(() => NO_TURN)).startedAt !== null) {
      const text = getTextParts(e.message.content)[0]
      const other = text === undefined ? null : getOtherMessageText(text)
      // The engine writes a queued row again once it delivered it: that copy is skipped.
      const copy = text === undefined ? -1 : deliveredTexts.indexOf(text)
      if (copy !== -1) {
        deliveredTexts = deliveredTexts.filter((_, index) => index !== copy)
      } else if (text !== undefined) {
        queued = [...queued, { text, tail: other === null ? null : getJoinedTail(other) }]
      }
    }
    if (e.agentId === undefined && e.door === 'delivery' && e.message.name === QUEUED_NOTICE) {
      const turn = await read($, turnAtom).catch(() => NO_TURN)
      const { tail } = turn
      // The engine delivers in its own order, its words wrapped around the queued ones.
      const delivered = getTextParts(e.message.content).join('\n')
      // The longest match: a short typed "ok" also sits in the words wrapped around a report.
      const match = queued
        .filter(entry => delivered.includes(entry.text.trim()))
        .reduce<(typeof queued)[number] | undefined>((best, entry) => (best && best.text.length >= entry.text.length ? best : entry), undefined)
      const joined = match?.tail ?? null
      queued = queued.filter(entry => entry !== match)
      if (match) {
        const text = match.text.trim()
        await update($, previewsAtom, previews => previews.filter(preview => preview !== text)).catch(() => undefined)
      }
      if (match) deliveredTexts = [...deliveredTexts, match.text]
      if (turn.startedAt !== null && joined !== null) {
        await update($, joinedAtom, keys => [...keys.slice(1 - KEPT_JOINED), joined]).catch(() => undefined)
        await update($, turnAtom, running => (running.startedAt === null ? running : { ...running, tail: joined })).catch(
          () => undefined,
        )
      } else if (turn.startedAt !== null && tail !== null) {
        await update($, openEndsAtom, ends => [...ends.filter(end => end !== tail).slice(1 - KEPT_OPEN_ENDS), tail]).catch(
          () => undefined,
        )
        await update($, turnAtom, running => (running.tail === tail ? { ...running, tail: null } : running)).catch(() => undefined)
      }
    }
    if (e.agentId === undefined && e.message.type === 'system' && e.message.name === DIVIDER_NOTICE) {
      const turn = await read($, turnAtom).catch(() => NO_TURN)
      const tail = turn.startedAt === null ? closedTail : turn.tail
      dividedTail = tail
      if (tail !== null) {
        await update($, openEndsAtom, ends => ends.filter(end => end !== tail)).catch(() => undefined)
      }
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const now = await $.clock.now()
    if (e.agentId === undefined) {
      const { tail } = await read($, turnAtom)
      closedTail = tail
      if (tail !== null && tail !== dividedTail) {
        await update($, openEndsAtom, ends => [...ends.filter(end => end !== tail).slice(1 - KEPT_OPEN_ENDS), tail])
      }
      dividedTail = null
      queued = []
      deliveredTexts = []
      await update($, previewsAtom, () => NO_PREVIEWS).catch(() => undefined)
      await update($, turnAtom, () => NO_TURN)
    }
    await update($, clocksAtom, clocks => ({
      byRow: clocks.byRow,
      unclaimed: [...clocks.unclaimed.filter(at => now - at < CLAIM_WINDOW_MS), now],
    }))

    return next(e)
  })

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    // A message queued while a reply runs shows above the input until the engine delivers it: the
    // engine's own preview, outside any block.
    const isQueuedPreview = (await read($, previewsAtom)).includes(e.props.text.trim())
    if (e.props.isExpanded || e.surface !== 'terminal' || isQueuedPreview) {
      return next(e)
    }

    const s = await read($, settingsAtom)
    const turn = await read($, turnAtom)
    const now = await $.clock.now()
    const { Box, Text } = $.ui.resolve(e)
    const promptBg = getPromptBackground(s)
    const replyBg = getReplyBackground(s)
    // This prompt's turn runs and no reply text has arrived (tool rows may have): the loading row stays
    // at the top of the reply block.
    const isLoading = turn.startedAt !== null && !turn.hasText && turn.text === e.props.text
    const loading = getLoadingParts({ s, turn, now, word: spinnerWord })
    const ui = $.ui.resolve(e)
    const replyEdge = getReplyEdge(s)
    const loadingRow = bandRow({
      ui,
      edge: replyEdge,
      background: replyBg,
      paddingTop: PART_GAP,
      children: [
        <Box key="marker" flexShrink={0} width={MARKER_WIDTH}>
          <Text color={loading.glyphColor}>{loading.glyph}</Text>
        </Box>,
        <Box key="body" flexGrow={1}>
          <Text color={NOISE_COLOR}>{loading.words}</Text>
        </Box>,
      ],
    })
    // Under the running prompt until its reply's first row arrives: the text so far, else the loading row.
    // While nothing follows it in the transcript it is the block's last row: a padding row closes it.
    const pendingRow = (
      <Box flexDirection="column" width="100%">
        {turn.stream && turn.tail === null ? replyRow({ ui, s, text: turn.stream, isFirst: true }) : loadingRow}
        {turn.tail === null ? closingRow({ ui, s }) : null}
      </Box>
    )
    // The gap between turns, the row, then the prompt-to-reply gap before the reply. Only a typed prompt
    // starts a turn, so only it has these gaps.
    const turnRow = ({ row }: { row: Node }) => (
      <Box flexDirection="column" width="100%">
        {gapRows({ ui, rows: s.gap })}
        {row}
        {gapRows({ ui, rows: s.promptGap })}
        {isLoading ? pendingRow : null}
      </Box>
    )
    const joined = await read($, joinedAtom)
    const openEnds = await read($, openEndsAtom)
    // An agent's message or a notice: one row of the reply block it belongs to, whatever turn the engine
    // ran for it, while its group is on (off draws nothing; the message still reaches the model). The row
    // the engine queued into a running reply gets a blank row above it. Any other follows the divider that
    // closed the turn before it, which is that blank row.
    const otherTurnRow = ({ isShown, glyph, lead, body }: { isShown: boolean; glyph: string; lead: Node | null; body: string }) => {
      const tail = getJoinedTail(e.props.text)
      const paddingBottom = isBlockEnd({ turn, openEnds, tail }) ? BAND_PADDING : 0
      if (!isShown) return paddingBottom ? closingRow({ ui, s }) : <Box height={0} />
      const paddingTop = joined.includes(tail) ? BAND_PADDING : 0
      return otherRow({ ui, s, glyph, lead, body, paddingTop, paddingBottom })
    }

    if (e.props.origin.kind === 'task-notification') {
      return otherTurnRow({ isShown: s.notices === 'on', glyph: NOTICE_GLYPH, lead: null, body: e.props.text })
    }

    const message = unwrapMessage(e.props.text)
    const report = parseChildReport(message.body)
    if (report) {
      const status = getChipColors({ chip: s.chip, chipHex: getColorHex(s.chipColor), status: report.status })
      const chip = getOtherRowChip(status)
      return otherTurnRow({
        isShown: s.agents === 'on',
        glyph: CHILD_GLYPH,
        lead: (
          <Text backgroundColor={chip.background} color={chip.text} bold>
            {` ${report.id} ${report.status} `}
          </Text>
        ),
        body: report.summary,
      })
    }
    // Another agent's words: an hc message, or one the engine names a sender for (a teammate, a session).
    const sender = message.from ?? e.props.from?.name ?? null
    if (sender !== null) {
      return otherTurnRow({
        isShown: s.agents === 'on',
        glyph: CHILD_GLYPH,
        lead: (
          <Text color={OTHER_ROW_COLORS.from} bold>
            {sender}
          </Text>
        ),
        body: message.body,
      })
    }

    const markerHex = getColorHex(s.color)
    const edge = s.promptEdge === 'on' ? markerHex : null
    return turnRow({
      row: bandRow({
        ui,
        edge,
        background: promptBg,
        paddingTop: BAND_PADDING,
        paddingBottom: BAND_PADDING,
        children: [
          <Box key="marker" flexShrink={0} width={MARKER_WIDTH}>
            <Text color={markerHex} bold>
              {getOption({ options: PROMPT_MARKERS, value: s.prompt }).glyph}
            </Text>
          </Box>,
          <Box key="body" flexGrow={1}>
            <Text bold>{e.props.text}</Text>
          </Box>,
        ],
      }),
    })
  })

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.isSummary) {
      return next(e)
    }

    const s = await read($, settingsAtom)
    const turn = await read($, turnAtom)
    const openEnds = await read($, openEndsAtom)
    const paddingBottom = isBlockEnd({ turn, openEnds, tail: getTextTail(e.props.text) }) ? BAND_PADDING : 0
    return replyRow({ ui: $.ui.resolve(e), s, text: e.props.text, isFirst: e.props.isFirstOfReply, paddingBottom })
  })

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (e.props.isExpanded || e.surface !== 'terminal') {
      return next(e)
    }
    const s = await read($, settingsAtom)
    const turn = await read($, turnAtom)
    const openEnds = await read($, openEndsAtom)
    const isLast = e.props.calls.some(
      call => call.tool_use_id !== undefined && isBlockEnd({ turn, openEnds, tail: getToolTail(call.tool_use_id) }),
    )
    const paddingBottom = isLast ? BAND_PADDING : 0
    const summary = e.props.isActive || e.props.isCallsOnly === false ? null : getToolSummary(e.props.calls)
    // A running or failed group keeps the engine's rows, inside the reply band.
    if (summary === null) {
      return bandRow({
        ui: $.ui.resolve(e),
        edge: getReplyEdge(s),
        background: getReplyBackground(s),
        paddingBottom,
        children: [await next(e)],
      })
    }

    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const firstTools = await read($, firstToolsAtom)
    const isFirst = s.toolFirst === 'on' && e.props.calls.some(call => call.tool_use_id !== undefined && firstTools.includes(call.tool_use_id))
    const markerHex = mixColors({ color: getColorHex(s.replyColor), base: QUIET_BASE, share: FIRST_TOOL_MARKER_SHARE })
    return bandRow({
      ui,
      edge: getReplyEdge(s),
      background: getReplyBackground(s),
      paddingTop: PART_GAP,
      paddingBottom,
      children: [
        <Box key="marker" flexShrink={0} width={MARKER_WIDTH}>
          <Text color={markerHex}>{isFirst ? (getOption({ options: REPLY_MARKERS, value: s.reply }).glyph ?? '') : ''}</Text>
        </Box>,
        <Box key="body" flexGrow={1}>
          <Text color={NOISE_COLOR}>{summary}</Text>
        </Box>,
      ],
    })
  })

  // A single tool call's row and its ⎿ result lines: the engine's row inside the reply block, its dot in
  // the marker column and its words in the text column.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const s = await read($, settingsAtom)
    const turn = await read($, turnAtom)
    // The engine leads the row with its blank line: the one every part of the reply starts with.
    return bandRow({
      ui: $.ui.resolve(e),
      edge: getReplyEdge(s),
      background: getReplyBackground(s),
      paddingBottom: isBlockEnd({ turn, openEnds: await read($, openEndsAtom), tail: getToolTail(e.props.tool_use_id) })
        ? BAND_PADDING
        : 0,
      children: [await next(e)],
    })
  })

  // A tool call's ⎿ result lines, under the text column.
  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const s = await read($, settingsAtom)
    return bandRow({
      ui: $.ui.resolve(e),
      edge: getReplyEdge(s),
      background: getReplyBackground(s),
      children: [await next(e)],
    })
  })

  // A running tool's (ctrl+b to run in background) line: hidden, the shortcut still works. Under the
  // block's last call it would sit below the block's padding row, and a render can't tell the call's
  // row that a line follows it.
  on('ui.render', { component: 'ToolProgress' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    return next({ ...e, props: { ...e.props, hint: '' } })
  })

  // The engine's line above the input while a turn runs. Until the reply's first text it stays empty:
  // the loading row under the prompt says the same. Then the text so far of a later step, the loading
  // row and a padding row. The block's last transcript row already ends in a padding row (isTail): on a
  // full screen these rows follow it with no top padding of their own, and on a short one, where the
  // line sits at the window's bottom, they read as a band of their own.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }

    const word = `${e.props.message ?? e.props.word}${e.props.suffix}`
    spinnerWord = word
    const s = await read($, settingsAtom)
    const turn = await read($, turnAtom)
    const now = await $.clock.now()
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    if (turn.startedAt !== null && !turn.hasText) {
      // The reply's first text after its tool rows streams under them; the loading row stays on top.
      if (!turn.stream || turn.tail === null) return <Box height={0} />
      return (
        <Box flexDirection="column" width="100%">
          {replyRow({ ui, s, text: turn.stream, isFirst: true, paddingTop: 0 })}
          {closingRow({ ui, s })}
        </Box>
      )
    }

    const loading = getLoadingParts({ s, turn, now, word })
    return (
      <Box flexDirection="column" width="100%">
        {turn.stream ? replyRow({ ui, s, text: turn.stream, isFirst: false, paddingTop: 0 }) : null}
        {bandRow({
          ui,
          edge: getReplyEdge(s),
          background: loading.replyBg,
          paddingTop: turn.stream ? PART_GAP : 0,
          children: [
            <Box key="marker" flexShrink={0} width={MARKER_WIDTH}>
              <Text color={loading.glyphColor}>{loading.glyph}</Text>
            </Box>,
            <Box key="body" flexGrow={1}>
              <Text color={NOISE_COLOR}>{loading.words}</Text>
            </Box>,
          ],
        })}
        {closingRow({ ui, s })}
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
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const rule = (
      <Box key="rule" flexGrow={1} flexShrink={1} height={1} overflow="hidden">
        <Text color={DIVIDER_COLOR}>{'─'.repeat(FILL_WIDTH)}</Text>
      </Box>
    )
    const label = (
      <Box key="label" flexShrink={0} paddingRight={1}>
        <Text color={NOISE_COLOR}>{text.label}</Text>
      </Box>
    )
    const right = text.right ? (
      <Box key="right" flexShrink={0} paddingLeft={1}>
        <Text color={NOISE_COLOR}>{text.right}</Text>
      </Box>
    ) : null
    const replyBg = getReplyBackground(s)
    const edge = getReplyEdge(s)
    // The reply block's last row: the words, then a rule to the time or the band's end.
    return bandRow({
      ui,
      edge,
      background: replyBg,
      paddingTop: PART_GAP,
      paddingBottom: BAND_PADDING,
      children: [label, rule, ...(right ? [right] : [])],
    })
  })
}
