import type { Decision, DecisionRecord, DecisionSource, ToolCallView } from './types.ts'

const OPTIONS = ['allow', 'deny', 'ask'] as const

function isValidDecision(value: Decision): boolean {
  return (
    (value.decision === 'allow' || value.decision === 'deny' || value.decision === 'ask') &&
    (value.reason === undefined || typeof value.reason === 'string')
  )
}

/**
 * Run the chain in order. A source that returns `ask`, throws, or times out
 * abstains and the chain continues; an exhausted chain denies. The harness owns
 * the options: a source may only answer with the three values, and the harness
 * re-checks the answer's shape before honouring it.
 */
export async function runChain(
  sources: readonly DecisionSource[],
  call: ToolCallView,
  signal: AbortSignal,
  options: { exhausted?: 'deny' | 'ask' } = {},
): Promise<{ record: DecisionRecord; decision: Decision }> {
  for (const source of sources) {
    let decision: Decision
    try {
      decision = await source.decide(call, signal)
    } catch (error) {
      decision = { decision: 'ask', reason: `source "${source.name}" failed: ${String(error)}` }
    }
    if (!isValidDecision(decision)) {
      decision = { decision: 'ask', reason: `source "${source.name}" returned an invalid decision` }
    }
    if (decision.decision !== 'ask') {
      return {
        decision,
        record: { call, source: source.name, options: OPTIONS, choice: decision.decision, reason: decision.reason },
      }
    }
  }
  const exhausted = options.exhausted ?? 'deny'
  if (exhausted === 'ask') {
    const reason = 'the decision chain is exhausted'
    return {
      decision: { decision: 'ask', reason },
      record: { call, source: 'deny', options: OPTIONS, choice: 'ask', reason },
    }
  }
  return {
    decision: { decision: 'deny', reason: 'the decision chain is exhausted' },
    record: { call, source: 'deny', options: OPTIONS, choice: 'deny', reason: 'the decision chain is exhausted' },
  }
}
