import { evaluateRules } from './rules.js'
import { makeModelSource } from './model.js'
import { runChain } from './chain.js'
import type { ApprovalConfig, Decision, DecisionSource, ToolCallView } from './types.js'

export const name = 'astra-approval'
export const inject = ['permissionPresets']

/** Presets whose chain this plugin runs; both are configured by the profile. */
const SMART_PRESET = 'smart'
const STRICT_PRESET = 'strict'

/**
 * The decision event this plugin appends. Declared structurally rather than by
 * module augmentation: the plugin must typecheck without a dependency on the
 * session package, which is not published. A composing bundle declares the event
 * in its own types.
 */
export const DECISION_EVENT = 'approval/decision'

export interface DecisionEvent {
  callId: string
  tool: string
  source: 'rules' | 'jev' | 'llm' | 'deny'
  choice: 'allow' | 'deny' | 'ask'
  reason?: string | undefined
}

type PreToolDecision =
  | { kind: 'allow' }
  | { kind: 'deny'; reason: string }
  | { kind: 'cancel' }
  | { kind: 'ask'; reason?: string | undefined }

interface ToolExecutionLike {
  readonly callId: unknown
  readonly name: string
  readonly arguments: unknown
  readonly signal: AbortSignal
  readonly agent?: { readonly session: { append(type: string, data: unknown): unknown } }
}

interface PluginContext {
  readonly permissionPresets: { current(session: unknown): string | undefined }
  on(
    event: 'tools/pre-execute',
    handler: (exec: ToolExecutionLike, next: () => Promise<PreToolDecision>) => Promise<PreToolDecision>,
  ): () => void
  effect(setup: () => () => void, label: string): void
}

/** Collect string arguments that look like filesystem paths. */
function collectPaths(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 4 || value === null || typeof value !== 'object') return out
  if (Array.isArray(value)) {
    for (const item of value) collectPaths(item, out, depth + 1)
    return out
  }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string' && (key === 'path' || key === 'file' || key === 'cwd' || item.startsWith('/'))) {
      out.push(item)
    } else {
      collectPaths(item, out, depth + 1)
    }
  }
  return out
}

function toView(exec: ToolExecutionLike): ToolCallView {
  const args = exec.arguments as Record<string, unknown> | undefined
  const command = typeof args?.command === 'string' ? args.command : undefined
  const paths = collectPaths(exec.arguments)
  return {
    tool: exec.name,
    ...(command === undefined ? {} : { command }),
    ...(paths.length === 0 ? {} : { paths }),
  }
}

export function apply(ctx: PluginContext, config: ApprovalConfig = {}): void {
  const catalogue = config.rules ?? []
  const sources: DecisionSource[] = []
  if (catalogue.length > 0) {
    sources.push({ name: 'rules', decide: async call => evaluateRules(catalogue, call) })
  }
  if (config.model?.enabled === true) {
    if (config.model.ask === undefined) {
      throw new Error('astra-approval: model.enabled requires model.ask; the composition binds the model call')
    }
    sources.push(makeModelSource({ ask: config.model.ask, timeoutMs: config.model.timeoutMs }))
  }
  ctx.effect(() => {
    const off = ctx.on('tools/pre-execute', async (exec, next) => {
      const agent = exec.agent
      if (agent === undefined) return next()
      const preset = ctx.permissionPresets.current(agent.session)
      if (preset !== SMART_PRESET && preset !== STRICT_PRESET) return next()

      const call = toView(exec)
      const { record, decision } = await runChain(sources, call, exec.signal, { exhausted: 'ask' })
      if (decision.decision === 'ask') return next()
      try {
        agent.session.append('approval/decision', {
          callId: String(exec.callId),
          tool: call.tool,
          source: record.source,
          choice: record.choice,
          ...(record.reason === undefined ? {} : { reason: record.reason }),
        })
      } catch {
        // A session that refuses the record must not change the verdict.
      }
      return toPreToolDecision(decision)
    })
    return () => off()
  }, 'astra-approval.tools/pre-execute')
}

function toPreToolDecision(decision: Decision): PreToolDecision {
  if (decision.decision === 'allow') return { kind: 'allow' }
  if (decision.decision === 'deny') return { kind: 'deny', reason: decision.reason ?? 'denied by the approval chain' }
  return { kind: 'ask', ...(decision.reason === undefined ? {} : { reason: decision.reason }) }
}
