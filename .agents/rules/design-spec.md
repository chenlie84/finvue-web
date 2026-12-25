---
description: FinVue Web 前端样式与设计规范约束规则（涉及 app/*.html 与 app/static/modules/*.css 时生效）
summary: Enforce docs/DESIGN_SPEC.md, single-source tokens in design-tokens.css, no inline <style> tags, and check_design.mjs + verify_frontend.mjs verification on UI edits.
---

# FinVue UI 与设计规范守则

修改或新增 `app/*.html`、`app/partials/*.html`、`app/static/modules/*.css` 或界面交互代码时，必须遵守：

1. **阅读设计技能**：先遵循 `.agents/skills/finvue-design/SKILL.md` 与 `docs/DESIGN_SPEC.md`。
2. **唯一数值源**：十六进制色值仅允许在 `app/static/modules/design-tokens.css` 中定义；业务样式使用 `--space-*`、`--fs-*`、`--color-*`、`--tone-*`、`--radius-*`、`--shadow-*`、`--dur-*`、`--chart-bg` 等语义 token。
3. **标尺红线**：
   - 间距（padding / margin / gap）严格使用 4px 刻度：`0, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64` px（`0` 用于重置，`1/2px` 仅用于描边/细分割线）。
   - 字号严格使用 9 级阶梯：`11, 12, 13, 14, 16, 19, 22, 28, 32` px，禁止半像素字号。
   - 禁止在 `app/*.html` 内新写内联 `<style>` 块；新页面样式应拆出到 `app/static/modules/*.css` 并注册进 `scripts/check_design.mjs` 的 `WATCHED` 列表。
4. **交付前校验**：改动后必须运行 `node scripts/check_design.mjs` 和 `node scripts/verify_frontend.mjs` 并确保通过。
