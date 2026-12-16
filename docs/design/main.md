# Approval decision chain

Status: draft

## Scope

This document fixes what the plugin decides and what it records, at rule
granularity. The distribution-level rationale, the preset table and the failure
matrix live in the harness repository's `docs/design/approval.md`; this document
is the contract the code is held to.

## What this plugin replaces, and what it keeps

DSH ships the approval seam: a session policy applied before any answerer, an
answerer waterfall, and an audit pair (`approval/asked` + `approval/decided`).
This plugin keeps that seam untouched and inserts an ordered decision chain in
front of the human answerer.

The experimental `auto-review` plugin hooks `tools/pre-execute` and, under the
`auto` preset only, asks the current model for `allow` or `deny`. This plugin
takes the same hook and the same bounded context, and adds what the original
lacks: typed results with abstention, a deterministic rules tier ahead of the
model, and a decision record.

## The chain

```
rules -> jev -> llm -> human -> deny
```

Each source answers with one typed value:

```ts
type Decision = { decision: 'allow' | 'deny' | 'ask'; reason?: string }
```

`ask` means abstention: the source declines and the next source is consulted.

Hard rules:

1. A source may return only the three values; any other output, a throw, or a
   timeout counts as `ask`.
2. The chain never invents an outcome: an exhausted chain means `deny`.
3. Rules run before any model.
4. Every decision writes one record naming the source that decided.

## Sources

`rules` — a static predicate catalogue over the tool call (command patterns,
path scopes, tool names). Deterministic, model-free, unit-testable. Under the
`strict` preset the rules tier may only deny or abstain, never allow.

`jev` — reserved interface for the decision-model layer (bounded question,
enumerated options, abstention, host re-check). No implementation ships in v1.

`llm` — risk classification over the same bounded context `auto-review` builds
(the tool call, recent session messages, shown schemas), narrowed to the typed
result and given the abstention path.

`human` — the seam's existing answerer waterfall, unchanged.

## Decision record

One event per decision on the requesting session:

```ts
{ approval: 'asked', callId, source: 'rules' | 'jev' | 'llm' | 'human' | 'deny',
  options: ['allow', 'deny', 'ask'], choice, reason?, outcome }
```

`outcome` keeps the seam's vocabulary (`allowed-once`, `rejected`, `cancelled`,
`unavailable`) so existing readers keep working.

## Presets registered

The plugin registers through the existing `permissionPresets` service:

| preset | chain |
|:--|:--|
| `smart` | `rules -> jev -> llm -> human` |
| `strict` | `rules (deny or ask only) -> human` |

`yolo` and `manual` need no chain: they are the existing immediate-allow and
human-only behaviours.

## Configuration

```ts
interface ApprovalConfig {
  /** Rule catalogue entries; an empty catalogue abstains everywhere. */
  rules?: RuleEntry[]
  /** Model tier settings; disabled by default so a bare install never spends tokens. */
  model?: { enabled?: boolean; timeoutMs?: number }
  /** Chain for the smart preset; defaults to ['rules', 'jev', 'llm', 'human']. */
  chain?: Array<'rules' | 'jev' | 'llm' | 'human'>
}
```

## Non-goals

Persistent allow rules, learned rule sets, ledger and statistics, and batch
pre-approval are out of scope. The record format above is what a later learning
tier would consume.

## Removal condition

Delete the chain when upstream ships an ordered, multi-source approval decision
with abstention and a decision record.

## Composition

The plugin decides; the profile supplies the presets and the rule catalogue. Both
rows go in the profile patch, in this order: the presets plugin first (our rows
reference its table), then this plugin.

```yaml
- insert:
    - id: permission-presets
      name: '@deepseek-ai/dsh-permission-presets'
      config:
        presets:
          smart:
            sandbox: workspace-write
            approval: ask
            description: Rules, then the model, then you.
          strict:
            sandbox: read-only
            approval: ask
            description: Rules may only reject or escalate.
    - id: astra-approval
      name: 'astra-dsh-approval'
      config:
        rules:
          - name: deny-root-wipe
            match: { tool: terminal, command: 'rm -rf /' }
            decision: deny
            reason: root wipe
          - name: allow-read-only-list
            match: { tool: terminal, command: 'ls ' }
            decision: allow
        model:
          enabled: false
```

Notes:

- The preset table is the permission-presets plugin's config; this plugin never
  registers presets itself.
- `approval: ask` keeps the seam's human answerer in the loop for anything the
  chain abstains on.
- With `model.enabled: false` the chain is `rules -> human`: deterministic
  decisions first, everything else reaches the human. Enabling the model tier
  requires the composition to bind `model.ask`.
- Under `strict`, an `allow` rule degrades to `ask`; a catalogue that only
  rejects and escalates is what that preset is for.
