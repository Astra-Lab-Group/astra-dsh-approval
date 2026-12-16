---
description: "Approval decision chain for Astra Harness. The plugin keeps the DSH approval seam and inserts an ordered chain in front of the human answerer:"
kind: "package-reference"
---

# astra-dsh-approval

English | [中文](README.zh.md)

## Summary


Approval decision chain for Astra Harness. The plugin keeps the DSH approval seam and inserts an ordered chain in front of the human answerer:

```
rules -> jev -> llm -> human -> deny
```

Each source answers with `allow`, `deny`, or `ask`; `ask` is first-class abstention and the chain continues. An exhausted chain denies — the plugin never turns uncertainty into permission. Every decision writes a record naming the source that decided it.

Unlike the experimental `auto-review` plugin, this one adds abstention, a decision record, and a deterministic rules tier that runs before any model.

## Table of Contents

- Status
- Contract
- License

## Status

Design contract landed; implementation in progress. See `docs/design/main.md`.

## Contract

- `docs/design/main.md` — the chain, sources, decision record, presets, config.
- `docs/design/main.zh.md` — the same contract in Chinese.
- The distribution-level rationale lives in the harness repository's `docs/design/approval.md`.

## License

AGPL-3.0-or-later. See `LICENSE` and `NOTICE`.

## Dev Note

Developed in-tree: build and test with the repository's standard workflow (`pnpm run build`, `pnpm run test`); see the root README and AGENTS.md for the loop.

## Model Experience

Indirectly, through the approval answers that reach the model as tool results.

#### KV Cache effect

An approval result appends as a tool result and extends the prefix; the chain itself never rewrites prior request content.

## Known Limitations and Deferred Work

- **Implementation in progress** — the design contract has landed, but the ordered chain in front of the human answerer is still being built.
- **The rules tier is static** — learned rule sets are a later tier; today the rules source can reject or escalate but not allow from experience.
