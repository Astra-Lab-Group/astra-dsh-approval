# 审批决策链

状态：草案

## 范围

本文档以规则为粒度固定本插件决策什么、记录什么。发行版层面的理由、预设表与失败矩阵位于 harness 仓库的 `docs/design/approval.md`；本文档是代码必须遵守的契约。

## 本插件替换什么、保留什么

DSH 自带审批缝：在任何答案器之前生效的会话策略、答案器瀑布，以及审计对（`approval/asked` + `approval/decided`）。本插件原样保留该缝，并在人工答案器之前插入一条有序决策链。

实验性 `auto-review` 插件挂在 `tools/pre-execute`，且仅在 `auto` 预设下向当前模型询问 `allow` 或 `deny`。本插件沿用同一钩子与同一有界上下文，并补上原实现缺失的三件事：带弃权的类型化结果、位于模型之前的确定性规则层、以及决策记录。

## 决策链

```
rules -> jev -> llm -> human -> deny
```

每个来源以一个带类型的值作答：

```ts
type Decision = { decision: 'allow' | 'deny' | 'ask'; reason?: string }
```

`ask` 表示弃权：该来源拒绝决策，链交给下一个来源。

硬规则：

1. 来源只能返回上述三个值；其他任何输出、抛错或超时都算作 `ask`。
2. 链绝不发明结果：链耗尽即 `deny`。
3. 规则先于任何模型运行。
4. 每次决策写一条记录，标明作出决策的来源。

## 各来源

`rules` —— 关于工具调用的静态谓词目录（命令模式、路径范围、工具名）。确定性、无需模型、可单测。在 `strict` 预设下，规则层只允许拒绝或弃权，永不自动放行。

`jev` —— 为决策模型层保留的接口（有界问题、枚举选项、弃权、宿主复核）。v1 不交付实现。

`llm` —— 在与 `auto-review` 相同的有界上下文（工具调用、会话近期消息、已展示 schema）上做风险分类，收窄为上述类型化结果，并补上弃权路径。

`human` —— 缝既有的答案器瀑布，保持不变。

## 决策记录

每次决策在发起会话上写一条事件：

```ts
{ approval: 'asked', callId, source: 'rules' | 'jev' | 'llm' | 'human' | 'deny',
  options: ['allow', 'deny', 'ask'], choice, reason?, outcome }
```

`outcome` 沿用缝的词表（`allowed-once`、`rejected`、`cancelled`、`unavailable`），使既有读取者继续可用。

## 注册的预设

插件通过既有的 `permissionPresets` 服务注册：

| 预设 | 链 |
|:--|:--|
| `smart` | `rules -> jev -> llm -> human` |
| `strict` | `rules（只拒或弃权） -> human` |

`yolo` 与 `manual` 无需链：它们就是既有的"直接放行"与"只问人工"行为。

## 配置

```ts
interface ApprovalConfig {
  /** Rule catalogue entries; an empty catalogue abstains everywhere. */
  rules?: RuleEntry[]
  /** Model tier settings; disabled by default so a bare install never spends tokens. */
  model?: { enabled?: boolean; timeoutMs?: number }
  /** Chain for the smart preset; defaults to ['rules','jev','llm','human']. */
  chain?: Array<'rules' | 'jev' | 'llm' | 'human'>
}
```

## 非目标

持久允许规则、学习规则集、账本与统计、批量预批均不在范围内。上面的记录格式正是更晚的学习层要消费的数据。

## 移除条件

当上游提供有序、多来源、支持弃权且带决策记录的审批决策时，删除本链。

## 组合方式

插件负责决策，profile 提供预设与规则目录。两行都写进 profile patch，顺序是：先预设插件（我们的行引用它的表），再本插件。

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

要点：

- 预设表属于预设插件的配置；本插件从不自行注册预设。
- `approval: ask` 让缝的人工答案器留在链路中，兜住链弃权的一切。
- `model.enabled: false` 时链是 `rules -> human`：确定性判断优先，其余到达人工。启用模型层需要组合方绑定 `model.ask`。
- 在 `strict` 下，`allow` 规则会降级为 `ask`；该预设面向只拒或升级的目录。
