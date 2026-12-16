# AGENTS.md — astra-dsh-approval

## Scope

The Astra Harness approval decision chain, published as
`@astra-lab-group/astra-dsh-approval`. It keeps the DSH approval seam and inserts
an ordered chain in front of the human answerer:

```
rules -> jev -> llm -> human -> deny
```

## Layout

- `src/` — the rule catalogue, the model source, the chain and the decision
  record.
- `tests/` — unit tests for rule evaluation, the model answer parser and the
  chain.
- `docs/design/main.md` — the package contract.

## Commands

```sh
pnpm install
pnpm run build
pnpm run typecheck
pnpm test
```
