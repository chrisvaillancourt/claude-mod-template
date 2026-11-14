import { describe, expect, test } from 'claude-code/testing'

// session.start must never throw on its registration: a refused name (one the
// engine reserves as a built-in) or a headless session (`claude -p`, the SDK)
// must not skip the rest of the hook or the engine beneath it.
describe('mod-template startup', () => {
  test('a headless session.start skips the command, logs once and still reaches the engine', async ($, on) => {
    const registered: string[] = []
    const logs: string[] = []
    let reached = false
    on('session.start', ($, e) => {
      reached = true
      return { cwd: e.cwd }
    })
    on('command.register', ($, e) => {
      registered.push(e.name)
      return { value: { command: e.name } }
    })
    on('ui.log', ($, e) => {
      logs.push(e.text)
      return { value: undefined }
    })
    const res = await $.session.start({ cwd: '/x', surface: null, isInteractive: false })
    expect(res.cwd).toBe('/x')
    expect(reached).toBe(true)
    expect(registered).toEqual([])
    expect(logs.filter(l => l.includes('not registered'))).toHaveLength(1)
  })

  test('a refused command registration is logged once and session.start carries on', async ($, on) => {
    const logs: string[] = []
    let reached = false
    on('session.start', ($, e) => {
      reached = true
      return { cwd: e.cwd }
    })
    on('command.register', ($, e) => ({ deny: `"/${e.name}" refused: it is a built-in` }))
    on('ui.log', ($, e) => {
      logs.push(e.text)
      return { value: undefined }
    })
    const res = await $.session.start({ cwd: '/x', surface: 'terminal', isInteractive: true })
    expect(res.cwd).toBe('/x')
    expect(reached).toBe(true)
    expect(logs.filter(l => l.includes('/mod-template not registered') && l.includes('refused'))).toHaveLength(1)
  })
})
