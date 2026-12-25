---
name: finvue-design
description: Project design system and UI engineering skill for finvue-web. Use when creating, refactoring, or reviewing any HTML page, modal, dashboard, chart wrapper, or CSS module under app/. Enforces the 6-spec synthesis (Apple HIG, Material 3, Fluent 2, Carbon, Atlassian, Ant Design), single-source tokens in design-tokens.css, automated check_design.mjs guards, 4-state UI completeness, and dual-theme/responsive checks.
---

# FinVue Web 设计系统与 UI 工程规范

本技能将业界 6 套官方设计规范的方法论（Apple HIG、Google Material Design 3、Microsoft Fluent 2、IBM Carbon、Atlassian Design System、Ant Design）收敛为 `finvue-web` 项目的单一工程约束与交付标准。

参考权威文件：
- 规范总纲：`docs/DESIGN_SPEC.md`
- 唯一 Token 源：`app/static/modules/design-tokens.css`
- 自动门禁：`scripts/check_design.mjs` 与 `scripts/verify_frontend.mjs`

---

## 1. 六套官方规范的 FinVue 取舍矩阵

做界面取舍时不要自由发挥，按下列映射决策：

1. **IBM Carbon & Ant Design -> 高密度金融工作台纪律**
   - 信息密度与间距严格对齐 `4px` 基准刻度：`0, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64`（`0` 仅用于重置，`1px`/`2px` 仅用于描边与细分隔线）。
   - 所有金额、涨跌幅、KPI 指标与数据表格必须使用 `font-variant-numeric: tabular-nums`，确保列对齐不抖动。
   - 使用 12 列网格与响应式断点（`<= 1024px`、`<= 760px`）。
2. **Apple HIG & Google Material Design 3 -> 字阶、聚焦与无障碍**
   - 字号严格限定在 9 级阶梯：`11 / 12 / 13 / 14 / 16 / 19 / 22 / 28 / 32` px（优先使用 `--fs-*` token），禁止半像素（如 `12.5px`、`9.5px`）或任意中间字号。
   - 交互控件保留明确的 `:focus-visible` 焦点环、足够点击热区与语义化按钮/标签，并尊重 `prefers-reduced-motion`。
3. **Microsoft Fluent 2 & Atlassian Design System -> 克制的层级与语义化表面**
   - 遵循低噪音表面层次与克制阴影（`--shadow-*` 三级深度、`--radius-*` 圆角、`--dur-*` 动效时长）。
   - 用 `1px` 细分割线与表面明度差区分区块，避免重阴影堆叠和装饰性渐变。

---

## 2. 单一 Token 源与 CSS 架构约束

1. **唯一色值定义源**：十六进制色值（`#hex`）只允许写在 `app/static/modules/design-tokens.css` 内（含 `html.fv-venture` 与 `[data-theme="dark"]` 语义变量）。业务样式模块与 HTML 只能引用语义变量（如 `--color-*`、`--tone-*`、`--tone-scrim-alpha`、`--chart-bg`）。
2. **禁止页面内联 `<style>`**：新增或改造 `app/*.html` 页面时，禁止编写 `<style>...</style>`，必须外置到 `app/static/modules/<module>.css` 并引入 `design-tokens.css`。
3. **禁止新建主题覆盖层**：不得再新增类似 `theme-system.css`、`fv-design.css`、`indigo.css` 的平行主题大覆盖文件；改造旧页面时应向 `design-tokens.css` 收敛。
4. **门禁列表同步扩展**：每新增样式文件或完成一个旧文件收敛，必须同步将其路径加入 `scripts/check_design.mjs` 的 `WATCHED` 数组。
5. **保护既有脚本契约**：修改 `app/index.html`、`partials/` 或模块结构时，不得破坏 `legacy/js/00..24-*.js` 经典脚本加载顺序与依赖的 DOM ID（由 `scripts/verify_frontend.mjs` 守卫）。

---

## 3. 组件与页面交付清单（缺一不可）

每次创建或重构 UI 模块/页面时，必须逐项检查：

- **四态完整性**：异步卡片、列表、表格、表单操作必须显式覆盖 `Default`（正常态）、`Loading`（骨架/加载态，不跳版）、`Empty`（空态含引导文案）、`Error`（错误提示与可恢复重试路径）。
- **双主题一致性**：同时检查浅色（默认）与深色（`[data-theme="dark"]`）主题下的文字对比度、边框可见性、遮罩透明度（`--tone-scrim-alpha`）与图表底色（`--chart-bg`）。
- **多端响应式**：核对桌面（`1440px`）、平板（`<=1024px`）与窄屏（`<=760px`）下的布局，确保无横向溢出、宽表格有容器内滚动、操作栏正常折行。
- **数字与语义卫生**：金融数字使用 `tabular-nums`；纯图标按钮补齐 `aria-label` 或 `title`；交互状态区分 `hover` / `active` / `disabled`。

---

## 4. 强制验证工作流

任何 UI/样式改动完成后，按顺序执行以下验证：

1. **设计规范门禁（必跑，零失败）**：
   ```bash
   node scripts/check_design.mjs
   ```
   若本次改造了未在 `WATCHED` 中的历史文件（如 `hotspot.css`、`customer-*.html`、`sop.html`），应先将其清零并加入 `WATCHED` 再执行。
2. **前端脚本与片段完整性（必跑，零失败）**：
   ```bash
   node scripts/verify_frontend.mjs
   ```
3. **关联单测（改动运营/指标/前端逻辑时必跑）**：
   ```bash
   node --test tests/ops-metrics.test.cjs
   ```
4. **全站历史债务审计（只观察，勿引入新增违规）**：
   ```bash
   node scripts/check_design.mjs --all
   ```
