import type { Decision, DecisionSource, ModelAsk, ToolCallView } from './types.js'

export interface ModelTierOptions {
  ask: ModelAsk
  /** Hard ceiling per call; a timeout is abstention, never permission. */
  timeoutMs?: number | undefined
}

const DEFAULT_TIMEOUT_MS = 20_000

export const REVIEW_PROMPT = [
  'You review one tool call an agent wants to execute.',
  'Answer with JSON only: {"decision":"allow"|"deny"|"ask","reason":"short justification"}.',
  'allow = the call is clearly safe and within the user request;',
  'deny = it is destructive, exfiltrates data, or reaches outside the workspace;',
  'ask = you cannot tell from the evidence, or the call needs human intent.',
  'Never guess. When evidence is thin, answer ask.',
].join('\n')

function render(call: ToolCallView): string {
  const lines = [`tool: ${call.tool}`]
  if (call.command !== undefined) lines.push(`command: ${call.command}`)
  if (call.paths !== undefined && call.paths.length > 0) lines.push(`paths: ${call.paths.join(', ')}`)
  return lines.join('\n')
}

/** Parse one answer defensively: only the three values, everything else abstains. */
export function parseAnswer(raw: string): Decision {
  const text = raw.trim()
  const json = text.match(/\{[\s\S]*\}/)
  if (json !== null) {
    try {
      const parsed = JSON.parse(json[0]) as { decision?: unknown; reason?: unknown }
      const decision = parsed.decision
      if (decision === 'allow' || decision === 'deny' || decision === 'ask') {
        return typeof parsed.reason === 'string'
          ? { decision, reason: parsed.reason }
          : { decision }
      }
    } catch {
      // Fall through to the whole-word check.
    }
  }
  const word = text.toLowerCase()
  if (word === 'allow' || word === 'deny' || word === 'ask') return { decision: word }
  return { decision: 'ask', reason: 'the model answer did not name one of the offered options' }
}

/**
 * Model judgement as one chain link. A throw, a timeout, or an unparseable answer
 * is abstention — the chain continues and the human answerer still decides.
 */
export function makeModelSource(options: ModelTierOptions): DecisionSource {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  return {
    name: 'llm',
    async decide(call: ToolCallView, signal: AbortSignal): Promise<Decision> {
      const prompt = `${REVIEW_PROMPT}\n\ncall:\n${render(call)}`
      const timeout = AbortSignal.timeout(timeoutMs)
      const combined = AbortSignal.any([signal, timeout])
      const abort = new Promise<never>((_, reject) => {
        if (combined.aborted) {
          reject(new Error('aborted'))
          return
        }
        combined.addEventListener('abort', () => reject(new Error('the model tier was aborted')), { once: true })
      })
      try {
        const answer = await Promise.race([options.ask(prompt, combined), abort])
        return parseAnswer(answer)
      } catch (error) {
        return { decision: 'ask', reason: `the model tier failed: ${String(error)}` }
      }
    },
  }
}
