#!/usr/bin/env node
/**
 * FinVue 前端结构校验 (frontend structure guard)
 *
 * index.html 的旧版脚本被拆成 app/static/legacy/js/NN-*.js 共 25 个「顺序敏感」
 * 的经典脚本（非 ES module，依赖全局作用域互相调用）。任何一次重排/改名/漏引
 * 都会在运行时静默出错，因此把这份契约固化成可执行校验：
 *
 *   1) 每个模块都能通过语法检查（node --check 等价：new vm.Script）。
 *   2) index.html 的 <script> 标签按 00..24 顺序、且一个不漏地引用了这些模块。
 *   3) 三个 Jinja partial（login/dashboard/admin）存在且非空。
 *
 * 退出码 0 = 通过；非 0 = 失败（可直接用于 CI / pre-commit）。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LEGACY_DIR = path.join(ROOT, 'app/static/legacy/js');
const INDEX = path.join(ROOT, 'app/index.html');

const errors = [];

// 1) 读取并排序模块文件
let files;
try {
  files = fs.readdirSync(LEGACY_DIR).filter((f) => /^\d\d-.+\.js$/.test(f)).sort();
} catch (e) {
  errors.push(`无法读取 ${LEGACY_DIR}: ${e.message}`);
  files = [];
}
if (files.length === 0) errors.push('没有找到 legacy 模块 (NN-*.js)');

// 2) 每个模块语法检查
for (const f of files) {
  const full = path.join(LEGACY_DIR, f);
  const src = fs.readFileSync(full, 'utf8');
  try {
    new vm.Script(src, { filename: full }); // 仅编译，不执行
  } catch (e) {
    errors.push(`语法错误 ${f}: ${e.message}`);
  }
}

// 3) index.html 是否按顺序、全量引用
let html = '';
try {
  html = fs.readFileSync(INDEX, 'utf8');
} catch (e) {
  errors.push(`无法读取 ${INDEX}: ${e.message}`);
}
const referenced = [...html.matchAll(/legacy\/js\/(\d\d-[^?"']+)\.js/g)].map((m) => m[1] + '.js');
const expectedOrder = files;
const sameLength = referenced.length === expectedOrder.length;
const sameOrder = sameLength && referenced.every((v, i) => v === expectedOrder[i]);
if (!sameOrder) {
  errors.push(
    `index.html 引用的 legacy 模块与目录不一致:\n  引用(${referenced.length}): ${referenced.join(', ')}\n  目录(${expectedOrder.length}): ${expectedOrder.join(', ')}`,
  );
}

// 4) partials 存在且非空
for (const p of ['login.html', 'dashboard.html', 'admin.html']) {
  const full = path.join(ROOT, 'app/partials', p);
  if (!fs.existsSync(full)) errors.push(`缺少 partial: app/partials/${p}`);
  else if (fs.statSync(full).size < 100) errors.push(`partial 过小，疑似空文件: app/partials/${p}`);
}

// 5) 独立页面与新增模块脚本语法检查
for (const rel of ['app/static/modules/venture.js', 'app/static/modules/motion.js', 'app/static/modules/live-monitor.js']) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) { errors.push(`缺少独立脚本: ${rel}`); continue; }
  try { new vm.Script(fs.readFileSync(full, 'utf8'), { filename: full }); }
  catch (e) { errors.push(`语法错误 ${rel}: ${e.message}`); }
}

if (errors.length) {
  console.error('✗ 前端结构校验失败:\n' + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log(`✓ 前端结构校验通过：${files.length} 个 legacy 模块语法正常，index.html 顺序引用完整，3 个 partial 就绪，独立页面脚本正常。`);
