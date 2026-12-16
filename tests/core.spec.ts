import { describe, expect, it } from 'vitest'
import { evaluateRules } from '../src/rules.js'
import { runChain } from '../src/chain.js'
import type { Decision, DecisionSource, RuleEntry, ToolCallView } from '../src/types.js'

const call = (over: Partial<ToolCallView> = {}): ToolCallView => ({ tool: 'terminal', ...over })

const catalogue = (entries: RuleEntry[]): RuleEntry[] => entries

function source(name: DecisionSource['name'], decide: () => Promise<Decision>): DecisionSource {
  return { name, decide }
}

const signal = new AbortController().signal

describe('evaluateRules', () => {
  it('returns the first matching verdict', () => {
    const rules = catalogue([
      { name: 'rm-root', match: { tool: 'terminal', command: 'rm -rf /' }, decision: 'deny', reason: 'root wipe' },
      { name: 'ls', match: { tool: 'terminal', command: 'ls' }, decision: 'allow' },
    ])
    expect(evaluateRules(rules, call({ command: 'rm -rf / --no-preserve-root' }))).toEqual({
      decision: 'deny',
      reason: 'root wipe',
    })
    expect(evaluateRules(rules, call({ command: 'ls -la' }))).toEqual({ decision: 'allow' })
  })

  it('abstains when nothing matches', () => {
    expect(evaluateRules([], call({ command: 'anything' }))).toEqual({ decision: 'ask' })
    expect(
      evaluateRules(catalogue([{ name: 'x', match: { command: 'never-present' }, decision: 'deny' }]), call()),
    ).toEqual({ decision: 'ask' })
  })

  it('filters by tool name and by path', () => {
    const rules = catalogue([
      { name: 'secret-write', match: { tool: ['write_file', 'patch'], path: '/etc/' }, decision: 'deny' },
    ])
    expect(evaluateRules(rules, { tool: 'write_file', paths: ['/etc/passwd'] }).decision).toBe('deny')
    expect(evaluateRules(rules, { tool: 'write_file', paths: ['/tmp/x'] }).decision).toBe('ask')
    expect(evaluateRules(rules, { tool: 'terminal', paths: ['/etc/passwd'] }).decision).toBe('ask')
  })

  it('never grants under allowOnly', () => {
    const rules = catalogue([{ name: 'ls', match: { command: 'ls' }, decision: 'allow' }])
    expect(evaluateRules(rules, call({ command: 'ls' }), { allowOnly: true })).toEqual({
      decision: 'ask',
      reason: 'rule "ls" may not grant under this preset',
    })
    const denyRules = catalogue([{ name: 'wipe', match: { command: 'rm -rf /' }, decision: 'deny' }])
    expect(evaluateRules(denyRules, call({ command: 'rm -rf /' }), { allowOnly: true }).decision).toBe('deny')
  })
})

describe('runChain', () => {
  it('stops at the first non-abstaining source', async () => {
    const seen: string[] = []
    const sources = [
      source('rules', async () => {
        seen.push('rules')
        return { decision: 'ask' }
      }),
      source('llm', async () => {
        seen.push('llm')
        return { decision: 'deny', reason: 'risky' }
      }),
      source('human', async () => {
        seen.push('human')
        return { decision: 'allow' }
      }),
    ]
    const { decision, record } = await runChain(sources, call(), signal)
    expect(decision).toEqual({ decision: 'deny', reason: 'risky' })
    expect(record.source).toBe('llm')
    expect(record.choice).toBe('deny')
    expect(seen).toEqual(['rules', 'llm'])
  })

  it('treats a throwing source as abstention and continues', async () => {
    const sources = [
      source('rules', async () => {
        throw new Error('catalogue exploded')
      }),
      source('human', async () => ({ decision: 'allow' })),
    ]
    const { decision, record } = await runChain(sources, call(), signal)
    expect(decision.decision).toBe('allow')
    expect(record.source).toBe('human')
  })

  it('treats an invalid answer as abstention', async () => {
    const sources = [
      source('llm', async () => ({ decision: 'maybe' } as unknown as Decision)),
      source('human', async () => ({ decision: 'deny' })),
    ]
    const { record } = await runChain(sources, call(), signal)
    expect(record.source).toBe('human')
  })

  it('denies when the chain is exhausted', async () => {
    const sources = [source('rules', async () => ({ decision: 'ask' }))]
    const { decision, record } = await runChain(sources, call(), signal)
    expect(decision.decision).toBe('deny')
    expect(record.source).toBe('deny')
    expect(record.choice).toBe('deny')
  })

  it('can abstain instead of denying when the caller handles exhaustion', async () => {
    const sources = [source('rules', async () => ({ decision: 'ask' }))]
    const { decision } = await runChain(sources, call(), signal, { exhausted: 'ask' })
    expect(decision.decision).toBe('ask')
  })
})
