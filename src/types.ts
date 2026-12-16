/** Typed decision one source returns. `ask` is first-class abstention. */
export interface Decision {
  decision: 'allow' | 'deny' | 'ask'
  reason?: string
}

/** The tool call a decision source sees. Kept small and structural. */
export interface ToolCallView {
  /** Tool name, e.g. `terminal`, `browser_navigate`. */
  tool: string
  /** Shell command string when the call runs one; otherwise absent. */
  command?: string
  /** Path-like string arguments extracted from the call. */
  paths?: readonly string[]
}

/** One catalogue entry; first match wins. */
export interface RuleEntry {
  name: string
  match: {
    /** Tool name(s); a rule without one matches any tool. */
    tool?: string | readonly string[]
    /** Case-sensitive substring of the command string. */
    command?: string
    /** Case-sensitive substring of any path argument. */
    path?: string
  }
  decision: 'allow' | 'deny' | 'ask'
  reason?: string
}

export type SourceName = 'rules' | 'jev' | 'llm' | 'human'

/** One link of the chain. Errors and timeouts are the caller's concern. */
export interface DecisionSource {
  name: SourceName
  decide(call: ToolCallView, signal: AbortSignal): Promise<Decision>
}

/** The record one decision produces. `source: 'deny'` marks the exhausted chain. */
export interface DecisionRecord {
  call: ToolCallView
  source: SourceName | 'deny'
  options: readonly ['allow', 'deny', 'ask']
  choice: 'allow' | 'deny' | 'ask'
  reason?: string | undefined
}

/** One bounded model question: the prompt in, the raw answer out. */
export interface ModelAsk {
  (prompt: string, signal: AbortSignal): Promise<string>
}

/** Plugin configuration. The model tier is disabled until a composition binds `ask`. */
export interface ApprovalConfig {
  rules?: RuleEntry[]
  model?: { enabled?: boolean; timeoutMs?: number | undefined; ask?: ModelAsk }
  chain?: SourceName[]
}
