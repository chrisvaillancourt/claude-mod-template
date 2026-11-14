import { atom, read, update } from 'claude-code'
import type { CommandSpec, EngineInterface, Register, ToolSpec } from 'claude-code'

import { INITIAL, USAGE, configFrom, isActive, parseArgs, statusText } from './policy'
import type { Config } from '../types'

const NAME = 'mod-template'

// Change the shape tag when Session's fields change: a value an older version
// stored (it outlives a hot reload) then reads as INITIAL instead of breaking.
const sessionAtom = atom({ plugin: 'mod-template', key: 'session' } as const, INITIAL, { shape: 'session-1' })

// Module variables reset on a hot reload; register and session.start run
// again then. Anything that must persist goes in $.state or $.store.
let config: Config = configFrom({})

/** Best effort: reporting must never throw out of a hook or a timer. */
function log($: EngineInterface, text: string) {
  try {
    $.ui.log(`${NAME}: ${text}`)
  } catch {
    // nothing to do
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/**
 * Registration never throws out of session.start: the engine refuses a name
 * it reserves as a built-in, and refuses every register when no session is
 * bound, and an uncaught throw there skips the rest of the hook. Headless
 * sessions (`claude -p`, the SDK) have no prompt to type a command at, so the
 * command is skipped there. Each failure is one debug-log line.
 */
async function registerCommand($: EngineInterface, isInteractive: boolean, spec: CommandSpec): Promise<boolean> {
  if (!isInteractive) {
    log($, `/${spec.name} not registered: headless session`)
    return false
  }
  try {
    await $.command.register(spec)
    return true
  } catch (err) {
    log($, `/${spec.name} not registered: ${errorText(err)}`)
    return false
  }
}

/** Like registerCommand, for a tool the model calls; tools work headless too, so they are always tried. */
async function registerTool($: EngineInterface, spec: ToolSpec): Promise<boolean> {
  try {
    await $.tool.register(spec)
    return true
  } catch (err) {
    log($, `tool ${spec.name} not registered: ${errorText(err)}`)
    return false
  }
}

export const register: Register = (on, options) => {
  config = configFrom(options)

  on('session.start', async ($, e, next) => {
    await registerCommand($, e.isInteractive, {
      name: NAME,
      description: 'Show or set whether mod-template is on for this session',
      argumentHint: '[on|off|status]',
    })
    // Per-session setup goes here, after registration: it runs even when
    // registration was refused or skipped.
    return next(e)
  })

  on('command.run', { command: NAME }, async ($, e) => {
    const cmd = parseArgs(e.args)
    if (cmd.kind === 'help') return { text: cmd.error ? `${cmd.error}\n${USAGE}` : USAGE }
    if (cmd.kind === 'set') await update($, sessionAtom, s => ({ ...s, mode: cmd.mode }))
    return { text: statusText(config, await read($, sessionAtom)) }
  })

  on('turn.start', async ($, e, next) => {
    // Subagent loops carry agentId; this mod acts on the main conversation only.
    if (e.agentId !== undefined) return next(e)
    const session = await read($, sessionAtom)
    if (isActive(config, session)) {
      await update($, sessionAtom, s => ({ ...s, turns: s.turns + 1 }))
      log($, `main turn ${e.turnId} started`)
    }
    return next(e)
  })
}
