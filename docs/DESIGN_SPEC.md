# FinVue 设计规范（Design Spec）

> 来源：参考 Apple HIG / Material Design 3 / Microsoft Fluent 2 / IBM Carbon /
> Atlassian Design System / Ant Design 的公开规范，提炼为本项目专用标准。
>
> **为什么需要这份文档**：体检发现代码里有 **35 种字号、210 个硬编码色值、
> 43 种间距**，缺少统一尺度 —— 这正是页面"看着不高级"的根因，不是审美问题，
> 而是没有约束。后续任何 UI 改动都应先查本规范，再动代码。

---

## 1. 间距：4px 基准，只用 8 档

参考 Carbon（2/4/8px 明确标准）与 Fluent 2（4px 基准）。**禁止使用 6/7/9/13/18 等散值。**

| Token | 值 | 典型用途 |
|---|---|---|
| `--space-1` | 4px | 图标与文字之间、标签内边距 |
| `--space-2` | 8px | 紧密元素间隔、小按钮内边距 |
| `--space-3` | 12px | 表单控件内边距、列表行内距 |
| `--space-4` | 16px | 卡片内边距基准、段落间距 |
| `--space-5` | 24px | 区块内分隔 |
| `--space-6` | 32px | 区块之间 |
| `--space-7` | 48px | 大区块之间 |
| `--space-8` | 64px | 页面级留白 |

**规则**：所有 `padding` / `margin` / `gap` 取上面 8 个值之一。
视觉上需要"紧一点"时往下走一档（16→12），不要发明 14px。

---

## 2. 字号：7 级阶梯，禁止半像素

参考 Apple HIG 的 type ramp 与 Material 3 的 scale。**禁止 12.5px / 9.5px / 10.5px 这类半值。**

| Token | 值 | 字重 | 用途 |
|---|---|---|---|
| `--fs-caption` | 11px | 500 | 标签、角标、辅助说明 |
| `--fs-small` | 12px | 400 | 表格次要列、元信息 |
| `--fs-body` | 13px | 400 | 正文默认（本项目正文偏小，符合数据密集型场景） |
| `--fs-body-lg` | 14px | 400 | 强调正文、表单输入 |
| `--fs-title-sm` | 16px | 500 | 卡片标题 |
| `--fs-title` | 19px | 600 | 区块标题、页头标题 |
| `--fs-metric` | 22px | 600 | 指标数字（KPI，需比标题更醒目） |
| `--fs-display` | 28px | 500 | 关键数字（KPI） |
| `--fs-display-lg` | 32px | 600 | 看板头部主 KPI 大数字 |

**行高**：正文 1.6，标题 1.2–1.35，数字 1.05。
**字距**：中文正文 0，英文/数字标题 `-0.02em`，数字用 `tabular-nums` 对齐。

---

## 3. 栅格与容器

- **内容最大宽度**：1180px（阅读类） / 1440px（数据看板）
- **栅格**：12 列，列间距 24px（参考 Ant Design 24 栅格）
- **页面左右留白**：桌面 32px，平板 20px，手机 12px
- **断点**：`≤760px`（手机）/ `≤1024px`（平板）/ `>1024px`（桌面）

---

## 4. 圆角与描边

| Token | 值 | 用途 |
|---|---|---|
| `--radius-sm` | 4px | 输入框、小标签、按钮 |
| `--radius-md` | 8px | 卡片、面板 |
| `--radius-lg` | 12px | 弹窗、大容器 |
| `--radius-full` | 999px | 胶囊按钮、chips |

描边统一 `1px`，颜色用 `--color-border`；强调态用 `--color-border-strong`。
**不用** 1.5px / 2px 描边（除非是 focus ring）。

---

## 5. 色彩：只用语义 token

**禁止在业务样式里写十六进制色值。** 必须走语义变量：

| 语义 | Token | 用途 |
|---|---|---|
| 页面底 | `--color-bg-0` | 最底层 |
| 卡片 | `--color-bg-1` | 面板、卡片 |
| 次级面 | `--color-bg-2` | 侧栏、表格头、hover |
| 描边 | `--color-border` | 分隔线 |
| 主文字 | `--color-text-0` | 标题、正文 |
| 次文字 | `--color-text-1` | 说明、次要信息 |
| 弱文字 | `--color-text-2` | 占位符、禁用 |
| 主色 | `--color-accent` | 链接、选中、主按钮 |
| 语义 | `--color-green` / `--color-red` | 涨/跌、成功/失败 |

需要新的颜色时，**先在 token 层加语义变量**，再引用，不要就地写死。

---

## 6. 阴影：3 级

| Token | 用途 |
|---|---|
| `--shadow-sm` | 卡片静止态 |
| `--shadow-md` | 卡片 hover、下拉菜单 |
| `--shadow-lg` | 弹窗、浮层 |

**禁止** 发光阴影（`--shadow-glow` 已废弃）。

---

## 7. 动效

- 时长：`120ms`（微交互）/ `200ms`（面板）/ `320ms`（页面过渡）
- 缓动：`cubic-bezier(.22,.8,.24,1)`（进出）、`ease-out`（消失）
- **必须** 尊重 `prefers-reduced-motion: reduce`
- 不给表格、图表加装饰性动画

---

## 8. 落地方式

规范靠三层保证：

1. **Token 层**：`app/static/modules/design-tokens.css`（唯一数值与语义色值来源，含深浅双主题及 `html.fv-venture` 独立语义色）
2. **校验层**：`scripts/check_design.mjs` —— 校验已纳管的模块 CSS 与 HTML 页面内联 `<style>`（支持 `--all` 审计 `app/static/modules/*.css` 与 `app/*.html` 历史债务），阻断非 4px 刻度间距 / 十六进制色值硬编码 / 非 9 级阶梯字号，防止规范重新腐化。
3. **Agent 约束层**：`.agents/skills/finvue-design/SKILL.md` 与 `.agents/rules/design-spec.md` —— 将六大设计规范收敛为 FinVue 专属工程技能与工作区守则（单 Token 源、四态完整性、双主题与响应式校验）。

---

## 9. 参考规范原文

- Apple HIG — https://developer.apple.com/design/human-interface-guidelines/
- Material Design 3 — https://m3.material.io/foundations/layout/understanding-layout/overview
- Microsoft Fluent 2 — https://fluent2.microsoft.design/layout
- IBM Carbon — https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview
- Atlassian — https://atlassian.design/foundations/spacing
- Ant Design — https://ant.design/docs/spec/layout-cn
