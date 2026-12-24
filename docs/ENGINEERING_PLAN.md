# 工程化改造计划

## 阶段 1：冻结现有功能，隔离线上目录

- `finvue-web` 作为新的线上化目录。
- 当前 `3030` 本地实验服务保持不动。
- 大文件数据不复制进新目录，只保留代码和依赖声明。

## 阶段 2：数据层重构

- 客户库、主播库、逐字稿库、报告库迁出 JSON 文件。
- 线上固定使用 MySQL；本地 JSON 只作为一次性迁移来源，不作为运行数据源。
- 所有列表页使用分页、搜索、排序接口。
- 上传源文件、PDF/HTML 导出产物和报告插图写入 CEPH S3，避免多机器部署时依赖代码目录。

## 阶段 3：API 与任务队列

- 建立 `/api/customers/*`、`/api/anchors/*`、`/api/reports/*`、`/api/transcripts/*`。
- 同步抖音数据、AI 批量分析、摘要生成全部做成 job。
- 前端通过 job id 查询状态和结果。

## 阶段 4：前端模块化

- 把 `index.html` 拆成页面模块、数据模块、渲染模块。
- 先保持原生 HTML/JS，稳定后再评估 React/Vite 或 Next.js。

## 当前优化优先级

### P0：先稳住维护边界

- 全站主题基座统一维护在 `app/static/modules/theme-system.css`，后续跨页面视觉样式不要继续写入 `app/index.html`。
- `app/index.html` 继续拆分：版本公告已抽到 `app/static/modules/releases.js`，通用 UI 已抽到 `app/static/modules/ui-core.js`，AI 对话已抽到 `app/static/modules/ai-chat.js`，管理后台核心已抽到 `app/static/modules/admin-core.js`，后台 API/总配置包已抽到 `app/static/modules/admin-config.js`，报告导出中心已抽到 `app/static/modules/export-center.js`，直播/主播直接导出链路已抽到 `app/static/modules/live-report-export.js`，直播分析生成/流式进度/报告渲染已抽到 `app/static/modules/live-analysis.js`；下一步继续拆全局状态和路由。
- 行情复盘生成脚本拆成流水线阶段：交易日解析、行情抓取、板块扫描、成分股补全、新闻证据、AI 归因、渲染落盘和诊断输出。
- 后台定时任务增加数据库分布式锁，避免多 worker 或多容器部署时重复抓取、重复推送、重复生成复盘。
- 为登录、配置包导入、飞书推送、热搜抓取、行情复盘和数据采集补最小冒烟测试。

### P1：提高线上稳定性

- 登录增加限流和失败锁定；生产环境默认关闭开放注册。
- 生产环境 API 错误返回标准错误码和阶段信息，详细异常只写入服务日志。
- ~~`store.py` 和 `api/operation.py` 按业务域拆分，降低单文件修改风险。~~ ✅ 已完成（见 `## 已完成的架构收敛`）。
- ~~数据库访问层引入连接池，减少高并发下频繁创建连接的成本。~~ ✅ 已完成（DBUtils 连接池）。
- ~~登录增加限流和失败锁定~~ ✅ 已完成（落库 `finvue_login_attempts`，多进程安全）。
- 数据采集模块增加临时文件清理、评论文件大小上限和采集记录保留策略。

### P2：体验与可观测性

- 热搜追踪增加主题聚类、跨平台重复话题合并、来源新鲜度和平台异常提示。
- 实时行情和行情复盘统一展示数据源权限状态，例如 TuShare 权限不足时明确显示降级来源。
- 管理后台增加调度任务看板：最近运行时间、耗时、失败阶段、下次执行时间。
- 版本更新已从 `index.html` 内置数组迁移到 `releases.js`；通用 UI 已迁移到 `ui-core.js`；AI 对话脚本已迁移到 `ai-chat.js`；后台分区切换、概览摘要、用户和权限管理已迁移到 `admin-core.js`；后台 API 路由池、AI 配置和总配置包已迁移到 `admin-config.js`；报告导出中心已迁移到 `export-center.js`；直播分析页和主播资料库的直接导出链路已迁移到 `live-report-export.js`；直播分析生成与渲染链路已迁移到 `live-analysis.js`。后续可继续把版本记录演进为后端 JSON 或数据库配置。
- 逐步替换大段 `innerHTML` 和 inline `onclick`，降低 XSS 和样式串扰风险。

## 已完成的架构收敛（2026-12-24）

### 1. 前端工作台拆分（app/index.html：11,522 行 → 101 行外壳）

`app/index.html` 现在是 **Jinja 外壳**，不再内联业务代码：

```text
app/index.html                     # 外壳：<head> + {% include %} + <script> 清单
app/partials/login.html            # pg-login 静态标记
app/partials/dashboard.html        # pg-dashboard 静态标记（21 个工作分区）
app/partials/admin.html            # pg-admin 静态标记
app/static/legacy/js/00..24-*.js   # 原 9,503 行内联脚本 → 25 个顺序敏感模块
```

**关键维护契约（务必遵守）：**

1. `app/static/legacy/js/NN-*.js` 是**经典脚本**（非 ES module），全部运行在全局作用域，
   函数/常量**跨模块互相引用**，因此——
   - **顺序不可调整**（由 `NN` 前缀保证，`index.html` 中按 00→24 依次引入）；
   - **不能改成 `type="module"`**（会切断全局可见性）；
   - 新增/重命名模块后必须同步调整 `index.html` 的 `<script>` 清单。
2. 拆分是**无损的**：把 25 个模块按序拼接 + 还原 `<head>`/partials，可得到与原文件字节一致
   的 HTML；`<script>` 中被替换的仅是「一段内联脚本」→「25 个外链脚本」这一处传输方式。
3. **改完前端务必运行结构校验**：`node scripts/verify_frontend.mjs`（语法 + 顺序 + partial 完整性）。
4. 仍待收敛（后续）：177 处 `onclick=` 与 118 处 `innerHTML` 属 XSS 面，建议逐步替换为
   事件委托与 `textContent`/模板转义；全局 `state` 可进一步收敛到单一命名空间。

### 2. 后端单体文件按业务域拆包

```text
store/                 # 原 store.py（1,928 行）→ 领域包
  _common utils prompts settings users anchors libraries customers jobs
  __init__.py          # 重新导出全部历史 API（含 store._id/_json/_dt），调用方零改动

api/operation/         # 原 api/operation.py（2,600 行）→ 领域包
  _common router + helpers
  csv_import records analytics online_import
  __init__.py          # 共享一个 APIRouter；main.py / 测试 zero-change
```

**等价性保证**：`store/` 的导出名、函数签名、模块常量与纯函数行为与原文件逐项一致；
`api/operation/` 路由表（20 条，路径+方法+名称）与全部 34 个函数 AST 完全一致。

### 3. 后端安全与稳定性加固

- `/api/prompts`、`/api/prompts/{id}` 两个接口补齐鉴权（此前未登录可读，泄露提示词资产）。
- 会话 Cookie 在 `IS_PRODUCTION` 下自动 `Secure`。
- 登录限流落库 `finvue_login_attempts`（原子 upsert，多进程/多容器安全；无库时内存降级）。
- `db.py` 改用 DBUtils 连接池（普通池 + 独立 multi-statement 池），减少握手开销。

### 4. 回归方式

```bash
source .venv/bin/activate
python -m pytest tests -q          # 后端单测
node --test tests/ops-metrics.test.cjs   # 前端指标算法单测
node scripts/verify_frontend.mjs   # 前端结构校验
```

### 5. 创投雷达（venture）迭代

- 内联脚本抽到 `app/static/modules/venture.js`（`app/venture.html` 810→约 380 行）。
- 交互优化：深链 `#map|funds|chain`（现含 `compare`）、hashchange/popstate 前进后退、
  中文归一化搜索、aria/键盘无障碍、局部重绘（切机构/链条不再重建整页）。
- **机构交叉对比**（`#compare`）：最多并排 3 家，对照出手阶段/主投方向/代表案例/风格/
  顺着找；自动识别「方向重合」与「共同出手项目」并高亮，底部给出重合读数。
  选择持久化在 `localStorage['finvue.venture.compare']`。
- API 冒烟：`tests/test_venture.py`（鉴权、q/cat 过滤、详情/404、meta 计数）。
- 创投雷达：时间线新增「方向筛选」（按机构级方向，诚实不臆造项目级赛道）+ 「大类›具体方向›
  项目›进入轮次」面包屑钻取；机构详情的方向标签/项目名可一键跳转到对应时间线。
- 创投雷达新增「资金推演」默认页：赛道按 heat 热度排序的条形图 + 点击看「谁在投」，
  机构卡片列出其代表项目并可钻取到机构清单/项目时间线；产业地图赛道行可回流。
  诚实口径：融资规模多为定性描述，仅具身智能有 735 亿元硬数字，故用热度做可比排序。
- 创投雷达新增「赛道矩阵」页（机构×赛道覆盖热力图）：格深＝命中方向数，点格子看
  命中方向与被投项目，可跳机构清单/项目时间线；深色自适应、窄屏横向滚动。
