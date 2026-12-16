---
description: "Astra Harness 的审批决策链。插件保留 DSH 的审批接缝，并在人类应答者之前插入一条有序链："
kind: "package-reference"
---

# astra-dsh-approval

[English](README.md) | 中文

## 概述

Astra Harness 的审批决策链。插件保留 DSH 的审批接缝，并在人类应答者之前插入一条有序链：

```
rules -> jev -> llm -> human -> deny
```

每个来源以 `allow`、`deny` 或 `ask` 作答；`ask` 是一等的弃权，链继续向下。链耗尽即拒绝——插件从不把不确定变成许可。每个决定都写入一条记录，标明是哪个来源做出的。

与实验性的 `auto-review` 插件不同，本插件补上弃权、决策记录，以及一个在任何模型之前运行的确定性规则层。

## 目录

- 状态
- 契约
- 许可证

## 状态

设计契约已落地；实现进行中。见 `docs/design/main.md`。

## 契约

- `docs/design/main.md` —— 链、来源、决策记录、预设、配置。
- `docs/design/main.zh.md` —— 同一契约的中文版。
- 发行版层面的原理见 harness 仓库的 `docs/design/approval.md`。

## 许可证

AGPL-3.0-or-later。见 `LICENSE` 与 `NOTICE`。

## 开发备注

树内开发：用仓库的标准工作流构建与测试（`pnpm run build`、`pnpm run test`）；循环流程见根 README 和 AGENTS.md。

## 模型体验

间接地，经由以工具结果形式抵达模型的审批答复。

#### KV Cache 效应

审批结果作为工具结果追加并延长前缀；链条本身从不改写更早的请求内容。


## 已知限制与延后工作

- **实现进行中** — 设计契约已落地，但人类应答者之前的有序链仍在建造中。
- **规则层是静态的** — 学习到的规则集属于后续层级；今天规则来源可以拒绝或升级，但不会从经验中放行。
