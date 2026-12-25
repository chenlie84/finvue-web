#!/usr/bin/env node
/**
 * 设计规范校验 (design spec guard)
 *
 * 背景：体检发现代码里堆积了 35 种字号、210 个硬编码色值、43 种间距，
 * 这是页面「不高级」的根因（不是审美问题，是没有约束）。docs/DESIGN_SPEC.md
 * 定下了标准，本脚本负责**防止规范重新腐化**。
 *
 * 检查目标（仅针对「已纳入规范」的文件，避免一次性要求全站达标）：
 *   - 间距值必须落在 4px 刻度上（4/8/12/16/24/32/48/64；0 与 1~2px 仅用于重置/描边）
 *   - 字号必须是 9 级阶梯之一（11/12/13/14/16/19/22/28/32）
 *   - 不允许出现十六进制色值硬编码（应走语义 token）
 *   - 不允许半像素字号（12.5px / 9.5px 这类）
 *   - HTML 文件会提取非 <script> 内的内联 <style>...</style> 块进行同口径检查
 *
 * 用法：node scripts/check_design.mjs [--all]
 *   默认只检查 WATCHED 列表；--all 检查 app/static/modules/*.css 与 app/*.html（用于逐步清零）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 已纳入规范的样式与页面文件（新增文件请加入此列表）
const WATCHED = [
  'app/static/modules/design-tokens.css',
  'app/static/modules/motion.css',
  // 第 2 批收敛
  'app/static/modules/daily-review.css',
  'app/static/modules/anchor-dashboard.css',
  // 第 3 批收敛：模块样式、独立页抽出样式与 HTML 壳校验
  'app/static/modules/feishu.css',
  'app/static/modules/backtest.css',
  'app/static/modules/reports-ui.css',
  'app/static/modules/report-shell.css',
  'app/static/modules/market.css',
  'app/static/modules/operations.css',
  'app/static/modules/data-collection.css',
  'app/static/modules/venture.css',
  'app/static/modules/operation-dashboard.css',
  'app/static/modules/live-monitor.css',
  'app/index.html',
  'app/venture.html',
  'app/operation-dashboard.html',
];

// 4px 刻度；另允许 1px/2px（描边、细分隔线，见 DESIGN_SPEC §4/§7）
const SPACING_OK = new Set([0, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64]);
const FONT_OK = new Set([11, 12, 13, 14, 16, 19, 22, 28, 32]);

const errors = [];

function extractStyleText(rel, src) {
  let css = src;
  if (rel.endsWith('.html')) {
    // 先剔除 <script> 内容，避免把 JS 模板字符串里的样式片段误扫为 HTML <style>
    const htmlWithoutScripts = src.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    const blocks = [];
    const styleRe = /<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi;
    let m;
    while ((m = styleRe.exec(htmlWithoutScripts))) {
      blocks.push(m[1]);
    }
    css = blocks.join('\n');
  }
  // 去掉注释，避免把说明文字里的示例当成违规
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function checkFile(rel) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    errors.push(`${rel}: 文件不存在`);
    return;
  }
  const src = fs.readFileSync(full, 'utf8');
  const text = extractStyleText(rel, src);

  // 1) 间距：padding / margin / gap 的 px 值
  const spacePx = /(?:padding|margin|gap)(?:-(?:top|right|bottom|left|inline|block))?[^:;{}]*:\s*([^;{}]+)/gi;
  let m;
  while ((m = spacePx.exec(text))) {
    const decl = m[1];
    // 只检查纯 px 值（var()/百分比/auto 等跳过）
    const pxRe = /(-?\d+(?:\.\d+)?)px/g;
    let p;
    while ((p = pxRe.exec(decl))) {
      const v = Math.abs(parseFloat(p[1]));
      if (!SPACING_OK.has(v)) {
        errors.push(`${rel}: 间距 ${p[0]} 不在 4px 刻度上（应用 --space-* token 或取 4/8/12/16/24/32/48/64）`);
      }
    }
  }

  // 2) 字号
  const fsRe = /font-size\s*:\s*(\d+(?:\.\d+)?)px/gi;
  while ((m = fsRe.exec(text))) {
    const v = parseFloat(m[1]);
    if (!FONT_OK.has(v)) {
      errors.push(`${rel}: 字号 ${v}px 不在 9 级阶梯上（11/12/13/14/16/19/22/28/32）`);
    }
  }

  // 3) 硬编码色值（token 文件是唯一允许定义色值的地方，豁免）
  if (!rel.endsWith('design-tokens.css')) {
    const hexRe = /#[0-9a-fA-F]{3,8}\b/g;
    while ((m = hexRe.exec(text))) {
      errors.push(`${rel}: 硬编码色值 ${m[0]}（应改用 --color-* / --tone-* 语义 token）`);
    }
  }
}

const targets = process.argv.includes('--all')
  ? WATCHED.concat(
      fs.readdirSync(path.join(ROOT, 'app/static/modules'))
        .filter((f) => f.endsWith('.css'))
        .map((f) => `app/static/modules/${f}`),
      fs.readdirSync(path.join(ROOT, 'app'))
        .filter((f) => f.endsWith('.html'))
        .map((f) => `app/${f}`),
    ).filter((v, i, a) => a.indexOf(v) === i)
  : WATCHED;

targets.forEach(checkFile);

if (errors.length) {
  console.error('✗ 设计规范校验失败：');
  // 同类问题聚合显示，避免刷屏
  const byFile = {};
  errors.forEach((e) => {
    const [file] = e.split(':');
    (byFile[file] = byFile[file] || []).push(e);
  });
  Object.keys(byFile).forEach((f) => {
    console.error(`\n  ${f} (${byFile[f].length} 处)`);
    byFile[f].slice(0, 8).forEach((e) => console.error('    - ' + e.split(': ')[1]));
    if (byFile[f].length > 8) console.error(`    … 另有 ${byFile[f].length - 8} 处`);
  });
  process.exit(1);
}
console.log(`✓ 设计规范校验通过：${targets.length} 个文件符合间距/字号/配色规范。`);
