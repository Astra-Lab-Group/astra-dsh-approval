import type { Decision, RuleEntry, ToolCallView } from './types.ts'

function toolMatches(rule: RuleEntry, call: ToolCallView): boolean {
  const wanted = rule.match.tool
  if (wanted === undefined) return true
  return Array.isArray(wanted) ? wanted.includes(call.tool) : wanted === call.tool
}

function entryMatches(rule: RuleEntry, call: ToolCallView): boolean {
  if (!toolMatches(rule, call)) return false
  if (rule.match.command !== undefined) {
    if (call.command === undefined || !call.command.includes(rule.match.command)) return false
  }
  if (rule.match.path !== undefined) {
    if (call.paths === undefined || !call.paths.some(path => path.includes(rule.match.path as string))) return false
  }
  return true
}

/**
 * Evaluate the catalogue in declaration order; the first matching entry decides.
 * No match abstains — the catalogue never implies permission by silence.
 *
 * `allowOnly` restricts the catalogue to reject-or-escalate (the `strict`
 * preset): a matching allow entry degrades to `ask` instead of granting.
 */
export function evaluateRules(
  catalogue: readonly RuleEntry[],
  call: ToolCallView,
  options: { allowOnly?: boolean } = {},
): Decision {
  for (const rule of catalogue) {
    if (!entryMatches(rule, call)) continue
    if (rule.decision === 'allow' && options.allowOnly === true) {
      return { decision: 'ask', reason: `rule "${rule.name}" may not grant under this preset` }
    }
    return rule.reason === undefined
      ? { decision: rule.decision }
      : { decision: rule.decision, reason: rule.reason }
  }
  return { decision: 'ask' }
}
