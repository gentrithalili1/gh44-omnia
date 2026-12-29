import type { EngineInterface, Register } from 'claude-code'

// Omnia's omnia-send leaves a message as <n>.msg in this terminal's mailbox; this mod hands it to
// Claude with $.prompt.submit, which never touches the prompt box: an unsent draft stays as it is.
// The alive file says that the mod runs: without a fresh one omnia-send types with hc send instead.
const POLL_MS = 1000
const TERMINAL_ID = /^[A-Za-z0-9_-]+$/
const MESSAGE_FILE = /^[0-9]+-[0-9]+\.msg$/

// This terminal's mailbox, set at session start.
let box = ''
let isDelivering = false

// Takes $ alone: the mod engine refuses $ inside an object.
async function deliver($: EngineInterface) {
  if (isDelivering) return
  isDelivering = true
  try {
    await $.fs.write(`${box}/alive`, String(await $.clock.now()))
    const names = (await $.fs.list(box)).filter(f => f.kind === 'file' && MESSAGE_FILE.test(f.name)).map(f => f.name)
    for (const name of names.sort()) {
      // The rename is the claim: omnia-send takes a message back the same way, so only one of the two has it.
      const claimed = `${box}/${name}.taken`
      try {
        await $.fs.rename(`${box}/${name}`, claimed)
      } catch {
        continue
      }
      const text = await $.fs.read(claimed)
      // Not awaited: it resolves only once the message enters the conversation.
      void $.prompt.submit({ text, wait: false }).catch(() => $.ui.toast('An agent message could not be delivered.'))
      await $.fs.remove(claimed)
    }
  } catch {
    // The folder is being changed: the next poll looks again.
  } finally {
    isDelivering = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const terminal = await $.env.get('HC_TERMINAL_ID')
    // A claude -p run inside an agent's shell has the same terminal id: the mail is not for it.
    if (!e.isInteractive || !terminal || !TERMINAL_ID.test(terminal)) return next(e)
    const appHome = (await $.env.get('HERDR_APP_HOME')) ?? `${await $.env.get('HOME')}/.config/herdr-app`
    box = `${appHome}/hub/agent-mail/${terminal}`
    await deliver($)
    $.clock.every(POLL_MS, () => void deliver($))
    return next(e)
  })
}
