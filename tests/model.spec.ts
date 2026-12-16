import { describe, expect, it } from 'vitest'
import { makeModelSource, parseAnswer } from '../src/model.js'

describe('parseAnswer', () => {
  it('reads the three values out of JSON', () => {
    expect(parseAnswer('{"decision":"allow","reason":"safe"}')).toEqual({ decision: 'allow', reason: 'safe' })
    expect(parseAnswer('```json\n{"decision":"deny","reason":"destructive"}\n```')).toEqual({
      decision: 'deny',
      reason: 'destructive',
    })
    expect(parseAnswer('{"decision":"ask"}')).toEqual({ decision: 'ask' })
  })

  it('accepts a bare word answer', () => {
    expect(parseAnswer(' DENY ')).toEqual({ decision: 'deny' })
  })

  it('abstains on anything else', () => {
    expect(parseAnswer('I think this is probably fine').decision).toBe('ask')
    expect(parseAnswer('{"decision":"maybe"}').decision).toBe('ask')
    expect(parseAnswer('{"decision":123}').decision).toBe('ask')
  })
})

describe('makeModelSource', () => {
  const call = { tool: 'terminal', command: 'ls -la' }
  const signal = new AbortController().signal

  it('returns the parsed decision', async () => {
    const source = makeModelSource({ ask: async () => '{"decision":"allow","reason":"read only"}' })
    expect(await source.decide(call, signal)).toEqual({ decision: 'allow', reason: 'read only' })
  })

  it('abstains when the ask throws', async () => {
    const source = makeModelSource({
      ask: async () => {
        throw new Error('provider down')
      },
    })
    const decision = await source.decide(call, signal)
    expect(decision.decision).toBe('ask')
    expect(decision.reason).toContain('provider down')
  })

  it('abstains on timeout instead of hanging the approval path', async () => {
    const source = makeModelSource({
      timeoutMs: 10,
      ask: () => new Promise<string>(() => {}),
    })
    const decision = await source.decide(call, signal)
    expect(decision.decision).toBe('ask')
  })

  it('abstains when the answer names no offered option', async () => {
    const source = makeModelSource({ ask: async () => 'probably ok?' })
    expect((await source.decide(call, signal)).decision).toBe('ask')
  })
})
