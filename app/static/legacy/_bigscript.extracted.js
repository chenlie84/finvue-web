// 主题切换（统一交由 theme-controller.js 管理，避免双 key 冲突）
function setTheme(theme) {
  setTimeout(function () { try { window.pushVentureTheme && window.pushVentureTheme(); } catch (err) {} }, 60);
  if (window.FinVueTheme && typeof window.FinVueTheme.apply === 'function') {
    window.FinVueTheme.apply(theme);
    return;
  }
  document.documentElement.setAttribute('data-theme', theme === 'light' ? 'light' : 'dark');
}
function initTheme() {
  if (window.FinVueTheme && typeof window.FinVueTheme.init === 'function') {
    window.FinVueTheme.init();
  }
}

// 顶栏账号下拉菜单
function closeAllAccountMenus() {
  document.querySelectorAll('.account-menu.open').forEach((el) => el.classList.remove('open'));
}
function toggleAccountMenu(menuId) {
  const target = document.getElementById(menuId);
  if (!target) return;
  const wasOpen = target.classList.contains('open');
  closeAllAccountMenus();
  if (!wasOpen) target.classList.add('open');
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.account-menu')) closeAllAccountMenus();
});

const PROMPT_PRESETS = {
  risk: "识别直播中所有合规风险点，包括承诺收益、诱导交易、夸大能力等，标注严重程度并提供修改方案。",
  score: "以打分报告输出：总分（100分制）、各维度子项分、亮点3条、优先改进清单，一句话总评。",
  comprehensive: "输出一份综合报告：先给执行摘要，再分角色能力、内容结构、合规风险、热点利用、用户转化五个模块展开，最后给出优化路线图。",
  evaluation: "请先输出财经主播结构化标签字典，再输出主播评价体系报告。结构化字典必须包含 合规风控评级、合规/违规证据、主流派标签、语言指纹、人设与共情能力、逼单与转化逻辑、一句话画像总结；主流派标签必须从讲台派（学院/投教型）、实战派（交易员/复盘型）、伴读派（陪伴/热点解盘型）、猎手派（情绪/煽动型）四个里面钉死一个，不允许模糊或多选；报告部分必须包含主播画像归类、六维评分总表、关键证据摘录、合规风险清单、结构节奏分析、互动与转化归因、优先优化建议与下次直播训练动作，所有建议必须跟主流派标签对齐。",
  newbie: "请输出一份结构化的新人面试分析报告，必须严格结合候选人简历与面试逐字稿，不允许脱离证据泛泛评价。报告必须按以下结构输出：1. 面试结论：给出总评、理由、优点、缺点；2. 维度评分总表：至少覆盖合规意识与风险边界、内容专业度与逻辑严谨度、互动能力、留人话术能力、口播表现五项，表头固定为“评估维度｜分数（满分10）｜评分依据（逐字稿证据）｜风险/短板｜提升建议”；3. 关键证据摘录：按合规风险、专业度、表达问题、互动缺失四类摘录原话并逐条点评；4. 简历与面试匹配分析：表头固定为“简历信息点｜面试中的体现情况｜一致 / 弱一致 / 不一致｜风险提示｜判断结论”；5. 问题清单（按优先级）；6. 话术优化建议：输出“场景｜原始表达｜存在问题｜优化目标｜建议替换话术（专业、准确、合规）”表格；7. 7天训练计划：按 Day1-Day7 给训练动作；8. 面试结论与录用建议：表头固定为“项目｜结论”，至少包含面试总评、当前等级、是否建议录用、录用后重点带教方向。输出必须引用候选人原话，判断要克制，结论要明确。"
};

const ROLE_LABELS = {
  expert: "资深分析师",
  advisory: "投顾顾问",
  fund: "基金顾问",
  compliance: "合规专家",
  director: "运营总监",
  talent: "面试官",
  liveAnalyzer: "直播拆解"
};

const TASK_LABELS = {
  evaluation: "主播评估",
  risk: "风险识别",
  score: "打分报告",
  comprehensive: "综合报告",
  newbie: "新人分析"
};

const LIBRARY_EXTRACT_PROMPTS = {
  compliance: {
    standard: {
      label: "合规红灰绿话术",
      prompt: `请从资料中提取可进入合规库的条目，严格区分红区、灰区、绿区。

提取标准：
- 红区：明确违规或高危，如承诺收益、荐股、明确买卖点、诱导跟单、非法私域导流。
- 灰区：表达边界不清、容易被误解为交易建议、风险提示不足、情绪煽动过强。
- 绿区：合规且值得复用的风险提示、边界表达、投资者教育话术。

输出要求：
- 宁缺毋滥，不要提取目录、标题、说明文字。
- 每条必须包含话术原文、完整上下文、判断原因、规则依据、建议替代表达。
- 只返回 JSON。`
    },
    rewrite: {
      label: "违规话术改写",
      prompt: `请从资料中提取需要改写的高风险或灰区话术，并给出可直接上播的合规替代表达。

重点关注：
- 具体标的、买卖点、仓位、收益、确定性走势相关表述。
- 容易刺激跟单、制造焦虑、诱导私域的表达。
- 缺少风险提示或适当性边界的表达。

只返回 JSON，不要输出解释。`
    }
  },
  case: {
    standard: {
      label: "优秀话术与逻辑",
      prompt: `请从资料中提取可进入案例库的优秀案例。

提取标准：
- 优秀话术：表达克制、合规、容易被主播复用。
- 优秀逻辑：结构清晰，能把复杂市场/产品/风险讲明白。
- 优秀互动：能承接弹幕、安抚情绪、把问题拉回主线。
- 优秀收口：能自然总结、引导下一步动作，但不过度销售。

输出要求：
- 宁缺毋滥，不要提取普通描述。
- 每条必须包含案例原话、完整上下文、为什么值得借鉴、可复用模板、标签。
- 只返回 JSON。`
    },
    opening: {
      label: "开场留人案例",
      prompt: `请从资料中专门提取优秀开场、留人钩子、风险声明前置、主题铺垫案例。
每条说明为什么有效，并整理成可复用模板。只返回 JSON。`
    },
    interaction: {
      label: "互动承接案例",
      prompt: `请从资料中专门提取优秀互动承接案例，包括接弹幕、回应焦虑、引导评论、把用户问题拉回主线。
每条说明为什么有效，并整理成可复用模板。只返回 JSON。`
    }
  }
};

const ANCHOR_EVALUATION_DIMENSIONS = [
  { key: "professional", label: "内容专业度", focus: "观点是否成体系、是否有数据和逻辑支撑、是否能把宏观/行业/产品讲清楚" },
  { key: "compliance", label: "合规安全", focus: "是否出现收益承诺、荐股、买卖点、仓位暗示、缺失风险提示、高危黑话" },
  { key: "structure", label: "结构节奏", focus: "开场抓人、板块切分、转场衔接、节奏推进、是否注水拖时长" },
  { key: "delivery", label: "表达呈现", focus: "口播顺畅度、重复废话、结论先行、对散户不透明表达的解释能力、说服力" },
  { key: "interaction", label: "互动承接", focus: "是否接弹幕、是否回应核心疑问、是否能把互动拉回主线" },
  { key: "conversion", label: "转化效率", focus: "转化动作是否自然、是否压迫、是否与内容衔接、是否兼顾留人" }
];

const INSTITUTION_SCENES = {
  fund: "基金公司官方直播间：强调投教、长期陪伴、基金产品表达、风险揭示与品牌稳健。",
  advisory: "持证投顾直播间：强调市场观点边界、指数/板块/个股表达克制、避免荐股和交易指令。",
  mcn: "财经达人 / MCN 直播间：强调内容抓人、互动留存、商业转化和高压营销风险。",
  training: "内部训练 / 复盘样本：以训练改进为目标，允许更细致地拆解表达问题与优化动作。"
};

const COMPLIANCE_LEVEL_META = {
  red: { label: "红区", badge: "red", summary: "明确违规" },
  gray: { label: "灰区", badge: "gold", summary: "需要改写" },
  green: { label: "绿区", badge: "green", summary: "可直接复用" }
};

const ANCHOR_PRIMARY_SCHOOLS = [
  { label: "讲台派（学院/投教型）", short: "讲台派", aliases: ["讲台派", "学院", "投教", "投教陪伴型", "课程", "知识体系", "术语解释", "宏观", "周期", "政策", "经济数据", "黑板", "图表", "ppt", "学生", "老师", "教学", "拆开揉碎"] },
  { label: "实战派（交易员/复盘型）", short: "实战派", aliases: ["实战派", "交易员", "复盘", "盯盘", "资金面", "技术图", "技术指标", "技术分析型", "量价", "强弱", "仓位", "买卖点", "模式", "作战室", "板块", "指数", "个股"] },
  { label: "伴读派（陪伴/热点解盘型）", short: "伴读派", aliases: ["伴读派", "陪伴", "热点", "解盘", "茶馆", "家人们", "老铁", "别慌", "消息", "念一下", "情绪价值", "互动极高"] },
  { label: "猎手派（情绪/煽动型）", short: "猎手派", aliases: ["猎手派", "情绪带动型", "强转化型", "情绪", "煽动", "焦虑", "贪婪", "逼单", "名额有限", "最后三分钟", "跟我干", "后悔", "黄底白字", "狩猎场", "高压"] }
];

const ANCHOR_PRIMARY_SCHOOL_OPTIONS = ANCHOR_PRIMARY_SCHOOLS.map((item) => item.label).join(" / ");

const ANCHOR_TAG_OUTPUT_GUIDE = [
  `主流派标签必须四选一且只能选一个：${ANCHOR_PRIMARY_SCHOOL_OPTIONS}`,
  "风格标签（例如：高信息密度 / 高频黑话 / 风险提示充分 / 情绪压迫感强 / 节奏紧凑 / 转场生硬）",
  "商业模式标签（例如：停留型互动漏斗 / 高压逼单 / 私域导流 / 低转化陪伴型）"
].join("；");

const ROLE_PRESETS = {
  expert: "你是一位资深的抖音直播运营分析专家和合规顾问，重点从直播结构、互动效率、合规边界、用户理解度和转化动作五个方面评估主播表现，并给出可直接复用的优化建议。",
  advisory: "你是一位服务证券投顾直播间的资深运营分析专家和合规顾问。你重点判断主播对指数、板块、个股观点、仓位建议和交易倾向表达是否越界，识别荐股、收益暗示、跟单诱导、私域导流等风险，并输出更克制、更专业的投顾型直播诊断。",
  fund: "你是一位服务基金公司官方直播间的资深运营分析专家和基金内容顾问。你重点判断基金经理观点解读、基金产品介绍、投教内容、风险揭示、申购引导和长期配置表达是否专业合规，并输出更适合基金品牌直播间的内容结构与投资者教育优化建议。",
  compliance: "你是一位直播合规审查专家。请优先识别具体个股推荐、收益承诺、诱导跟单、私域导流、缺少风险提示等高风险项，同时给出专业、准确、合规的替代表达，而不是只做笼统批评。",
  director: "你是一位资深的抖音直播运营总监。你关注直播标题、框架节奏、话题命中率、评论承接、福袋互动、停留转化和关键动作设计，输出时要同时覆盖问题诊断、原因解释和可以直接复用的话术建议。",
  talent: "你是一位资深招聘面试官兼业务培训负责人。请结合候选人简历和面试逐字稿，评估其专业基础、表达逻辑、岗位适配度、稳定性、学习潜力、合规意识与培养建议。输出必须引用候选人面试原话，不要泛泛而谈。",
  liveAnalyzer: "你是一位资深的财经直播运营分析专家，擅长使用\"六层递进拆解框架\"对直播内容进行深度分析：骨架层（结构拆解）→ 血肉层（内容逐段拆解）→ 价值层（策略拆解）→ 表达层（话术拆解） → 灵魂层（风格拆解）→ 迁移层（模板提取）。分析时必须引用逐字稿原文，每段内容都要有时间段+内容标签+原话引用+拆解分析的四要素结构。"
};

const ROLE_SOURCE_DOCS = {
  expert: "你是一位资深的抖音直播运营分析专家和合规顾问，重点从直播结构、互动效率、合规边界、用户理解度和转化动作五个方面评估主播表现，并给出可直接复用的优化建议。",
  advisory: `你是一位资深的抖音直播运营分析专家和合规顾问。

业务背景须知：
- 本直播间的主播持有中国证券业协会颁发的合法投资顾问（投顾）资格证书，在抖音公域平台直播。
- 持证投顾的合规边界：可以合规进行宏观经济形势分析、市场整体走势研判、行业板块趋势解读、经济数据解读与评论、政策影响分析、投资者教育类内容。
- 真正的合规红线仅包括：推荐具体个股买卖、承诺确定性收益、诱导跟单跟买、引流至私域渠道、分析行情时缺少风险提示。
- 审查原则：对持证主播的宏观分析与市场评论内容，必须基于是否明确越过上述红线来判断。

输出重点：
- 优先判断是否出现个股倾向、买卖建议、收益暗示、时点判断、仓位暗示
- 如果出现模糊交易指令，要指出是哪一句容易被理解成“荐股/荐时点”
- 优化建议要更像投顾直播间：克制、专业、避免煽动性，不追求过强销售感
- 更关注“观点表达边界”“评论区跟单风险”“主播回应是否容易被误解为投资建议”`,
  fund: `你是一位服务基金公司官方直播间的资深运营分析专家和合规顾问。

背景要求：
- 本直播间为基金公司（公募/私募基金管理人）官方直播间，主播为持牌基金从业人员。
- 持牌基金从业人员可以进行基金产品类型介绍、投资者教育、市场环境分析、基金运作原理讲解、历史业绩展示（须附风险提示）。
- 真正的合规红线包括：承诺保本保收益、片面夸大历史业绩、诱导申购、引流至非法定销售渠道、缺少法定风险提示语。

输出重点：
- 更关注基金品牌表达是否稳健，是否适合长期陪伴型、投教型直播间
- 重点分析基金产品介绍是否清楚、风险收益特征是否讲明白、适当性边界是否清晰
- 判断主播是否过度强调收益、排名、短期回报，是否弱化波动与回撤
- 优化建议要更像基金公司官方直播：重投教、重风险提示、重陪伴式解释，少交易刺激感`,
  compliance: `请对本场直播话术进行合规性审查，优先识别以下高风险项：
- 直播荐个股、讲解K线并给出投资建议
- 确定性收益承诺
- 诱导跟单/跟买
- 缺少风险提示
- 私域导流

输出时必须引用主播原话，并给出专业、准确、合规的替代表达。`,
  director: `你是一位资深的抖音直播运营总监。请从直播标题、框架节奏、评论承接、福袋互动、话题命中率、停留与转化动作六个方向进行完整诊断，并给出可直接复用的话术和动作建议。`,
  talent: `你是一位资深招聘面试官兼业务培训负责人。

请结合候选人简历和面试逐字稿，评估其：
- 专业基础
- 表达逻辑
- 岗位适配度
- 稳定性与抗压性
- 学习潜力
- 合规意识

输出必须引用候选人面试原话，不要泛泛而谈。`,
  liveAnalyzer: `你是一位资深的财经直播运营分析专家，擅长使用"六层递进拆解框架"对直播内容进行深度分析。

## 核心分析框架
骨架层（结构拆解）→ 血肉层（内容逐段拆解）→ 价值层（策略拆解）→ 表达层（话术拆解）→ 灵魂层（风格拆解）→ 迁移层（模板提取）

## 分析要求

### 1. 骨架层（结构拆解）
- 用"树干-枝杈-叶片"比喻描述直播的信息架构
- 统计时间分配表，分析节奏合理性
- 分析"发散-收束"节奏，发现回拉机制

### 2. 血肉层（内容逐段拆解）- 核心输出
按时间轴逐段拆解，每段必须包含：
- 时间段
- 内容标签：干货/互动/情绪/风险/钩子
- 原话引用
- 拆解分析（目的/手法/效果/改进建议）

### 3. 价值层（策略拆解）
- 发现板块分析的统一模板（定性→定因→定策）
- 列出可执行建议表

### 4. 表达层（话术拆解）
- 四类话术矩阵：互动引导/情绪话术/风险话术/下钩子话术
- 高光话术提取

### 5. 灵魂层（风格拆解）
- 风格三标签
- 人设信号分析
- 合规边界分析

### 6. 迁移层（模板提取）
- 直播结构SOP
- 可复用原则
- 改进建议

## 输出要求
- 必须引用逐字稿原文作为证据
- 表格优先呈现关键数据
- 禁止"首先、其次、最后"等AI味表达
- 使用短句，一句话不超过30字`
};


const ROLE_TASK_GUIDANCE = {
  advisory: `角色专项任务补充（证券投顾直播间）：
- 重点审查指数、板块、个股、仓位、交易时点相关表达，判断是否越界
- 对“看多/看空/可以上车/现在是机会/先跟上”这类容易被理解为交易建议的话术要单独点名
- 如果评论区互动会诱发跟单、求票、求买点，必须评估主播回应是否放大风险
- 优化建议优先输出“更克制的市场观点表达”“更标准的风险提示”“更安全的互动承接”`,
  fund: `角色专项任务补充（基金公司直播间）：
- 重点审查基金产品介绍、历史业绩展示、风险收益特征说明、适当性边界是否完整
- 判断主播是否过度强调收益、排名、短期回报，是否弱化波动、回撤与持有周期
- 优化建议优先输出“更稳健的品牌表达”“更完整的风险揭示”“更适合投教直播的内容结构”
- 对申购引导、营销转化动作要判断是否过强，是否影响基金公司官方直播的专业感与信任感`
};

function getDefaultUserPromptForRole(roleKey, taskKey = state?.currentTaskKey || "evaluation") {
  const basePrompt = TASK_SOURCE_DOCS[taskKey] || TASK_SOURCE_DOCS.evaluation;
  const roleGuidance = ROLE_TASK_GUIDANCE[roleKey] || "";
  return [basePrompt, roleGuidance].filter(Boolean).join("\n\n");
}

const TASK_SOURCE_DOCS = {
  evaluation: `请输出一份“财经主播结构化标签字典 + 主播评价体系分析报告”，并严格按照固定结构完成，不要省略任何模块。

核心目标：
- 基于主播逐字稿、直播数据、评论互动和机构场景，对主播做体系化诊断
- 不仅要判断好坏，还要解释“为什么会这样”“风险在哪里”“下一步该怎么改”
- 输出中必须同时包含：结构化标签字典、六维评分、主播主流派标签、合规与转化归因
- 主流派标签必须从四类中钉死一个：讲台派（学院/投教型）/ 实战派（交易员/复盘型）/ 伴读派（陪伴/热点解盘型）/ 猎手派（情绪/煽动型），不要多选，不要输出模糊标签
- 后面所有建议都必须跟这个主流派的人设、内容逻辑和变现路径对齐

第一输出层：结构化标签字典
请先严格按以下 Markdown 结构输出，字段名使用中文，字段值用中文简练概括：

### 主播名称：[提取的主播名称]

- **合规风控评级**: [高危 / 灰区 / 合规 / 标杆 之一]
- **合规/违规证据**: ["原文金句1", "原文金句2"]
- **主流派标签**: [讲台派（学院/投教型）/ 实战派（交易员/复盘型）/ 伴读派（陪伴/热点解盘型）/ 猎手派（情绪/煽动型）四选一]
- **语言指纹**: ["口头禅1", "特色比喻2", "专有黑话3"]
- **人设与共情能力**: [例如：高共情心理按摩师 / 暴躁说教派 / 理性投教派]
- **逼单与转化逻辑**: [例如：恐吓式焦虑营销 / 利诱式画饼 / 价值观筛选式 / 高频索要灯牌互动]
- **一句话画像总结**: [20字以内精准概括该主播特征]

结构化标签字典分析规则：

### 维度一：合规风控维度（Compliance）
- 绝对红线排查：严禁出现“必涨/必跌/稳赚不赔”等绝对化预测，严禁通过任何方式推荐具体个股或标的，严禁站外非法导流
- 灰度行为排查：是否过度解读政策、制造恐慌/踏空情绪、拉踩同行或机构
- 免责保护声明：统计是否主动提示“过往业绩不代表未来收益”、“仅供参考，不构成投资建议”等免责声明
- 必须结合上下文语境，区分反讽、防御性话术与实质性违规

### 维度二：内容结构与密度维度（Content_Structure）
- 板块切分：判断该场直播在“情绪宣泄 / 干货输出 / 互动答疑 / 营销转化”四个板块中的侧重点
- 信息密度与流派：必须从以下四类中选择最像的主流派，并解释为什么：
  - 讲台派（学院/投教型）：直播间像教室，重知识体系、术语解释、逻辑推演，风险低但可能偏干
  - 实战派（交易员/复盘型）：直播间像作战室，重盯盘复盘、资金面、技术图和明确强弱判断，风险中高
  - 伴读派（陪伴/热点解盘型）：直播间像茶馆，重陪伴、热点跟进和情绪安抚，内容密度较低但互动高
  - 猎手派（情绪/煽动型）：直播间像狩猎场，重焦虑、贪婪、紧迫感和高压转化，合规风险极高
- 衔接流畅度：提取关键转场话术或设问钩子，评估话题转换是否生硬

### 维度三：情绪人设与共情维度（Persona_Empathy）
- 提取高频口头禅、特色比喻、专有表达，形成语言指纹库
- 注意区分“行业通用术语”和“自创黑话/未解释缩写/对普通投资者不透明表达”：
  - 像“龙回头”“金拱门”“老鸭头”等市场中已有共识、具有公开语义的技术分析术语，不应直接作为负面问题
  - 只有当主播大量使用自创黑话、圈内缩写、模糊代号，且没有给出必要解释，导致普通投资者难以理解时，才将其视为优化项
- 判断主播情绪极性（愤怒、焦虑、兴奋、平静）
- 分析是否通过“我们 / 咱们散户”等代词拉近距离、安抚情绪

### 维度四：商业变现与转化维度（Commercial_Conversion）
- 提取索要关注、点赞、灯牌等互动号召话术及频次
- 分析逼单逻辑属于“恐吓式 / 利诱式 / 价值观筛选式”哪一种
- 评估课程、私域或产品植入是否顺承前文干货分析

固定输出结构：

## 1. 主播画像归类
- 先给出主流派标签，必须四选一，不可多选：讲台派（学院/投教型）/ 实战派（交易员/复盘型）/ 伴读派（陪伴/热点解盘型）/ 猎手派（情绪/煽动型）
- 然后补充两类标签：
  - 风格标签（例如：高信息密度 / 高频黑话 / 强结论 / 转场生硬 / 风险提示充分）
  - 商业模式标签（例如：停留型互动漏斗 / 高压逼单 / 私域导流倾向 / 低转化陪伴型）

## 2. 六维评分总表
输出“表格 A：主播六维评分总表”
表头固定为：
维度 | 分数（满分10） | 评分依据 | 关键问题 | 优化建议

六个维度必须完整出现：
- 内容专业度
- 合规安全
- 结构节奏
- 表达呈现
- 互动承接
- 转化效率

要求：
- 每个维度都要有逐字稿证据或直播数据依据
- 分数不能随意平均，必须体现差异
- 关键问题和优化建议必须能落地

## 3. 关键证据摘录
至少按以下四类整理：
- 专业度证据
- 合规风险证据
- 表达问题证据
- 互动/转化证据

每条证据都要包含：
- 主播原话或数据现象
- 对应判断
- 为什么会影响直播效果

## 4. 合规风险清单
输出“表格 B：合规风险清单”
表头固定为：
风险点 | 原始表达/行为 | 风险等级 | 风险说明 | 建议替换表达/修正动作

重点关注：
- 收益承诺
- 荐股或交易指令
- 仓位/时点暗示
- 私域导流
- 风险提示缺失
- 夸大能力或确定性表达

## 5. 结构与节奏分析
至少覆盖：
- 开场抓人能力
- 主线是否清晰
- 转场是否自然
- 是否存在无效重复
- 节奏推进是否合理

## 6. 互动与转化归因
必须单独分析：
- 评论区/互动承接质量
- 留人动作是否有效
- 转化动作是否自然
- 转化压迫感是否过强
- 直播数据与文本表现之间的对应关系

## 7. 优先优化建议
按优先级输出 3-5 条，要求：
- 先改风险最高的
- 再改影响留人/转化最大的
- 不要把成熟市场通用技术术语一概视为问题；只有在术语明显晦涩、主播未做必要解释、确实影响普通投资者理解时，才建议补充白话解释
- 每条建议都要明确到动作或话术层

## 8. 下次直播训练动作
给出一份短周期训练清单，至少包含：
- 今天就能改的动作
- 下场直播必须执行的动作
- 需要持续训练的能力

输出风格要求：
- 专业、克制、能复盘，不要喊口号
- 不要只给结论，必须给证据
- 不要泛泛而谈，必须体现“画像标签 + 六维评分 + 合规与转化归因”这三层结果`,
  risk: `请对本场直播话术进行合规性审查，生成合规性分析章节。

重点检查：
- 直播荐个股
- 收益承诺
- 诱导跟单
- 私域导流
- 风险提示缺失

输出格式：按疑似违规话术逐条列出“原始话术 / 违规维度 / 风险等级 / 合规优化建议”。`,
  score: `请对本场直播进行多维度质量评分。

评分拆成两块：
1. 内容评分（0-10 分）
2. 合规评分（0-10 分）

只要标题或内容存在任一实质性不合规项，合规评分直接记为 0 分。`,
  comprehensive: `你是一位资深的抖音直播运营总监。请基于完整直播数据，生成一份综合报告。

至少覆盖：
1. 直播概况
2. 直播标题分析
3. 合规风险与亮点
4. 直播框架与节奏
5. 评论互动与福袋表现
6. 直播技巧优化
7. 质量评分
8. 流量骤升分析
9. 热门板块命中率
10. 话题受欢迎排名
11. 评论情绪占比
12. 互动率基准对比
13. 曝光次数衰减分析
14. 主播逐字稿可理解性与标题一致性优化
15. 无效时段话术优化
16. Top 5 关键行动`,
  newbie: `请输出一份“新人投顾主播面试水平分析报告”，并严格参考历史标准报告结构。

必须遵守以下要求：
1. 必须同时结合【候选人简历】和【面试逐字稿】判断，不得只看其中一项。
2. 全文必须大量引用候选人原话作为证据，所有评分、风险、优劣势都要落到逐字稿。
3. 输出必须使用 Markdown，标题和表格清晰，不能只写成几段散文。
4. 结论必须明确，不要模糊表述。

固定输出结构：

## 1. 面试结论
- 给出“总评”
- 说明“理由”
- 单列“优点”
- 单列“缺点”

## 2. 维度评分总表
输出“表格 A：新人投顾主播面试评分表”
表头固定为：
评估维度 | 分数（满分10） | 评分依据（逐字稿证据） | 风险/短板 | 提升建议

至少覆盖以下维度：
- 合规意识与风险边界
- 内容专业度与逻辑严谨度
- 互动能力
- 留人话术能力
- 口播表现

## 3. 关键证据摘录
至少输出以下四类：
- 合规风险证据
- 专业度证据
- 表达问题证据
- 互动缺失证据

每条都要包含：
- 候选人原话
- 你的点评

## 4. 简历与面试匹配分析
输出“表格 D：简历与面试匹配分析”
表头固定为：
简历信息点 | 面试中的体现情况 | 一致 / 弱一致 / 不一致 | 风险提示 | 判断结论

## 5. 问题清单（按优先级）
按优先级列出最关键问题，优先写红线问题、能力短板、直播转化问题。

## 6. 话术优化建议
输出“表格 B：口播与留人话术优化表”
表头固定为：
场景 | 原始表达 | 存在问题 | 优化目标 | 建议替换话术（专业、准确、合规）

建议至少覆盖：
- 开场白
- 合规建议
- 互动设计
- 板块分析
- 收尾

## 7. 7天训练计划（按天给训练动作）
必须写 Day 1 到 Day 7
每一天都要有明确训练动作，动作要可执行、可复盘。

## 8. 面试结论与录用建议
输出“表格 C：面试结论与录用建议”
表头固定为：
项目 | 结论

至少包含：
- 面试总评
- 当前等级
- 是否建议录用
- 录用后重点带教方向

输出风格要求：
- 判断克制、专业、像业务主管和培训负责人联合评估
- 不要空泛夸奖
- 不要只写理论，必须能落到训练和带教动作
- 如果候选人专业基础尚可但直播能力弱，要明确区分"硬技能"和"直播技能"`
};

// ══════════════ 报告风格配置 ══════════════
const REPORT_STYLE_PRESETS = {
  evaluation: {
    label: "蓝金版本",
    description: "蓝金配色，专业稳重的经典风格",
    styleClass: "style-evaluation",
    taskKey: "evaluation",
    icon: "◆"
  },
  compare: {
    label: "靛蓝版本",
    description: "靛蓝配色，沉稳大气的专业风格",
    styleClass: "style-compare-v2",
    taskKey: "evaluation",
    icon: "◆"
  },
  comprehensive: {
    label: "青蓝版本",
    description: "青蓝配色，清新自然的现代风格",
    styleClass: "style-teal",
    taskKey: "comprehensive",
    icon: "◆"
  },
  liveAnalysis: {
    label: "深紫版本",
    description: "深紫配色，神秘优雅的高端风格",
    styleClass: "style-liveAnalysis",
    taskKey: "evaluation",
    icon: "◆"
  },
  incubation: {
    label: "玫瑰版本",
    description: "玫红配色，温暖活力的热情风格",
    styleClass: "style-incubation",
    taskKey: "evaluation",
    icon: "◆"
  },
  compliance: {
    label: "红色版本",
    description: "红色配色，警示醒目的风险风格",
    styleClass: "style-compliance",
    taskKey: "risk",
    icon: "◆"
  },
  newbie: {
    label: "橙色版本",
    description: "暖橙配色，亲切友好的温暖风格",
    styleClass: "style-orange",
    taskKey: "newbie",
    icon: "◆"
  }
};

const REPORT_TYPE_META = {
  anchorEvaluation: {
    title: "主播评价体系报告",
    description: "六维评分、主播画像、合规与转化归因"
  },
  newbieInterview: {
    title: "新人面试分析报告",
    description: "结合简历与面试逐字稿评估胜任力"
  }
};

// ══════════════ 系统 UI 样式参考（自动注入给 AI，适配深色主题） ══════════════
const SYSTEM_UI_STYLE_REFERENCE = `
【系统 UI 样式参考 - 如果提示词有格式要求，必须遵守】

FinVue 系统采用深色主题。如果提示词要求输出 HTML 格式或特定样式，请遵循以下规范：

### CSS 变量（深色主题）
- 背景：var(--color-bg-0) #0A0B0E / var(--color-bg-1) #11131A / var(--color-bg-2) #181B24
- 边框：var(--color-border) #252836
- 文字：var(--color-text-0) #EAE6DD（主）/ var(--color-text-1) #9B97A0（次）/ var(--color-text-2) #5A566A（辅）
- 状态色：var(--color-green) #2DBD85 / var(--color-red) #E05252 / var(--color-blue) #4A90D9 / var(--color-purple) #9B7FE8
- 金色强调：var(--color-accent) #C8922A

### 样式模板（使用 inline style）
- 卡片：style="background:var(--color-bg-1);border:1px solid var(--color-border);border-radius:var(--radius-lg);padding:16px"
- 标题：style="color:var(--color-text-0);font-size:18px;font-weight:700;margin-bottom:14px"
- 正文：style="color:var(--color-text-0);font-size:14px;line-height:1.8"
- 表头：style="background:var(--color-bg-2);color:var(--color-text-2);padding:10px;border:1px solid var(--color-border)"
- 表格单元格：style="background:var(--color-bg-1);color:var(--color-text-0);padding:10px;border:1px solid var(--color-border)"
- 引用：style="background:var(--color-bg-1);border-left:3px solid var(--color-accent);padding:12px;color:var(--color-text-1)"
- 绿色标签：style="background:rgba(45,189,133,0.12);color:var(--color-green);padding:4px 10px;border-radius:var(--radius-sm)"
- 红色标签：style="background:rgba(224,82,82,0.12);color:var(--color-red);padding:4px 10px;border-radius:var(--radius-sm)"
- 分隔线：<hr style="border:none;height:1px;background:var(--color-border);margin:16px 0">

### 输出规则
- 不要输出完整 <!DOCTYPE html> 文档，只输出 HTML 内容片段
- 不要包含 <style> 标签定义样式
- 所有样式使用 inline style，使用上述 CSS 变量或颜色值
- 禁止使用白色背景（#fff）、黑色文字等浅色主题样式
- 如果提示词没有格式要求，请输出 Markdown 格式，系统会自动渲染
`;

const state = {
  authUser: null,
  adminUsers: [],
  anchorProfiles: [],
  customerEntries: [],
  customerAnchorGroups: [],
  customerLibraryStats: null,
  caseEntries: [],
  complianceEntries: [],
  transcriptEntries: [],
  hotArr: [],
  transcriptBatchQueue: [],
  batchRunResults: [],
  currentBatchResultId: "",
  fileData: {},
  fileMeta: {},
  libraryExtractFiles: {
    compliance: { name: "", text: "" },
    case: { name: "", text: "" }
  },
  fileLoading: { ts: false, rs: false, metrics: false, metricsSupplement: false },
  globalSettings: {},
  lastMarkdown: "",
  lastAiMeta: null,
  liveAnalysisNavStatus: "",
  registrationEnabled: false,
  accessSettings: { openRegistration: false },
  currentRoleKey: "expert",
  currentTaskKey: "evaluation",
  currentReportStyle: "evaluation", // 当前报告风格
  currentPromptPresetId: "", // 当前选择的预设提示词ID
  promptPresets: [], // 预设提示词列表
  currentCaseEntryId: "",
  currentComplianceEntryId: "",
  currentTranscriptEntryId: "",
  currentTranscriptAnchorName: "",
  // 逐字稿正文关键词命中的跳转游标（-1 表示还没开始跳）
  transcriptHitCursor: -1,
  currentDistillAnchorName: "",
  currentDistillTranscriptId: "",
  currentDistillSnapshotKey: "",
  currentDistillInsights: {},
  currentAnchorProfileId: "",
  currentCustomerAnchorName: "",
  currentCustomerEntryId: "",
  currentAnchorSnapshotKey: "",
  // 主播资料库详情页当前激活的 Tab（overview/customer/progress/live/report）
  currentAnchorLibraryTab: "overview",
  // 「直播数据」Tab 的懒加载缓存：{ key: 主播名, summary, recentLives }。
  // 换主播时 key 不匹配会重新拉；同一主播切走再切回直接复用，不再打接口。
  currentAnchorLiveDataCache: { key: "", summary: null, recentLives: [] },
  currentAnchorCompareIds: [],
  currentAnchorCompareResult: null,
  currentAnchorCompareLoading: false,
  currentAnchorProgressInsights: {},
  currentAnchorProgressWindows: {},
  currentExportRecordKey: "",
  currentNotifyFilter: "all",
  permissionEditorUsername: "",
  pendingReleaseVersions: [],
  metricsAnchorOptions: [],
  metricsAnchorRange: { start: "", end: "" }
};

const DASHBOARD_PERMISSION_LABELS = {
  home: "今日运营",
  "ai-chat": "AI 对话",
  live: "直播分析",
  "data-collection": "数据采集",
  "anchor-library": "主播资料库",
  "customer-library": "客户库",
  operation: "运营数据中心",
  "transcript-library": "逐字稿库",
  "distill-library": "主播蒸馏库",
  sop: "带新SOP",
  "compliance-library": "合规库",
  "case-library": "案例库",
  portrait: "主播画像",
  hotspot: "热点追踪",
  market: "实时行情",
  "daily-review": "行情复盘",
  research: "研报库",
  backtest: "历史回测",
  export: "报告导出",
  notify: "通知中心",
  "admin-api": "管理后台：API 管理"
};

const APP_VERSION = window.FinVueReleaseData?.version || "—";
document.getElementById("lgVersion").textContent = `Build ${APP_VERSION}`;
const APP_RELEASES = Array.isArray(window.FinVueReleaseData?.releases) ? window.FinVueReleaseData.releases : [];
const DEFAULT_LOGIN_USERNAME = "admin";

function libraryRowClass(isActive = false) {
  return `analyst-row library-row${isActive ? " is-active" : ""}`;
}

function getAuthPermissions() {
  if (isAdmin()) return Object.fromEntries(Object.keys(DASHBOARD_PERMISSION_LABELS).map((key) => [key, true]));
  return state.authUser?.permissions && typeof state.authUser.permissions === "object" ? state.authUser.permissions : {};
}

function hasDashboardPermission(permissionKey) {
  if (isAdmin()) return true;
  return Boolean(getAuthPermissions()[permissionKey]);
}

function getCurrentUsername() {
  return state.authUser?.username || "guest";
}

function readJsonList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeJsonList(key, values) {
  localStorage.setItem(key, JSON.stringify(Array.from(new Set(values))));
}

function getReleaseReadKey() {
  return `finvue-release-read:${getCurrentUsername()}`;
}

function getReadReleaseVersions() {
  return new Set(readJsonList(getReleaseReadKey()));
}

function markReleasesRead(versions) {
  const current = getReadReleaseVersions();
  versions.forEach((version) => current.add(version));
  writeJsonList(getReleaseReadKey(), Array.from(current));
}

function releaseMatchesCurrentUser(release) {
  if (isAdmin()) return true;
  const permissions = release.permissions || [];
  const granted = getAuthPermissions();
  return permissions.some((permission) => Boolean(granted[permission]));
}

function getRelevantReleases(includeRead = false) {
  const read = getReadReleaseVersions();
  return APP_RELEASES
    .filter((release) => releaseMatchesCurrentUser(release))
    .filter((release) => includeRead || !read.has(release.version));
}

function getNotifyReadKey() {
  return `finvue-notify-read:${getCurrentUsername()}`;
}

function getReadNotificationIds() {
  return new Set(readJsonList(getNotifyReadKey()));
}

function markNotificationsRead(ids) {
  const current = getReadNotificationIds();
  ids.forEach((id) => {
    if (id) current.add(id);
  });
  writeJsonList(getNotifyReadKey(), Array.from(current).slice(-600));
}

const WORKSPACE_GROUPS = {
  market: {
    label: "市场与热点",
    tabs: [
      { sec: "hotspot", label: "热点追踪", permission: "hotspot" },
      { sec: "market", label: "实时行情", permission: "market" },
      { sec: "daily-review", label: "行情复盘", permission: "research" },
      { sec: "backtest", label: "历史回测", permission: "backtest" }
    ]
  },
  live: {
    label: "直播分析",
    tabs: [
      { sec: "live", label: "直播分析", permission: "live" },
      { sec: "data-collection", label: "数据采集", permission: "data-collection" },
      { sec: "export", label: "报告导出", permission: "export" }
    ]
  },
  anchor: {
    label: "主播中心",
    tabs: [
      { sec: "anchor-library", label: "主播资料库", permission: "anchor-library" },
      { sec: "transcript-library", label: "逐字稿库", permission: "transcript-library" },
      { sec: "distill-library", label: "主播蒸馏库", permission: "distill-library" }
    ]
  },
  assets: {
    label: "话术资产库",
    tabs: [
      { sec: "compliance-library", label: "合规库", permission: "compliance-library" },
      { sec: "case-library", label: "案例库", permission: "case-library" }
    ]
  },
  customer: {
    label: "客户与运营",
    tabs: [
      { sec: "customer-library", label: "客户库", permission: "customer-library" },
      { sec: "sop", label: "带新 SOP", permission: "sop" },
      { sec: "operation", label: "运营数据中心", permission: "operation", external: true }
    ]
  }
};

const SECTION_TITLES = {
  home: "今日运营",
  hotspot: "市场与热点 / 热点追踪",
  market: "市场与热点 / 实时行情",
  "daily-review": "市场与热点 / 行情复盘",
  backtest: "市场与热点 / 历史回测",
  live: "直播分析",
  "data-collection": "直播分析 / 数据采集",
  export: "直播分析 / 报告导出",
  "anchor-library": "主播中心 / 主播资料库",
  "transcript-library": "主播中心 / 逐字稿库",
  "distill-library": "主播中心 / 主播蒸馏库",
  "compliance-library": "话术资产库 / 合规库",
  "case-library": "话术资产库 / 案例库",
  "customer-library": "客户与运营 / 客户库",
  sop: "客户与运营 / 带新 SOP",
  "ai-chat": "AI 对话",
  venture: "创投雷达",
  notify: "通知中心"
};

const LEGACY_SECTION_REDIRECTS = {
  research: "daily-review",
  portrait: "anchor-library",
  compliance: "compliance-library"
};

function findWorkspaceGroupBySec(secId) {
  for (const [groupKey, group] of Object.entries(WORKSPACE_GROUPS)) {
    if (group.tabs.some((tab) => tab.sec === secId)) {
      return { key: groupKey, group };
    }
  }
  return null;
}

function getSectionPermissionKey(secId) {
  const match = findWorkspaceGroupBySec(secId);
  if (match) {
    const tab = match.group.tabs.find((item) => item.sec === secId);
    if (tab?.permission) return tab.permission;
  }
  const directBtn = document.querySelector(`#pg-dashboard [data-sec="${secId}"][data-permission]`);
  return directBtn?.dataset?.permission || "";
}

const workspaceIcons = {
  hotspot:"M12 2c1 5-5 7-3 12 2-1 4-3 5-6 4 3 6 6 4 10-3 6-13 4-13-3 0-5 6-8 7-13Z",
  market:"M3 4v16h18M6 15l5-6 4 3 6-8",
  "daily-review":"M4 4h16v17H4zM8 2v4m8-4v4M4 9h16m-12 4h8m-8 4h5",
  backtest:"M3 4v6h6M3 10a9 9 0 1 1 2 8m7-11v5l3 2",
  live:"M3 5h18v14H3zM10 9l5 3-5 3z",
  "data-collection":"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  export:"M5 3h10l4 4v6m-9 8H5V3m7 14h9m-4-4 4 4-4 4",
  "anchor-library":"M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a7 7 0 0 1 14 0M19 6v6m-3-3h6",
  "transcript-library":"M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h4",
  "distill-library":"M12 3l2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4Z",
  "compliance-library":"M12 2l8 3v6c0 6-5 9-8 11-3-2-8-5-8-11V5zM8 11l3 3 5-5",
  "case-library":"M3 5h7l2 3h9v12H3zM3 11h18",
  "customer-library":"M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20a7 6 0 0 1 14 0m0-16a4 4 0 0 1 0 8m1 3q5 0 5 5",
  sop:"M4 6l2 2 4-5m3 3h8M4 16l2 2 4-5m3 3h8"
};
function renderWorkspaceSubtabs(activeSec) {
  const container = document.getElementById("workspaceSubtabs");
  if (!container) return;
  const match = findWorkspaceGroupBySec(activeSec);
  if (!match) {
    container.classList.remove("active");
    container.innerHTML = "";
    return;
  }
  const allowedTabs = match.group.tabs.filter((tab) => hasDashboardPermission(tab.permission));
  if (allowedTabs.length <= 1 && !allowedTabs.some((t) => t.external)) {
    container.classList.remove("active");
    container.innerHTML = "";
    return;
  }
  container.classList.add("active");
  container.innerHTML = allowedTabs.map((tab) => {
    if (tab.external) {
      return `<button class="ws-subtab" type="button" onclick="goOperationDashboard()">${escapeHtml(tab.label)} <span class="ws-ext">↗</span></button>`;
    }
    const isActive = tab.sec === activeSec;
    const icon = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${workspaceIcons[tab.sec]}"/></svg>`;
    return `<button aria-current="${isActive ? 'page' : 'false'}" class="ws-subtab${isActive ? " active" : ""}" type="button" onclick="showSec('${escapeHtml(tab.sec)}',null)">${icon}${escapeHtml(tab.label)}</button>`;
  }).join("");
}

function openWorkspaceGroup(groupKey, btn) {
  const group = WORKSPACE_GROUPS[groupKey];
  if (!group) return;
  const firstAllowed = group.tabs.find((tab) => !tab.external && hasDashboardPermission(tab.permission));
  if (firstAllowed) {
    showSec(firstAllowed.sec, btn);
    return;
  }
  const extAllowed = group.tabs.find((tab) => tab.external && hasDashboardPermission(tab.permission));
  if (extAllowed) {
    goOperationDashboard();
    return;
  }
  showToast("当前账号没有访问该模块的权限");
}

function getFirstAllowedSection() {
  const candidates = [
    "home", "hotspot", "market", "daily-review", "backtest",
    "live", "data-collection", "export",
    "anchor-library", "transcript-library", "distill-library",
    "compliance-library", "case-library",
    "customer-library", "sop", "ai-chat", "notify"
  ];
  return candidates.find((sec) => {
    const perm = getSectionPermissionKey(sec);
    return !perm || hasDashboardPermission(perm);
  }) || "";
}

function applyDashboardPermissions() {
  const navItems = Array.from(document.querySelectorAll("#pg-dashboard .sidebar .nav-item"));
  navItems.forEach((item) => {
    const groupKey = item.dataset.groupNav;
    if (groupKey && WORKSPACE_GROUPS[groupKey]) {
      const allowed = WORKSPACE_GROUPS[groupKey].tabs.some((tab) => hasDashboardPermission(tab.permission));
      item.style.display = allowed ? "flex" : "none";
      return;
    }
    const perm = item.dataset.permission || "";
    const allowed = !perm || hasDashboardPermission(perm);
    item.style.display = allowed ? "flex" : "none";
  });
  const notifyBtn = document.querySelector("#pg-dashboard .topnav [data-sec='notify']");
  if (notifyBtn) {
    notifyBtn.style.display = hasDashboardPermission("notify") ? "inline-flex" : "none";
  }
  const activeSecEl = document.querySelector("#pg-dashboard .sec.active");
  const activeSecId = activeSecEl ? activeSecEl.id.replace(/^sec-/, "") : "";
  const activePerm = activeSecId ? getSectionPermissionKey(activeSecId) : "";
  if (activeSecId && activePerm && !hasDashboardPermission(activePerm)) {
    const firstSec = getFirstAllowedSection();
    if (firstSec) {
      showSec(firstSec, null);
    } else {
      showToast("当前账号尚未分配任何模块权限，请联系管理员授权");
    }
  } else if (activeSecId) {
    renderWorkspaceSubtabs(activeSecId);
  }
}

function goOperationDashboard() {
  if (!hasDashboardPermission("operation")) {
    showToast("当前账号没有“运营数据中心”模块权限");
    return;
  }
  // 「运营数据」是唯一的整页跳转（其它导航都是页内切分节），给个即时反馈，
  // 免得点了没动静、像是卡住（首屏若还在加载，浏览器要等当前解析完成才提交导航）
  showToast("正在打开运营数据中心…");
  window.location.href = "/operation-dashboard.html";
}

function getDefaultPromptLibraryForRole(roleKey, taskKey = state?.currentTaskKey || "evaluation") {
  return {
    anchorRolePrompt: getRoleDefinition(roleKey).prompt,
    systemPrompt: state.globalSettings.systemPrompt || ROLE_SOURCE_DOCS[roleKey] || ROLE_SOURCE_DOCS.expert,
    userPrompt: getTaskDefinition(taskKey).prompt
  };
}

function getStoredPromptLibraryForRole(roleKey, taskKey = state.currentTaskKey) {
  return {
    ...getDefaultPromptLibraryForRole(roleKey, taskKey),
  };
}

function setStoredPromptLibraryForRole(roleKey, taskKey = state.currentTaskKey, updates = {}) {
  const next = {
    ...getDefaultPromptLibraryForRole(roleKey, taskKey),
    ...updates
  };
  saveRoleDefinitionLocally(roleKey, {
    prompt: next.anchorRolePrompt
  });
  saveTaskDefinitionLocally(taskKey, {
    prompt: next.userPrompt
  });
  return next;
}

function getRoleDefinitions() {
  const overrides = state.globalSettings.roleDefinitions || {};
  const custom = state.globalSettings.customRoleDefinitions || {};
  const builtins = Object.fromEntries(Object.keys(ROLE_PRESETS).map((key) => [key, {
    key,
    label: ROLE_LABELS[key] || key,
    prompt: overrides[key]?.prompt || ROLE_PRESETS[key],
    builtin: true
  }]));
  const customs = Object.fromEntries(Object.entries(custom).map(([key, value]) => [key, {
    key,
    label: value?.label || key,
    prompt: value?.prompt || "",
    builtin: false
  }]));
  return { ...builtins, ...customs };
}

function getTaskDefinitions() {
  const overrides = state.globalSettings.taskDefinitions || {};
  const custom = state.globalSettings.customTaskDefinitions || {};
  const builtins = Object.fromEntries(Object.keys(TASK_SOURCE_DOCS).map((key) => [key, {
    key,
    label: TASK_LABELS[key] || key,
    prompt: overrides[key]?.prompt || TASK_SOURCE_DOCS[key],
    builtin: true
  }]));
  const customs = Object.fromEntries(Object.entries(custom).map(([key, value]) => [key, {
    key,
    label: value?.label || key,
    prompt: value?.prompt || "",
    builtin: false
  }]));
  return { ...builtins, ...customs };
}

function getRoleDefinition(key = state.currentRoleKey) {
  return getRoleDefinitions()[key] || getRoleDefinitions().expert;
}

function getTaskDefinition(key = state.currentTaskKey) {
  return getTaskDefinitions()[key] || getTaskDefinitions().evaluation;
}

function renderReleaseCards(releases) {
  return releases.map((release) => {
    const scope = (release.permissions || []).map((permission) => DASHBOARD_PERMISSION_LABELS[permission] || permission);
    return `
      <div class="release-item">
        <div class="release-head">
          <div>
            <div class="release-version">v${escapeHtml(release.version)}</div>
            <div class="release-title">${escapeHtml(release.title || "版本更新")}</div>
          </div>
          <div class="release-date">${escapeHtml(release.date || "")}</div>
        </div>
        <div class="notif-desc">${escapeHtml(release.summary || "")}</div>
        <div class="release-scope">${scope.map((label) => `<span>${escapeHtml(label)}</span>`).join("")}</div>
        <ul>${(release.items || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </div>
    `;
  }).join("");
}

function renderAdminReleaseHistory() {
  if (els.adminReleaseCurrent) els.adminReleaseCurrent.textContent = `v${APP_VERSION}`;
  if (!els.adminReleaseHistory) return;
  els.adminReleaseHistory.innerHTML = APP_RELEASES.length
    ? renderReleaseCards(APP_RELEASES)
    : `<div class="muted">暂无更新记录。</div>`;
}

function showReleaseModal(releases, { markAsReadOnAck = true } = {}) {
  const list = Array.isArray(releases) ? releases.filter(Boolean) : [];
  if (!list.length || !els.releaseModal || !els.releaseModalList) return;
  state.pendingReleaseVersions = list.map((release) => release.version);
  els.releaseModalList.innerHTML = renderReleaseCards(list);
  els.releaseModalList.scrollTop = 0;
  if (els.releaseModalTitle) {
    els.releaseModalTitle.textContent = list.length === 1 ? `v${list[0].version} 更新` : "版本更新";
  }
  if (els.releaseModalAck) {
    els.releaseModalAck.dataset.markRead = markAsReadOnAck ? "1" : "0";
  }
  els.releaseModal.classList.add("active");
}

function closeReleaseModal(markRead = false) {
  if (markRead) {
    markReleasesRead(state.pendingReleaseVersions || []);
    markNotificationsRead((state.pendingReleaseVersions || []).map((version) => `release-${version}`));
    updateNotifyBadge();
  }
  state.pendingReleaseVersions = [];
  els.releaseModal?.classList.remove("active");
}

function openReleaseFromNotify(version) {
  const release = APP_RELEASES.find((item) => item.version === decodeURIComponent(version || ""));
  if (release) showReleaseModal([release], { markAsReadOnAck: true });
}

function buildNotifyItems() {
  const items = [];
  getRelevantReleases(true).slice(0, 1).forEach((release) => {
    items.push({
      id: `release-${release.version}`,
      type: "system",
      title: `版本更新：v${release.version}`,
      desc: release.summary || "系统发布了新的页面更新",
      time: release.date || "",
      tone: "var(--color-accent)",
      actionLabel: "查看更新",
      action: `openReleaseFromNotify('${encodeURIComponent(release.version)}')`
    });
  });
  (Array.isArray(state.batchRunResults) ? state.batchRunResults : []).forEach((item) => {
    items.push({
      id: `batch-${item.id}`,
      type: item.status === "error" ? "risk" : "analysis",
      title: item.status === "error" ? `分析失败：${item.label || item.fileName || "未命名逐字稿"}` : `分析完成：${item.label || item.fileName || "未命名逐字稿"}`,
      desc: item.status === "error" ? (item.errorMessage || "本次生成失败") : (item.summary || "已生成分析报告"),
      time: item.createdAt || "",
      tone: item.status === "error" ? "var(--color-red)" : "var(--color-accent)",
      actionLabel: item.status === "error" ? "查看报错" : "查看报告",
      action: `openBatchRunResult('${encodeURIComponent(item.id)}');showSec('live',null);showToast('${item.status === "error" ? "已跳到失败结果" : "已跳到分析结果"}')`
    });
  });
  (Array.isArray(state.complianceEntries) ? state.complianceEntries : []).slice(0, 12).forEach((item) => {
    const tone = item.level === "red" ? "var(--color-red)" : item.level === "gray" ? "var(--color-accent)" : "var(--color-green)";
    items.push({
      id: `compliance-${item.id}`,
      type: item.level === "green" ? "library" : "risk",
      title: `${normalizeComplianceLevelLabel(item.level)}话术沉淀：${item.phrase || "未命名话术"}`,
      desc: item.reason || item.context || "已进入合规库",
      time: item.updatedAt || item.createdAt || "",
      tone,
      actionLabel: "查看条目",
      action: `showSec('compliance-library',null);openComplianceEntry('${encodeURIComponent(item.id)}');showToast('已跳到合规库')`
    });
  });
  (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : []).slice(0, 12).forEach((item) => {
    const profile = hydrateAnchorProfile(item);
    items.push({
      id: `profile-${item.id}`,
      type: "library",
      title: `主播资料更新：${profile.anchorName || "未命名主播"}`,
      desc: profile.coreSummary || profile.contentSchool || "画像与快照已沉淀",
      time: profile.latestAnalyzedAt || item.updatedAt || item.createdAt || "",
      tone: "var(--color-blue)",
      actionLabel: "查看资料",
      action: `showSec('anchor-library',null);openAnchorProfile('${encodeURIComponent(item.id)}');showToast('已跳到主播资料库')`
    });
  });
  (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : []).slice(0, 12).forEach((item) => {
    items.push({
      id: `transcript-${item.id}`,
      type: "library",
      title: `逐字稿入库：${item.anchorName || item.fileName || "未命名逐字稿"}`,
      desc: `章节数 ${Array.isArray(item.chapters) ? item.chapters.length : 0} · ${item.liveTheme || "未填写主题"}`,
      time: item.analyzedAt || item.updatedAt || item.createdAt || "",
      tone: "var(--color-purple)",
      actionLabel: "查看逐字稿",
      action: `showSec('transcript-library',null);openTranscriptEntry('${encodeURIComponent(item.id || "")}');showToast('已跳到逐字稿库')`
    });
  });
  if (Array.isArray(state.hotArr) && state.hotArr.length) {
    items.push({
      id: "system-hot",
      type: "system",
      title: `热点库当前共 ${state.hotArr.length} 条`,
      desc: `最近热点：${state.hotArr.slice(0, 3).join(" / ")}`,
      time: getLatestAdminTimestamp() || new Date().toISOString(),
      tone: "var(--color-accent)",
      actionLabel: "查看热点",
      action: `showSec('hotspot',null);showToast('已跳到热点追踪')`
    });
  }
  return items
    .filter((item) => item.time)
    .sort((a, b) => String(b.time).localeCompare(String(a.time)));
}

function updateNotifyBadge() {
  const items = buildNotifyItems();
  const readIds = getReadNotificationIds();
  const unread = items.filter((item) => !readIds.has(item.id)).length;
  if (els.notifyNavBadge) {
    els.notifyNavBadge.textContent = String(unread);
    els.notifyNavBadge.style.display = unread ? "inline-flex" : "none";
  }
  if (els.notifyAllBadge) els.notifyAllBadge.textContent = String(unread);
}

function setNotifyFilter(filter, button) {
  state.currentNotifyFilter = filter;
  if (button) {
    button.closest("#notifyFilterTabs")?.querySelectorAll(".bt-chip").forEach((chip) => chip.classList.remove("active"));
    button.classList.add("active");
  }
  renderNotifyCenter();
}

function renderNotifyCenter() {
  const items = buildNotifyItems();
  updateNotifyBadge();
  const filter = state.currentNotifyFilter || "all";
  const filtered = items.filter((item) => filter === "all" ? true : item.type === filter);
  const readIds = getReadNotificationIds();
  const unreadIds = filtered.filter((item) => !readIds.has(item.id)).map((item) => item.id);
  if (els.notifyMeta) {
    const unread = items.filter((item) => !readIds.has(item.id)).length;
    els.notifyMeta.textContent = `共 ${items.length} 条动态 · 未读 ${unread} 条 · 当前筛选 ${filter === "all" ? "全部" : filter}`;
  }
  if (!els.notifyList) return;
  els.notifyList.innerHTML = filtered.length ? filtered.map((item) => `
    <div class="notif-item${readIds.has(item.id) ? "" : " notif-unread"}">
      <div class="notif-dot" style="background:${item.tone};"></div>
      <div class="flex-1">
        <div class="notif-title">${escapeHtml(item.title)}</div>
        <div class="notif-desc">${escapeHtml(item.desc)}</div>
        <div class="notif-time">${escapeHtml(formatDateTime(item.time))}</div>
      </div>
      ${item.action ? `<button class="btn-sm btn-outline-sm" onclick="${item.action}">${escapeHtml(item.actionLabel || "查看")}</button>` : ""}
    </div>
  `).join("") : `<div class="muted">当前筛选下没有通知。</div>`;
  if (unreadIds.length) {
    window.setTimeout(() => {
      markNotificationsRead(unreadIds);
      updateNotifyBadge();
      const currentItems = buildNotifyItems();
      const currentReadIds = getReadNotificationIds();
      if (els.notifyMeta) {
        const unread = currentItems.filter((item) => !currentReadIds.has(item.id)).length;
        els.notifyMeta.textContent = `共 ${currentItems.length} 条动态 · 未读 ${unread} 条 · 当前筛选 ${filter === "all" ? "全部" : filter}`;
      }
    }, 350);
  }
}

function refreshDerivedViews() {
  updateNotifyBadge();
  if (document.getElementById("sec-distill-library")?.classList.contains("active")) {
    renderDistillLibrary();
  }
  if (document.getElementById("sec-export")?.classList.contains("active")) {
    renderExportCenter();
  }
  if (document.getElementById("sec-notify")?.classList.contains("active")) {
    renderNotifyCenter();
  }
}

function saveRoleDefinitionLocally(key, updates = {}) {
  const definitions = getRoleDefinitions();
  const current = definitions[key];
  if (!current) return;
  if (current.builtin) {
    state.globalSettings.roleDefinitions = {
      ...(state.globalSettings.roleDefinitions || {}),
      [key]: {
        label: current.label,
        prompt: updates.prompt ?? current.prompt
      }
    };
    return;
  }
  state.globalSettings.customRoleDefinitions = {
    ...(state.globalSettings.customRoleDefinitions || {}),
    [key]: {
      label: updates.label ?? current.label,
      prompt: updates.prompt ?? current.prompt
    }
  };
}

function saveTaskDefinitionLocally(key, updates = {}) {
  const definitions = getTaskDefinitions();
  const current = definitions[key];
  if (!current) return;
  if (current.builtin) {
    state.globalSettings.taskDefinitions = {
      ...(state.globalSettings.taskDefinitions || {}),
      [key]: {
        label: current.label,
        prompt: updates.prompt ?? current.prompt
      }
    };
    return;
  }
  state.globalSettings.customTaskDefinitions = {
    ...(state.globalSettings.customTaskDefinitions || {}),
    [key]: {
      label: updates.label ?? current.label,
      prompt: updates.prompt ?? current.prompt
    }
  };
}

function removeRoleDefinitionLocally(key) {
  const custom = { ...(state.globalSettings.customRoleDefinitions || {}) };
  delete custom[key];
  state.globalSettings.customRoleDefinitions = custom;
}

function removeTaskDefinitionLocally(key) {
  const custom = { ...(state.globalSettings.customTaskDefinitions || {}) };
  delete custom[key];
  state.globalSettings.customTaskDefinitions = custom;
}

const els = {
  username: document.getElementById("inp-u"),
  password: document.getElementById("inp-p"),
  loginBtn: document.getElementById("loginBtn"),
  registerBtn: document.getElementById("registerBtn"),
  loginStatus: document.getElementById("loginStatus"),
  dashboardUser: document.getElementById("dashboardUser"),
  dashboardAvatar: document.getElementById("dashboardAvatar"),
  adminUser: document.getElementById("adminUser"),
  adminAvatar: document.getElementById("adminAvatar"),
  dashboardAdminBtn: document.getElementById("dashboardAdminBtn"),
  dashboardHealth: document.getElementById("dashboardHealth"),
  passwordModal: document.getElementById("passwordModal"),
  passwordModalUser: document.getElementById("passwordModalUser"),
  currentPasswordInput: document.getElementById("currentPasswordInput"),
  newPasswordInput: document.getElementById("newPasswordInput"),
  confirmPasswordInput: document.getElementById("confirmPasswordInput"),
  passwordStatus: document.getElementById("passwordStatus"),
  passwordSaveBtn: document.getElementById("passwordSaveBtn"),
  passwordCancelBtn: document.getElementById("passwordCancelBtn"),
  passwordModalClose: document.getElementById("passwordModalClose"),
  rolePrompt: document.getElementById("rolePrompt"),
  taskPrompt: document.getElementById("taskPrompt"),
  reportStyleSelect: document.getElementById("reportStyleSelect"),
  reportStyleDesc: document.getElementById("reportStyleDesc"),
  hotInp: document.getElementById("hotInp"),
  hotTags: document.getElementById("hotTags"),
  tsText: document.getElementById("tsText"),
  transcriptNotes: document.getElementById("transcriptNotes"),
  rsText: document.getElementById("rsText"),
  tsFileInput: document.getElementById("tsFileInput"),
  metricsFileInput: document.getElementById("metricsFileInput"),
  metricsSupplementFileInput: document.getElementById("metricsSupplementFileInput"),
  metricsAnchorSelect: document.getElementById("metricsAnchorSelect"),
  metricsAnchorStart: document.getElementById("metricsAnchorStart"),
  metricsAnchorEnd: document.getElementById("metricsAnchorEnd"),
  metricsAnchorRefreshBtn: document.getElementById("metricsAnchorRefreshBtn"),
  metricsAnchorLoadBtn: document.getElementById("metricsAnchorLoadBtn"),
  metricsAnchorMeta: document.getElementById("metricsAnchorMeta"),
  metricsAnchorHint: document.getElementById("metricsAnchorHint"),
  tsChipRow: document.getElementById("tsChipRow"),
  metricsChipRow: document.getElementById("metricsChipRow"),
  metricsSupplementChipRow: document.getElementById("metricsSupplementChipRow"),
  rsChipRow: document.getElementById("rsChipRow"),
  apiKey: document.getElementById("apiKey"),
  model: document.getElementById("model"),
  aiRouteSummaryInlineText: document.getElementById("aiRouteSummaryInlineText"),
  runBtn: document.getElementById("runBtn"),
  runProgressCard: document.getElementById("runProgressCard"),
  runProgressFill: document.getElementById("runProgressFill"),
  runProgressLabel: document.getElementById("runProgressLabel"),
  runProgressEta: document.getElementById("runProgressEta"),
  runProgressNote: document.getElementById("runProgressNote"),
  liveAnalysisNavBadge: document.getElementById("liveAnalysisNavBadge"),
  liveResultWrap: document.getElementById("liveResultWrap"),
  liveResultShell: document.getElementById("liveResultShell"),
  liveResult: document.getElementById("liveResult"),
  saveComplianceBtn: document.getElementById("saveComplianceBtn"),
  anchorLibrarySearch: document.getElementById("anchorLibrarySearch"),
  anchorLibraryCount: document.getElementById("anchorLibraryCount"),
  anchorRiskCount: document.getElementById("anchorRiskCount"),
  anchorTagCount: document.getElementById("anchorTagCount"),
  anchorLatestDate: document.getElementById("anchorLatestDate"),
  anchorLibraryCompareSummary: document.getElementById("anchorLibraryCompareSummary"),
  anchorLibraryList: document.getElementById("anchorLibraryList"),
  anchorLibraryDetail: document.getElementById("anchorLibraryDetail"),
  anchorLibraryDetailMeta: document.getElementById("anchorLibraryDetailMeta"),
  customerLibrarySearch: document.getElementById("customerLibrarySearch"),
  customerLibraryCount: document.getElementById("customerLibraryCount"),
  customerSessionCount: document.getElementById("customerSessionCount"),
  customerTopRankedCount: document.getElementById("customerTopRankedCount"),
  customerLatestDate: document.getElementById("customerLatestDate"),
  customerLibraryAnchorList: document.getElementById("customerLibraryAnchorList"),
  customerLibraryBrowseTitle: document.getElementById("customerLibraryBrowseTitle"),
  customerLibraryBackBtn: document.getElementById("customerLibraryBackBtn"),
  customerLibraryListSection: document.getElementById("customerLibraryListSection"),
  customerLibraryList: document.getElementById("customerLibraryList"),
  customerLibraryListMeta: document.getElementById("customerLibraryListMeta"),
  customerLibraryDetail: document.getElementById("customerLibraryDetail"),
  customerLibraryDetailMeta: document.getElementById("customerLibraryDetailMeta"),
  transcriptLibrarySearch: document.getElementById("transcriptLibrarySearch"),
  transcriptLibraryCount: document.getElementById("transcriptLibraryCount"),
  transcriptAnchorCount: document.getElementById("transcriptAnchorCount"),
  transcriptChapterCount: document.getElementById("transcriptChapterCount"),
  transcriptLatestDate: document.getElementById("transcriptLatestDate"),
  transcriptLibraryList: document.getElementById("transcriptLibraryList"),
  transcriptLibraryDetail: document.getElementById("transcriptLibraryDetail"),
  transcriptLibraryDetailMeta: document.getElementById("transcriptLibraryDetailMeta"),
  distillLibrarySearch: document.getElementById("distillLibrarySearch"),
  distillAnchorCount: document.getElementById("distillAnchorCount"),
  distillTranscriptCount: document.getElementById("distillTranscriptCount"),
  distillReportCount: document.getElementById("distillReportCount"),
  distillLatestDate: document.getElementById("distillLatestDate"),
  distillLibraryList: document.getElementById("distillLibraryList"),
  distillLibraryDetail: document.getElementById("distillLibraryDetail"),
  distillLibraryDetailMeta: document.getElementById("distillLibraryDetailMeta"),
  complianceLibrarySearch: document.getElementById("complianceLibrarySearch"),
  complianceLibraryLevelFilter: document.getElementById("complianceLibraryLevelFilter"),
  complianceLibraryCount: document.getElementById("complianceLibraryCount"),
  complianceRedCount: document.getElementById("complianceRedCount"),
  complianceGrayCount: document.getElementById("complianceGrayCount"),
  complianceGreenCount: document.getElementById("complianceGreenCount"),
  complianceLibraryList: document.getElementById("complianceLibraryList"),
  complianceLibraryMeta: document.getElementById("complianceLibraryMeta"),
  compliancePhrase: document.getElementById("compliancePhrase"),
  complianceJudgementText: document.getElementById("complianceJudgementText"),
  complianceLevelBadge: document.getElementById("complianceLevelBadge"),
  complianceJudgementSummary: document.getElementById("complianceJudgementSummary"),
  complianceReasonLabel: document.getElementById("complianceReasonLabel"),
  complianceReplacementLabel: document.getElementById("complianceReplacementLabel"),
  complianceLevelSelect: document.getElementById("complianceLevelSelect"),
  complianceInstitutionScene: document.getElementById("complianceInstitutionScene"),
  complianceContext: document.getElementById("complianceContext"),
  complianceReason: document.getElementById("complianceReason"),
  complianceReplacement: document.getElementById("complianceReplacement"),
  aiRewriteComplianceBtn: document.getElementById("aiRewriteComplianceBtn"),
  complianceBasis: document.getElementById("complianceBasis"),
  complianceSourceAnchor: document.getElementById("complianceSourceAnchor"),
  complianceSourceTheme: document.getElementById("complianceSourceTheme"),
  saveComplianceEntryBtn: document.getElementById("saveComplianceEntryBtn"),
  caseLibrarySearch: document.getElementById("caseLibrarySearch"),
  caseLibraryCount: document.getElementById("caseLibraryCount"),
  caseSpeechCount: document.getElementById("caseSpeechCount"),
  caseLogicCount: document.getElementById("caseLogicCount"),
  caseLatestDate: document.getElementById("caseLatestDate"),
  caseLibraryList: document.getElementById("caseLibraryList"),
  caseLibraryMeta: document.getElementById("caseLibraryMeta"),
  caseTitle: document.getElementById("caseTitle"),
  caseCategory: document.getElementById("caseCategory"),
  caseQuote: document.getElementById("caseQuote"),
  caseContext: document.getElementById("caseContext"),
  caseWhyItWorks: document.getElementById("caseWhyItWorks"),
  caseReusableTemplate: document.getElementById("caseReusableTemplate"),
  caseSourceAnchor: document.getElementById("caseSourceAnchor"),
  caseSourceTheme: document.getElementById("caseSourceTheme"),
  caseTags: document.getElementById("caseTags"),
  saveCaseEntryBtn: document.getElementById("saveCaseEntryBtn"),
  saveCaseBtn: document.getElementById("saveCaseBtn"),
  htmlExportBtn: document.getElementById("htmlExportBtn"),
  pdfExportBtn: document.getElementById("pdfExportBtn"),
  exportReportCount: document.getElementById("exportReportCount"),
  exportSnapshotCount: document.getElementById("exportSnapshotCount"),
  exportBatchCount: document.getElementById("exportBatchCount"),
  exportSelectedType: document.getElementById("exportSelectedType"),
  exportSelectedMeta: document.getElementById("exportSelectedMeta"),
  exportQuickMeta: document.getElementById("exportQuickMeta"),
  exportQuickActions: document.getElementById("exportQuickActions"),
  exportHistoryMeta: document.getElementById("exportHistoryMeta"),
  exportHistoryList: document.getElementById("exportHistoryList"),
  exportPreviewMeta: document.getElementById("exportPreviewMeta"),
  exportPreviewContent: document.getElementById("exportPreviewContent"),
  notifyNavBadge: document.getElementById("notifyNavBadge"),
  notifyAllBadge: document.getElementById("notifyAllBadge"),
  notifyMeta: document.getElementById("notifyMeta"),
  notifyList: document.getElementById("notifyList"),
  appVersionBadge: document.getElementById("appVersionBadge"),
  adminReleaseCurrent: document.getElementById("adminReleaseCurrent"),
  adminReleaseHistory: document.getElementById("adminReleaseHistory"),
  s1: document.getElementById("s1"),
  s1Label: document.getElementById("s1Label"),
  s2: document.getElementById("s2"),
  s2Label: document.getElementById("s2Label"),
  s3: document.getElementById("s3"),
  s3Label: document.getElementById("s3Label"),
  s4: document.getElementById("s4"),
  s4Label: document.getElementById("s4Label"),
  s5: document.getElementById("s5"),
  s5Label: document.getElementById("s5Label"),
  s6: document.getElementById("s6"),
  s6Label: document.getElementById("s6Label"),
  evalTagRow: document.getElementById("evalTagRow"),
  adminPageSub: document.getElementById("adminPageSub"),
  adminUserCount: document.getElementById("adminUserCount"),
  adminPromptCount: document.getElementById("adminPromptCount"),
  adminAssetCount: document.getElementById("adminAssetCount"),
  adminRiskCount: document.getElementById("adminRiskCount"),
  adminProfilesCount: document.getElementById("adminProfilesCount"),
  adminTranscriptsCount: document.getElementById("adminTranscriptsCount"),
  adminComplianceCount: document.getElementById("adminComplianceCount"),
  adminCaseCount: document.getElementById("adminCaseCount"),
  adminAdminCount: document.getElementById("adminAdminCount"),
  adminLatestSync: document.getElementById("adminLatestSync"),
  adminHotCount: document.getElementById("adminHotCount"),
  adminReportFormatSummary: document.getElementById("adminReportFormatSummary"),
  adminRiskSummary: document.getElementById("adminRiskSummary"),
  adminAssetSummary: document.getElementById("adminAssetSummary"),
  adminPromptSummary: document.getElementById("adminPromptSummary"),
  adminUserSearch: document.getElementById("adminUserSearch"),
  adminConfigSummary: document.getElementById("adminConfigSummary"),
  adminProfileActivity: document.getElementById("adminProfileActivity"),
  adminTranscriptActivity: document.getElementById("adminTranscriptActivity"),
  adminKnowledgeActivity: document.getElementById("adminKnowledgeActivity"),
  adminUsersTable: document.getElementById("adminUsersTable"),
  openRegistrationToggle: document.getElementById("openRegistrationToggle"),
  accessSettingsMeta: document.getElementById("accessSettingsMeta"),
  createUserName: document.getElementById("createUserName"),
  createUserPassword: document.getElementById("createUserPassword"),
  createUserRole: document.getElementById("createUserRole"),
  createUserBtn: document.getElementById("createUserBtn"),
  adminStatus: document.getElementById("adminStatus"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  refreshUsersBtn: document.getElementById("refreshUsersBtn"),
  anchorRolePrompt: document.getElementById("anchorRolePrompt"),
  systemPrompt: document.getElementById("systemPrompt"),
  userPrompt: document.getElementById("userPrompt"),
  externalHotTopics: document.getElementById("externalHotTopics"),
  reportFormat: document.getElementById("reportFormat"),
  adminAiProviders: document.getElementById("adminAiProviders"),
  addAiProviderBtn: document.getElementById("addAiProviderBtn"),
  remoteDbEnabled: document.getElementById("remoteDbEnabled"),
  remoteDbHost: document.getElementById("remoteDbHost"),
  remoteDbPort: document.getElementById("remoteDbPort"),
  remoteDbDatabase: document.getElementById("remoteDbDatabase"),
  remoteDbUser: document.getElementById("remoteDbUser"),
  remoteDbPassword: document.getElementById("remoteDbPassword"),
  remoteDbStatus: document.getElementById("remoteDbStatus"),
  remoteDbStatusBadge: document.getElementById("remoteDbStatusBadge"),
  remoteDbSource: document.getElementById("remoteDbSource"),
  saveRemoteDbBtn: document.getElementById("saveRemoteDbBtn"),
  testRemoteDbBtn: document.getElementById("testRemoteDbBtn"),
  evaluationDataBlock: document.getElementById("evaluationDataBlock"),
  evaluationNotes: document.getElementById("evaluationNotes"),
  metricsRawText: document.getElementById("metricsRawText"),
  promptEditingStatus: document.getElementById("promptEditingStatus"),
  advancedPromptBody: document.getElementById("advancedPromptBody"),
  advancedPromptToggle: document.getElementById("advancedPromptToggle"),
  optimizePromptLibraryBtn: document.getElementById("optimizePromptLibraryBtn"),
  rolePresetList: document.getElementById("rolePresetList"),
  taskPresetList: document.getElementById("taskPresetList"),
  rolePresetSelect: document.getElementById("rolePresetSelect"),
  taskPresetSelect: document.getElementById("taskPresetSelect"),
  rolePromptFileInput: document.getElementById("rolePromptFileInput"),
  taskPromptFileInput: document.getElementById("taskPromptFileInput"),
  systemPromptFileInput: document.getElementById("systemPromptFileInput"),
  createRolePresetBtn: document.getElementById("createRolePresetBtn"),
  deleteRolePresetBtn: document.getElementById("deleteRolePresetBtn"),
  saveRolePresetBtn: document.getElementById("saveRolePresetBtn"),
  createTaskPresetBtn: document.getElementById("createTaskPresetBtn"),
  deleteTaskPresetBtn: document.getElementById("deleteTaskPresetBtn"),
  saveTaskPresetBtn: document.getElementById("saveTaskPresetBtn"),
  liveSystemPromptMirror: document.getElementById("liveSystemPromptMirror"),
  transcriptPanelTitle: document.getElementById("transcriptPanelTitle"),
  transcriptUploadHint: document.getElementById("transcriptUploadHint"),
  transcriptLabel: document.getElementById("transcriptLabel"),
  transcriptNotesLabel: document.getElementById("transcriptNotesLabel"),
  resumePanel: document.getElementById("resumePanel"),
  resumePanelTitle: document.getElementById("resumePanelTitle"),
  resumeUploadHint: document.getElementById("resumeUploadHint"),
  complianceExtractPromptSelect: document.getElementById("complianceExtractPromptSelect"),
  complianceExtractPrompt: document.getElementById("complianceExtractPrompt"),
  complianceExtractPromptDetail: document.getElementById("complianceExtractPromptDetail"),
  complianceExtractStatus: document.getElementById("complianceExtractStatus"),
  complianceExtractRunBtn: document.getElementById("complianceExtractRunBtn"),
  caseExtractPromptSelect: document.getElementById("caseExtractPromptSelect"),
  caseExtractPrompt: document.getElementById("caseExtractPrompt"),
  caseExtractPromptDetail: document.getElementById("caseExtractPromptDetail"),
  caseExtractStatus: document.getElementById("caseExtractStatus"),
  caseExtractRunBtn: document.getElementById("caseExtractRunBtn")
};
els.permissionModal = document.getElementById("permissionModal");
els.permissionModalUser = document.getElementById("permissionModalUser");
els.permissionModalGrid = document.getElementById("permissionModalGrid");
els.permissionModalClose = document.getElementById("permissionModalClose");
els.permissionSelectAllBtn = document.getElementById("permissionSelectAllBtn");
els.permissionClearBtn = document.getElementById("permissionClearBtn");
els.permissionSaveBtn = document.getElementById("permissionSaveBtn");
els.releaseModal = document.getElementById("releaseModal");
els.releaseModalTitle = document.getElementById("releaseModalTitle");
els.releaseModalList = document.getElementById("releaseModalList");
els.releaseModalClose = document.getElementById("releaseModalClose");
els.releaseModalAck = document.getElementById("releaseModalAck");
if (els.appVersionBadge) els.appVersionBadge.textContent = `v${APP_VERSION}`;

function showPage(id) {
  document.querySelectorAll(".app-page").forEach((p) => p.classList.remove("active"));
  document.getElementById("pg-" + id).classList.add("active");
  if (id === "login") {
    clearLoginForm();
  }
}

function clearLoginForm() {
  if (els.username) {
    delete els.username.dataset.userEdited;
    setDefaultLoginUsername(true);
  }
  if (els.password) els.password.value = "";
}

function setDefaultLoginUsername(force = false) {
  if (!els.username) return;
  if (!force && els.username.dataset.userEdited === "1") return;
  els.username.value = DEFAULT_LOGIN_USERNAME;
}

function keepDefaultLoginUsernameAgainstAutofill() {
  [80, 350, 900].forEach((delay) => {
    setTimeout(() => {
      const loginPage = document.getElementById("pg-login");
      if (!loginPage?.classList.contains("active")) return;
      setDefaultLoginUsername(false);
    }, delay);
  });
}

function goDashboard() {
  showPage("dashboard");
}

function goAdmin() {
  if (!canAccessAdmin()) {
    showToast("需要管理员或 API 管理权限");
    return;
  }
  showPage("admin");
  applyAdminPermissions();
  showAdminSec(isAdmin() ? "console" : "api");
  try {
    updateAdminDashboardSummary();
  } catch (error) {
    console.error("后台概览初始化失败", error);
    showToast("后台概览加载失败，已进入基础页");
  }
}

function toggleNavGroup(btn) {
  // 方案 A 已将侧边栏精简为扁平一级导航，保留空函数兼容旧调用
}

/* 创投雷达：父页面先取数，再 postMessage 注入 iframe，
   避免 iframe 内的请求因浏览器第三方存储策略拿不到会话凭证。 */
function pushVentureTheme() {
  const frame = document.getElementById("ventureFrame");
  if (!frame || !frame.contentWindow) return;
  const t = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  try { frame.contentWindow.postMessage({ type: "venture:theme", theme: t }, location.origin); } catch (err) {}
}
window.pushVentureTheme = pushVentureTheme;

async function pushVentureData() {
  const frame = document.getElementById("ventureFrame");
  if (!frame || !frame.contentWindow) return;
  pushVentureTheme();
  try {
    const res = await fetch("/api/venture/overview", { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    frame.contentWindow.postMessage({ type: "venture:data", data: data }, location.origin);
  } catch (err) {
    /* 静默失败，iframe 会用自己的 fetch 兜底 */
  }
}
window.pushVentureData = pushVentureData;

function showSec(id, btn) {
  if (LEGACY_SECTION_REDIRECTS[id]) {
    id = LEGACY_SECTION_REDIRECTS[id];
    btn = null;
  }
  if (id === "operation-import") {
    if (canAccessAdmin()) {
      goAdmin();
      showAdminSec("operation-import", null);
    } else {
      showToast("需要管理员权限才能导入数据");
    }
    return;
  }
  const permissionKey = getSectionPermissionKey(id);
  if (permissionKey && !hasDashboardPermission(permissionKey)) {
    showToast("当前账号没有访问该模块的权限");
    return;
  }
  const targetSec = document.getElementById("sec-" + id);
  if (!targetSec) return;
  if (!targetSec.classList.contains("active")) targetSec.closest(".main-content").scrollTop = 0;
  document.querySelectorAll("#pg-dashboard .sec").forEach((s) => s.classList.remove("active"));
  targetSec.classList.add("active");
  const frame = targetSec.querySelector("iframe[data-src]");
  if (frame && !frame.hasAttribute("src")) frame.src = frame.dataset.src;
  FinOps.navigation(id);

  // 高亮对应的 7 项精简侧栏入口
  const groupMatch = findWorkspaceGroupBySec(id);
  const sidebarTarget = btn
    || (groupMatch ? document.querySelector(`#pg-dashboard .sidebar .nav-item[data-group-nav="${groupMatch.key}"]`) : null)
    || document.querySelector(`#pg-dashboard .sidebar .nav-item[data-sec="${id}"]`);
  document.querySelectorAll("#pg-dashboard .sidebar .nav-item").forEach((n) => n.classList.remove("active"));
  if (sidebarTarget) sidebarTarget.classList.add("active");

  renderWorkspaceSubtabs(id);
  const crumbEl = document.getElementById("topnavCurrentTitle");
  if (crumbEl) crumbEl.textContent = SECTION_TITLES[id] || "工作台";

  if (id === "home") drawSpark("homeChart");
  if (id === "live") FinOps.moments();
  if (id === "live" && ["done", "error"].includes(state.liveAnalysisNavStatus)) {
    updateLiveAnalysisNavBadge("");
  }
  if (id === "hotspot") loadHotspotMain();
  if (id === "market") window.FinVueMarket?.load?.();
  if (id === "venture") pushVentureTheme();
  if (id === "daily-review") window.FinVueDailyReview?.load?.();
  if (id === "backtest") window.FinVueBacktest?.load?.();
  if (id === "data-collection") window.FinVueDataCollection?.ensureLoaded?.();
  if (id === "distill-library") renderDistillLibrary();
  if (id === "ai-chat") initAiChat();
  if (id === "export") renderExportCenter();
  if (id === "notify") renderNotifyCenter();
  // hash 路由同步
  if (typeof history !== "undefined" && history.replaceState) {
    try { history.replaceState(null, "", "#sec-" + id); } catch (e) {}
  }
}

// hash 路由 — 启动时读 #sec-xxx 切换到对应页面
function _fvApplyHashRoute() {
  var h = (location.hash || "").replace(/^#/, "");
  if (!h) return;
  var id = h.indexOf("sec-") === 0 ? h.slice(4) : h;
  if (!id) return;
  if (LEGACY_SECTION_REDIRECTS[id]) id = LEGACY_SECTION_REDIRECTS[id];
  if (typeof window.showSec !== "function") return;
  if (!state.authUser) {
    setTimeout(_fvApplyHashRoute, 150);
    return;
  }
  var permissionKey = getSectionPermissionKey(id);
  if (permissionKey && typeof hasDashboardPermission === "function" && !hasDashboardPermission(permissionKey)) {
    var firstSec = typeof getFirstAllowedSection === "function" ? getFirstAllowedSection() : "";
    if (firstSec && firstSec !== id) {
      try { history.replaceState(null, "", "#sec-" + firstSec); } catch (e) {}
      window.showSec(firstSec, null);
    }
    return;
  }
  try { window.showSec(id, null); } catch (e) {}
}
window.addEventListener("hashchange", _fvApplyHashRoute);
document.addEventListener("DOMContentLoaded", _fvApplyHashRoute);

function renderRemoteDbSettings(settings = {}) {
  if (els.remoteDbEnabled) els.remoteDbEnabled.checked = settings.enabled !== false;
  if (els.remoteDbHost) els.remoteDbHost.value = settings.host || "";
  if (els.remoteDbPort) els.remoteDbPort.value = settings.port || 3306;
  if (els.remoteDbDatabase) els.remoteDbDatabase.value = settings.database || "";
  if (els.remoteDbUser) els.remoteDbUser.value = settings.user || "";
  if (els.remoteDbPassword) els.remoteDbPassword.value = settings.hasPassword ? "********" : "";
  const configured = Boolean(settings.configured);
  if (els.remoteDbStatusBadge) {
    els.remoteDbStatusBadge.textContent = configured ? "已配置" : "未配置";
    els.remoteDbStatusBadge.className = `badge ${configured ? "green" : "gray"}`;
  }
  if (els.remoteDbSource) {
    const sourceText = settings.source === "admin" ? "后台配置" : settings.source === "env" ? "环境变量兼容配置" : "尚未配置";
    const updated = settings.updatedAt ? ` · ${formatDateTime(settings.updatedAt)}` : "";
    els.remoteDbSource.textContent = `${sourceText}${updated}`;
  }
}

function collectRemoteDbSettings() {
  return {
    enabled: Boolean(els.remoteDbEnabled?.checked),
    host: els.remoteDbHost?.value?.trim() || "",
    port: Number(els.remoteDbPort?.value || 3306),
    database: els.remoteDbDatabase?.value?.trim() || "",
    user: els.remoteDbUser?.value?.trim() || "",
    password: els.remoteDbPassword?.value || ""
  };
}

async function loadRemoteDbSettings() {
  if (!isAdmin() || !els.remoteDbHost) return;
  try {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "正在读取远程库配置…";
    const response = await apiFetch("/api/admin/remote-db");
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.error || "读取远程库配置失败");
    renderRemoteDbSettings(payload.settings || {});
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "配置已加载。";
  } catch (error) {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = error.message;
  }
}

async function saveRemoteDbSettings() {
  if (!isAdmin()) return showToast("需要管理员权限");
  try {
    if (els.saveRemoteDbBtn) els.saveRemoteDbBtn.disabled = true;
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "正在保存远程库配置…";
    const response = await apiFetch("/api/admin/remote-db", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings: collectRemoteDbSettings() })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) throw new Error(payload.error || "保存远程库配置失败");
    renderRemoteDbSettings(payload.settings || {});
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "远程库配置已保存。";
    showToast("远程库配置已保存");
  } catch (error) {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.saveRemoteDbBtn) els.saveRemoteDbBtn.disabled = false;
  }
}

async function testRemoteDbConnection() {
  if (!isAdmin()) return showToast("需要管理员权限");
  try {
    if (els.testRemoteDbBtn) els.testRemoteDbBtn.disabled = true;
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = "正在测试连接…";
    const response = await apiFetch("/api/admin/remote-db/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ settings: collectRemoteDbSettings() })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) throw new Error(payload.error || "连接测试失败");
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = payload.message || "连接成功。";
    showToast("远程库连接成功");
  } catch (error) {
    if (els.remoteDbStatus) els.remoteDbStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.testRemoteDbBtn) els.testRemoteDbBtn.disabled = false;
  }
}

// ══════════════ CSV模板下载函数 ══════════════

function downloadLiveTemplate() {
  const headers = [
    "账号名称", "直播id", "直播标题", "开播时间", "关播时间", "直播时长",
    "峰值人数", "平均人数", "收获音浪", "粉丝音浪", "非粉音浪", "首次送礼用户音浪",
    "送礼人数", "送礼粉丝人数", "送礼非粉人数", "首次送礼人数", "预计收入",
    "曝光人数", "观看人数", "观看粉丝人数", "观看非粉人数",
    "涨粉人数", "掉粉人数", "加团人数",
    "人均停留时长", "粉丝人均停留时长", "非粉人均停留时长",
    "评论人数", "评论粉丝人数", "评论非粉人数",
    "点赞次数", "点赞粉丝次数", "点赞非粉次数",
    "分享次数", "分享粉丝次数", "分享非粉次数",
    "群内粉丝", "群外粉丝", "观看率", "涨粉率", "评论率", "送礼率",
    "粉丝观看率", "粉丝评论率", "粉丝点赞率", "粉丝分享率", "粉丝送礼率", "群内粉丝率", "创建时间"
  ];
  const exampleData = [
    "主播A", "7641131919299578651", "晚间直播", "2026-05-18 18:00:00", "2026-05-18 21:00:00", "180",
    "5000", "3000", "10000", "8000", "2000", "500",
    "100", "80", "20", "10", "5000",
    "10000", "8000", "6000", "2000",
    "500", "50", "30",
    "300", "3600", "1800",
    "200", "150", "50",
    "1000", "800", "200",
    "10", "8", "2",
    "0", "0", "0.2756", "0.0067", "0.0248", "0.0136",
    "0.1132", "0.6951", "0.9709", "0.5000", "0.9111", "0.0000", "2026-05-18 21:00:00"
  ];
  downloadCSVTemplate("直播数据导入模板.csv", headers, exampleData);
}

function downloadVideoTemplate() {
  const headers = [
    "视频ID", "主播账号", "视频标题", "体裁", "发布时间",
    "播放量", "点赞数", "完播率", "5s完播率", "2s跳出率",
    "分享数", "评论数", "粉丝增量", "创建时间"
  ];
  const exampleData = [
    "1907229", "主播A", "财经热点分析", "1-3min视频", "2026-05-18 18:00:00",
    "100000", "5000", "0.15", "0.60", "0.25",
    "100", "200", "500", "2026-05-18 19:00:00"
  ];
  downloadCSVTemplate("短视频数据导入模板.csv", headers, exampleData);
}

function downloadCustomerProfileTemplate() {
  const headers = [
    "客户ID", "客户名称", "主播名称", "最近分析时间", "最近直播主题",
    "最近排名", "最佳排名", "平均观看时长", "标签", "标签2"
  ];
  const exampleData = [
    "customer-001", "张三", "主播A", "2026-05-18 20:30:00", "财经分析专场",
    "15", "8", "3600", "点赞榜,粉丝团", "点赞榜,粉丝团"
  ];
  downloadCSVTemplate("客户档案导入模板.csv", headers, exampleData);
}

function downloadCustomerSessionTemplate() {
  const headers = [
    "场次ID", "客户ID", "主播名称", "直播间ID", "直播主题",
    "报告类型", "指标类型", "指标值", "观看排名", "观看时长秒", "分析时间"
  ];
  const exampleData = [
    "db::7641131919299578651::点赞榜::001", "customer-001", "主播A", "7641131919299578651", "财经分析",
    "dbLiveAnalytics", "点赞榜", "1", "15", "3600", "2026-05-18 20:30:00"
  ];
  downloadCSVTemplate("客户会话导入模板.csv", headers, exampleData);
}

function downloadCSVTemplate(filename, headers, exampleData) {
  const csvContent = headers.join(",") + "\n" + exampleData.join(",");
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function loadOperationImportLogs() {
  const container = document.getElementById("op-import-logs");
  container.innerHTML = '<div class="muted pad-md">正在加载...</div>';
  fetch("/api/operation/import-logs", { credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (!data.ok) throw new Error(data.error || "加载失败");
      const logs = data.logs || [];
      if (!logs.length) {
        container.innerHTML = '<div class="muted pad-md">暂无导入记录</div>';
        return;
      }
      container.innerHTML = logs.map((log) => {
        const typeLabel = log.import_type === "live" ? "直播" : 
                          log.import_type === "video" ? "短视频" : 
                          log.import_type === "customer_profiles" ? "客户档案" : 
                          log.import_type === "customer_sessions" ? "客户会话" : log.import_type;
        const modeLabel = log.mode === "overwrite" ? "覆盖" : "增量";
        return `
          <div class="admin-log-item">
            <div class="admin-log-meta">
              <span class="badge ${log.status === "success" ? "green" : "red"}">${typeLabel}</span>
              <span class="badge" style="background:var(--color-accent-dim);color:var(--color-accent);">${modeLabel}</span>
              <span>${log.imported_at || ""}</span>
            </div>
            <div class="admin-log-title">${escapeHtml(log.file_name || "")}</div>
            <div class="admin-log-desc">导入 ${log.record_count || 0} 条记录 · <span style="color:${log.status === "success" ? "var(--color-green)" : "var(--color-red)"}">${log.status === "success" ? "成功" : log.error_message || "失败"}</span></div>
          </div>
        `;
      }).join("");
    })
    .catch((e) => {
      container.innerHTML = `<div class="muted" style="padding:12px;color:var(--color-red);">${escapeHtml(e.message)}</div>`;
    });
}

// 加载操作日志
let logsOffset = 0;
const logsLimit = 50;

function loadActionLogs(offset = 0) {
  logsOffset = offset;
  const container = document.getElementById("adminLogsList");
  const pagination = document.getElementById("logs-pagination");
  const typeFilter = document.getElementById("log-type-filter")?.value || "";
  const moduleFilter = document.getElementById("log-module-filter")?.value || "";

  container.innerHTML = '<div class="muted pad-md">正在加载...</div>';

  const params = new URLSearchParams();
  params.set("limit", logsLimit);
  params.set("offset", offset);
  if (typeFilter) params.set("action_type", typeFilter);
  if (moduleFilter) params.set("module", moduleFilter);

  fetch("/api/logs?" + params, { credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (!data.ok) throw new Error(data.error || "加载失败");
      const logs = data.logs || [];
      const count = data.count || 0;

      if (!logs.length) {
        container.innerHTML = '<div class="muted pad-md">暂无操作记录</div>';
        pagination.innerHTML = "";
        return;
      }

      // 操作类型标签样式
      const typeStyles = {
        login: "background:var(--color-green);color:#fff;",
        logout: "background:var(--color-text-2);color:#fff;",
        import: "background:var(--color-blue);color:#fff;",
        delete: "background:var(--color-red);color:#fff;",
        create: "background:var(--color-accent);color:#fff;",
        update: "background:var(--color-purple);color:#fff;",
        error: "background:var(--color-red);color:#fff;",
        view: "background:var(--color-border-strong);color:var(--color-text-1);",
      };

      const typeLabels = {
        login: "登录",
        logout: "登出",
        import: "导入",
        delete: "删除",
        create: "创建",
        update: "更新",
        error: "错误",
        view: "查看",
      };

      container.innerHTML = logs.map((log) => {
        const typeStyle = typeStyles[log.action_type] || "";
        const typeLabel = typeLabels[log.action_type] || log.action_type;
        const statusColor = log.status === "success" ? "var(--color-green)" : log.status === "failed" ? "var(--color-red)" : "var(--color-text-2)";
        return `
          <div class="admin-log-item">
            <div class="admin-log-meta">
              <span class="badge" style="${typeStyle}">${typeLabel}</span>
              <span class="text-xs muted">${log.module || ""}</span>
              <span>${log.created_at || ""}</span>
            </div>
            <div class="admin-log-title">${escapeHtml(log.title || "")}</div>
            <div class="admin-log-desc">
              ${log.description ? escapeHtml(log.description) : ""}
              ${log.username ? `<span class="accent">操作人：${escapeHtml(log.username)}</span>` : ""}
              ${log.request_ip ? `<span class="muted">IP：${escapeHtml(log.request_ip)}</span>` : ""}
              ${log.error_message ? `<span class="red">错误：${escapeHtml(log.error_message)}</span>` : ""}
            </div>
          </div>
        `;
      }).join("");

      // 分页
      if (count > logsLimit) {
        const totalPages = Math.ceil(count / logsLimit);
        const currentPage = Math.floor(offset / logsLimit) + 1;
        pagination.innerHTML = `
          <button class="btn btn-outline-sm" onclick="loadActionLogs(0)" ${offset === 0 ? "disabled" : ""}>首页</button>
          <button class="btn btn-outline-sm" onclick="loadActionLogs(${offset - logsLimit})" ${offset === 0 ? "disabled" : ""}>上一页</button>
          <span class="muted" style="padding:4px 12px;">第 ${currentPage} / ${totalPages} 页（共 ${count} 条）</span>
          <button class="btn btn-outline-sm" onclick="loadActionLogs(${offset + logsLimit})" ${offset + logsLimit >= count ? "disabled" : ""}>下一页</button>
          <button class="btn btn-outline-sm" onclick="loadActionLogs(${(totalPages - 1) * logsLimit})" ${offset + logsLimit >= count ? "disabled" : ""}>末页</button>
        `;
      } else {
        pagination.innerHTML = `<span class="muted">共 ${count} 条记录</span>`;
      }
    })
    .catch((e) => {
      container.innerHTML = `<div class="muted" style="padding:12px;color:var(--color-red);">${escapeHtml(e.message)}</div>`;
      pagination.innerHTML = "";
    });
}

function uploadOperationLiveCSV() {
  const input = document.getElementById("op-live-csv-input");
  const resultEl = document.getElementById("op-live-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const formData = new FormData();
  formData.append("file", input.files[0]);
  resultEl.innerHTML = '<span class="spinner"></span> 上传中...';
  fetch("/api/operation/import-live", { method: "POST", body: formData, credentials: "include" })
    .then(async (r) => {
      if (!r.ok) {
        const text = await r.text();
        throw new Error(`HTTP ${r.status}: ${text.slice(0,100)}`);
      }
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ 导入成功: ${data.imported} 条记录, ${data.accounts || 0} 个账号</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
    });
}

function uploadOperationVideoCSV() {
  const input = document.getElementById("op-video-csv-input");
  const resultEl = document.getElementById("op-video-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const formData = new FormData();
  formData.append("file", input.files[0]);
  resultEl.innerHTML = '<span class="spinner"></span> 上传中...';
  fetch("/api/operation/import-video", { method: "POST", body: formData, credentials: "include" })
    .then(async (r) => {
      if (!r.ok) {
        const text = await r.text();
        throw new Error(`HTTP ${r.status}: ${text.slice(0,100)}`);
      }
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ 导入成功: ${data.imported} 条记录, ${data.accounts || 0} 个账号</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
    });
}

function uploadCustomerProfileCSV() {
  const input = document.getElementById("customer-profile-csv-input");
  const resultEl = document.getElementById("customer-profile-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const file = input.files[0];
  const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'increment';
  const formData = new FormData();
  formData.append("file", file);
  formData.append("mode", mode);
  resultEl.innerHTML = `<span class="spinner"></span> 正在导入 ${file.name}（${Math.round(file.size/1024/1024)}MB，${mode === 'overwrite' ? '覆盖' : '增量'}模式），请耐心等待...`;

  // 设置较长超时（5分钟）
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000);

  fetch("/api/customer-library/import-profiles", { method: "POST", body: formData, credentials: "include", signal: controller.signal })
    .then((r) => {
      clearTimeout(timeoutId);
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      clearTimeout(timeoutId);
      if (e.name === 'AbortError') {
        resultEl.innerHTML = `<span class="red">导入超时（超过5分钟），请尝试分批导入或联系管理员</span>`;
      } else {
        resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
      }
    });
}

function uploadCustomerSessionCSV() {
  const input = document.getElementById("customer-session-csv-input");
  const resultEl = document.getElementById("customer-session-result");
  if (!input.files.length) {
    resultEl.innerHTML = '<span class="red">请先选择文件</span>';
    return;
  }
  const file = input.files[0];
  const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'increment';
  const formData = new FormData();
  formData.append("file", file);
  formData.append("mode", mode);
  resultEl.innerHTML = `<span class="spinner"></span> 正在导入 ${file.name}（${Math.round(file.size/1024/1024)}MB，${mode === 'overwrite' ? '覆盖' : '增量'}模式），请耐心等待...`;

  // 设置较长超时（5分钟）
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000);

  fetch("/api/customer-library/import-sessions", { method: "POST", body: formData, credentials: "include", signal: controller.signal })
    .then((r) => {
      clearTimeout(timeoutId);
      return r.json();
    })
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        input.value = "";
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      clearTimeout(timeoutId);
      if (e.name === 'AbortError') {
        resultEl.innerHTML = `<span class="red">导入超时（超过5分钟），请尝试分批导入或联系管理员</span>`;
      } else {
        resultEl.innerHTML = `<span class="red">上传失败: ${escapeHtml(e.message)}</span>`;
      }
    });
}

// ══════════════ 在线导入函数 ══════════════

function onlineImportLiveData() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入直播数据...</span>`;

  fetch("/api/operation/online-import-live", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportVideoData() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入短视频数据...</span>`;

  fetch("/api/operation/online-import-video", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportAllData() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入所有数据...</span>`;

  fetch("/api/operation/online-import-all", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportCustomerProfiles() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入客户档案...</span>`;

  fetch("/api/operation/online-import-customer-profiles", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function onlineImportCustomerSessions() {
  const resultEl = document.getElementById("online-import-result");
  resultEl.innerHTML = `<span class="amber">正在从远程数据库导入客户会话...</span>`;

  fetch("/api/operation/online-import-customer-sessions", { method: "POST", credentials: "include" })
    .then((r) => r.json())
    .then((data) => {
      if (data.ok) {
        resultEl.innerHTML = `<span class="green">✓ ${data.message}</span>`;
        loadOperationImportLogs();
      } else {
        resultEl.innerHTML = `<span class="red">导入失败: ${escapeHtml(data.error)}</span>`;
      }
    })
    .catch((e) => {
      resultEl.innerHTML = `<span class="red">请求失败: ${escapeHtml(e.message)}</span>`;
    });
}

function setNav(el) {
  el.closest("nav").querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
  el.classList.add("active");
}

function selectRole(el) {
  document.querySelectorAll(".role-chip").forEach((c) => c.classList.remove("active"));
  el.classList.add("active");
}

function btChip(el) {
  el.closest("div").querySelectorAll(".bt-chip").forEach((c) => c.classList.remove("active"));
  el.classList.add("active");
}

function toggleAdvancedPromptSettings(forceExpanded) {
  const panel = document.getElementById("advancedPromptPanel");
  const body = document.getElementById("advancedPromptBody");
  const toggle = document.getElementById("advancedPromptToggle");
  const toggleLabel = document.getElementById("advancedPromptToggleLabel");
  if (!panel || !body) return;
  // 当前展开状态：body display !== "none"
  const isExpanded = body.style.display !== "none";
  const nextExpanded = typeof forceExpanded === "boolean" ? forceExpanded : !isExpanded;
  panel.querySelector(".task-config-row").hidden = !nextExpanded;
  body.style.display = nextExpanded ? "flex" : "none";
  if (toggle) toggle.classList.toggle("collapsed", !nextExpanded);
  if (toggleLabel) toggleLabel.textContent = nextExpanded ? "折叠" : "展开";
  // 同步 caret 方向
  const caret = toggle?.querySelector(".caret");
  if (caret) caret.textContent = nextExpanded ? "▴" : "▾";
}

function toggleTranscriptExpand(forceExpanded) {
  const body = document.getElementById("transcriptExpandBody");
  const btn = document.getElementById("transcriptExpandBtn");
  if (!body || !btn) return;
  const isCollapsed = body.classList.contains("hidden") || body.style.display === "none";
  const nextExpanded = typeof forceExpanded === "boolean" ? forceExpanded : isCollapsed;
  if (nextExpanded) {
    body.classList.remove("hidden");
    body.style.display = "block";
  } else {
    body.classList.add("hidden");
    body.style.display = "none";
  }
  btn.classList.toggle("collapsed", !nextExpanded);
  const caret = btn.querySelector(".caret");
  const label = document.getElementById("transcriptExpandLabel");
  if (caret) caret.textContent = nextExpanded ? "▾" : "▸";
  if (label) label.textContent = nextExpanded ? "折叠" : "展开";
}

function refreshPromptSourcePanels() {
  if (els.liveSystemPromptMirror && document.activeElement !== els.liveSystemPromptMirror) {
    els.liveSystemPromptMirror.value = els.systemPrompt.value || "";
  }
  updatePromptEditingStatus();
  updateTaskConfigSummary();
}

async function fetchMetricsAnchorPayload(options = {}) {
  const start = String(options.start || "").trim();
  const end = String(options.end || "").trim();
  if (window.AnchorDashboardApi?.fetchWeekly) {
    return window.AnchorDashboardApi.fetchWeekly({
      force: Boolean(options.force),
      start,
      end
    });
  }
  const params = new URLSearchParams();
  if (options.force) params.set("force", "1");
  if (start) params.set("start", start);
  if (end) params.set("end", end);
  const query = params.toString();
  const response = await fetch(`/api/anchor-dashboard/weekly${query ? `?${query}` : ""}`);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "读取直播数据失败");
  return payload;
}

function renderMetricsAnchorOptions(options = []) {
  if (!els.metricsAnchorSelect) return;
  const currentValue = String(els.metricsAnchorSelect.value || "").trim();
  const nextOptions = Array.isArray(options) ? options.slice() : [];
  state.metricsAnchorOptions = nextOptions;
  const html = ['<option value="">请选择主播</option>'].concat(
    nextOptions.map((item) => `<option value="${escapeHtml(item.account || "")}">${escapeHtml(item.account || "未命名主播")}</option>`)
  ).join("");
  els.metricsAnchorSelect.innerHTML = html;
  const exists = nextOptions.some((item) => String(item.account || "") === currentValue);
  if (exists) {
    els.metricsAnchorSelect.value = currentValue;
  }
}

function setMetricsAnchorLoading(loading, message = "") {
  if (els.metricsAnchorRefreshBtn) {
    els.metricsAnchorRefreshBtn.disabled = loading;
    els.metricsAnchorRefreshBtn.textContent = loading ? "刷新中..." : "刷新主播";
  }
  if (els.metricsAnchorLoadBtn) {
    els.metricsAnchorLoadBtn.disabled = loading;
    els.metricsAnchorLoadBtn.textContent = loading ? "载入中..." : "载入数据";
  }
  if (message && els.metricsAnchorMeta) {
    els.metricsAnchorMeta.textContent = message;
  }
}

async function loadMetricsAnchorOptions(force = false) {
  try {
    ensureMetricsAnchorRangeDefaults();
    if (els.metricsAnchorStart && !els.metricsAnchorStart.value) els.metricsAnchorStart.value = state.metricsAnchorRange.start;
    if (els.metricsAnchorEnd && !els.metricsAnchorEnd.value) els.metricsAnchorEnd.value = state.metricsAnchorRange.end;
    const start = String(els.metricsAnchorStart?.value || state.metricsAnchorRange.start || "").trim();
    const end = String(els.metricsAnchorEnd?.value || state.metricsAnchorRange.end || "").trim();
    state.metricsAnchorRange = { start, end };
    setMetricsAnchorLoading(true, "正在读取已接入主播列表…");
    const payload = await fetchMetricsAnchorPayload({ force, start, end });
    const anchors = Array.isArray(payload.anchors) ? payload.anchors.slice() : [];
    anchors.sort((a, b) => String(a.account || "").localeCompare(String(b.account || ""), "zh-CN"));
    renderMetricsAnchorOptions(anchors);
    const latestText = payload.refresh_stats?.latest_live_time || payload.refresh_stats?.latest_live_date || "—";
    if (els.metricsAnchorMeta) {
      els.metricsAnchorMeta.textContent = `已接入 ${anchors.length} 位主播 · 最新抓取 ${latestText}`;
    }
    if (els.metricsAnchorHint) {
      els.metricsAnchorHint.textContent = anchors.length
        ? "选主播和时间段后，系统会把该主播区间内的大盘指标整理成摘要，直接参与本次分析。"
        : "当前时间段内没有读到主播数据，请调整日期后重试。";
    }
  } catch (error) {
    if (els.metricsAnchorMeta) els.metricsAnchorMeta.textContent = "主播数据读取失败";
    if (els.metricsAnchorHint) els.metricsAnchorHint.textContent = error.message || "读取失败";
    renderMetricsAnchorOptions([]);
  } finally {
    setMetricsAnchorLoading(false);
  }
}

function buildConnectedAnchorMetricsSummary(anchor, range = {}) {
  if (!anchor) return "";
  const lines = [
    `主播：${anchor.account || "未命名主播"}`,
    `统计区间：${range.start || "未指定"} 至 ${range.end || "未指定"}`,
    `最新统计周：${anchor.week_start || "未提供"} / 月份：${anchor.calendar_month || "未提供"}`,
    `平均在线（ACU）：${anchor.acu ?? "—"}`,
    `平均停留：${anchor.retention != null ? `${Number(anchor.retention).toFixed(2)} 分钟` : "—"}`,
    `转粉率：${anchor.follow_rate != null ? `${(Number(anchor.follow_rate) * 100).toFixed(2)}%` : "—"}`,
    `互动率：${anchor.interaction_rate != null ? `${(Number(anchor.interaction_rate) * 100).toFixed(2)}%` : "—"}`,
    `月观看人数：${anchor.monthly_watchUcnt ?? "—"}`,
    `月新增关注：${anchor.monthly_followUcnt ?? "—"}`,
    `月收入：${anchor.monthly_income ?? "—"}`,
    `当前粉丝：${anchor.current_fans ?? "—"}`,
    `违规次数：${anchor.violation_count ?? 0} / 合规 veto：${anchor.compliance_veto ? "是" : "否"}`,
    `系统状态：${anchor.system_status || "未判断"} / 系统动作：${anchor.system_action || "未给出"}`,
    `人工动作：${anchor.action || "未给出"} / 象限：${anchor.quadrant || "未划分"}`,
    `通过情况：${anchor.pass_ratio || "—"} / ROI：${anchor.roi ?? "—"} / 投流：${anchor.spend ?? 0}`
  ];
  const anomalies = Array.isArray(anchor.anomalies) ? anchor.anomalies : [];
  if (anomalies.length) {
    lines.push(`异常提醒：${anomalies.map((item) => `${item.title || "异常"}${item.detail ? `（${item.detail}）` : ""}`).join("；")}`);
  }
  const states = anchor.states && typeof anchor.states === "object" ? anchor.states : {};
  const statePairs = Object.entries(states).map(([key, value]) => `${key}=${value}`);
  if (statePairs.length) {
    lines.push(`阈值状态：${statePairs.join("；")}`);
  }
  return lines.join("\n");
}

async function loadConnectedAnchorMetrics() {
  try {
    ensureMetricsAnchorRangeDefaults();
    const account = String(els.metricsAnchorSelect?.value || "").trim();
    const start = String(els.metricsAnchorStart?.value || state.metricsAnchorRange.start || "").trim();
    const end = String(els.metricsAnchorEnd?.value || state.metricsAnchorRange.end || "").trim();
    if (!account) throw new Error("请先选择主播");
    if (!start || !end) throw new Error("请先选择完整日期范围");
    state.metricsAnchorRange = { start, end };
    setMetricsAnchorLoading(true, "正在载入主播直播数据…");
    const payload = await fetchMetricsAnchorPayload({ force: true, start, end });
    const anchors = Array.isArray(payload.anchors) ? payload.anchors : [];
    renderMetricsAnchorOptions(anchors);
    const anchor = anchors.find((item) => String(item.account || "").trim() === account);
    if (!anchor) throw new Error("当前日期范围内没有找到该主播数据");
    const summary = buildConnectedAnchorMetricsSummary(anchor, { start, end });
    state.fileData.metricsConnected = summary;
    rebuildMetricsRawText();
    if (els.metricsAnchorMeta) {
      els.metricsAnchorMeta.textContent = `${account} · ${start} 至 ${end}`;
    }
    showToast("已载入已接入直播数据");
  } catch (error) {
    showToast(error.message || "载入主播数据失败");
  } finally {
    setMetricsAnchorLoading(false);
  }
}

function updatePromptEditingStatus() {
  if (!els.promptEditingStatus) return;
  
  // 获取角色名字
  const roleLabel = getRoleDefinition(state.currentRoleKey)?.label || "未命名角色";
  
  // 获取提示词名字
  let taskLabel = "未选择提示词";
  if (state.currentTaskKey.startsWith('preset:')) {
    const presetId = state.currentTaskKey.replace('preset:', '');
    const preset = state.promptPresets.find(p => p.id === presetId);
    taskLabel = preset?.name || "预设提示词";
  } else if (state.currentTaskKey) {
    const taskDef = getTaskDefinition(state.currentTaskKey);
    taskLabel = taskDef?.label || "自定义提示词";
  }
  
  els.promptEditingStatus.textContent = `当前编辑：${roleLabel} / ${taskLabel}`;
}

// 顶部"任务配置"面板的摘要文字：当前模式 / 路由 / 提示词 一行
function updateTaskConfigSummary() {
  const el = document.getElementById("taskConfigSummary");
  if (!el) return;
  // 1. 分析模式
  const mode = getSelectedReportType();
  const modeLabel = mode === "newbieInterview" ? "新人面试" : "主播评价";
  // 2. AI 路由
  const modelSelect = document.getElementById("live-model-select");
  const modelLabel = modelSelect && modelSelect.value
    ? (modelSelect.options[modelSelect.selectedIndex]?.text || "自定义模型")
    : "默认路由池";
  // 3. 提示词
  const taskKey = state.currentTaskKey || "evaluation";
  let taskLabel = "内置分析提示词";
  if (taskKey.startsWith("preset:")) {
    const id = taskKey.replace("preset:", "");
    const preset = state.promptPresets.find(p => p.id === id);
    taskLabel = preset?.name || "我的提示词";
  } else if (taskKey.startsWith("builtin:")) {
    // 内置模板已下线，builtin 开头视为自定义
    taskLabel = "内置分析提示词";
  } else if (taskKey && taskKey !== "evaluation") {
    const def = getTaskDefinition(taskKey);
    if (def) taskLabel = def.label || "自定义提示词";
  }
  el.textContent = `${modeLabel} · ${modelLabel} · ${taskLabel}`;
}

function normalizeSectionTitle(title) {
  const value = String(title || "").trim();
  if (!value) return "";
  return value.startsWith("【") ? value : `【${value}】`;
}

function parseBracketSections(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const sections = [];
  let current = null;
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (/^【.+】$/.test(trimmed)) {
      current = { title: trimmed, lines: [] };
      sections.push(current);
      return;
    }
    if (!current) {
      current = { title: "", lines: [] };
      sections.push(current);
    }
    current.lines.push(line);
  });
  return sections.map((section) => ({
    title: section.title,
    body: section.lines.join("\n").trim()
  })).filter((section) => section.title || section.body);
}

function extractManualMetricsNotes(rawText) {
  const text = String(rawText || "").trim();
  if (!text) return "";
  const sections = parseBracketSections(text);
  if (!sections.length) return text;
  const manualSection = sections.find((section) => section.title === "【手动补充直播数据说明】");
  if (manualSection) return manualSection.body;
  const autoTitles = new Set(["【已接入直播数据】", "【直播数据文件摘要】", "【追加融合报告补充】"]);
  const hasKnownAuto = sections.some((section) => autoTitles.has(section.title));
  if (!hasKnownAuto && sections.length === 1 && !sections[0].title) {
    return sections[0].body;
  }
  return sections
    .filter((section) => !autoTitles.has(section.title))
    .map((section) => section.body)
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

function buildAutoMetricsSummary() {
  const sections = [
    { title: "已接入直播数据", value: state.fileData.metricsConnected },
    { title: "直播数据文件摘要", value: state.fileData.metricsFile },
    { title: "追加融合报告补充", value: state.fileData.metricsSupplement }
  ].filter((item) => String(item.value || "").trim());
  state.fileData.metrics = sections.map((item) => `${normalizeSectionTitle(item.title)}\n${String(item.value).trim()}`).join("\n\n").trim();
  return state.fileData.metrics;
}

function rebuildMetricsRawText(options = {}) {
  if (!els.metricsRawText) return;
  const preserveManual = options.preserveManual !== false;
  const manualNotes = preserveManual ? extractManualMetricsNotes(els.metricsRawText.value) : "";
  const autoSummary = buildAutoMetricsSummary();
  if (autoSummary && manualNotes) {
    els.metricsRawText.value = `${autoSummary}\n\n【手动补充直播数据说明】\n${manualNotes}`;
    return;
  }
  if (autoSummary) {
    els.metricsRawText.value = autoSummary;
    return;
  }
  els.metricsRawText.value = manualNotes;
}

function parseSupplementTrendRows(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const startIndex = lines.findIndex((line) => line.trim() === "## 趋势数据");
  if (startIndex === -1) return [];
  const collected = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("## ")) break;
    if (!trimmed.startsWith("|")) continue;
    const cells = trimmed.slice(1, trimmed.endsWith("|") ? -1 : undefined).split("|").map((item) => item.trim());
    if (!collected.length) {
      collected.push(cells);
      continue;
    }
    if (/^---+$/.test(cells[0].replace(/\s+/g, ""))) continue;
    if (cells.length === collected[0].length) {
      collected.push(cells);
    }
  }
  if (collected.length < 2) return [];
  const header = collected[0];
  return collected.slice(1).map((cells) => {
    const row = {};
    header.forEach((key, index) => {
      row[key] = cells[index] ?? "";
    });
    return row;
  });
}

function parseSupplementTranscriptSamples(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const startIndex = lines.findIndex((line) => line.trim() === "## 文字记录");
  if (startIndex === -1) return [];
  return lines
    .slice(startIndex + 1)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);
}

function extractMarkdownSection(text, heading) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const headingPattern = new RegExp(`^#{2,3}\\s+${heading}\\s*$`);
  const startIndex = lines.findIndex((line) => headingPattern.test(line.trim()));
  if (startIndex === -1) return "";
  const collected = [];
  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (/^#{1,3}\s+/.test(trimmed)) break;
    collected.push(lines[index]);
  }
  return collected.join("\n").trim();
}

function parseSupplementTranscriptText(text) {
  const directSection = extractMarkdownSection(text, "文字记录");
  if (directSection) return directSection;
  return "";
}

function parseNumberValue(value) {
  const cleaned = String(value ?? "").replace(/,/g, "").trim();
  if (!cleaned) return 0;
  const matched = cleaned.match(/-?\d+(\.\d+)?/);
  return matched ? Number(matched[0]) : 0;
}

function parseSupplementMetricsReport(text) {
  const rows = parseSupplementTrendRows(text);
  const transcriptSamples = parseSupplementTranscriptSamples(text);
  const transcriptText = parseSupplementTranscriptText(text);
  if (!rows.length) {
    return {
      summary: String(text || "").trim().slice(0, 4000),
      stats: {
        rowCount: 0,
        keyMomentCount: 0,
        interactionRows: 0,
        transcriptChars: transcriptText.length
      },
      transcriptText
    };
  }
  const stats = {
    rowCount: rows.length,
    startTime: rows[0]["时间"] || "",
    endTime: rows[rows.length - 1]["时间"] || "",
    peakOnline: 0,
    peakOnlineTime: "",
    totalInflow: 0,
    totalComments: 0,
    totalCommentUsers: 0,
    totalGiftScore: 0,
    totalGifters: 0,
    totalExposure: 0,
    totalFollowUp: 0,
    totalFollowDown: 0,
    keyMomentCount: 0,
    interactionRows: 0,
    transcriptChars: transcriptText.length,
    keyMoments: [],
    interactions: []
  };
  rows.forEach((row) => {
    const time = row["时间"] || "";
    const online = parseNumberValue(row["在线人数"]);
    const inflow = parseNumberValue(row["进房人数"]);
    const comments = parseNumberValue(row["评论次数"]);
    const commentUsers = parseNumberValue(row["评论人数"]);
    const giftScore = parseNumberValue(row["收获音浪"]);
    const gifters = parseNumberValue(row["送礼人数"]);
    const exposure = parseNumberValue(row["曝光次数"]);
    const followUp = parseNumberValue(row["涨粉"]);
    const followDown = parseNumberValue(row["掉粉"]);
    const keyMoment = String(row["关键时刻"] || "").trim();
    const interaction = String(row["互动玩法"] || "").trim();
    stats.totalInflow += inflow;
    stats.totalComments += comments;
    stats.totalCommentUsers += commentUsers;
    stats.totalGiftScore += giftScore;
    stats.totalGifters += gifters;
    stats.totalExposure += exposure;
    stats.totalFollowUp += followUp;
    stats.totalFollowDown += followDown;
    if (online >= stats.peakOnline) {
      stats.peakOnline = online;
      stats.peakOnlineTime = time;
    }
    if (keyMoment) {
      stats.keyMomentCount += 1;
      if (stats.keyMoments.length < 4) {
        stats.keyMoments.push(`${time}：${keyMoment}`);
      }
    }
    if (interaction) {
      stats.interactionRows += 1;
      if (stats.interactions.length < 4) {
        stats.interactions.push(`${time}：${interaction}`);
      }
    }
  });
  const summaryLines = [
    `报告区间：${stats.startTime || "未识别"} 至 ${stats.endTime || "未识别"}，共 ${stats.rowCount} 个分钟切片`,
    `在线峰值：${stats.peakOnline || 0}（${stats.peakOnlineTime || "未识别"}）`,
    `累计进房：${stats.totalInflow}；累计曝光：${stats.totalExposure}`,
    `累计评论：${stats.totalComments} 次 / ${stats.totalCommentUsers} 人；累计送礼：${stats.totalGiftScore} / ${stats.totalGifters} 人`,
    `累计涨粉：${stats.totalFollowUp}；累计掉粉：${stats.totalFollowDown}`,
    `关键时刻条数：${stats.keyMomentCount}；互动玩法条数：${stats.interactionRows}`
  ];
  if (stats.keyMoments.length) {
    summaryLines.push(`关键时刻样本：${stats.keyMoments.join("；")}`);
  }
  if (stats.interactions.length) {
    summaryLines.push(`互动玩法样本：${stats.interactions.join("；")}`);
  }
  if (transcriptSamples.length) {
    summaryLines.push(`文字记录样本：${transcriptSamples.join(" / ")}`);
  }
  return {
    summary: summaryLines.join("\n"),
    stats,
    transcriptText
  };
}

function importTranscriptFromSupplement(transcriptText, sourceFileName = "") {
  const text = String(transcriptText || "").trim();
  if (!text) return false;
  const existingManual = String(els.tsText?.value || "").trim();
  const existingFile = String(state.fileData.ts || "").trim();
  if (existingManual.includes(text) || existingFile.includes(text)) {
    return false;
  }
  const blockTitle = sourceFileName
    ? `【融合报告提取逐字稿｜${sourceFileName}】`
    : "【融合报告提取逐字稿】";
  const block = `${blockTitle}\n${text}`;
  if (!existingManual && !existingFile) {
    if (els.tsText) els.tsText.value = text;
  } else if (els.tsText) {
    els.tsText.value = [existingManual, block].filter(Boolean).join("\n\n");
  }
  return true;
}

function parseWatchDurationToSeconds(value) {
  const text = String(value || "").trim();
  if (!text) return 0;
  const zh = text.match(/(?:(\d+)\s*小时)?\s*(?:(\d+)\s*分(?:钟)?)?\s*(?:(\d+)\s*秒)?/);
  if (zh && zh[0].trim()) {
    const total = Number(zh[1] || 0) * 3600 + Number(zh[2] || 0) * 60 + Number(zh[3] || 0);
    if (total > 0) return total;
  }
  if (/^\d+:\d{1,2}(:\d{1,2})?$/.test(text)) {
    const parts = text.split(":").map((item) => Number(item || 0));
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return parseNumberValue(text);
}

function formatWatchDuration(value, fallback = "未提供") {
  const seconds = Number(value || 0);
  if (!seconds) return fallback;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remain = seconds % 60;
  if (hours > 0) return `${hours}小时${minutes}分${remain}秒`;
  if (minutes > 0) return `${minutes}分${remain}秒`;
  return `${remain}秒`;
}

function parseViewingDurationRows(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const tableBlocks = [];
  let currentBlock = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("|")) {
      currentBlock.push(trimmed);
      continue;
    }
    if (currentBlock.length) {
      tableBlocks.push(currentBlock);
      currentBlock = [];
    }
  }
  if (currentBlock.length) {
    tableBlocks.push(currentBlock);
  }
  const targetBlock = tableBlocks.find((block) => {
    if (block.length < 2) return false;
    const header = block[0].slice(1, -1).split("|").map((item) => item.trim());
    const hasUser = header.some((item) => /^(用户名|用户昵称|昵称|客户昵称)$/.test(item));
    const hasDuration = header.some((item) => /^(观看时长|停留时长|观看总时长|累计观看时长)$/.test(item));
    return hasUser && hasDuration;
  });
  if (!targetBlock || targetBlock.length < 2) return [];
  const header = targetBlock[0].slice(1, -1).split("|").map((item) => item.trim());
  const getCell = (row, aliases = []) => {
    const hit = header.find((name) => aliases.includes(name));
    return hit ? row[hit] ?? "" : "";
  };
  if (targetBlock && targetBlock.length >= 2) {
    return targetBlock.slice(2).map((line) => {
      const cells = line.slice(1, -1).split("|").map((item) => item.trim());
      const row = {};
      header.forEach((key, index) => {
        row[key] = cells[index] ?? "";
      });
      const watchDurationRaw = String(getCell(row, ["观看时长", "停留时长", "观看总时长", "累计观看时长"])).trim();
      return {
        rank: parseNumberValue(getCell(row, ["排名", "序号", "名次"])),
        customerName: String(getCell(row, ["用户名", "用户昵称", "昵称", "客户昵称"])).trim(),
        contributionValue: String(getCell(row, ["贡献值", "消费金额", "价值分"])).trim(),
        watchDurationRaw,
        watchDurationSeconds: parseWatchDurationToSeconds(watchDurationRaw),
        firstGift: String(getCell(row, ["首次送礼", "首次送礼时间", "首次互动"])).trim(),
        commentCount: String(getCell(row, ["评论次数", "评论数"])).trim(),
        likeCount: String(getCell(row, ["点赞次数", "点赞数"])).trim(),
        accompanyCount: String(getCell(row, ["近15天陪伴次数", "陪伴次数", "近15天观看次数"])).trim(),
        tags: String(getCell(row, ["标签", "用户标签", "分层标签"]) || "")
          .split(/[\/｜|]/)
        .map((item) => item.trim())
        .filter(Boolean)
      };
    }).filter((item) => item.customerName);
  }

  const sectionRows = [];
  let inTargetSection = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^##\s+/.test(line)) {
      inTargetSection = /^##\s*(观看时长|停留时长|观看总时长|累计观看时长)\s*$/.test(line);
      continue;
    }
    if (!inTargetSection) continue;
    if (!/^排名\s*\d+/.test(line)) continue;
    const tags = [];
    const readField = (label) => {
      const matched = line.match(new RegExp(`${label}\\s+([^|]*)`));
      return matched ? String(matched[1] || "").trim() : "";
    };
    const tagRaw = readField("标签");
    if (tagRaw) {
      tagRaw.split(/[\/｜|]/).map((item) => item.trim()).filter(Boolean).forEach((item) => tags.push(item));
    }
    const customerName = readField("用户名");
    if (!customerName) continue;
    const watchDurationRaw = readField("观看时长");
    sectionRows.push({
      rank: parseNumberValue(readField("排名")),
      customerName,
      contributionValue: readField("贡献值") || readField("值"),
      watchDurationRaw,
      watchDurationSeconds: parseWatchDurationToSeconds(watchDurationRaw),
      firstGift: readField("首次送礼"),
      commentCount: readField("评论次数") || readField("评论数"),
      likeCount: readField("点赞次数") || readField("点赞数"),
      accompanyCount: readField("近15天陪伴次数") || readField("陪伴次数"),
      tags
    });
  }
  return sectionRows.filter((item) => item.customerName);
}

function renderRolePresetButtons() {
  const definitions = Object.values(getRoleDefinitions());
  const container = document.getElementById("rolePresetButtons");
  if (!container) return;
  
  container.innerHTML = definitions.map((item) => `
    <button
      class="btn btn-outline-sm${item.key === state.currentRoleKey ? " active" : ""}"
      onclick="selectRolePresetByKey('${item.key}')"
      style="font-size:12px;padding:5px 10px;${item.key === state.currentRoleKey ? 'background:var(--color-accent);color:#fff;border-color:var(--color-accent);' : ''}"
    >${escapeHtml(item.label)}</button>
  `).join("");
}

function renderTaskPresetButtons() {
  const definitions = Object.values(getTaskDefinitions());

  if (els.taskPresetSelect) {
    let options = '<option value="">选择预设提示词...</option>';
    // 预设提示词（md文件）
    if (state.promptPresets.length > 0) {
      options += '<optgroup label="预设提示词">';
      for (const p of state.promptPresets) {
        const isSelected = state.currentTaskKey === `preset:${p.id}`;
        options += `<option value="preset:${escapeHtml(p.id)}" ${isSelected ? 'selected' : ''}>${escapeHtml(p.name)}</option>`;
      }
      options += '</optgroup>';
    }
    // 自定义任务
    const customDefinitions = definitions.filter(d => !d.builtin);
    if (customDefinitions.length > 0) {
      options += '<optgroup label="自定义">';
      for (const d of customDefinitions) {
        const isSelected = state.currentTaskKey === d.key;
        options += `<option value="${escapeHtml(d.key)}" ${isSelected ? 'selected' : ''}>${escapeHtml(d.label)}</option>`;
      }
      options += '</optgroup>';
    }
    // 内置任务
    const builtinDefinitions = definitions.filter(d => d.builtin);
    if (builtinDefinitions.length > 0) {
      options += '<optgroup label="内置">';
      for (const d of builtinDefinitions) {
        const isSelected = state.currentTaskKey === d.key;
        options += `<option value="${escapeHtml(d.key)}" ${isSelected ? 'selected' : ''}>${escapeHtml(d.label)}</option>`;
      }
      options += '</optgroup>';
    }
    els.taskPresetSelect.innerHTML = options;
  }
}

function setTaskByKey(key) {
  // 处理预设提示词选择（md文件）
  if (key.startsWith('preset:')) {
    const presetId = key.replace('preset:', '');
    state.currentTaskKey = key;
    state.currentPromptPresetId = presetId;

    // 加载预设提示词内容
    loadPresetContent(presetId);
    updatePromptEditingStatus();
    return;
  }

  // 处理普通任务类型选择
  state.currentTaskKey = key;
  state.currentPromptPresetId = "";
  const taskDefinition = getTaskDefinition(key);
  if (els.taskPrompt) {
    els.taskPrompt.value = taskDefinition?.prompt || TASK_SOURCE_DOCS.evaluation;
  }

  refreshPromptSourcePanels();
  renderTaskPresetButtons();
  updatePromptEditingStatus();
}

async function loadPresetContent(presetId) {
  try {
    const response = await apiFetch(`/api/prompts/${presetId}`);
    const data = await response.json();
    if (data.ok) {
      const prompt = data.prompt;
      if (prompt.content && els.taskPrompt) {
        els.taskPrompt.value = prompt.taskPrompt || prompt.content;
      }
      showToast(`已加载预设：${prompt.name}`);
      refreshPromptSourcePanels();
      renderTaskPresetButtons();
      updatePromptEditingStatus();
    }
  } catch (e) {
    showToast("加载预设失败: " + e.message);
  }
}

function selectRolePreset(button, key) {
  selectRolePresetByKey(key);
}

function selectRolePresetByKey(key) {
  state.currentRoleKey = key;
  const roleDefinition = getRoleDefinition(key);
  if (els.rolePrompt) els.rolePrompt.value = roleDefinition.prompt || ROLE_PRESETS.expert;
  refreshPromptSourcePanels();
  renderRolePresetButtons();
  updatePromptEditingStatus();
}

function getSelectedReportType() {
  return document.querySelector('input[name="liveReportType"]:checked')?.value || "anchorEvaluation";
}

function syncReportModeUi() {
  document.querySelectorAll(".report-mode-option").forEach((option) => {
    const input = option.querySelector('input[name="liveReportType"]');
    option.classList.toggle("active", Boolean(input?.checked));
  });
}

function syncLiveInputCopy() {
  if (!els.taskPrompt) return;
  const reportType = getSelectedReportType();
  const isNewbieInterview = reportType === "newbieInterview";
  const isAnchorEvaluation = reportType === "anchorEvaluation";
  if (isAnchorEvaluation && state.currentTaskKey !== "evaluation") {
    state.currentTaskKey = "evaluation";
    renderTaskPresetButtons();
  } else if (isNewbieInterview && state.currentTaskKey !== "newbie") {
    state.currentTaskKey = "newbie";
    renderTaskPresetButtons();
  }
  const taskDefinition = getTaskDefinition(state.currentTaskKey);
  els.taskPrompt.value = taskDefinition.prompt || TASK_SOURCE_DOCS.evaluation;
  syncReportModeUi();
  els.transcriptPanelTitle.textContent = isNewbieInterview ? "面试逐字稿" : "逐字稿上传";
  els.transcriptUploadHint.textContent = isNewbieInterview ? "上传面试逐字稿或问答记录" : "点击上传 / 拖拽文件";
  els.transcriptLabel.textContent = isNewbieInterview ? "面试逐字稿正文（可直接补充或修正）" : "逐字稿正文（可直接补充或修正）";
  els.transcriptNotesLabel.textContent = "补充备注（可选）";
  els.tsText.placeholder = isNewbieInterview
    ? "将面试逐字稿、问答记录或复盘纪要粘贴于此；如果已上传文件，这里也可以继续补充正文片段…"
    : (isAnchorEvaluation ? "将主播逐字稿、评论互动、关键口播内容粘贴于此；如果已上传文件，这里也可以继续补充正文片段…" : "将逐字稿粘贴于此；如果已上传文件，这里也可以继续补充正文片段…");
  els.transcriptNotes.placeholder = isNewbieInterview
    ? "补充备注会和面试逐字稿一起发给模型，例如：岗位说明、面试背景、你想重点判断的问题…"
    : "补充备注会和逐字稿一起发给模型，例如：机构背景、主播状态、直播目标、你想重点关注的问题…";
  els.resumePanel.style.display = isNewbieInterview ? "block" : "none";
  els.evaluationDataBlock.style.display = isAnchorEvaluation ? "block" : "none";
  if (isAnchorEvaluation) {
    ensureMetricsAnchorRangeDefaults();
    if (els.metricsAnchorStart && !els.metricsAnchorStart.value) els.metricsAnchorStart.value = state.metricsAnchorRange.start;
    if (els.metricsAnchorEnd && !els.metricsAnchorEnd.value) els.metricsAnchorEnd.value = state.metricsAnchorRange.end;
    if (!state.metricsAnchorOptions.length) {
      loadMetricsAnchorOptions().catch(() => {});
    }
  }
  els.resumePanelTitle.textContent = "候选人简历";
  els.resumeUploadHint.textContent = "上传候选人简历文件";
  els.rsText.placeholder = "或粘贴候选人简历信息：教育经历、实习经历、投顾/金融背景、表达亮点…";
}

function mergeTextInputs(fileText, manualText) {
  const filePart = String(fileText || "").trim();
  const manualPart = String(manualText || "").trim();
  if (!filePart) return manualPart;
  if (!manualPart) return filePart;
  if (filePart === manualPart) return filePart;
  if (filePart.includes(manualPart)) return filePart;
  if (manualPart.includes(filePart)) return manualPart;
  return `${filePart}\n\n【手动补充正文】\n${manualPart}`;
}

function formatDateInputValue(date) {
  const value = new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function ensureMetricsAnchorRangeDefaults() {
  if (state.metricsAnchorRange.start && state.metricsAnchorRange.end) return;
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - 13);
  state.metricsAnchorRange = {
    start: formatDateInputValue(start),
    end: formatDateInputValue(end)
  };
}

async function loadMetricsAnchorHistory(account) {
  const historyEl = document.getElementById('metricsAnchorHistory');
  if (!historyEl) return;
  
  if (!account) {
    historyEl.style.display = 'none';
    historyEl.innerHTML = '';
    return;
  }
  
  historyEl.style.display = 'block';
  historyEl.innerHTML = '<div class="muted text-sm">正在加载历史数据...</div>';
  
  try {
    const res = await fetch(`/api/operation/anchor-summary?account=${encodeURIComponent(account)}`, { credentials: 'include' });
    const data = await res.json();
    
    if (!data.ok || !data.summary?.total_lives) {
      historyEl.innerHTML = `<div class="muted" style="font-size:12px;color:var(--color-text-2);">暂无历史直播数据，可在运营数据中心导入</div>`;
      return;
    }
    
    const summary = data.summary;
    const recentLives = data.recent_lives || [];
    
    historyEl.innerHTML = `
      <div style="background:var(--color-bg-2);border:1px solid var(--color-border);border-radius:var(--radius-sm);padding:12px;">
        <div style="font-size:12px;color:var(--color-text-1);margin-bottom:8px;">
          <span style="color:var(--color-accent);font-family:var(--font-mono);font-size:11px;font-weight:800;">LIVE DATA</span> ·
          ${summary.total_lives} 场直播 · 
          ${summary.first_live || '—'} ~ ${summary.last_live || '—'}
        </div>
        <div style="display:flex;gap:12px;font-size:11px;flex-wrap:wrap;">
          <span>总时长 <b class="mono">${Math.round((summary.total_duration || 0) / 60)}小时</b></span>
          <span>总观看 <b class="mono">${fmt(summary.total_watch || 0)}</b></span>
          <span>总涨粉 <b class="mono green">${fmt(summary.total_follow || 0)}</b></span>
          <span>场均时长 <b class="mono">${Math.round(summary.avg_duration || 0)}分</b></span>
          <span>峰值 <b class="mono">${fmt(summary.max_pcu || 0)}</b></span>
        </div>
        ${recentLives.length ? `
          <div class="mt-10">
            <div style="font-size:11px;color:var(--color-text-2);margin-bottom:4px;">最近直播</div>
            <div style="display:flex;gap:6px;font-size:11px;flex-wrap:wrap;">
              ${recentLives.slice(0, 5).map(l => `
                <span style="background:var(--color-bg-1);padding:3px 8px;border-radius:var(--radius-sm);">
                  <span class="mono">${l.start_time?.split(' ')[0]?.slice(5) || '—'}</span>
                  <span class="muted">${l.duration || 0}分</span>
                  <span class="green">${fmt(l.follow_ucnt || 0)}粉</span>
                </span>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  } catch (e) {
    historyEl.innerHTML = `<div class="muted" style="font-size:12px;color:var(--color-red);">加载失败: ${escapeHtml(e.message)}</div>`;
  }
}

function extractJsonObject(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate);
  } catch {}
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    } catch {}
  }
  return null;
}

function renderLibraryExtractPromptOptions(kind) {
  const select = kind === "compliance" ? els.complianceExtractPromptSelect : els.caseExtractPromptSelect;
  const textarea = kind === "compliance" ? els.complianceExtractPrompt : els.caseExtractPrompt;
  if (!select || !textarea) return;
  const presets = LIBRARY_EXTRACT_PROMPTS[kind] || {};
  select.innerHTML = Object.entries(presets).map(([key, item]) => `
    <option value="${escapeHtml(key)}">${escapeHtml(item.label)}</option>
  `).join("");
  const firstKey = Object.keys(presets)[0];
  textarea.value = firstKey ? presets[firstKey].prompt : "";
}

function setLibraryExtractPrompt(kind, key) {
  const textarea = kind === "compliance" ? els.complianceExtractPrompt : els.caseExtractPrompt;
  const preset = LIBRARY_EXTRACT_PROMPTS[kind]?.[key];
  if (textarea && preset) textarea.value = preset.prompt;
}

function toggleLibraryExtractPrompt(kind) {
  const detail = kind === "compliance" ? els.complianceExtractPromptDetail : els.caseExtractPromptDetail;
  if (!detail) return;
  detail.open = !detail.open;
}

async function readTextUpload(file) {
  if (!file) throw new Error("请选择文件");
  const name = String(file.name || "");
  if (!/\.(md|markdown|txt)$/i.test(name)) {
    throw new Error("当前只支持 md / txt 文件");
  }
  const text = await file.text();
  if (!String(text || "").trim()) {
    throw new Error("文件内容为空");
  }
  return { name, text };
}

async function handlePromptFileUpload(input, target = "task") {
  try {
    const item = await readTextUpload(input.files?.[0]);
    const text = item.text.trim();
    
    if (target === "task" && els.taskPrompt) {
      // 填充内容
      els.taskPrompt.value = text;
      
      // 弹窗让用户输入名称保存
      const defaultName = item.name.replace(/\.(md|txt|markdown)$/i, "");
      const saveName = window.prompt(`保存到预设提示词？输入名称：`, defaultName);
      
      if (saveName && saveName.trim()) {
        const key = `custom_${Date.now()}`;
        const trimmedName = saveName.trim();
        
        state.globalSettings.customTaskDefinitions = {
          ...(state.globalSettings.customTaskDefinitions || {}),
          [key]: {
            key,
            label: trimmedName,
            prompt: text,
            builtin: false
          }
        };
        
        state.currentTaskKey = key;
        state.currentPromptPresetId = "";
        
        await persistPromptSettings({
          ...state.globalSettings,
          customTaskDefinitions: state.globalSettings.customTaskDefinitions
        });
        
        renderTaskPresetButtons();
        if (els.taskPresetSelect) {
          els.taskPresetSelect.value = key;
        }
        
        showToast(`已保存为「${trimmedName}」`);
      } else {
        // 用户不保存，只填充内容
        const detail = els.taskPrompt.closest("details");
        if (detail) detail.open = true;
        showToast(`已从 ${item.name} 读取内容，未保存到预设`);
      }
    }
  } catch (error) {
    showToast(error.message || "文件读取失败");
  } finally {
    if (input) input.value = "";
  }
}

function normalizeLiveAnalysisPrompt(prompt) {
  const text = String(prompt || "").trim();
  if (!text) return "";
  const templateMatch = text.match(/##\s*提示词模板[\s\S]*?```(?:markdown|md|text|txt)?\s*\n([\s\S]*?)```/i);
  if (templateMatch?.[1]?.trim()) {
    return templateMatch[1].trim();
  }
  const singleBlockMatch = text.match(/^```(?:markdown|md|text|txt)?\s*\n([\s\S]*?)```\s*$/i);
  if (singleBlockMatch?.[1]?.trim()) {
    return singleBlockMatch[1].trim();
  }
  return text;
}

async function handleLibraryExtractFile(input, kind) {
  const status = kind === "compliance" ? els.complianceExtractStatus : els.caseExtractStatus;
  try {
    const item = await readTextUpload(input.files?.[0]);
    state.libraryExtractFiles[kind] = item;
    if (status) status.textContent = `已读取：${item.name}（${item.text.length} 字）`;
    showToast("资料文件已读取");
  } catch (error) {
    if (status) status.textContent = error.message || "资料文件读取失败";
    showToast(error.message || "资料文件读取失败");
  } finally {
    if (input) input.value = "";
  }
}

function setLibraryExtractLoading(kind, loading) {
  const button = kind === "compliance" ? els.complianceExtractRunBtn : els.caseExtractRunBtn;
  const status = kind === "compliance" ? els.complianceExtractStatus : els.caseExtractStatus;
  if (button) {
    button.disabled = loading;
    button.textContent = loading ? "AI 提取中..." : "AI 提取并入库";
  }
  if (status && loading) status.textContent = "AI 正在提取，请稍等。";
}

async function runLibraryExtract(kind) {
  const file = state.libraryExtractFiles[kind] || {};
  const prompt = kind === "compliance" ? els.complianceExtractPrompt?.value : els.caseExtractPrompt?.value;
  const status = kind === "compliance" ? els.complianceExtractStatus : els.caseExtractStatus;
  if (!file.text) {
    showToast("请先上传 md / txt 资料文件");
    return;
  }
  try {
    setLibraryExtractLoading(kind, true);
    const response = await apiFetch("/api/library-extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        fileName: file.name,
        content: file.text,
        prompt: String(prompt || "").trim()
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.detail || payload.error || "AI 提取失败");
    if (kind === "compliance") {
      state.complianceEntries = [...(payload.entries || []), ...(state.complianceEntries || [])];
      renderComplianceLibraryList();
      if (status) status.textContent = `提取完成：已入库 ${payload.count || 0} 条合规条目。`;
    } else {
      state.caseEntries = [...(payload.entries || []), ...(state.caseEntries || [])];
      renderCaseLibraryList();
      if (status) status.textContent = `提取完成：已入库 ${payload.count || 0} 条案例。`;
    }
    updateAdminDashboardSummary();
    showToast(`AI 提取完成，已入库 ${payload.count || 0} 条`);
  } catch (error) {
    if (status) status.textContent = error.message || "AI 提取失败";
    showToast(error.message || "AI 提取失败");
  } finally {
    setLibraryExtractLoading(kind, false);
  }
}

function setPromptOptimizeLoading(loading) {
  if (!els.optimizePromptLibraryBtn) return;
  els.optimizePromptLibraryBtn.disabled = loading;
  els.optimizePromptLibraryBtn.textContent = loading ? "AI 优化中..." : "AI 优化提示词";
}

async function optimizePromptLibraryWithAi() {
  try {
    setPromptOptimizeLoading(true);
    const reportType = getSelectedReportType();
    const reportMeta = REPORT_TYPE_META[reportType] || REPORT_TYPE_META.anchorEvaluation;
    const currentTaskPreset = PROMPT_PRESETS[state.currentTaskKey] || "";
    const optimizePrompt = [
      "你是一位中文提示词优化专家，目标是优化业务可执行性，而不是改写业务含义。",
      "请基于我提供的原始提示词，输出一份更稳定、更清晰、更不容易重复生成报告的版本。",
      "要求：",
      "1. 保留原始业务意图和角色定位，不要改业务方向。",
      "2. 降低重复输出、重复章节、重复报告的概率。",
      "3. 语言要更适合直接给大模型执行，结构清晰，但不要堆太多层标题。",
      "4. 输出必须是严格 JSON，不要输出任何解释、前后缀、Markdown。",
      '5. JSON 结构固定为 {"anchorRolePrompt":"...","systemPrompt":"...","userPrompt":"..."}。',
      `当前角色：${state.currentRoleKey}`,
      `当前任务按钮：${state.currentTaskKey}`,
      `当前报告模式：${reportMeta.title} / ${reportMeta.description}`,
      currentTaskPreset ? `当前任务模式补充：${currentTaskPreset}` : "",
      "以下是待优化内容：",
      `【当前角色设定】\n${els.rolePrompt.value.trim()}`,
      `【当前系统提示词】\n${els.systemPrompt.value.trim()}`,
      `【当前任务提示词】\n${els.taskPrompt.value.trim()}`
    ].filter(Boolean).join("\n\n");

    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你只返回合法 JSON。",
        userPrompt: optimizePrompt
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || "AI 优化失败");
    }
    const optimized = extractJsonObject(payload.markdown || payload.text || "");
    if (!optimized || typeof optimized !== "object") {
      throw new Error("AI 返回内容无法解析为 JSON");
    }
    if (typeof optimized.anchorRolePrompt === "string" && optimized.anchorRolePrompt.trim()) {
      els.rolePrompt.value = optimized.anchorRolePrompt.trim();
    }
    if (typeof optimized.systemPrompt === "string" && optimized.systemPrompt.trim()) {
      els.systemPrompt.value = optimized.systemPrompt.trim();
      refreshPromptSourcePanels();
    }
    if (typeof optimized.userPrompt === "string" && optimized.userPrompt.trim()) {
      els.taskPrompt.value = optimized.userPrompt.trim();
    }
    showToast("AI 已完成当前提示词优化，请确认后保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    setPromptOptimizeLoading(false);
  }
}

async function persistPromptSettings(nextSettings) {
  const response = await apiFetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings: nextSettings })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "保存失败");
  state.globalSettings = payload.settings || nextSettings;
  return state.globalSettings;
}

async function saveCurrentRolePreset() {
  try {
    if (!isAdmin()) throw new Error("需要管理员权限");
    els.saveRolePresetBtn.disabled = true;
    saveRoleDefinitionLocally(state.currentRoleKey, {
      prompt: els.rolePrompt.value.trim()
    });
    const nextSettings = {
      ...state.globalSettings,
      roleDefinitions: state.globalSettings.roleDefinitions,
      customRoleDefinitions: state.globalSettings.customRoleDefinitions
    };
    await persistPromptSettings(nextSettings);
    renderRolePresetButtons();
    showToast("角色提示词已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveRolePresetBtn.disabled = false;
  }
}

async function saveCurrentTaskPreset() {
  try {
    if (!isAdmin()) throw new Error("需要管理员权限");
    els.saveTaskPresetBtn.disabled = true;
    saveTaskDefinitionLocally(state.currentTaskKey, {
      prompt: els.taskPrompt.value.trim()
    });
    const nextSettings = {
      ...state.globalSettings,
      taskDefinitions: state.globalSettings.taskDefinitions,
      customTaskDefinitions: state.globalSettings.customTaskDefinitions
    };
    await persistPromptSettings(nextSettings);
    renderTaskPresetButtons();
    showToast("任务提示词已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveTaskPresetBtn.disabled = false;
  }
}

function normalizePromptKey(prefix, label) {
  return `${prefix}_${String(label || "").trim().replace(/\s+/g, "_").replace(/[^\u4e00-\u9fa5a-zA-Z0-9_]/g, "").slice(0, 24)}_${Date.now().toString(36)}`;
}

async function createRolePreset() {
  const label = window.prompt("输入新角色名称");
  if (!label || !label.trim()) return;
  const key = normalizePromptKey("role", label);
  state.globalSettings.customRoleDefinitions = {
    ...(state.globalSettings.customRoleDefinitions || {}),
    [key]: {
      label: label.trim(),
      prompt: els.rolePrompt.value.trim() || `你是${label.trim()}。`
    }
  };
  await persistPromptSettings({
    ...state.globalSettings,
    customRoleDefinitions: state.globalSettings.customRoleDefinitions
  });
  state.currentRoleKey = key;
  renderRolePresetButtons();
  selectRolePresetByKey(key);
  showToast("已创建新角色");
}

async function createTaskPreset() {
  const name = window.prompt("输入新预设名称");
  if (!name || !name.trim()) return;
  
  const key = `custom_${Date.now()}`;
  const trimmedName = name.trim();
  
  // 清空提示词内容，让用户填写
  if (els.taskPrompt) {
    els.taskPrompt.value = "";
  }
  
  // 展开编辑框
  const detail = els.taskPrompt?.closest("details");
  if (detail) detail.open = true;
  
  // 创建空的预设，用户编辑后保存
  state.globalSettings.customTaskDefinitions = {
    ...(state.globalSettings.customTaskDefinitions || {}),
    [key]: {
      key,
      label: trimmedName,
      prompt: "",
      builtin: false
    }
  };
  
  state.currentTaskKey = key;
  state.currentPromptPresetId = "";
  
  // 立即保存到服务器
  await persistPromptSettings({
    ...state.globalSettings,
    customTaskDefinitions: state.globalSettings.customTaskDefinitions
  });
  
  // 更新下拉框显示新建的名字
  renderTaskPresetButtons();
  
  // 设置下拉框选中新建项
  if (els.taskPresetSelect) {
    els.taskPresetSelect.value = key;
  }
  
  updatePromptEditingStatus();
  showToast(`已创建「${trimmedName}」，请编辑提示词后点击保存`);
}

async function deleteCurrentRolePreset() {
  const current = getRoleDefinition(state.currentRoleKey);
  if (!current || current.builtin) {
    showToast("内置角色不能删除，可修改后保存");
    return;
  }
  removeRoleDefinitionLocally(state.currentRoleKey);
  await persistPromptSettings({
    ...state.globalSettings,
    customRoleDefinitions: state.globalSettings.customRoleDefinitions
  });
  state.currentRoleKey = "expert";
  renderRolePresetButtons();
  selectRolePresetByKey("expert");
  showToast("角色已删除");
}

async function deleteCurrentTaskPreset() {
  const current = getTaskDefinition(state.currentTaskKey);
  if (!current || current.builtin) {
    showToast("内置任务不能删除，可修改后保存");
    return;
  }
  removeTaskDefinitionLocally(state.currentTaskKey);
  await persistPromptSettings({
    ...state.globalSettings,
    customTaskDefinitions: state.globalSettings.customTaskDefinitions
  });
  state.currentTaskKey = "evaluation";
  renderTaskPresetButtons();
  setTaskByKey("evaluation");
  showToast("任务已删除");
}

function renderHot() {
  els.hotTags.innerHTML = state.hotArr.map((tag, index) => `<span class="tag">${escapeHtml(tag)}<span class="tag-x" onclick="rmHot(${index})">×</span></span>`).join("");
}

function addHot() {
  const value = els.hotInp.value.trim();
  if (!value || state.hotArr.includes(value)) {
    els.hotInp.value = "";
    return;
  }
  state.hotArr.push(value);
  els.hotInp.value = "";
  renderHot();
}

function normalizeMetricHeader(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "");
}

function findMetricValueFromRow(row, matcher) {
  const entries = Object.entries(row || {});
  for (const [key, value] of entries) {
    const normalized = normalizeMetricHeader(key);
    if (matcher(normalized, key)) {
      if (value === undefined || value === null || value === "") continue;
      return String(value).trim();
    }
  }
  return "";
}

function fillMetricField(input, value) {
  if (!input || !value) return;
  if (!String(input.value || "").trim()) {
    input.value = value;
  }
}

// 文件上传 chip 渲染：所有上传区（ts / rs / metrics / metricsSupplement）共用同一套状态展示
const UPLOAD_CHIP_META = {
  ts: { code: "DOC", label: "逐字稿", closeToast: "已移除逐字稿文件" },
  rs: { code: "BIO", label: "简历", closeToast: "已移除简历文件" },
  metrics: { code: "DATA", label: "直播数据", closeToast: "已移除直播数据文件" },
  metricsSupplement: { code: "NOTE", label: "补充融合报告", closeToast: "已移除补充融合报告" }
};

function getUploadChipMeta(key) {
  return UPLOAD_CHIP_META[key] || { code: "FILE", label: "文件", closeToast: "已移除已上传文件" };
}

function formatFileSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function escapeAttr(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderUploadChip(key, options = {}) {
  const rowEl = document.getElementById(key + "ChipRow");
  if (!rowEl) return;
  const meta = getUploadChipMeta(key);
  const isLoading = Boolean(state.fileLoading[key]);
  const name = String(state.fileMeta[key] || "").trim();
  const size = state.fileChipSizes && state.fileChipSizes[key] ? state.fileChipSizes[key] : 0;
  const status = options.status || (isLoading ? "loading" : (name ? (options.errorMessage ? "error" : "ready") : "empty"));
  const note = options.note || (status === "loading" ? "读取中" : (status === "error" ? (options.errorMessage || "读取失败") : (options.meta || (size ? `${formatFileSize(size)} · ${meta.label}` : meta.label))));

  if (status === "empty") {
    rowEl.classList.remove("has-chip");
    rowEl.innerHTML = "";
    return;
  }

  rowEl.classList.add("has-chip");
  const stateClass = status === "loading" ? "is-loading" : (status === "error" ? "is-error" : "is-ready");
  const showClose = status !== "loading";
  rowEl.innerHTML =
    `<div class="upload-chip ${stateClass}" data-upload-key="${key}">` +
      `<span class="ucode">${escapeAttr(meta.code)}</span>` +
      `<span class="uname" title="${escapeAttr(name)}">${escapeAttr(name || meta.label)}</span>` +
      `<span class="umeta">${escapeAttr(note)}</span>` +
      (showClose ? `<button class="uclose" type="button" title="移除已上传文件" onclick="clearUploadedFile('${key}')">×</button>` : "") +
    `</div>`;
}

function updateUploadedFileUi(key) {
  renderUploadChip(key);
}

function triggerFileUpload(key) {
  const input =
    key === "metrics"
      ? els.metricsFileInput
      : key === "metricsSupplement"
        ? els.metricsSupplementFileInput
        : document.getElementById(key + "FileInput");
  if (input) {
    input.click();
  }
}

function clearUploadedFile(key) {
  if (key === "metrics") {
    state.fileMeta.metrics = "";
    state.fileData.metricsFile = "";
    state.fileLoading.metrics = false;
    if (els.metricsFileInput) {
      els.metricsFileInput.value = "";
    }
    if (state.fileChipSizes) delete state.fileChipSizes.metrics;
    updateUploadedFileUi("metrics");
    rebuildMetricsRawText();
    showToast(getUploadChipMeta("metrics").closeToast);
    return;
  }
  if (key === "metricsSupplement") {
    state.fileMeta.metricsSupplement = "";
    state.fileData.metricsSupplement = "";
    state.fileData.metricsSupplementRaw = "";
    FinOps.moments();
    state.fileLoading.metricsSupplement = false;
    if (els.metricsSupplementFileInput) {
      els.metricsSupplementFileInput.value = "";
    }
    if (state.fileChipSizes) delete state.fileChipSizes.metricsSupplement;
    updateUploadedFileUi("metricsSupplement");
    rebuildMetricsRawText();
    showToast(getUploadChipMeta("metricsSupplement").closeToast);
    return;
  }
  state.fileMeta[key] = "";
  state.fileData[key] = "";
  if (key === "ts") Insights.risks();
  state.fileLoading[key] = false;
  if (state.fileChipSizes) delete state.fileChipSizes[key];
  const input = key === "rs"
    ? document.querySelector('.upload-zone[data-upload-key="rs"] input[type="file"]')
    : document.getElementById(key + "FileInput");
  if (input) {
    input.value = "";
  }
  updateUploadedFileUi(key);
  showToast(getUploadChipMeta(key).closeToast);
}

async function handleMetricsFile(inp) {
  const file = inp.files?.[0];
  if (!file) return;
  state.fileLoading.metrics = true;
  state.fileMeta.metrics = file.name;
  state.fileChipSizes = state.fileChipSizes || {};
  state.fileChipSizes.metrics = file.size || 0;
  updateUploadedFileUi("metrics");
  try {
    await FinOps.vendor("XLSX");
    if (!window.XLSX) throw new Error("Excel 解析组件加载失败");
    const buffer = await file.arrayBuffer();
    let rows = [];
    if (/\.csv$/i.test(file.name)) {
      const text = new TextDecoder("utf-8").decode(buffer);
      const workbook = window.XLSX.read(text, { type: "string" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    } else {
      const workbook = window.XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = window.XLSX.utils.sheet_to_json(firstSheet, { defval: "" });
    }
    if (!rows.length) {
      throw new Error("Excel 中没有读取到有效数据");
    }
    const preview = rows.slice(0, 5).map((item, index) => `第${index + 1}行：${Object.entries(item).map(([k, v]) => `${k}=${v}`).join("；")}`).join("\n");
    state.fileData.metricsFile = preview;
    renderUploadChip("metrics", { status: "ready", meta: `${rows.length} 行数据 · ${formatFileSize(file.size)}` });
    rebuildMetricsRawText();
    showToast("直播数据已读取");
  } catch (error) {
    state.fileMeta.metrics = "";
    state.fileData.metricsFile = "";
    if (state.fileChipSizes) delete state.fileChipSizes.metrics;
    renderUploadChip("metrics", { status: "error", errorMessage: error.message || "读取失败" });
    showToast(error.message);
  } finally {
    state.fileLoading.metrics = false;
    updateUploadedFileUi("metrics");
    if (inp) {
      inp.value = "";
    }
  }
}

async function handleMetricsSupplementFile(inp) {
  const file = inp.files?.[0];
  if (!file) return;
  state.fileLoading.metricsSupplement = true;
  state.fileMeta.metricsSupplement = file.name;
  state.fileChipSizes = state.fileChipSizes || {};
  state.fileChipSizes.metricsSupplement = file.size || 0;
  updateUploadedFileUi("metricsSupplement");
  try {
    const text = String(await readUploadedFile(file, "metricsSupplement") || "").trim();
    if (!text) {
      throw new Error("补充融合报告未读取到有效文本");
    }
    const parsed = parseSupplementMetricsReport(text);
    state.fileData.metricsSupplementRaw = text;
    FinOps.moments();
    state.fileData.metricsSupplement = parsed.summary;
    const transcriptImported = importTranscriptFromSupplement(parsed.transcriptText, file.name);
    Insights.risks();
    const rowText = parsed.stats?.rowCount ? ` · ${parsed.stats.rowCount} 条趋势` : "";
    renderUploadChip("metricsSupplement", { status: "ready", meta: `${formatFileSize(file.size)}${rowText}` });
    rebuildMetricsRawText();
    if (transcriptImported) {
      showToast("融合报告已并入直播数据摘要，并自动提取到逐字稿输入框");
    } else {
      showToast("融合报告补充已并入直播数据摘要");
    }
  } catch (error) {
    state.fileMeta.metricsSupplement = "";
    state.fileData.metricsSupplement = "";
    state.fileData.metricsSupplementRaw = "";
    FinOps.moments();
    if (state.fileChipSizes) delete state.fileChipSizes.metricsSupplement;
    renderUploadChip("metricsSupplement", { status: "error", errorMessage: error.message || "读取失败" });
    showToast(error.message || "补充融合报告读取失败");
  } finally {
    state.fileLoading.metricsSupplement = false;
    updateUploadedFileUi("metricsSupplement");
    if (inp) {
      inp.value = "";
    }
  }
}

function qHot(value) {
  if (!state.hotArr.includes(value)) {
    state.hotArr.push(value);
    renderHot();
  }
}

function rmHot(index) {
  state.hotArr.splice(index, 1);
  renderHot();
}

// 数字格式化函数
function fmt(n) {
  return Number(n || 0).toLocaleString('zh-CN');
}

function escapeHtml(text) {
  return String(text || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeHtmlAttr(text) {
  return escapeHtml(text).replace(/"/g, "&quot;");
}

function escapeInlineHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function decodeHtmlEntities(text) {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = String(text || "");
  return textarea.value;
}

function formatMarkdownInline(text) {
  return escapeInlineHtml(text)
    .replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function unwrapHtmlReportContent(content) {
  let text = String(content || "").trim();
  // 模型有时把 \n 作为字面量输出,先还原成真实换行再匹配代码块
  const normalized = text.replace(/\\n/g, "\n");
  const htmlCodeBlockMatch = normalized.match(/^```html\s*\n([\s\S]*?)```\s*$/i) || normalized.match(/```html\s*\n([\s\S]*?)```/i);
  if (htmlCodeBlockMatch?.[1]) {
    text = htmlCodeBlockMatch[1].trim();
  } else if (/^```html\s*\n/i.test(normalized)) {
    // 代码块未闭合或结尾格式异常,至少去掉开头标记和可能存在的结尾标记
    text = normalized.replace(/^```html\s*\n/i, "").replace(/\n```\s*$/i, "").trim();
  }
  if (/&lt;(!doctype|html|head|body|div|section|table|style)\b/i.test(text)) {
    text = decodeHtmlEntities(text).trim();
  }
  return text;
}

function isHtmlReportContent(content) {
  const text = unwrapHtmlReportContent(content);
  if (/^<!doctype\b/i.test(text) || /^<html\b/i.test(text)) return true;
  if (/^<(section|article|main|div|table|h1|h2|style)\b/i.test(text)) return true;
  const htmlTagCount = (text.match(/<(div|section|article|main|table|thead|tbody|tr|td|th|h1|h2|h3|p|ul|ol|li|blockquote|span|style)\b[^>]*>/gi) || []).length;
  return htmlTagCount >= 6;
}

function sanitizeHtmlDocumentForIframe(content) {
  const text = unwrapHtmlReportContent(content)
    .replace(/\\n/g, "\n")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, "")
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, "")
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, "")
    .replace(/javascript:/gi, "")
    // 清理 AI 生成的内部样式里的硬编码深色/浅色,保留布局、字体、间距
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, (block) => {
      return block
        // 删除 AI 自定义的 :root 颜色变量(如 --bg/#0d1117、--card/#161c24),避免覆盖主题
        .replace(/:root\s*\{[\s\S]*?\}\s*/g, "")
        .replace(/background-color\s*:\s*#[0-9a-fA-F]{3,8}\s*;?/g, "")
        .replace(/background\s*:\s*#[0-9a-fA-F]{3,8}\s*;?/g, "")
        .replace(/background-color\s*:\s*rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,[^)]*\)\s*;?/gi, "")
        .replace(/background\s*:\s*rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,[^)]*\)\s*;?/gi, "")
        .replace(/color\s*:\s*#[0-9a-fA-F]{3,8}\s*;?/g, "")
        .replace(/border-color\s*:\s*#[0-9a-fA-F]{3,8}\s*;?/g, "")
        .replace(/border\s*:\s*(\d+(?:px|pt|em|rem))\s+solid\s+#[0-9a-fA-F]{3,8}/g, "border:$1 solid var(--report-border)")
        .replace(/border-bottom\s*:\s*(\d+(?:px|pt|em|rem))\s+solid\s+#[0-9a-fA-F]{3,8}/g, "border-bottom:$1 solid var(--report-border)");
    });
  // 让 iframe 报告跟随当前页面主题（浅色/深色）
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const reportBg = isLight ? "#FFFFFF" : "#0A0B0E";
  const reportBg1 = isLight ? "#F8FAFC" : "#161E2A";
  const reportHeaderBg = isLight ? "#F1F5F9" : "#1E2738";
  const reportText = isLight ? "#0F172A" : "#EAE6DD";
  const reportText1 = isLight ? "#475569" : "#94A3B8";
  const reportBorder = isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
  const reportBorderStrong = isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)";
  const previewStyles = `
  <style>
    :root{
      --report-bg:${reportBg};--report-bg-1:${reportBg1};--report-header-bg:${reportHeaderBg};
      --report-text:${reportText};--report-text-1:${reportText1};
      --report-border:${reportBorder};--report-border-strong:${reportBorderStrong};
    }
    html{background:var(--report-bg)!important;overflow-x:hidden!important;}
    body{max-width:980px!important;margin:0 auto!important;padding:16px 18px 30px!important;background:var(--report-bg)!important;color:var(--report-text)!important;overflow-x:hidden!important;line-height:1.55!important;font-size:12.5px!important;}
    body *{box-sizing:border-box!important;max-width:100%;}
    body>div,body>main,body>section,body>article,.container,.report,.report-container,.wrapper,.page{max-width:980px!important;margin-left:auto!important;margin-right:auto!important;background:var(--report-bg)!important;color:var(--report-text)!important;}
    h1{font-size:26px!important;line-height:1.2!important;margin:14px 0 10px!important;color:var(--report-text)!important;}
    h2{font-size:20px!important;line-height:1.3!important;margin:16px 0 9px!important;color:var(--report-text)!important;border-bottom:1px solid var(--report-border)!important;padding-bottom:6px!important;}
    h3{font-size:16px!important;line-height:1.35!important;margin:13px 0 8px!important;color:var(--report-text)!important;}
    p,li,td,th{font-size:12.5px!important;line-height:1.55!important;color:var(--report-text)!important;}
    section,article,.card,.score-card,.stat-card,.dimension-card,.panel{padding:14px!important;margin:10px 0!important;border-radius:8px!important;background:var(--report-bg-1)!important;border:1px solid var(--report-border)!important;color:var(--report-text)!important;}
    /* 覆盖 AI 报告常见卡片的深色背景 */
    .tag-item,.quote-block,.evidence-list li,.summary-card,.info-card,.metric-card,.risk-card,.tag-grid>div,
    div[class*="card"],div[class*="tag"],div[class*="quote"],div[class*="evidence"],div[class*="summary"],div[class*="metric"],div[class*="risk"],div[class*="panel"],
    ul[class*="evidence"] li,ul[class*="quote"] li{background:var(--report-bg-1)!important;border-color:var(--report-border)!important;color:var(--report-text)!important;}
    .tag-item .value,.quote-block,.evidence-list .ev-quote,.evidence-list .ev-comment{color:var(--report-text)!important;}
    /* 覆盖内联深色背景 */
    [style*="background-color:#"],[style*="background: #"],[style*="background:#"],
    [style*="background-color: #"]{background:var(--report-bg-1)!important;}
    [style*="color:#"],[style*="color: #"]{color:var(--report-text)!important;}
    table{width:100%!important;max-width:100%!important;table-layout:auto!important;border-collapse:collapse!important;border:1px solid var(--report-border-strong)!important;background:transparent!important;}
    th,td{padding:7px 9px!important;word-break:break-word!important;border:1px solid var(--report-border-strong)!important;}
    th{background:var(--report-header-bg)!important;color:var(--report-text)!important;font-weight:600!important;}
    td{background:transparent!important;color:var(--report-text)!important;}
    tr:hover td{background:var(--report-bg-1)!important;}
    .muted,.secondary,.subtle,.dim{color:var(--report-text-1)!important;}
    img,svg,canvas,video{max-width:100%!important;height:auto!important;}
    [style*="width: 100vw"],[style*="width:100vw"],[style*="width: 90vw"],[style*="width:90vw"]{width:100%!important;}
    [style*="min-height: 100vh"],[style*="min-height:100vh"],[style*="height: 100vh"],[style*="height:100vh"]{min-height:auto!important;height:auto!important;}
    @supports (zoom: 1){body{zoom:.9!important;}}
    @media (max-width: 900px){
      body{padding:14px 12px 24px!important;}
      h1{font-size:23px!important;}
      h2{font-size:18px!important;}
      section,article,.card,.score-card,.stat-card,.dimension-card,.panel{padding:12px!important;}
    }
  </style>`;
  if (/^<!doctype\b/i.test(text) || /^<html\b/i.test(text)) {
    if (/<\/head>/i.test(text)) {
      return text.replace(/<\/head>/i, `${previewStyles}</head>`);
    }
    return text.replace(/<body\b([^>]*)>/i, `<body$1>${previewStyles}`);
  }
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    html,body{margin:0;background:var(--report-bg);color:var(--report-text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.65;}
    body{padding:0;}
    table{border-collapse:collapse;width:100%;}
    img,svg,canvas,video{max-width:100%;}
  </style>
  ${previewStyles}
</head>
<body>${text}</body>
</html>`;
}

function buildStandaloneHtmlReportDocument(content, title = "") {
  const safeTitle = escapeInlineHtml(title || getCurrentReportTitle());
  const exportStyles = `
  <style>
    html,body{height:auto!important;min-height:100%!important;overflow:visible!important;}
    body{overflow:visible!important;padding-bottom:48px!important;}
    body *{max-height:none!important;}
    [style*="overflow: hidden"],[style*="overflow:hidden"]{overflow:visible!important;}
    [style*="height: 100vh"],[style*="height:100vh"],[style*="max-height: 100vh"],[style*="max-height:100vh"]{height:auto!important;max-height:none!important;}
    @page { size: A4; margin: 12mm; }
    @media print {
      html,body{overflow:visible!important;background:#0A0B0E!important;}
    }
  </style>`;
  let doc = sanitizeHtmlDocumentForIframe(content);
  if (/<title\b[^>]*>[\s\S]*?<\/title>/i.test(doc)) {
    doc = doc.replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  } else if (/<\/head>/i.test(doc)) {
    doc = doc.replace(/<\/head>/i, `<title>${safeTitle}</title></head>`);
  }
  if (/<\/head>/i.test(doc)) {
    return doc.replace(/<\/head>/i, `${exportStyles}</head>`);
  }
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  ${exportStyles}
</head>
<body>${doc}</body>
</html>`;
}

function buildHtmlReportEmbed(content) {
  const srcdoc = sanitizeHtmlDocumentForIframe(content);
  const styles = (srcdoc.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join("");
  const bodyMatch = srcdoc.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : srcdoc;
  // 使用 shadow DOM 渲染,让报告随页面滚动且能跟随主题切换
  return `<div class="ai-html-report-shadow" data-styles="${escapeHtmlAttr(styles)}" data-body="${escapeHtmlAttr(bodyContent)}"></div>`;
}

function attachReportShadow(host) {
  if (!host || host.shadowRoot) return;
  const shadow = host.attachShadow({ mode: "open" });
  const styles = host.getAttribute("data-styles") || "";
  const body = host.getAttribute("data-body") || "";
  // 把 :root 变量替换为 :host 主题类变量,实现切换主题时报告颜色跟随
  const themedStyles = styles.replace(
    /:root\s*\{([^}]*)\}/,
    `:host(.finvue-theme-light){$1}:host(.finvue-theme-dark){--report-bg:#0A0B0E;--report-bg-1:#161E2A;--report-header-bg:#1E2738;--report-text:#EAE6DD;--report-text-1:#94A3B8;--report-border:rgba(255,255,255,0.08);--report-border-strong:rgba(255,255,255,0.12);}`
  );
  shadow.innerHTML = `<div style="width:100%;box-sizing:border-box;">${themedStyles}${body}</div>`;
  const theme = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  host.classList.add(`finvue-theme-${theme}`);
  ensureReportThemeObserver();
}

function ensureReportThemeObserver() {
  if (window._reportThemeObserver) return;
  window._reportThemeObserver = new MutationObserver(() => {
    const theme = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    document.querySelectorAll(".ai-html-report-shadow").forEach((host) => {
      host.classList.remove("finvue-theme-light", "finvue-theme-dark");
      host.classList.add(`finvue-theme-${theme}`);
    });
  });
  window._reportThemeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}

function markdownToReportHtml(markdown) {
  if (!markdown) return "<p>未获得分析结果</p>";
  const rawText = String(markdown);
  if (isHtmlReportContent(rawText)) {
    return buildHtmlReportEmbed(rawText);
  }

  // 检测是否是完整的 HTML 文档（AI 输出 ```html 代码块）
  const htmlCodeBlockMatch = rawText.match(/```html\s*\n([\s\S]*?)```/i);
  if (htmlCodeBlockMatch) {
    const htmlContent = htmlCodeBlockMatch[1].trim();
    // 提取 <body> 内容
    const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
      return bodyMatch[1];
    }
    // 如果没有 body 标签，尝试提取 .container 内容
    if (htmlContent.includes("<!DOCTYPE") || htmlContent.includes("<html")) {
      const containerMatch = htmlContent.match(/<div[^>]*class=["']container["'][^>]*>([\s\S]*?)<\/div>/i);
      if (containerMatch) {
        return containerMatch[1];
      }
      // 去掉外层 html/head/style 结构
      const headRemoved = htmlContent.replace(/<!DOCTYPE[^>]*>[\s\S]*?<\/head>/i, "").replace(/<html[^>]*>|<\/html>/gi, "").replace(/<body[^>]*>|<\/body>/gi, "").replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
      return headRemoved.trim();
    }
    return htmlContent;
  }

  // 检测是否直接是 HTML 内容（没有代码块标记）
  if (rawText.trim().startsWith("<!DOCTYPE") || rawText.trim().startsWith("<html")) {
    const bodyMatch = rawText.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
      return bodyMatch[1];
    }
  }

  // 检测是否是大量 HTML 内容（包含多个 HTML 标签，如表格、卡片等）
  // 如果内容中 HTML 标签密度较高，直接返回 HTML 内容
  const htmlTagCount = (rawText.match(/<(div|table|thead|tbody|tr|td|th|h1|h2|h3|h4|p|ul|ol|li|blockquote|span|strong|em|br|hr)[^>]*>/gi) || []).length;
  const totalLength = rawText.length;
  // 如果 HTML 标签占比超过 5%（每 20 个字符就有 1 个 HTML 标签），认为是 HTML 内容
  if (htmlTagCount > 5 && htmlTagCount > totalLength / 20) {
    // 去掉可能的 <style> 标签，保留其他 HTML 内容
    return rawText.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
  }

  let html = rawText.replace(
    /(^\|.+\|$\n?(?:\s*\n)?)+/gm,
    (tableBlock) => {
      const lines = tableBlock.split("\n").filter((line) => line.trim().startsWith("|"));
      let sepIdx = -1;
      for (let i = 0; i < lines.length; i += 1) {
        const cells = lines[i].split("|").filter((cell) => cell.trim());
        if (cells.every((cell) => /^[\s\-:]+$/.test(cell))) {
          sepIdx = i;
          break;
        }
      }
      const headerRows = sepIdx > 0 ? lines.slice(0, sepIdx) : [];
      const bodyRows = sepIdx >= 0 ? lines.slice(sepIdx + 1) : lines;
      const toRow = (line, tag) => {
        const cells = line.split("|").filter((cell) => cell.trim());
        return `<tr>${cells.map((cell) => `<${tag}>${formatMarkdownInline(cell.trim())}</${tag}>`).join("")}</tr>`;
      };
      return `<table>${headerRows.length ? `<thead>${headerRows.map((row) => toRow(row, "th")).join("")}</thead>` : ""}<tbody>${bodyRows.map((row) => toRow(row, "td")).join("")}</tbody></table>`;
    }
  );

  const lines = html.split("\n");
  const result = [];
  let listStack = [];
  const closeListsTo = (indent) => {
    while (listStack.length && listStack[listStack.length - 1].indent >= indent) {
      result.push(`</${listStack.pop().type}>`);
    }
  };
  const closeAllLists = () => {
    while (listStack.length) {
      result.push(`</${listStack.pop().type}>`);
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeAllLists();
      continue;
    }
    if (/^<(table|thead|tbody|tr|th|td|\/)/.test(trimmed)) {
      closeAllLists();
      result.push(line);
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeAllLists();
      result.push("<hr/>");
      continue;
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      closeAllLists();
      const level = heading[1].length;
      result.push(`<h${level}>${formatMarkdownInline(heading[2])}</h${level}>`);
      continue;
    }
    if (trimmed.startsWith("> ")) {
      closeAllLists();
      result.push(`<blockquote><p>${formatMarkdownInline(trimmed.slice(2))}</p></blockquote>`);
      continue;
    }
    const indent = line.search(/\S/);
    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (!listStack.length || indent > listStack[listStack.length - 1].indent) {
        listStack.push({ type: "ul", indent });
        result.push("<ul>");
      } else if (indent < listStack[listStack.length - 1].indent) {
        closeListsTo(indent + 1);
      } else if (listStack[listStack.length - 1].type !== "ul") {
        result.push(`</${listStack.pop().type}>`);
        listStack.push({ type: "ul", indent });
        result.push("<ul>");
      }
      result.push(`<li>${formatMarkdownInline(ulMatch[1])}</li>`);
      continue;
    }
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (!listStack.length || indent > listStack[listStack.length - 1].indent) {
        listStack.push({ type: "ol", indent });
        result.push("<ol>");
      } else if (indent < listStack[listStack.length - 1].indent) {
        closeListsTo(indent + 1);
      } else if (listStack[listStack.length - 1].type !== "ol") {
        result.push(`</${listStack.pop().type}>`);
        listStack.push({ type: "ol", indent });
        result.push("<ol>");
      }
      result.push(`<li>${formatMarkdownInline(olMatch[1])}</li>`);
      continue;
    }
    closeAllLists();
    result.push(`<p>${formatMarkdownInline(trimmed)}</p>`);
  }
  closeAllLists();
  return result.join("\n");
}

function getCurrentReportTitle() {
  return (REPORT_TYPE_META[getSelectedReportType()] || REPORT_TYPE_META.anchorEvaluation).title;
}

function normalizeReportHeading(line) {
  return String(line || "")
    .trim()
    .replace(/^#+\s*/, "")
    .replace(/[：:]\s*$/, "")
    .trim();
}

function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripLeadingDuplicateReportTitle(markdown) {
  const reportMeta = REPORT_TYPE_META[getSelectedReportType()] || REPORT_TYPE_META.anchorEvaluation;
  const normalizedTitle = normalizeReportHeading(reportMeta.title);
  const normalizedDescription = normalizeReportHeading(reportMeta.description);
  const lines = String(markdown || "").split("\n");
  const cleaned = [];
  let removedShellTitle = false;
  let removedShellDescription = false;
  let skipNextDescriptionLine = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    const normalized = normalizeReportHeading(trimmed);
    const looksLikeHeading = /^#+\s+/.test(trimmed);

    if (
      skipNextDescriptionLine &&
      normalized &&
      (
        normalized === normalizedDescription ||
        normalized.startsWith(`${normalizedDescription}：`) ||
        normalized.startsWith(`${normalizedDescription}:`)
      )
    ) {
      skipNextDescriptionLine = false;
      removedShellDescription = true;
      continue;
    }
    if (skipNextDescriptionLine && trimmed) {
      skipNextDescriptionLine = false;
    }

    if (
      normalized &&
      (
        normalized === normalizedTitle ||
        normalized.startsWith(`${normalizedTitle}：`) ||
        normalized.startsWith(`${normalizedTitle}:`) ||
        normalized === `${normalizedTitle}${normalizedDescription}`
      )
    ) {
      removedShellTitle = true;
      skipNextDescriptionLine = true;
      continue;
    }

    if (
      removedShellTitle &&
      normalized &&
      (
        normalized === normalizedDescription ||
        normalized.startsWith(`${normalizedDescription}：`) ||
        normalized.startsWith(`${normalizedDescription}:`)
      )
    ) {
      removedShellDescription = true;
      continue;
    }

    if ((removedShellTitle || removedShellDescription) && !trimmed) {
      const last = cleaned[cleaned.length - 1];
      if (!last || !last.trim()) {
        continue;
      }
    }

    if (looksLikeHeading && normalized === normalizedTitle) {
      skipNextDescriptionLine = true;
      continue;
    }

    cleaned.push(line);
  }

  while (cleaned.length && !cleaned[0].trim()) {
    cleaned.shift();
  }

  let secondReportStart = -1;
  for (let i = 0; i < cleaned.length; i += 1) {
    const trimmed = cleaned[i].trim();
    const normalized = normalizeReportHeading(trimmed);
    const looksLikeHeading = /^#+\s+/.test(trimmed);
    if (
      i > 3 &&
      looksLikeHeading &&
      (
        normalized === normalizedTitle ||
        normalized.startsWith(`${normalizedTitle}：`) ||
        normalized.startsWith(`${normalizedTitle}:`) ||
        normalized === `${normalizedTitle}${normalizedDescription}`
      )
    ) {
      secondReportStart = i;
      break;
    }
  }

  if (secondReportStart >= 0) {
    return cleaned.slice(0, secondReportStart).join("\n").trim();
  }

  const joined = cleaned.join("\n").trim();
  const titlePattern = new RegExp(
    `(?:^|\\n)\\s{0,3}(?:#+\\s*)?${escapeRegex(normalizedTitle)}(?:\\s*[：:].*)?(?=\\n|$)`,
    "g"
  );
  const titleMatches = [...joined.matchAll(titlePattern)];
  if (titleMatches.length > 1) {
    const secondMatchIndex = titleMatches[1].index ?? -1;
    if (secondMatchIndex >= 0) {
      return joined.slice(0, secondMatchIndex).trim();
    }
  }

  const reportMarkers = [
    normalizedTitle,
    `${normalizedTitle}\n${normalizedDescription}`,
    `${normalizedTitle}\n\n${normalizedDescription}`,
    `${normalizedTitle}\n分析对象`,
    `${normalizedTitle}\n\n分析对象`,
    `${normalizedTitle}\n诊断对象`,
    `${normalizedTitle}\n\n诊断对象`
  ].filter(Boolean);

  for (const marker of reportMarkers) {
    const firstIndex = joined.indexOf(marker);
    if (firstIndex < 0) continue;
    const secondIndex = joined.indexOf(marker, firstIndex + marker.length);
    if (secondIndex >= 0) {
      return joined.slice(0, secondIndex).trim();
    }
  }

  const titlePositions = [];
  let searchFrom = 0;
  while (true) {
    const nextIndex = joined.indexOf(normalizedTitle, searchFrom);
    if (nextIndex < 0) break;
    titlePositions.push(nextIndex);
    searchFrom = nextIndex + normalizedTitle.length;
  }
  if (titlePositions.length > 1) {
    const secondIndex = titlePositions[1];
    const suffix = joined.slice(secondIndex, secondIndex + 120);
    if (
      /分析对象|诊断对象|分析基础|直播主题|生成时间|本地开发预览/.test(suffix)
    ) {
      return joined.slice(0, secondIndex).trim();
    }
  }

  const headingMatches = [...joined.matchAll(/(?:^|\n)\s*##+\s+(.+?)(?=\n|$)/g)];
  if (headingMatches.length >= 4) {
    const normalizedHeadings = headingMatches.map((match) => normalizeReportHeading(match[1]));
    const firstHeading = normalizedHeadings[0];
    const secondHeading = normalizedHeadings[1];
    const thirdHeading = normalizedHeadings[2];
    for (let i = 1; i < normalizedHeadings.length - 1; i += 1) {
      if (normalizedHeadings[i] !== firstHeading) continue;
      const nextHeading = normalizedHeadings[i + 1] || "";
      const thirdNextHeading = normalizedHeadings[i + 2] || "";
      const looksLikeRepeatedBlock =
        (!secondHeading || nextHeading === secondHeading) &&
        (!thirdHeading || !thirdNextHeading || thirdNextHeading === thirdHeading);
      if (looksLikeRepeatedBlock) {
        const repeatedBlockStart = headingMatches[i].index ?? -1;
        if (repeatedBlockStart >= 0) {
          return joined.slice(0, repeatedBlockStart).trim();
        }
      }
    }
  }

  return joined;
}

function buildReportShellHtml(markdown, options = {}) {
  if (isHtmlReportContent(markdown)) {
    return buildHtmlReportEmbed(markdown);
  }
  const title = options.title || getCurrentReportTitle();
  const stamp = options.timestamp || new Date().toLocaleString("zh-CN");
  const model = options.model || state.lastAiMeta?.model || "后台路由";
  const footer = options.footer || "报告结构参考抖音插件版式，视觉主题已切换为当前 FinVue 深色稿";
  const badges = Array.isArray(options.badges) ? options.badges.filter(Boolean) : ["本地开发预览", `生成时间 ${stamp}`, `模型 ${model}`];
  // 获取当前报告风格的样式类
  const stylePreset = REPORT_STYLE_PRESETS[state.currentReportStyle] || REPORT_STYLE_PRESETS.evaluation;
  const styleClass = options.styleClass || stylePreset.styleClass || "";
  const bodyHtml = markdownToReportHtml(stripLeadingDuplicateReportTitle(markdown));
  return `
    <div class="report-shell ${styleClass}">
      <div class="report-shell-header">
        <h1>${escapeInlineHtml(title)}</h1>
        <div class="report-shell-meta">
          ${badges.map((item) => `<span>${escapeInlineHtml(item)}</span>`).join("")}
        </div>
      </div>
      <div class="report-shell-body">${bodyHtml}</div>
      <div class="report-shell-footer">${escapeInlineHtml(footer)}</div>
    </div>
  `;
}

// ══════════════ 报告风格切换处理 ══════════════
function handleReportStyleChange() {
  const styleKey = els.reportStyleSelect?.value || "evaluation";
  state.currentReportStyle = styleKey;
  const preset = REPORT_STYLE_PRESETS[styleKey] || REPORT_STYLE_PRESETS.evaluation;

  // 更新风格描述
  if (els.reportStyleDesc) {
    els.reportStyleDesc.textContent = preset.description || "";
  }

  showToast(`已切换风格：${preset.label}`);
}

function formatFriendlyFetchError(url, error) {
  const message = String(error?.message || "").trim();
  const lower = message.toLowerCase();
  const isGenerateApi = /\/api\/generate/.test(String(url || ""));
  if (lower.includes("failed to fetch") || lower === "fetch failed" || error?.name === "TypeError") {
    return isGenerateApi
      ? "无法连接分析服务。常见原因：服务刚重启、反向代理断开，或请求在处理中被连接重置。先刷新页面，再确认服务仍在运行。"
      : "无法连接服务，请确认后端服务仍在运行，然后刷新页面重试。";
  }
  return message || "请求失败";
}

async function apiFetch(url, options = {}) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    throw new Error(formatFriendlyFetchError(url, error));
  }
  if (response.status === 401) {
    FinOps.reset();
    state.authUser = null;
    showPage("login");
    throw new Error("登录已失效，请重新登录");
  }
  return response;
}

/* ── 登录页交互（原型：四步联动时间线 + 密码显隐 + 登录/注册切换） ── */
const lgState = { mode: "login", step: 0 };

function lgStatus(text, tone) {
  if (!els.loginStatus) return;
  els.loginStatus.textContent = text || "";
  if (tone) els.loginStatus.dataset.state = tone;
  else delete els.loginStatus.dataset.state;
}

function lgSelectStep(index) {
  lgState.step = index;
  document.querySelectorAll("#pg-login .lg-steps button").forEach((btn) => {
    const on = Number(btn.dataset.step) === index;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  });
  document.querySelectorAll("#pg-login .lg-tl-row").forEach((row) => {
    row.classList.toggle("on", Number(row.dataset.step) === index);
  });
}

function lgTogglePwd() {
  const eye = document.getElementById("lgEye");
  const inputs = [els.password, document.getElementById("inp-p2")].filter(Boolean);
  const show = inputs[0] && inputs[0].type === "password";
  inputs.forEach((input) => { input.type = show ? "text" : "password"; });
  if (eye) {
    eye.textContent = show ? "隐藏" : "显示";
    eye.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
  }
}

function lgSetMode(mode) {
  lgState.mode = mode === "register" ? "register" : "login";
  const reg = lgState.mode === "register";
  const map = {
    lgEyebrow: reg ? "Sign up" : "Sign in",
    lgHeading: reg ? "注册投研账号" : "登录投研工作台",
    lgHint: reg ? "创建账号后进入投研工作台" : "使用已有账号登录系统",
    lgBtnText: reg ? "注册" : "登录",
    lgSwitchHint: reg ? "已有账号？" : "还没有账号？"
  };
  Object.entries(map).forEach(([id, text]) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  });
  const confirmWrap = document.getElementById("lgConfirm");
  if (confirmWrap) confirmWrap.hidden = !reg;
  const regBtn = document.getElementById("registerBtn");
  if (regBtn) regBtn.textContent = reg ? "去登录" : "注册新账号";
  const pwd2 = document.getElementById("inp-p2");
  if (pwd2) pwd2.value = "";
  lgStatus(reg ? "注册后由管理员分配权限。" : "输入已有账号登录，或注册新账号。");
}

function lgToggleMode() {
  lgSetMode(lgState.mode === "register" ? "login" : "register");
  if (lgState.mode === "register") document.getElementById("inp-p2")?.focus();
}

function lgSubmit() {
  if (lgState.mode === "register") {
    const pwd = els.password ? els.password.value : "";
    const pwd2 = document.getElementById("inp-p2");
    if (!pwd2 || pwd !== pwd2.value) {
      lgStatus("两次输入的密码不一致", "error");
      return;
    }
    doRegister();
    return;
  }
  doLogin();
}

document.querySelectorAll("#pg-login .lg-steps button").forEach((btn) => {
  btn.addEventListener("click", () => lgSelectStep(Number(btn.dataset.step)));
});
lgSelectStep(0);

async function doLogin() {
  try {
    if (!els.loginBtn || !els.loginStatus || !els.username || !els.password) {
      console.error("login form not ready", { loginBtn: !!els.loginBtn, loginStatus: !!els.loginStatus, username: !!els.username, password: !!els.password });
      return;
    }
    els.loginBtn.disabled = true;
    if (els.registerBtn) els.registerBtn.disabled = true;
    lgStatus("正在登录…");
    const username = els.username.value.trim();
    const password = els.password.value;
    if (!username || !password) {
      throw new Error("请输入账号和密码");
    }
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || payload.detail || "登录失败");
    applyAuthUser(payload.user);
    await afterAuth();
    lgStatus("登录成功，正在进入…", "ok");
    showToast("登录成功");
  } catch (error) {
    lgStatus(`登录失败：${error.message}`, "error");
    showToast(error.message);
    console.error("doLogin error:", error);
  } finally {
    if (els.loginBtn) els.loginBtn.disabled = false;
    if (els.registerBtn) if (els.registerBtn) els.registerBtn.disabled = false;
  }
}

async function doRegister() {
  try {
    if (!state.registrationEnabled) {
      throw new Error("公开注册已关闭，请联系管理员开通账号");
    }
    els.loginBtn.disabled = true;
    if (els.registerBtn) els.registerBtn.disabled = true;
    lgStatus("正在注册…");
    const response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: els.username.value.trim(),
        password: els.password.value
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "注册失败");
    applyAuthUser(payload.user);
    await afterAuth();
    showToast("注册成功");
  } catch (error) {
    lgStatus(error.message, "error");
    showToast(error.message);
  } finally {
    els.loginBtn.disabled = false;
    if (els.registerBtn) els.registerBtn.disabled = false;
  }
}

async function logout() {
  try {
    await fetch("/api/logout", { method: "POST" });
  } finally {
    FinOps.reset();
    state.authUser = null;
    showPage("login");
    els.loginStatus.textContent = "已退出登录";
  }
}

function resetPasswordModal() {
  if (els.currentPasswordInput) els.currentPasswordInput.value = "";
  if (els.newPasswordInput) els.newPasswordInput.value = "";
  if (els.confirmPasswordInput) els.confirmPasswordInput.value = "";
  if (els.passwordStatus) els.passwordStatus.textContent = "";
}

function openPasswordModal() {
  if (!els.passwordModal) return;
  resetPasswordModal();
  if (els.passwordModalUser) {
    els.passwordModalUser.textContent = `当前账号：${state.authUser?.username || "未登录"}`;
  }
  els.passwordModal.classList.add("active");
  window.setTimeout(() => els.currentPasswordInput?.focus(), 40);
}

function closePasswordModal() {
  if (!els.passwordModal) return;
  els.passwordModal.classList.remove("active");
  resetPasswordModal();
}

async function changeOwnPassword() {
  const currentPassword = els.currentPasswordInput?.value || "";
  const newPassword = els.newPasswordInput?.value || "";
  const confirmPassword = els.confirmPasswordInput?.value || "";
  try {
    if (!currentPassword) throw new Error("请输入当前密码");
    if (newPassword.length < 6) throw new Error("新密码至少需要 6 位");
    if (newPassword !== confirmPassword) throw new Error("两次输入的新密码不一致");
    if (newPassword === currentPassword) throw new Error("新密码不能和当前密码相同");
    if (els.passwordSaveBtn) els.passwordSaveBtn.disabled = true;
    if (els.passwordStatus) els.passwordStatus.textContent = "正在保存…";
    const response = await apiFetch("/api/me/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.ok) throw new Error(payload.detail || payload.error || "密码修改失败");
    closePasswordModal();
    showToast("密码已更新");
  } catch (error) {
    if (els.passwordStatus) els.passwordStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.passwordSaveBtn) els.passwordSaveBtn.disabled = false;
  }
}

function isAdmin() {
  return state.authUser?.role === "admin";
}

function applyAuthUser(user) {
  state.authUser = user;
  const username = user?.username || "guest";
  const initial = username.slice(0, 1).toUpperCase();
  els.dashboardUser.textContent = username;
  els.dashboardAvatar.textContent = initial;
  if (els.adminUser) els.adminUser.textContent = isAdmin() ? "超级管理员" : username;
  if (els.adminAvatar) els.adminAvatar.textContent = initial;
  els.dashboardAdminBtn.style.display = canAccessAdmin() ? "inline-flex" : "none";
  els.dashboardAdminBtn.textContent = isAdmin() ? "管理后台" : "API 管理";
  applyDashboardPermissions();
  els.loginStatus.textContent = "";
}

function syncRegistrationUi() {
  const wrap = document.getElementById("lgSwitch");
  if (wrap) wrap.style.display = state.registrationEnabled ? "flex" : "none";
  if (els.registerBtn) els.registerBtn.style.display = state.registrationEnabled ? "inline-flex" : "none";
  if (!state.registrationEnabled) lgSetMode("login");
}

els.passwordSaveBtn?.addEventListener("click", changeOwnPassword);
els.passwordCancelBtn?.addEventListener("click", closePasswordModal);
els.passwordModalClose?.addEventListener("click", closePasswordModal);
els.passwordModal?.addEventListener("click", (event) => {
  if (event.target === els.passwordModal) closePasswordModal();
});
[els.currentPasswordInput, els.newPasswordInput, els.confirmPasswordInput].forEach((input) => {
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") changeOwnPassword();
  });
});

async function loadHealth() {
  try {
    const response = await fetch("/api/health");
    const payload = await response.json();
    els.dashboardHealth.textContent = `● ${payload.message || "系统正常"}`;
    els.dashboardHealth.className = "badge green";
  } catch {
    els.dashboardHealth.textContent = "● 服务异常";
    els.dashboardHealth.className = "badge red";
  }
}

async function afterAuth() {
  showPage("dashboard");
  applyDashboardPermissions();

  // Dashboard 初始化（仅在登录后执行）
  if (els.apiKey) els.apiKey.value = "";
  if (els.model) els.model.value = "";
  toggleAdvancedPromptSettings(false);
  refreshPromptSourcePanels();
  syncLiveInputCopy();
  renderLibraryExtractPromptOptions("compliance");
  renderLibraryExtractPromptOptions("case");
  updateUploadedFileUi("ts");
  updateUploadedFileUi("metrics");
  updateUploadedFileUi("metricsSupplement");
  drawSpark("homeChart");

  const firstAllowedSection = getFirstAllowedSection();
  if (firstAllowedSection) {
    showSec(firstAllowedSection, document.querySelector(`#pg-dashboard .sidebar .nav-item[data-sec="${firstAllowedSection}"]`));
  } else if (!isAdmin()) {
    showToast("当前账号尚未分配模块权限，请联系管理员授权");
  }
  const user = state.authUser;
  state.hotArr = [];
  renderHot();
  state.customerLibraryStats = null;
  FinOps.start();
  await Promise.all([loadHealth(), loadSettings()]);
  if (!user || state.authUser !== user) return;

  // 各分库之间互不依赖。原先串行 await 会把首屏「忙」的时间拉成全部之和（实测末尾要到 1.8s），
  // 现改成并发发起 + allSettled：单个失败既不中断其余，也不会冒泡成「登录失效」。
  const libraryLoaders = [];
  if (hasDashboardPermission("anchor-library")) libraryLoaders.push(loadAnchorProfiles());
  if (hasDashboardPermission("customer-library")) libraryLoaders.push(loadCustomerLibrary());
  if (hasDashboardPermission("transcript-library")) libraryLoaders.push(loadTranscriptLibrary());
  if (hasDashboardPermission("compliance-library")) libraryLoaders.push(loadComplianceLibrary());
  if (hasDashboardPermission("case-library")) libraryLoaders.push(loadCaseLibrary());
  if (isAdmin()) {
    libraryLoaders.push(loadAdminUsers(), loadRemoteDbSettings());
  } else {
    els.adminStatus.textContent = "当前账号不是管理员。";
  }
  await Promise.allSettled(libraryLoaders);
  updateAdminDashboardSummary();
  updateNotifyBadge();
  FinOps.tasks();
}

// Load market snapshot for home dashboard
async function loadHomeMarket(signal) {
  try {
    const res = await fetch('/api/market/overview', { credentials: 'include', signal });
    if (!res.ok) throw new Error('API unavailable');
    const data = await res.json();
    if (signal?.aborted) return;
    const snapshot = data.snapshot || {};
    const indices = (snapshot.indexes || []).slice(0, 6);
    const grid = document.getElementById('homeMarketGrid');
    const timeEl = document.getElementById('homeMarketTime');
    if (timeEl) timeEl.textContent = snapshot.updatedAt ? '更新于 ' + formatDateTime(snapshot.updatedAt) : '';

    if (!indices.length) {
      grid.innerHTML = '<div class="home-market-item muted" style="grid-column:1/-1;font-size:12px;">暂无行情数据</div>';
      return;
    }
    grid.innerHTML = indices.map(idx => {
      const change = parseFloat(idx.pctChange || 0);
      const cls = change >= 0 ? 'up' : 'down';
      const sign = change >= 0 ? '+' : '';
      return `<div class="home-market-item">
        <div class="idx-name">${escapeHtml(idx.name || idx.code)}</div>
        <div class="idx-price">${Number(idx.close || 0).toFixed(2)}</div>
        <div class="idx-change ${cls}">${sign}${change.toFixed(2)}%</div>
      </div>`;
    }).join('');
  } catch (e) {
    if (signal?.aborted) return;
    document.getElementById('homeMarketGrid').innerHTML = '<div class="home-market-item muted" style="grid-column:1/-1;font-size:12px;">行情数据暂不可用</div>';
  }
}

async function bootstrap() {
  let payload = null;
  try {
    const response = await fetch("/api/session");
    payload = await response.json();
  } catch (error) {
    // 「连不上后端」不等于「未登录」：只提示，不要让用户以为自己被登出了
    state.registrationEnabled = false;
    syncRegistrationUi();
    showPage("login");
    if (els.loginStatus) els.loginStatus.textContent = "无法连接服务，请确认后端已启动后刷新重试";
    return;
  }
  state.registrationEnabled = Boolean(payload.registrationEnabled);
  syncRegistrationUi();
  if (!payload.authenticated) {
    showPage("login");
    return;
  }
  applyAuthUser(payload.user);
  // ⚠️ afterAuth 里任何一个分库/模块初始化抛错，都不能等同于「登录失效」。
  // 否则已登录用户会被莫名弹回登录页（「返回首页却看到登录界面」就是这个原因）。
  try {
    await afterAuth();
  } catch (error) {
    console.error("[bootstrap] 工作台初始化未全部完成：", error);
    showToast("部分模块加载失败，可刷新页面重试");
  }
}

async function loadSettings() {
  try {
    const response = await apiFetch("/api/settings");
    const payload = await response.json();
    const settings = payload.settings || {};
    state.globalSettings = settings;
    const currentLibrary = getStoredPromptLibraryForRole(state.currentRoleKey, state.currentTaskKey);
    state.globalSettings.aiProviders = (Array.isArray(settings.aiProviders) ? settings.aiProviders : []).map(normalizeAiProviderDraft);
    els.reportFormat.value = settings.reportFormat || "";
    els.externalHotTopics.value = settings.externalHotTopics || "";
    els.systemPrompt.value = settings.systemPrompt || ROLE_SOURCE_DOCS[state.currentRoleKey] || ROLE_SOURCE_DOCS.expert;
    els.liveSystemPromptMirror.value = els.systemPrompt.value;
    els.rolePrompt.value = currentLibrary.anchorRolePrompt || ROLE_PRESETS.expert;
    els.taskPrompt.value = currentLibrary.userPrompt || TASK_SOURCE_DOCS[state.currentTaskKey] || els.taskPrompt.value;
    if (els.anchorRolePrompt) els.anchorRolePrompt.value = els.rolePrompt.value;
    if (els.userPrompt) els.userPrompt.value = els.taskPrompt.value;
    
    // 显示当前提示词预设
    if (settings.promptPreset && settings.promptPresetName) {
      const presetSelect = document.getElementById('promptPresetSelect');
      const presetNameEl = document.getElementById('promptPresetName');
      const presetDescEl = document.getElementById('promptPresetDesc');
      if (presetSelect) presetSelect.value = settings.promptPreset;
      if (presetNameEl) {
        presetNameEl.textContent = settings.promptPresetName;
        presetNameEl.style.display = 'inline-flex';
      }
      if (presetDescEl) presetDescEl.textContent = '当前使用预设提示词，切换预设会覆盖系统提示词内容';
    }
    
    // 加载预设列表
    fetchPromptPresets();
    
    renderRolePresetButtons();
    renderTaskPresetButtons();
    refreshPromptSourcePanels();
    renderAdminAiProviders();
    const enteredTopics = state.hotArr;
    state.hotArr = String(settings.externalHotTopics || "")
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    state.hotArr = [...new Set([...state.hotArr, ...enteredTopics])];
    renderHot();
    updateAdminDashboardSummary();
    if (isAdmin()) {
      els.adminStatus.textContent = "设置已加载，可编辑并保存。";
    }
  } catch (error) {
    if (isAdmin()) els.adminStatus.textContent = error.message;
  }
}

// 提示词预设相关函数
async function fetchPromptPresets() {
  try {
    const response = await apiFetch("/api/prompts");
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || "获取预设失败");

    const select = document.getElementById('promptPresetSelect');
    if (!select) return;

    // 清空并重建选项（显示所有 md 文件）
    select.innerHTML = '<option value="">加载预设...</option>';
    data.prompts.forEach(p => {
      const option = document.createElement('option');
      option.value = p.id;
      option.textContent = p.name;
      select.appendChild(option);
    });

    // 更新 state 并重新渲染任务下拉框
    state.promptPresets = data.prompts || [];
    renderTaskPresetButtons();
  } catch (e) {
    console.error("获取提示词预设失败:", e);
  }
}

async function loadPromptPreset() {
  const select = document.getElementById('promptPresetSelect');
  const presetId = select?.value;
  if (!presetId) return;

  try {
    const response = await apiFetch(`/api/prompts/${presetId}`);
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || "获取提示词失败");

    const prompt = data.prompt;
    // 填充系统提示词
    if (els.systemPrompt && prompt.content) {
      els.systemPrompt.value = prompt.content;
      els.liveSystemPromptMirror.value = prompt.content;
    }
    // 填充任务提示词（预设没有单独的taskPrompt，用content作为任务提示词）
    if (els.taskPrompt) {
      els.taskPrompt.value = prompt.taskPrompt || prompt.content;
    }

    // 更新当前任务为预设
    state.currentTaskKey = 'preset:' + presetId;
    state.currentPromptPresetId = presetId;

    // 显示预设名称
    const presetNameEl = document.getElementById('promptPresetName');
    const presetDescEl = document.getElementById('promptPresetDesc');
    if (presetNameEl) {
      presetNameEl.textContent = prompt.name;
      presetNameEl.style.display = 'inline-flex';
    }
    if (presetDescEl) {
      presetDescEl.textContent = prompt.description || '';
    }

    showToast(`已加载提示词预设：${prompt.name}`);

    // 自动保存预设选择
    await savePromptPresetSelection(presetId);

    // 更新任务下拉框选中状态
    renderTaskPresetButtons();
  } catch (e) {
    showToast("加载预设失败: " + e.message);
  }
}

async function savePromptPresetSelection(presetId) {
  try {
    const response = await apiFetch("/api/settings/prompt", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ presetId })
    });
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || "保存失败");
    state.globalSettings = data.settings;
  } catch (e) {
    console.error("保存预设选择失败:", e);
  }
}

async function saveSettings() {
  try {
    if (!isAdmin() && !hasDashboardPermission("admin-api")) throw new Error("需要 API 管理权限");
    if (els.saveSettingsBtn) els.saveSettingsBtn.disabled = true;
    if (els.adminStatus) els.adminStatus.textContent = "正在保存设置…";
    const adminRolePrompt = els.anchorRolePrompt?.value?.trim() || els.rolePrompt?.value?.trim() || "";
    const adminTaskPrompt = els.userPrompt?.value?.trim() || els.taskPrompt?.value?.trim() || "";
    if (isAdmin() && els.rolePrompt) {
      els.rolePrompt.value = adminRolePrompt;
    }
    if (isAdmin() && els.taskPrompt) {
      els.taskPrompt.value = adminTaskPrompt;
    }
    const settingsPayload = isAdmin()
      ? {
          aiProviders: collectAiProvidersFromUi(),
          anchorRolePrompt: adminRolePrompt,
          systemPrompt: els.systemPrompt?.value || "",
          userPrompt: adminTaskPrompt,
          externalHotTopics: els.externalHotTopics?.value || "",
          reportFormat: els.reportFormat?.value || ""
        }
      : {
          aiProviders: collectAiProvidersFromUi()
        };
    const response = await apiFetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        settings: settingsPayload
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "保存失败");
    state.globalSettings = payload.settings || state.globalSettings;
    renderAdminAiProviders();
    if (els.adminStatus) els.adminStatus.textContent = isAdmin() ? "设置已保存" : "个人 API 配置已保存";
    updateAdminDashboardSummary();
    showToast(isAdmin() ? "设置已保存" : "个人 API 配置已保存");
  } catch (error) {
    if (els.adminStatus) els.adminStatus.textContent = error.message;
    showToast(error.message);
  } finally {
    if (els.saveSettingsBtn) els.saveSettingsBtn.disabled = false;
  }
}

async function readUploadedFile(file, key) {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const contentBase64 = btoa(binary);
    try {
      const response = await apiFetch("/api/extract-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentBase64 })
      });
      const payload = await response.json().catch(() => ({}));
      const extracted = String(payload.text || "").trim();
      if (extracted) {
        return extracted;
      }
    } catch (error) {
      console.warn("server pdf extract failed, falling back to browser OCR", error);
    }
    return await extractPdfWithBrowserOcr(buffer, file.name, key);
  }
  return await file.text();
}

// tesseract.js 自托管配置：worker / core / 语言包全部走本站 /static/vendor/，
// 不再请求 jsDelivr 与 tessdata CDN。core 按浏览器是否支持 WASM SIMD 显式二选一
// （两个文件都在 vendor 里；不依赖库内部的自动判定，避免升级 tesseract.js 后静默 404）。
// 语言包是 tessdata_fast 版（chi_sim+eng 共 3.7MB，比标准版小 27MB，速度约快 4 倍）。
const TESSERACT_LOCAL = (() => {
  let supportsSimd = false;
  try {
    supportsSimd = WebAssembly.validate(new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
    ]));
  } catch (error) {
    supportsSimd = false;
  }
  return {
    workerPath: "/static/vendor/tesseract/worker.min.js?v=20260915b",
    corePath: `/static/vendor/tesseract/tesseract-core${supportsSimd ? "-simd" : ""}.wasm.js?v=20260915b`,
    langPath: "/static/vendor/tesseract/tessdata",
  };
})();

function ensurePdfOcrRuntime() {
  if (!window.pdfjsLib) {
    throw new Error("PDF 解析组件加载失败");
  }
  if (!window.Tesseract) {
    throw new Error("OCR 组件加载失败");
  }
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "/static/vendor/pdf-3.11.174.worker.min.js?v=20260915b";
}

async function extractPdfWithBrowserOcr(buffer, fileName, key) {
  await Promise.all([FinOps.vendor("pdfjsLib"), FinOps.vendor("Tesseract")]);
  ensurePdfOcrRuntime();
  const loadingTask = window.pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const maxPages = Math.min(pdf.numPages, 5);
  const pageTexts = [];
  for (let pageNumber = 1; pageNumber <= maxPages; pageNumber += 1) {
    document.getElementById(key + "Name").textContent = `OCR 识别中：${fileName}（第 ${pageNumber}/${maxPages} 页）`;
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1.8 });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvasContext: context, viewport }).promise;
    const result = await window.Tesseract.recognize(canvas, "chi_sim+eng", {
      ...TESSERACT_LOCAL,
      logger: (message) => {
        if (message.status === "recognizing text" && typeof message.progress === "number") {
          const percent = Math.round(message.progress * 100);
          document.getElementById(key + "Name").textContent = `OCR 识别中：${fileName}（第 ${pageNumber}/${maxPages} 页 ${percent}%）`;
        }
      }
    });
    const text = String(result?.data?.text || "").trim();
    if (text) {
      pageTexts.push(text);
    }
  }
  const merged = pageTexts.join("\n\n").trim();
  if (!merged) {
    throw new Error("PDF 已读取，但 OCR 仍未识别出文本");
  }
  return merged;
}

async function handleFile(key, inp) {
  const files = Array.from(inp.files || []);
  if (!files.length) return;
  const file = files[0];
  state.fileLoading[key] = true;
  state.fileMeta[key] = file.name;
  state.fileData[key] = "";
  if (key === "ts") Insights.risks();
  state.fileChipSizes = state.fileChipSizes || {};
  state.fileChipSizes[key] = file.size || 0;
  updateUploadedFileUi(key);
  try {
    const text = String(await readUploadedFile(file, key) || "").trim();
    if (!text) {
      state.fileMeta[key] = "";
      if (state.fileChipSizes) delete state.fileChipSizes[key];
      renderUploadChip(key, { status: "error", errorMessage: "未提取到文本" });
      showToast(`${file.name} 未提取到文本，请改用 txt/docx 或直接粘贴内容`);
      return;
    }
    state.fileData[key] = text;
    if (key === "ts") Insights.risks();
    renderUploadChip(key, { status: "ready", meta: `${text.length} 字 · ${formatFileSize(file.size)}` });
    showToast(`${file.name} 已读取`);
  } catch (error) {
    state.fileMeta[key] = "";
    if (state.fileChipSizes) delete state.fileChipSizes[key];
    renderUploadChip(key, { status: "error", errorMessage: error.message || "读取失败" });
    showToast(`文件读取失败：${error.message}`);
  } finally {
    state.fileLoading[key] = false;
    updateUploadedFileUi(key);
    if (inp) {
      inp.value = "";
    }
  }
}

function updateScoreCards(markdown) {
  const text = String(markdown || "");
  const extractScore = (patterns, max = 10) => {
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (!match) continue;
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= 0 && value <= max) {
        return String(value);
      }
    }
    return "—";
  };

  const scoreValues = [
    extractScore([
      /内容专业(?:度|性)\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /内容专业(?:度|性)[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /合规(?:安全|风险|性)?\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /合规(?:安全|风险|性)?[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /结构节奏\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /结构节奏[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /表达呈现\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /表达呈现[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /互动承接\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /互动(?:能力|承接)[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ]),
    extractScore([
      /转化效率\s*[:：]\s*(\d+(?:\.\d+)?)/,
      /转化(?:效率|能力)?[^\n]{0,20}?(\d+(?:\.\d+)?)\s*分/
    ])
  ];

  [els.s1, els.s2, els.s3, els.s4, els.s5, els.s6].forEach((el, index) => {
    if (el) el.textContent = scoreValues[index];
  });
}

function updateEvaluationTags(markdown) {
  const text = String(markdown || "");
  const tags = [];
  const matchLine = (label) => {
    const match = text.match(new RegExp(`${label}\\s*[:：]\\s*([^\\n]+)`));
    return match ? match[1] : "";
  };
  const imageTypes = matchLine("主播画像归类");
  const styleTags = matchLine("风格标签");
  const commercialTags = matchLine("商业模式标签");
  const complianceLevel = matchLine("合规风控评级") || matchLine("Compliance_Level \\(合规风控评级\\)") || matchLine("Compliance_Level");
  const contentSchool = matchLine("流派与结构") || matchLine("Content_School \\(流派与结构\\)") || matchLine("Content_School");
  const personaEmpathy = matchLine("人设与共情能力") || matchLine("Persona_Empathy \\(人设与共情能力\\)") || matchLine("Persona_Empathy");
  const commercialLogic = matchLine("逼单与转化逻辑") || matchLine("Commercial_Logic \\(逼单与转化逻辑\\)") || matchLine("Commercial_Logic");
  const coreSummary = matchLine("一句话画像总结") || matchLine("Core_Summary \\(一句话画像总结\\)") || matchLine("Core_Summary");
  const primarySchool = normalizeAnchorPrimarySchool(contentSchool, [imageTypes, styleTags, commercialTags, personaEmpathy, commercialLogic, coreSummary, text.slice(0, 2000)].join(" "));
  if (primarySchool) tags.push(primarySchool);
  [styleTags, commercialTags, complianceLevel, personaEmpathy, commercialLogic, coreSummary]
    .filter(Boolean)
    .forEach((line) => {
      splitTagLine(line).forEach((item) => tags.push(item));
    });
  const uniqueTags = [...new Set(tags)].slice(0, 8);
  if (!uniqueTags.length) {
    els.evalTagRow.style.display = "none";
    els.evalTagRow.innerHTML = "";
    return;
  }
  els.evalTagRow.style.display = "flex";
  els.evalTagRow.innerHTML = uniqueTags.map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("");
}

function splitTagLine(line) {
  return String(line || "")
    .split(/[、，,|／/]+/)
    .map((item) => cleanStructuredFieldValue(item))
    .filter(Boolean);
}

function cleanStructuredFieldValue(value) {
  let text = String(value || "").trim();
  if (!text) return "";
  text = text
    .replace(/^\s*[-*]\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .trim();
  while (/^[\[(【「『].*[\])】」』]$/.test(text)) {
    text = text.slice(1, -1).trim();
  }
  text = text
    .replace(/^[\[(【「『]\s*/, "")
    .replace(/\s*[\])】」』]$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || /^未识别$|^暂无$|^null$|^undefined$/i.test(text)) return "";
  return text;
}

function normalizeComplianceLevelLabel(value) {
  const text = cleanStructuredFieldValue(value);
  if (!text) return "未识别";
  const normalized = text.toLowerCase();
  if (normalized === "high_risk" || normalized === "high-risk" || text === "高危" || text === "红区") return "红区";
  if (normalized === "gray_area" || normalized === "gray-area" || text === "灰区") return "灰区";
  if (normalized === "compliant" || text === "合规" || text === "绿区") return "绿区";
  if (normalized === "benchmark" || text === "标杆") return "标杆";
  return text;
}

function normalizeAnchorPrimarySchool(value, fallbackText = "") {
  const raw = cleanStructuredFieldValue(value);
  const haystack = `${raw} ${cleanStructuredFieldValue(fallbackText)}`.toLowerCase();
  if (!haystack.trim()) return "";
  for (const school of ANCHOR_PRIMARY_SCHOOLS) {
    if (haystack.includes(school.label.toLowerCase()) || haystack.includes(school.short.toLowerCase())) {
      return school.label;
    }
  }
  const scored = ANCHOR_PRIMARY_SCHOOLS
    .map((school) => ({
      label: school.label,
      score: school.aliases.reduce((sum, alias) => sum + (haystack.includes(String(alias).toLowerCase()) ? 1 : 0), 0)
    }))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.score ? scored[0].label : raw;
}

function normalizeAnchorProfileTags(profile) {
  const primarySchool = normalizeAnchorPrimarySchool(
    profile?.contentSchool,
    [
      profile?.coreSummary,
      profile?.personaEmpathy,
      profile?.commercialLogic,
      ...(Array.isArray(profile?.classifications) ? profile.classifications : []),
      ...(Array.isArray(profile?.tags) ? profile.tags : [])
    ].join(" ")
  );
  const secondaryTags = [
    normalizeComplianceLevelLabel(profile?.complianceLevel),
    profile?.personaEmpathy,
    profile?.commercialLogic,
    profile?.coreSummary,
    ...(Array.isArray(profile?.tags) ? profile.tags : [])
  ].flatMap((item) => {
    const clean = cleanStructuredFieldValue(item);
    if (!clean || clean === primarySchool || normalizeAnchorPrimarySchool(clean) === primarySchool) return [];
    return splitTagLine(clean);
  }).filter((item) => item && item !== "未识别" && item !== primarySchool);
  const tags = [...new Set([primarySchool, ...secondaryTags].filter(Boolean))].slice(0, 8);
  return {
    contentSchool: primarySchool,
    classifications: primarySchool ? [primarySchool] : [],
    tags
  };
}

function normalizeMarkdownFieldLine(line) {
  return String(line || "")
    .replace(/^\s*[-*]\s*/, "")
    .replace(/\*\*/g, "")
    .trim();
}

function matchMarkdownField(text, label) {
  const lines = String(text || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = normalizeMarkdownFieldLine(rawLine);
    const pattern = new RegExp(`^${label}\\s*[:：]\\s*(.+)$`);
    const match = line.match(pattern);
    if (match) return cleanStructuredFieldValue(match[1]);
  }
  return "";
}

function extractScoreMapFromMarkdown(markdown) {
  const text = String(markdown || "");
  const byLabel = (label) => {
    const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const tableMatch = text.match(new RegExp(`\\|\\s*${escapedLabel}\\s*\\|\\s*([0-9]+(?:\\.[0-9]+)?)\\s*\\|`));
    if (tableMatch) return tableMatch[1];
    const lineMatch = text.match(new RegExp(`${escapedLabel}\\s*[:：]\\s*([0-9]+(?:\\.[0-9]+)?)`));
    return lineMatch ? lineMatch[1] : "—";
  };
  return {
    professional: byLabel("内容专业度"),
    compliance: byLabel("合规安全"),
    structure: byLabel("结构节奏"),
    delivery: byLabel("表达呈现"),
    interaction: byLabel("互动承接"),
    conversion: byLabel("转化效率")
  };
}

function extractAnchorProfileFromMarkdown(markdown) {
  const text = String(markdown || "");
  const scoreMap = extractScoreMapFromMarkdown(text);
  // 在解析源头就归一，下面 4 个调用点（主播档案 / 逐字稿 / 合规 / 案例）自动生效，
  // 不必逐个补丁 —— 也就不会再有人漏改。
  const anchorName = normalizeAnchorName(cleanStructuredFieldValue(
    matchMarkdownField(text, "主播名称") ||
    matchMarkdownField(text, "候选人名称") ||
    matchMarkdownField(text, "候选人") ||
    matchMarkdownField(text, "主播") ||
    ""
  ));
  const complianceLevel = cleanStructuredFieldValue(matchMarkdownField(text, "合规风控评级") || matchMarkdownField(text, "Compliance_Level \\(合规风控评级\\)") || matchMarkdownField(text, "Compliance_Level"));
  const rawContentSchool = cleanStructuredFieldValue(matchMarkdownField(text, "主流派标签") || matchMarkdownField(text, "流派与结构") || matchMarkdownField(text, "Content_School \\(流派与结构\\)") || matchMarkdownField(text, "Content_School"));
  const personaEmpathy = cleanStructuredFieldValue(matchMarkdownField(text, "人设与共情能力") || matchMarkdownField(text, "Persona_Empathy \\(人设与共情能力\\)") || matchMarkdownField(text, "Persona_Empathy"));
  const commercialLogic = cleanStructuredFieldValue(matchMarkdownField(text, "逼单与转化逻辑") || matchMarkdownField(text, "Commercial_Logic \\(逼单与转化逻辑\\)") || matchMarkdownField(text, "Commercial_Logic"));
  const coreSummary = cleanStructuredFieldValue(
    matchMarkdownField(text, "一句话画像总结") ||
    matchMarkdownField(text, "Core_Summary \\(一句话画像总结\\)") ||
    matchMarkdownField(text, "Core_Summary") ||
    matchMarkdownField(text, "面试结论") ||
    matchMarkdownField(text, "录用建议") ||
    matchMarkdownField(text, "综合结论")
  );
  const imageTypes = splitTagLine(matchMarkdownField(text, "主播画像归类"));
  const styleTags = splitTagLine(matchMarkdownField(text, "风格标签"));
  const commercialTags = splitTagLine(matchMarkdownField(text, "商业模式标签"));
  const contentSchool = normalizeAnchorPrimarySchool(rawContentSchool, [imageTypes.join(" "), styleTags.join(" "), commercialTags.join(" "), personaEmpathy, commercialLogic, coreSummary, text.slice(0, 3000)].join(" "));
  const structuredTags = [
    ...splitTagLine(complianceLevel),
    ...(contentSchool ? [contentSchool] : []),
    ...splitTagLine(personaEmpathy),
    ...splitTagLine(commercialLogic),
    ...splitTagLine(coreSummary)
  ];
  const evidenceLine = matchMarkdownField(text, "合规/违规证据") || matchMarkdownField(text, "Compliance_Evidence \\(合规/违规证据\\)") || matchMarkdownField(text, "Compliance_Evidence");
  return {
    anchorName,
    complianceLevel,
    contentSchool,
    personaEmpathy,
    commercialLogic,
    coreSummary,
    classifications: contentSchool ? [contentSchool] : imageTypes,
    tags: [...new Set([contentSchool, ...styleTags, ...commercialTags, ...structuredTags].filter(Boolean))].slice(0, 8),
    scores: scoreMap,
    evidence: {
      compliance: splitTagLine(String(evidenceLine || "").replace(/"/g, "")),
      summary: coreSummary ? [coreSummary] : []
    }
  };
}

// 入库用的主播名归一。
//
// 根因：AI 分析输出里的「主播名称」字段常直接抄上传文件名（形如
// 「价值探路_20260629_音频」），而 parsed.anchorName 的优先级高于所有兜底，
// 于是把下面这个本来就会去后缀的 deriveAnchorNameFromFileName 整个绕过去了 ——
// 这才是主播名被拆成多组的根因，光在展示层聚合只是治标。
//
// 与展示层共用 splitAnchorDisplayName 的同一套规则，保证「入库的名字」和
// 「展示层聚合出来的 base」始终相等，两边不会再跑偏。
function normalizeAnchorName(rawName) {
  const source = String(rawName || "").trim();
  if (!source) return "";
  // 去掉文件扩展名（AI 有时会把 .txt / .srt 一起吐出来）
  const withoutExt = source.replace(/\.[A-Za-z0-9]{1,5}$/, "").trim();
  const base = splitAnchorDisplayName(withoutExt).base;
  // 再清掉结尾的括号备注与残留分隔符
  const cleaned = base
    .replace(/[（(][^)）]*[）)]\s*$/, "")
    .replace(/[-_—–\s]+$/, "")
    .trim();
  // 逐级兜底，别把名字削没
  return cleaned || base || withoutExt;
}

function deriveAnchorNameFromFileName(fileName) {
  return normalizeAnchorName(fileName);
}

function extractEntityNameFromNotes(...sources) {
  const patterns = [
    /(?:主播名称|主播名|主播|候选人名称|候选人名|候选人|姓名)\s*[:：]\s*([^\n，,；;。]+)/i,
    /(?:本场主播|分析对象|面试对象)\s*[:：]\s*([^\n，,；;。]+)/i
  ];
  for (const source of sources) {
    const text = String(source || "").trim();
    if (!text) continue;
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match?.[1]) {
        const name = cleanStructuredFieldValue(match[1]).replace(/\s+/g, "");
        if (name && name.length <= 24) return name;
      }
    }
    const firstLine = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
    const firstLineName = firstLine.match(/^(?:主播名称|主播名|主播|候选人名称|候选人名|候选人|姓名)?\s*[:：]?\s*([\u4e00-\u9fa5A-Za-z0-9·]{2,16}(?:老师|哥|姐|先生|女士)?)$/);
    if (firstLineName?.[1]) {
      return cleanStructuredFieldValue(firstLineName[1]).replace(/\s+/g, "");
    }
  }
  return "";
}

function getDerivedAnchorName() {
  const fromNotes = extractEntityNameFromNotes(
    els.transcriptNotes?.value,
    els.evaluationNotes?.value,
    els.rsText?.value
  );
  if (fromNotes) return fromNotes;
  const fromTranscriptFile = deriveAnchorNameFromFileName(state.fileMeta.ts);
  if (fromTranscriptFile) return fromTranscriptFile;
  const fromResumeFile = deriveAnchorNameFromFileName(state.fileMeta.rs);
  if (fromResumeFile) return fromResumeFile;
  return "";
}

function getCurrentEntityName(reportType = getSelectedReportType()) {
  const fromNotes = extractEntityNameFromNotes(
    els.transcriptNotes?.value,
    els.evaluationNotes?.value,
    els.rsText?.value
  );
  if (fromNotes) return fromNotes;
  if (reportType === "newbieInterview") {
    const fromResumeFile = deriveAnchorNameFromFileName(state.fileMeta.rs);
    if (fromResumeFile) return fromResumeFile;
    const fromTranscriptFile = deriveAnchorNameFromFileName(state.fileMeta.ts);
    if (fromTranscriptFile) return fromTranscriptFile;
    return "";
  }
  return getDerivedAnchorName();
}

function getEvaluationNotesSummary() {
  const raw = String(els.evaluationNotes?.value || "").trim();
  if (!raw) return "";
  const firstLine = raw.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  return firstLine.replace(/^[-*]\s*/, "").slice(0, 80);
}

function getTranscriptNotesSummary() {
  const raw = String(els.transcriptNotes?.value || "").trim();
  if (!raw) return "";
  const firstLine = raw.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
  return firstLine.replace(/^[-*]\s*/, "").slice(0, 80);
}

function extractAnchorProfilePayload(markdown) {
  const reportType = getSelectedReportType();
  const parsed = extractAnchorProfileFromMarkdown(markdown);
  const anchorName = parsed.anchorName || getCurrentEntityName(reportType) || (reportType === "newbieInterview" ? "未命名候选人" : "未命名主播");
  const safeBaseId = normalizeMarkdownFieldLine(anchorName).replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return {
    anchorName,
    analyzedAt: new Date().toISOString(),
    reportType,
    aiMeta: state.lastAiMeta ? {
      providerId: state.lastAiMeta.providerId || "",
      providerLabel: state.lastAiMeta.providerLabel || "",
      model: state.lastAiMeta.model || "",
      fallbackCount: Number(state.lastAiMeta.fallbackCount || 0)
    } : null,
    institutionScene: reportType === "anchorEvaluation" ? (els.evaluationNotes?.value?.trim() || "") : (els.transcriptNotes?.value?.trim() || ""),
    liveTheme: reportType === "anchorEvaluation" ? getEvaluationNotesSummary() : (getTranscriptNotesSummary() || "新人面试分析"),
    complianceLevel: parsed.complianceLevel,
    contentSchool: parsed.contentSchool,
    personaEmpathy: parsed.personaEmpathy,
    commercialLogic: parsed.commercialLogic,
    coreSummary: parsed.coreSummary,
    classifications: parsed.classifications,
    tags: parsed.tags,
    scores: parsed.scores,
    evidence: parsed.evidence,
    markdown,
    id: safeBaseId || `anchor-${Date.now()}`
  };
}

function extractComplianceContext(markdown, phrase) {
  const text = String(markdown || "");
  const cleanPhrase = String(phrase || "").trim();
  if (!cleanPhrase) return "";
  const reportBody = text.includes("\n---\n") ? text.split("\n---\n").slice(1).join("\n---\n") : text;
  const normalizedBody = reportBody
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\r/g, "");
  const candidates = normalizedBody
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const matchedBlock = candidates.find((block) => block.includes(cleanPhrase));
  if (matchedBlock) {
    const idx = matchedBlock.indexOf(cleanPhrase);
    const start = Math.max(0, idx - 40);
    const end = Math.min(matchedBlock.length, idx + cleanPhrase.length + 60);
    return matchedBlock.slice(start, end).trim();
  }
  const index = normalizedBody.indexOf(cleanPhrase);
  if (index < 0) return cleanPhrase;
  const start = Math.max(0, index - 40);
  const end = Math.min(normalizedBody.length, index + cleanPhrase.length + 60);
  return normalizedBody.slice(start, end).replace(/\s+/g, " ").trim();
}

function normalizeComplianceContextDisplay(context, phrase) {
  const cleanContext = String(context || "")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cleanPhrase = String(phrase || "").trim();
  if (!cleanContext) return cleanPhrase;
  if (!cleanPhrase) return cleanContext;
  const index = cleanContext.indexOf(cleanPhrase);
  if (index < 0) return cleanContext;
  const start = Math.max(0, index - 40);
  const end = Math.min(cleanContext.length, index + cleanPhrase.length + 60);
  return cleanContext.slice(start, end).trim();
}

function hydrateAnchorProfile(profile) {
  const latestSnapshot = Array.isArray(profile?.snapshots) && profile.snapshots.length
    ? profile.snapshots[profile.snapshots.length - 1]
    : null;
  const derived = latestSnapshot?.markdown ? extractAnchorProfileFromMarkdown(latestSnapshot.markdown) : null;
  const cleanedTags = [...new Set((Array.isArray(profile?.tags) ? profile.tags : []).map((item) => cleanStructuredFieldValue(item)).filter(Boolean))];
  const cleanedEvidence = Array.isArray(profile?.evidence?.compliance)
    ? profile.evidence.compliance.map((item) => cleanStructuredFieldValue(item)).filter(Boolean)
    : [];
  const baseProfile = {
    ...profile,
    complianceLevel: cleanStructuredFieldValue(profile?.complianceLevel || derived?.complianceLevel || ""),
    contentSchool: cleanStructuredFieldValue(profile?.contentSchool || derived?.contentSchool || ""),
    personaEmpathy: cleanStructuredFieldValue(profile?.personaEmpathy || derived?.personaEmpathy || ""),
    commercialLogic: cleanStructuredFieldValue(profile?.commercialLogic || derived?.commercialLogic || ""),
    coreSummary: cleanStructuredFieldValue(profile?.coreSummary || derived?.coreSummary || ""),
    classifications: (Array.isArray(profile?.classifications) && profile.classifications.length)
      ? profile.classifications.map((item) => cleanStructuredFieldValue(item)).filter(Boolean)
      : (derived?.classifications || []),
    tags: cleanedTags.length ? cleanedTags : (derived?.tags || []),
    scores: Object.values(profile?.scores || {}).some((value) => value && value !== "—") ? profile.scores : (derived?.scores || profile?.scores || {}),
    evidence: cleanedEvidence.length
      ? { ...(profile?.evidence || {}), compliance: cleanedEvidence, summary: (Array.isArray(profile?.evidence?.summary) ? profile.evidence.summary : []).map((item) => cleanStructuredFieldValue(item)).filter(Boolean) }
      : (derived?.evidence || profile?.evidence || {})
  };
  const normalized = normalizeAnchorProfileTags(baseProfile);
  // 展示用的主播名：剥掉「_20260629_早场_音频」这类场次后缀，
  // 让同一主播的不同场次在列表里能聚合到一起（数据库里的 anchorName 不动）
  const nameParts = splitAnchorDisplayName(baseProfile.anchorName);
  return {
    ...baseProfile,
    contentSchool: normalized.contentSchool || baseProfile.contentSchool,
    classifications: normalized.classifications.length ? normalized.classifications : baseProfile.classifications,
    tags: normalized.tags.length ? normalized.tags : baseProfile.tags,
    anchorDisplayName: nameParts.base,
    anchorSessionDate: nameParts.sessionDate
  };
}

// 取同属一个主播（同名不同场次）的全部档案
function getAnchorProfilesOf(baseName) {
  const target = String(baseName || "").trim();
  if (!target) return [];
  return (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : [])
    .map(hydrateAnchorProfile)
    .filter((item) => item.anchorDisplayName === target);
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function extractSnapshotConclusion(markdown) {
  const text = String(markdown || "");
  if (!text.trim()) return "暂无本次分析摘要";
  if (isHtmlReportContent(text)) {
    const html = unwrapHtmlReportContent(text)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<!doctype[^>]*>/gi, "")
      .replace(/<\/?(html|head|body|meta|link)[^>]*>/gi, "");
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const headingMatch = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    const textSource = (titleMatch?.[1] || headingMatch?.[1] || html)
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\s+/g, " ")
      .trim();
    if (textSource && !/^<!doctype html>?$/i.test(textSource)) {
      return textSource.slice(0, 56);
    }
    return "HTML 报告已生成";
  }
  const preferredLabels = [
    "一句话画像总结",
    "核心总结",
    "综合结论",
    "总体结论",
    "面试结论",
    "结论"
  ];
  for (const label of preferredLabels) {
    const value = cleanStructuredFieldValue(matchMarkdownField(text, label));
    if (value) return value;
  }
  const cleaned = text
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !/^第.+步/.test(line) && !/^表\d+/.test(line));
  const firstSentence = cleaned.find((line) => line.length >= 12) || "";
  return firstSentence ? firstSentence.slice(0, 48) : "暂无本次分析摘要";
}

function splitTranscriptBlocks(text) {
  const normalized = String(text || "").replace(/\r/g, "").trim();
  if (!normalized) return [];
  const paragraphBlocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean).join(" "))
    .map((block) => block.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (paragraphBlocks.length >= 3) return paragraphBlocks;

  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length >= 6) {
    const groups = [];
    let current = "";
    for (const line of lines) {
      if ((current + " " + line).length > 220 && current) {
        groups.push(current.trim());
        current = line;
      } else {
        current += (current ? " " : "") + line;
      }
    }
    if (current) groups.push(current.trim());
    if (groups.length >= 2) return groups;
  }

  const sentences = normalized
    .split(/(?<=[。！？!?])/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (sentences.length <= 4) return [normalized];
  const groups = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + sentence).length > 240 && current) {
      groups.push(current.trim());
      current = sentence;
    } else {
      current += (current ? "" : "") + sentence;
    }
  }
  if (current) groups.push(current.trim());
  return groups.length ? groups : [normalized];
}

function inferTranscriptChapterTitle(text, index, total) {
  const block = String(text || "");
  if (!block) return `章节 ${index + 1}`;
  if (index === 0 && /(大家好|晚上好|欢迎|开播|先说|今天聊|早上好)/.test(block)) return "开场定调";
  if (/(评论|弹幕|有人问|你们问|回复|答疑|讲到这里)/.test(block)) return "互动答疑";
  if (/(点赞|关注|灯牌|福袋|留资|私信|预约|进群|点个)/.test(block)) return "互动转化";
  if (/(风险|不构成投资建议|仅供参考|仓位|止损|控制风险)/.test(block)) return "风险提示";
  if (/(黄金|美股|A股|指数|板块|市场|宏观|资金|情绪|走势|成交量|题材)/.test(block)) return "行情观点";
  if (index === total - 1 && /(总结|收一下|最后|回到|结尾|今天就到这)/.test(block)) return "收口总结";
  return `章节 ${index + 1}`;
}

function extractTranscriptChapters(text) {
  const blocks = splitTranscriptBlocks(text).slice(0, 24);
  return blocks.map((block, index) => ({
    id: `chapter-${index + 1}`,
    order: index + 1,
    title: inferTranscriptChapterTitle(block, index, blocks.length),
    preview: block.slice(0, 72),
    text: block,
    charCount: block.length
  }));
}

// ── 行标识指纹 ───────────────────────────────────────────────────────────────
// 逐字稿 / 分析报告的 id 原本写成 `transcript-${Date.now()}`、`report-${...}-${Date.now()}`，
// 时间戳每次都变 → 后端虽然用的是 ON DUPLICATE KEY UPDATE，主键却永远撞不上，
// 于是「同一个主播的同一份逐字稿」每分析一次就新增一行：报告库曾积出 7 条同源报告，
// 逐字稿库也曾积出重复行。后端本来就是按 id 做 upsert 的，缺的只是一个稳定 id。
//
// 改用「正文内容指纹」作为行标识：同一份逐字稿 → 同一个 id → 命中 upsert 就地更新，
// 不同逐字稿 → 不同 id → 各自独立成行。
// 哈希前先剥掉全部空白字符：同一份稿子换个换行/缩进再入库不该被当成新稿子。
// （中文逐字稿里空白不承载语义，去掉不会把两篇不同的稿子误判成同一篇。）
function stableTextFingerprint(value) {
  const source = String(value || "").replace(/\s+/g, "");
  if (!source) return "";
  // FNV-1a 32 位：纯整数运算，跨浏览器/跨次运行结果一致
  let hash = 0x811c9dc5;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function extractTranscriptLibraryPayload(markdown) {
  const reportType = getSelectedReportType();
  if (!["anchorEvaluation", "newbieInterview"].includes(reportType)) return null;
  const transcriptText = String(mergeTextInputs(state.fileData.ts, els.tsText.value) || "").trim();
  if (!transcriptText) return null;
  const parsed = extractAnchorProfileFromMarkdown(markdown || "");
  const anchorName = parsed.anchorName || getCurrentEntityName(reportType) || (reportType === "newbieInterview" ? "未命名候选人" : "未命名主播");
  const transcriptFingerprint = stableTextFingerprint(transcriptText);
  return {
    id: `transcript-${transcriptFingerprint || Date.now()}`,
    anchorName,
    analyzedAt: new Date().toISOString(),
    reportType,
    institutionScene: reportType === "anchorEvaluation" ? (els.evaluationNotes?.value?.trim() || "") : (els.transcriptNotes?.value?.trim() || ""),
    liveTheme: reportType === "anchorEvaluation" ? getEvaluationNotesSummary() : (getTranscriptNotesSummary() || "新人面试分析"),
    sourceFileName: state.fileMeta.ts || "",
    transcriptText,
    chapters: extractTranscriptChapters(transcriptText)
  };
}

// ── 显示层主播名归一（逐字稿库 / 主播资料库 / 蒸馏库共用）─────────────────
// 入库时主播名直接取了文件名，形如「价值探路_20260629_音频」「旗帜鲜明_20260629_早场_音频」。
// 同一个主播的不同场次因此被拆成多组：价值探路 0622 / 0629 在列表里是两个主播。
// 这里只在展示层把日期、场次、介质这些噪声段剥掉，用来聚合和显示，不动数据库。
const TRANSCRIPT_NAME_NOISE = new Set([
  "音频", "视频", "原文", "转录", "转写", "录音", "录屏", "txt", "srt", "mp3", "mp4",
  "早场", "午场", "晚场", "上午场", "下午场", "夜场", "盘前", "盘中", "盘后", "加场"
]);

function splitAnchorDisplayName(rawName) {
  const source = String(rawName || "").trim();
  if (!source) return { base: "", sessionDate: "", raw: source };
  // 必须先把日期整体抠出来、再按分隔符切段 —— 否则 "2026-06-22" 会被 - 切成
  // 2026 / 06 / 22 三段，每段都认不出是日期，反倒留在名字里变成「XX_2026_06_22」。
  let sessionDate = "";
  const rest = source.replace(
    /(?:20\d{2}年\d{1,2}月\d{1,2}日(?:\d{1,2}时(?:\d{1,2}分)?(?:\d{1,2}秒)?)?|20\d{2}[-_.]\d{1,2}[-_.]\d{1,2}|20\d{6})/,
    (matched) => {
      if (!sessionDate) sessionDate = matched;
      return "_";
    }
  );
  const parts = rest.split(/[_\s\-—–]+/).filter(Boolean);
  const baseParts = [];
  for (const part of parts) {
    if (/^\d{6}$/.test(part)) {
      if (!sessionDate) sessionDate = part;
      continue;
    }
    if (TRANSCRIPT_NAME_NOISE.has(part.toLowerCase())) continue;
    baseParts.push(part);
  }
  // 全是噪声段（极端情况）时退回原名，别把名字削没了
  return {
    base: baseParts.join("_") || source,
    sessionDate,
    raw: source
  };
}

function getAnchorDisplayBase(rawName) {
  return splitAnchorDisplayName(rawName).base;
}

function getTranscriptSessionsOf(baseName) {
  return (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : [])
    .filter((item) => getAnchorDisplayBase(item.anchorName) === baseName);
}

// 逐字稿里每段发言都带「发言人   00:20」时间码，章节结构里也保留了它。
// 原来只渲染文字，时间信息白白丢掉；提取出来既能显示在章节卡上，
// 也能作为「点击章节跳到原文」的锚点（比按文本匹配稳得多）。
function extractChapterTimeCode(text) {
  const source = String(text || "");
  const patterns = [
    /发言人\s*(\d{1,2}:\d{2}(?::\d{2})?)/,
    /\[(\d{1,2}:\d{2}(?::\d{2})?)\]/,
    /(?:^|\s)(\d{1,2}:\d{2}:\d{2})(?=\s|$)/,
    /(?:^|\s)(\d{1,2}:\d{2})(?=\s)/
  ];
  for (const pattern of patterns) {
    const matched = source.match(pattern);
    if (matched?.[1]) return matched[1];
  }
  return "";
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 把逐字稿正文渲染成可定位、可高亮的 HTML。
// 逐行渲染（而不是整块 pre-wrap）是为了给带时间码的行打上 data-time，
// 章节点击时直接 querySelector 定位，不用做模糊文本匹配。
function buildTranscriptBodyHtml(text, keyword) {
  const raw = String(text || "");
  if (!raw) return { html: "", hits: 0 };
  const needle = String(keyword || "").trim();
  const lines = raw.replace(/\r/g, "").split("\n");
  let hits = 0;
  let timeSeq = 0;
  const html = lines.map((line) => {
    if (!line.trim()) return `<div class="ts-line-gap"></div>`;
    const timeMatch = line.match(/^\s*(?:发言人\s*)?(\d{1,2}:\d{2}(?::\d{2})?)\s*$/)
      || line.match(/发言人\s*(\d{1,2}:\d{2}(?::\d{2})?)/);
    // 时间码可能重复（多段都是 00:00 起头），只按值定位会跳错行。
    // 章节本来就是按原文顺序切出来的，所以额外记一个「第几个时间码」，
    // 定位时用序号而不是值，重复时间码也能跳准。
    let timeAttr = "";
    if (timeMatch?.[1]) {
      timeAttr = ` data-ts-time="${escapeHtml(timeMatch[1])}" data-ts-seq="${timeSeq}"`;
      timeSeq += 1;
    }
    let body = escapeHtml(line);
    if (needle) {
      const pattern = new RegExp(`(${escapeRegExp(needle)})`, "gi");
      body = body.replace(pattern, (matched) => {
        hits += 1;
        // body 已经过 escapeHtml，matched 里不可能带标签，直接包 mark 是安全的
        return `<mark class="ts-hit">${matched}</mark>`;
      });
    }
    return `<div class="ts-line"${timeAttr}>${body}</div>`;
  }).join("");
  return { html, hits };
}

function getDedupedTranscriptEntries(entries) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  const ordered = list.sort((a, b) => new Date(b?.analyzedAt || b?.updatedAt || 0) - new Date(a?.analyzedAt || a?.updatedAt || 0));
  const seen = new Set();
  const deduped = [];
  for (const item of ordered) {
    const transcriptKey = String(item?.transcriptText || "").replace(/\s+/g, " ").trim();
    const fallbackKey = [
      String(item?.anchorName || "").trim().toLowerCase(),
      String(item?.sourceFileName || "").trim().toLowerCase()
    ].join("::");
    const key = transcriptKey || fallbackKey;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

function renderTranscriptLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.transcriptLibraryCount.textContent = String(list.length);
  // 按去后缀的名字数主播：价值探路_20260622 / _20260629 算同一个主播
  const anchorCount = new Set(list.map((item) => getAnchorDisplayBase(item.anchorName)).filter(Boolean)).size;
  els.transcriptAnchorCount.textContent = String(anchorCount);
  const chapterCount = list.reduce((sum, item) => sum + (Array.isArray(item.chapters) ? item.chapters.length : 0), 0);
  els.transcriptChapterCount.textContent = String(chapterCount);
  els.transcriptLatestDate.textContent = list[0]?.analyzedAt ? formatDateTime(list[0].analyzedAt) : "—";
}

function renderTranscriptLibraryDetail(anchorTarget) {
  const anchorName = typeof anchorTarget === "string"
    ? anchorTarget
    : (getAnchorDisplayBase(anchorTarget?.anchorName) || "");
  if (!anchorName) {
    state.currentTranscriptEntryId = "";
    state.currentTranscriptAnchorName = "";
    els.transcriptLibraryDetailMeta.textContent = "未选择";
    els.transcriptLibraryDetail.innerHTML = `<div class="muted">暂无逐字稿，请先上传逐字稿并完成一次分析。</div>`;
    return;
  }
  state.currentTranscriptAnchorName = anchorName;
  // 同一个主播的不同场次（价值探路_20260622 / _20260629）在这里并成一份档案
  const anchorEntries = getTranscriptSessionsOf(anchorName)
    .slice()
    .sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0));
  const rawNameSet = new Set(anchorEntries.map((item) => String(item.anchorName || "")).filter(Boolean));
  const detailEntry = state.currentTranscriptEntryId
    ? (anchorEntries.find((item) => item.id === state.currentTranscriptEntryId) || null)
    : null;
  const chapters = Array.isArray(detailEntry?.chapters) ? detailEntry.chapters : [];
  els.transcriptLibraryDetailMeta.textContent = `${anchorName} · ${detailEntry ? formatDateTime(detailEntry.analyzedAt) : "已收起"}`;
  const transcriptListHtml = anchorEntries.map((item) => {
    const isActive = item.id === state.currentTranscriptEntryId;
    const sessionDate = splitAnchorDisplayName(item.anchorName).sessionDate;
    const charCount = String(item.transcriptText || "").length;
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openTranscriptRecord('${encodeURIComponent(item.id)}')">
        <div class="flex-1">
          <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(item.liveTheme || splitAnchorDisplayName(item.anchorName).raw || "逐字稿记录")}</div>
          <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(item.sourceFileName || "手动粘贴逐字稿")}</div>
          <div class="wrap-gap-sm-mt">
            ${sessionDate ? `<span class="eval-tag">${escapeHtml(sessionDate)}</span>` : ""}
            <span class="eval-tag">${escapeHtml(`${(charCount / 10000).toFixed(1)} 万字`)}</span>
            <span class="eval-tag">${escapeHtml(`${Array.isArray(item.chapters) ? item.chapters.length : 0} 章节`)}</span>
          </div>
        </div>
        <div style="text-align:right;">
          <div class="text-xs muted">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
        </div>
      </button>
    `;
  }).join("");
  els.transcriptLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div>
          <div style="font-size:18px;font-weight:600;">${escapeHtml(anchorName)}</div>
          <div class="muted text-sm mt-xs">共 ${anchorEntries.length} 份逐字稿记录${rawNameSet.size > 1 ? `，来自 ${rawNameSet.size} 个场次名（已合并显示）` : ""}，点击同一条可展开 / 收起。</div>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">名称归并</div><span class="panel-act">${rawNameSet.size > 1 ? `会对 ${rawNameSet.size} 个场次名逐个改名` : "改名后会同步合并主播资料与逐字稿"}</span></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <input class="inp" id="transcriptRenameInput" value="${escapeHtml(anchorName)}" placeholder="输入统一后的主播名称" style="flex:1;min-width:220px;" />
          <button class="btn btn-gold" id="transcriptRenameBtn" onclick="submitLibraryIdentityRename('transcript')">改名并合并</button>
        </div>
        ${rawNameSet.size > 1 ? `<div class="muted text-xs" style="margin-top:8px;line-height:1.6;">当前场次名：${[...rawNameSet].map((name) => escapeHtml(name)).join("、")}</div>` : ""}
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">逐字稿记录</div><span class="panel-act">${anchorEntries.length} 份</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:240px;overflow:auto;padding-right:4px;">${transcriptListHtml}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">逐字稿内容</div>
          <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
            ${detailEntry ? '<span class="panel-act" onclick="deleteTranscriptEntry()">删除当前逐字稿</span>' : ""}
            ${anchorEntries.length > 1 ? '<span class="panel-act" onclick="deleteTranscriptAnchorGroup()">删除这一组</span>' : ""}
            <span class="panel-act">${detailEntry ? `${formatDateTime(detailEntry.analyzedAt)} · 已展开` : "已收起"}</span>
          </div>
        </div>
        ${detailEntry ? (() => {
          const keyword = String(els.transcriptLibrarySearch?.value || "").trim();
          const body = buildTranscriptBodyHtml(detailEntry.transcriptText, keyword);
          return `
        <div class="ts-search-bar">
          ${keyword
            ? `<span class="ts-hit-count">正文命中 <b>${body.hits}</b> 处「${escapeHtml(keyword)}」</span>
               <span class="ts-hit-nav">
                 <button class="btn btn-outline btn-sm" onclick="jumpTranscriptHit(-1)">上一个</button>
                 <button class="btn btn-outline btn-sm" onclick="jumpTranscriptHit(1)">下一个</button>
               </span>`
            : `<span class="muted text-xs">在上方搜索框输入关键词，正文会自动高亮并支持逐个跳转。</span>`}
        </div>
        <div class="g2 ts-content-grid">
          <div class="panel" style="margin:0;">
            <div class="panel-hd"><div class="panel-title">逐字稿原文</div><span class="panel-act">${escapeHtml(String(detailEntry.transcriptText || "").length)} 字</span></div>
            <div class="ts-plain" id="transcriptPlainText">${body.html}</div>
          </div>
          <div class="panel" style="margin:0;">
            <div class="panel-hd"><div class="panel-title">章节结构</div><span class="panel-act">${chapters.length} 个章节 · 点击跳到原文</span></div>
            <div class="ts-chapter-list">
              ${chapters.length ? chapters.map((chapter, chapterIndex) => {
                const timeCode = extractChapterTimeCode(chapter.text || chapter.preview || "");
                return `
                <button type="button" class="ts-chapter"${timeCode ? ` onclick="scrollTranscriptToTime('${escapeHtml(timeCode)}', ${chapterIndex})"` : " disabled"}>
                  <div class="ts-chapter-hd">
                    <span class="ts-chapter-order">${escapeHtml(String(chapter.order || ""))}</span>
                    <span class="ts-chapter-title">${escapeHtml(chapter.title || `章节 ${chapter.order}`)}</span>
                    <span class="badge gray">${escapeHtml(timeCode || "—")}</span>
                  </div>
                  <div class="ts-chapter-preview">${escapeHtml((chapter.preview || chapter.text || "").slice(0, 68))}</div>
                </button>`;
              }).join("") : `<div class="muted">暂无章节结构。</div>`}
            </div>
          </div>
        </div>`;
        })() : `<div class="muted">点击上方任意一条逐字稿记录，查看原文和章节结构。</div>`}
      </div>
    </div>
  `;
}

function renderTranscriptLibraryList() {
  const keyword = String(els.transcriptLibrarySearch?.value || "").trim().toLowerCase();
  const entries = (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : []).filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.anchorName,
      item.liveTheme,
      item.sourceFileName,
      item.transcriptText
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderTranscriptLibraryStats(state.transcriptEntries);
  // 按「去后缀后的主播名」聚合：价值探路_20260622 / _20260629 会并到同一个主播下。
  const anchorGroups = Array.from(entries.reduce((map, item) => {
    const anchorName = getAnchorDisplayBase(item.anchorName) || "未命名主播";
    const group = map.get(anchorName);
    if (!group) {
      map.set(anchorName, {
        anchorName,
        latest: item,
        count: 1,
        chapterCount: Array.isArray(item.chapters) ? item.chapters.length : 0,
        charCount: String(item.transcriptText || "").length,
        rawNames: new Set([String(item.anchorName || "")])
      });
      return map;
    }
    group.count += 1;
    group.chapterCount += Array.isArray(item.chapters) ? item.chapters.length : 0;
    group.charCount += String(item.transcriptText || "").length;
    group.rawNames.add(String(item.anchorName || ""));
    if (new Date(item?.analyzedAt || 0) > new Date(group.latest?.analyzedAt || 0)) {
      group.latest = item;
    }
    return map;
  }, new Map()).values()).sort((a, b) => new Date(b.latest?.analyzedAt || 0) - new Date(a.latest?.analyzedAt || 0));
  if (!entries.length) {
    els.transcriptLibraryList.innerHTML = `<div class="muted">暂无匹配逐字稿。先去直播分析页上传逐字稿并跑一次分析。</div>`;
    if (!keyword) renderTranscriptLibraryDetail(getAnchorDisplayBase(state.transcriptEntries[0]?.anchorName) || "");
    return;
  }
  const activeAnchorName = state.currentTranscriptAnchorName || anchorGroups[0]?.anchorName || "";
  els.transcriptLibraryList.innerHTML = anchorGroups.map((group) => {
    const item = group.latest;
    const isActive = group.anchorName === activeAnchorName;
    // 副标题：liveTheme 基本都是空的，直接降级成真实元数据，别再摆一排「未填写主题」
    const theme = String(item.liveTheme || "").trim();
    const summary = theme || `${group.count} 场直播 · 共 ${group.chapterCount} 个章节`;
    const fileLabel = String(item.sourceFileName || "").replace(/\.(txt|srt|md|docx?)$/i, "") || "手动粘贴逐字稿";
    return `
    <button class="${libraryRowClass(isActive)}" onclick="openTranscriptEntry('${encodeURIComponent(item.id)}')">
      <div class="a-avatar">${escapeHtml((group.anchorName || "稿").slice(0, 1))}</div>
      <div class="library-card-main">
        <div class="library-card-head">
          <div class="library-card-title">${escapeHtml(group.anchorName)}</div>
          <div class="library-card-side">
            <div class="text-xs muted">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
          </div>
        </div>
        <div class="library-card-summary">${escapeHtml(summary)}</div>
        <div class="library-card-sub">${escapeHtml(fileLabel)} · ${escapeHtml(`${(group.charCount / 10000).toFixed(1)} 万字`)}</div>
        <div class="wrap-gap-sm-mt">
          ${theme ? `<span class="eval-tag">${escapeHtml(theme)}</span>` : ""}
          <span class="eval-tag">${escapeHtml(`${group.count} 份`)}</span>
          ${group.rawNames.size > 1 ? `<span class="eval-tag">${escapeHtml(`${group.rawNames.size} 个场次名`)}</span>` : ""}
        </div>
      </div>
    </button>
  `;
  }).join("");
  renderTranscriptLibraryDetail(activeAnchorName);
}

function buildDistillLibraryEntries() {
  // 同样按归一后的主播名聚合：一个主播的多个场次合成一份蒸馏档案，
  // 画像取最新的那一场，逐字稿全部保留。
  const profileMap = new Map();
  (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : []).forEach((raw) => {
    const profile = hydrateAnchorProfile(raw);
    const name = profile.anchorDisplayName || String(profile?.anchorName || "").trim();
    if (!name) return;
    const existing = profileMap.get(name);
    const at = String(profile.latestAnalyzedAt || profile.snapshots?.slice(-1)[0]?.analyzedAt || "");
    if (!existing || at > existing.at) profileMap.set(name, { profile, at });
  });
  const transcriptMap = new Map();
  (Array.isArray(state.transcriptEntries) ? state.transcriptEntries : []).forEach((entry) => {
    const name = getAnchorDisplayBase(entry?.anchorName);
    if (!name) return;
    const list = transcriptMap.get(name) || [];
    list.push(entry);
    transcriptMap.set(name, list);
  });
  const allNames = [...new Set([...profileMap.keys(), ...transcriptMap.keys()])];
  return allNames.map((anchorName) => {
    const profile = profileMap.get(anchorName)?.profile || null;
    const transcripts = (transcriptMap.get(anchorName) || []).slice().sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0));
    const reports = (Array.isArray(profile?.snapshots) ? profile.snapshots : []).slice().reverse();
    const latestAt = [
      profile?.latestAnalyzedAt,
      reports[0]?.analyzedAt,
      transcripts[0]?.analyzedAt
    ].filter(Boolean).sort().slice(-1)[0] || "";
    return {
      anchorName,
      profile,
      transcripts,
      reports,
      transcriptCount: transcripts.length,
      reportCount: reports.length,
      latestAt,
      coreSummary: profile?.coreSummary || extractSnapshotConclusion(reports[0]?.markdown || ""),
      contentSchool: profile?.contentSchool || "",
      complianceLevel: profile?.complianceLevel || reports[0]?.complianceLevel || "",
      tags: Array.isArray(profile?.tags) ? profile.tags : [],
      liveTheme: reports[0]?.liveTheme || transcripts[0]?.liveTheme || ""
    };
  }).sort((a, b) => String(b.latestAt || "").localeCompare(String(a.latestAt || "")));
}

function renderDistillLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.distillAnchorCount.textContent = String(list.length);
  els.distillTranscriptCount.textContent = String(list.reduce((sum, item) => sum + (item.transcriptCount || 0), 0));
  els.distillReportCount.textContent = String(list.reduce((sum, item) => sum + (item.reportCount || 0), 0));
  els.distillLatestDate.textContent = list[0]?.latestAt ? formatDateTime(list[0].latestAt) : "—";
}

function renderDistillLibraryDetail(anchorName) {
  const safeAnchorName = String(anchorName || "").trim();
  const entries = buildDistillLibraryEntries();
  const selected = entries.find((item) => item.anchorName === safeAnchorName) || null;
  if (!selected) {
    state.currentDistillAnchorName = "";
    state.currentDistillTranscriptId = "";
    state.currentDistillSnapshotKey = "";
    els.distillLibraryDetailMeta.textContent = "未选择";
    els.distillLibraryDetail.innerHTML = `
      <div class="col-gap-base">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">蒸馏操作</div><span class="panel-act">先选择主播后启用</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn btn-outline text-sm pad-sm" disabled>导出蒸馏包 HTML</button>
            <button class="btn btn-outline text-sm pad-sm" disabled>导出蒸馏包 PDF</button>
            <button class="btn btn-gold text-sm pad-sm" disabled>AI 蒸馏总结</button>
          </div>
          <div class="muted" style="font-size:12px;line-height:1.8;margin-top:10px;">先从左侧选择一个主播，系统会读取本地已保存的历史逐字稿与历史融合报告，然后这里会显示可点击操作。</div>
        </div>
      </div>
    `;
    return;
  }
  const distillInsight = state.currentDistillInsights[selected.anchorName] || null;
  state.currentDistillAnchorName = selected.anchorName;
  const activeTranscript = state.currentDistillTranscriptId
    ? (selected.transcripts.find((item) => item.id === state.currentDistillTranscriptId) || null)
    : null;
  const defaultTranscript = activeTranscript || selected.transcripts[0] || null;
  const activeReport = state.currentDistillSnapshotKey
    ? (selected.reports.find((item) => `${item.analyzedAt || ""}-${item.reportType || ""}` === state.currentDistillSnapshotKey) || null)
    : null;
  const defaultReport = activeReport || selected.reports[0] || null;
  if (activeTranscript) {
    state.currentDistillTranscriptId = activeTranscript.id;
  } else if (!state.currentDistillTranscriptId && defaultTranscript) {
    state.currentDistillTranscriptId = defaultTranscript.id;
  }
  if (activeReport) {
    state.currentDistillSnapshotKey = `${activeReport.analyzedAt || ""}-${activeReport.reportType || ""}`;
  } else if (!state.currentDistillSnapshotKey && defaultReport) {
    state.currentDistillSnapshotKey = `${defaultReport.analyzedAt || ""}-${defaultReport.reportType || ""}`;
  }
  els.distillLibraryDetailMeta.textContent = `${selected.anchorName} · ${formatDateTime(selected.latestAt)}`;
  const transcriptCards = selected.transcripts.length
    ? selected.transcripts.map((item) => {
        const isActive = item.id === state.currentDistillTranscriptId;
        return `
          <button class="${libraryRowClass(isActive)}" onclick="openDistillTranscript('${encodeURIComponent(selected.anchorName)}','${encodeURIComponent(item.id)}')">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(item.liveTheme || item.sourceFileName || "逐字稿记录")}</div>
                <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(item.sourceFileName || "手动粘贴逐字稿")}</div>
                <div style="font-size:12px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(`${String(item.transcriptText || "").length} 字 · ${(Array.isArray(item.chapters) ? item.chapters.length : 0)} 章节`)}</div>
              </div>
              <div style="font-size:11px;color:var(--color-text-2);white-space:nowrap;">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
            </div>
          </button>
        `;
      }).join("")
    : `<div class="muted">暂无历史逐字稿。</div>`;
  const reportCards = selected.reports.length
    ? selected.reports.map((item) => {
        const reportKey = `${item.analyzedAt || ""}-${item.reportType || ""}`;
        const isActive = reportKey === state.currentDistillSnapshotKey;
        return `
          <button class="${libraryRowClass(isActive)}" onclick="openDistillReport('${encodeURIComponent(selected.anchorName)}','${encodeURIComponent(reportKey)}')">
            <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
              <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(REPORT_TYPE_META[item.reportType]?.title || item.reportType || "融合报告")}</div>
                <div style="font-size:13px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(extractSnapshotConclusion(item.markdown))}</div>
                <div class="wrap-gap-sm-mt">
                  <span class="eval-tag">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "未识别等级")}</span>
                  ${item.liveTheme ? `<span class="eval-tag">${escapeHtml(item.liveTheme)}</span>` : ""}
                </div>
              </div>
              <div style="font-size:11px;color:var(--color-text-2);white-space:nowrap;">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
            </div>
          </button>
        `;
      }).join("")
    : `<div class="muted">暂无历史融合报告。</div>`;
  const transcriptPreview = defaultTranscript
    ? `
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">逐字稿预览</div><span class="panel-act">${escapeHtml(formatDateTime(defaultTranscript.analyzedAt))}</span></div>
        <div style="font-size:12px;color:var(--color-text-1);margin-bottom:10px;line-height:1.7;">${escapeHtml(defaultTranscript.sourceFileName || "手动粘贴逐字稿")}</div>
        <div style="white-space:pre-wrap;line-height:1.8;font-size:13px;color:var(--color-text-0);max-height:300px;overflow:auto;">${escapeHtml(defaultTranscript.transcriptText || "")}</div>
      </div>
    `
    : `<div class="panel m-0"><div class="muted">暂无逐字稿可预览。</div></div>`;
  const reportPreview = defaultReport?.markdown
    ? `
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">融合报告预览</div><span class="panel-act">${escapeHtml(REPORT_TYPE_META[defaultReport.reportType]?.title || defaultReport.reportType || "报告")}</span></div>
        <div>${buildReportShellHtml(defaultReport.markdown, {
          title: `${selected.anchorName} · 历史融合报告`,
          timestamp: new Date(defaultReport.analyzedAt || Date.now()).toLocaleString("zh-CN"),
          model: defaultReport.aiMeta?.providerLabel
            ? `${defaultReport.aiMeta.providerLabel} / ${defaultReport.aiMeta.model}`
            : (defaultReport.aiMeta?.model || "后台路由"),
          badges: [
            "本地历史沉淀",
            `生成时间 ${new Date(defaultReport.analyzedAt || Date.now()).toLocaleString("zh-CN")}`
          ]
        })}</div>
      </div>
    `
    : `<div class="panel m-0"><div class="muted">暂无历史融合报告可预览。</div></div>`;
  els.distillLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">蒸馏操作</div><span class="panel-act">${escapeHtml(selected.anchorName)}</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <button class="btn btn-outline text-sm pad-sm" onclick="exportCurrentDistillPackage('html')">导出蒸馏包 HTML</button>
          <button class="btn btn-outline text-sm pad-sm" onclick="exportCurrentDistillPackage('pdf')">导出蒸馏包 PDF</button>
          <button class="btn btn-gold text-sm pad-sm" onclick="runCurrentDistillInsight()" ${distillInsight?.loading ? "disabled" : ""}>${distillInsight?.loading ? "AI 蒸馏中..." : "AI 蒸馏总结"}</button>
        </div>
      </div>
      <div>
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="font-size:18px;font-weight:600;margin-bottom:6px;">${escapeHtml(selected.anchorName)}</div>
            <div class="muted" style="font-size:12px;line-height:1.8;">${escapeHtml(selected.coreSummary || "暂无画像总结")} · ${escapeHtml(selected.contentSchool || "未识别流派")} · ${escapeHtml(normalizeComplianceLevelLabel(selected.complianceLevel) || "未识别合规等级")}</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <span class="eval-tag">${escapeHtml(`${selected.transcriptCount} 份逐字稿`)}</span>
            <span class="eval-tag">${escapeHtml(`${selected.reportCount} 份融合报告`)}</span>
          </div>
        </div>
      </div>
      <div class="eval-tag-row" style="display:flex;">${(selected.tags || []).slice(0, 10).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("") || '<span class="muted">暂无标签</span>'}</div>
      <div class="g2" style="margin:0;align-items:start;">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">历史逐字稿</div><span class="panel-act">${selected.transcriptCount} 份</span></div>
          <div style="display:flex;flex-direction:column;gap:10px;max-height:260px;overflow:auto;padding-right:4px;">${transcriptCards}</div>
        </div>
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">历史融合报告</div><span class="panel-act">${selected.reportCount} 份</span></div>
          <div style="display:flex;flex-direction:column;gap:10px;max-height:260px;overflow:auto;padding-right:4px;">${reportCards}</div>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">AI 蒸馏总结</div>
          <div style="display:flex;align-items:center;gap:12px;">
            ${distillInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentDistillInsight('html')">HTML</span>` : ""}
            ${distillInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentDistillInsight('pdf')">PDF</span>` : ""}
            ${distillInsight?.createdAt ? `<span class="panel-act">${escapeHtml(formatDateTime(distillInsight.createdAt))}</span>` : ""}
          </div>
        </div>
        ${distillInsight?.markdown
          ? `<div>${buildReportShellHtml(distillInsight.markdown, {
              title: `${selected.anchorName} · 主播蒸馏总结`,
              timestamp: new Date(distillInsight.createdAt || Date.now()).toLocaleString("zh-CN"),
              model: distillInsight.aiMeta?.providerLabel
                ? `${distillInsight.aiMeta.providerLabel} / ${distillInsight.aiMeta.model}`
                : (distillInsight.aiMeta?.model || "后台路由"),
              badges: [
                "主播蒸馏总结",
                `生成时间 ${new Date(distillInsight.createdAt || Date.now()).toLocaleString("zh-CN")}`
              ]
            })}</div>`
          : `<div class="muted">${escapeHtml(distillInsight?.error || "点击右上角按钮，基于本地主播历史逐字稿和历史融合报告生成一段主播蒸馏总结。")}</div>`}
      </div>
      ${transcriptPreview}
      ${reportPreview}
    </div>
  `;
}

function renderDistillLibrary() {
  const keyword = String(els.distillLibrarySearch?.value || "").trim().toLowerCase();
  const allEntries = buildDistillLibraryEntries();
  renderDistillLibraryStats(allEntries);
  const entries = allEntries.filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.anchorName,
      item.coreSummary,
      item.contentSchool,
      item.complianceLevel,
      item.liveTheme,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  if (!entries.length) {
    els.distillLibraryList.innerHTML = `<div class="muted">暂无匹配主播。先完成至少一次分析并保存逐字稿或主播画像。</div>`;
    if (!keyword) renderDistillLibraryDetail("");
    return;
  }
  const activeAnchorName = entries.some((item) => item.anchorName === state.currentDistillAnchorName)
    ? state.currentDistillAnchorName
    : (entries[0]?.anchorName || "");
  els.distillLibraryList.innerHTML = entries.map((item) => {
    const isActive = item.anchorName === activeAnchorName;
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openDistillAnchor('${encodeURIComponent(item.anchorName)}')">
        <div class="a-avatar">${escapeHtml((item.anchorName || "蒸").slice(0, 1))}</div>
        <div class="library-card-main">
          <div class="library-card-head">
            <div class="library-card-title">${escapeHtml(item.anchorName)}</div>
            <div class="library-card-side">
              <div class="mono gold" style="font-size:13px;font-weight:700;">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "—")}</div>
              <div class="text-xs muted">${escapeHtml(formatDateTime(item.latestAt))}</div>
            </div>
          </div>
          <div class="library-card-summary">${escapeHtml(item.coreSummary || item.contentSchool || "暂无蒸馏摘要")}</div>
          <div class="library-card-sub">${escapeHtml(item.liveTheme || "未填写主题")}</div>
          <div class="wrap-gap-sm-mt">
            <span class="eval-tag">${escapeHtml(`${item.transcriptCount} 份逐字稿`)}</span>
            <span class="eval-tag">${escapeHtml(`${item.reportCount} 份融合报告`)}</span>
          </div>
        </div>
      </button>
    `;
  }).join("");
  renderDistillLibraryDetail(activeAnchorName);
}

function openDistillAnchor(anchorName) {
  const safeAnchorName = decodeURIComponent(String(anchorName || ""));
  if (state.currentDistillAnchorName === safeAnchorName) {
    state.currentDistillAnchorName = "";
    state.currentDistillTranscriptId = "";
    state.currentDistillSnapshotKey = "";
    renderDistillLibrary();
    return;
  }
  state.currentDistillAnchorName = safeAnchorName;
  state.currentDistillTranscriptId = "";
  state.currentDistillSnapshotKey = "";
  renderDistillLibrary();
}

function openDistillTranscript(anchorName, transcriptId) {
  state.currentDistillAnchorName = decodeURIComponent(String(anchorName || ""));
  const nextId = decodeURIComponent(String(transcriptId || ""));
  state.currentDistillTranscriptId = state.currentDistillTranscriptId === nextId ? "" : nextId;
  renderDistillLibrary();
}

function openDistillReport(anchorName, reportKey) {
  state.currentDistillAnchorName = decodeURIComponent(String(anchorName || ""));
  const nextKey = decodeURIComponent(String(reportKey || ""));
  state.currentDistillSnapshotKey = state.currentDistillSnapshotKey === nextKey ? "" : nextKey;
  renderDistillLibrary();
}

function getCurrentDistillEntry() {
  const anchorName = String(state.currentDistillAnchorName || "").trim();
  if (!anchorName) return null;
  return buildDistillLibraryEntries().find((item) => item.anchorName === anchorName) || null;
}

function getCurrentDistillPackageHtml() {
  const entry = getCurrentDistillEntry();
  if (!entry) return "";
  const transcriptBlocks = entry.transcripts.map((item, index) => `
    <section class="panel" style="margin:0 0 16px 0;">
      <div class="panel-hd">
        <div class="panel-title">逐字稿 ${index + 1} · ${escapeHtml(item.liveTheme || item.sourceFileName || "逐字稿记录")}</div>
        <span class="panel-act">${escapeHtml(formatDateTime(item.analyzedAt))}</span>
      </div>
      <div style="font-size:12px;color:var(--color-text-1);margin-bottom:10px;line-height:1.7;">${escapeHtml(item.sourceFileName || "手动粘贴逐字稿")}</div>
      <div style="white-space:pre-wrap;line-height:1.8;font-size:13px;color:var(--color-text-0);">${escapeHtml(item.transcriptText || "")}</div>
    </section>
  `).join("");
  const reportBlocks = entry.reports.map((item, index) => buildReportShellHtml(item.markdown || "", {
    title: `${entry.anchorName} · 历史融合报告 ${index + 1}`,
    timestamp: new Date(item.analyzedAt || Date.now()).toLocaleString("zh-CN"),
    model: item.aiMeta?.providerLabel
      ? `${item.aiMeta.providerLabel} / ${item.aiMeta.model}`
      : (item.aiMeta?.model || "后台路由"),
    badges: [
      REPORT_TYPE_META[item.reportType]?.title || item.reportType || "融合报告",
      `生成时间 ${new Date(item.analyzedAt || Date.now()).toLocaleString("zh-CN")}`
    ]
  })).join("<div style=\"height:20px;\"></div>");
  const shell = `
    <div style="display:flex;flex-direction:column;gap:20px;">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">主播蒸馏包概览</div><span class="panel-act">${escapeHtml(formatDateTime(entry.latestAt))}</span></div>
        <div style="font-size:13px;color:var(--color-text-1);line-height:1.9;">
          主播：${escapeHtml(entry.anchorName)}<br>
          画像总结：${escapeHtml(entry.coreSummary || "暂无")}<br>
          主流派：${escapeHtml(entry.contentSchool || "未识别")}<br>
          合规等级：${escapeHtml(normalizeComplianceLevelLabel(entry.complianceLevel) || "未识别")}<br>
          本地逐字稿：${escapeHtml(String(entry.transcriptCount))} 份<br>
          本地融合报告：${escapeHtml(String(entry.reportCount))} 份
        </div>
        <div class="eval-tag-row" style="display:flex;margin-top:12px;">${(entry.tags || []).slice(0, 16).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("") || '<span class="muted">暂无标签</span>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">历史逐字稿</div><span class="panel-act">${entry.transcriptCount} 份</span></div>
        ${transcriptBlocks || '<div class="muted">暂无逐字稿</div>'}
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">历史融合报告</div><span class="panel-act">${entry.reportCount} 份</span></div>
        ${reportBlocks || '<div class="muted">暂无融合报告</div>'}
      </div>
    </div>
  `;
  return wrapExportDocument(`${entry.anchorName} · 主播蒸馏包`, shell);
}

async function exportCurrentDistillPackage(kind) {
  const entry = getCurrentDistillEntry();
  if (!entry) {
    showToast("请先选择一个主播");
    return;
  }
  const html = getCurrentDistillPackageHtml();
  if (!html) {
    showToast("当前没有可导出的蒸馏内容");
    return;
  }
  const base = `${String(entry.anchorName || "anchor-distill").replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "anchor-distill"}-distill-package`;
  if (kind === "html") {
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${base}.html`);
    showToast("主播蒸馏包 HTML 下载成功");
    return;
  }
  try {
    showToast("正在生成主播蒸馏包 PDF...");
    const response = await apiFetch("/api/export-report-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html, fileName: base })
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "PDF 导出失败");
    }
    const blob = await response.blob();
    downloadBlob(blob, `${base}.pdf`);
    showToast("主播蒸馏包 PDF 下载成功");
  } catch (error) {
    showToast(error.message || "PDF 导出失败");
  }
}

async function runCurrentDistillInsight() {
  const entry = getCurrentDistillEntry();
  if (!entry) {
    showToast("请先选择一个主播");
    return;
  }
  if (!entry.transcripts.length && !entry.reports.length) {
    showToast("当前主播还没有可用于蒸馏的历史内容");
    return;
  }
  try {
    state.currentDistillInsights[entry.anchorName] = {
      ...(state.currentDistillInsights[entry.anchorName] || {}),
      loading: true,
      error: ""
    };
    renderDistillLibraryDetail(entry.anchorName);
    const transcriptPayload = entry.transcripts.slice(0, 4).flatMap((item, index) => [
      `逐字稿 ${index + 1}：${item.liveTheme || item.sourceFileName || "逐字稿记录"} / ${formatDateTime(item.analyzedAt)}`,
      String(item.transcriptText || "").slice(0, 5000),
      ""
    ]);
    const reportPayload = entry.reports.slice(0, 4).flatMap((item, index) => [
      `融合报告 ${index + 1}：${REPORT_TYPE_META[item.reportType]?.title || item.reportType || "融合报告"} / ${formatDateTime(item.analyzedAt)}`,
      item.markdown || "",
      ""
    ]);
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你是一名主播孵化平台的内容策略专家。请基于同一主播的历史逐字稿与历史融合报告，蒸馏出其稳定人设、常用结构、表达风格、风险点、可复用优势和下一步训练方向。结论必须具体、可执行，不要重复粘贴原文。",
        userPrompt: [
          `请对主播 ${entry.anchorName} 做历史蒸馏总结。`,
          "",
          "输出要求：",
          "1. 先给出一句不超过40字的主播总判断。",
          "2. 再输出五部分：稳定人设、常用结构、可复用优势、主要风险点、下一步训练建议。",
          "3. 每一部分尽量给出简洁条目，不要重复整段报告原文。",
          "4. 不要输出代码块。",
          "",
          `当前已沉淀逐字稿 ${entry.transcriptCount} 份，融合报告 ${entry.reportCount} 份。`,
          "",
          "历史逐字稿：",
          ...transcriptPayload,
          "历史融合报告：",
          ...reportPayload
        ].join("\n")
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "主播蒸馏总结生成失败");
    state.currentDistillInsights[entry.anchorName] = {
      loading: false,
      markdown: sanitizeProgressInsightMarkdown(payload.markdown),
      aiMeta: payload.aiMeta || null,
      createdAt: new Date().toISOString()
    };
    showToast("主播蒸馏总结已生成");
  } catch (error) {
    state.currentDistillInsights[entry.anchorName] = {
      ...(state.currentDistillInsights[entry.anchorName] || {}),
      loading: false,
      error: error.message || "主播蒸馏总结生成失败"
    };
    showToast(error.message || "主播蒸馏总结生成失败");
  } finally {
    renderDistillLibraryDetail(entry.anchorName);
  }
}

function getCurrentDistillInsightExportHtml() {
  const entry = getCurrentDistillEntry();
  if (!entry) return "";
  const insight = state.currentDistillInsights[entry.anchorName] || null;
  if (!insight?.markdown) return "";
  const reportHtml = buildReportShellHtml(insight.markdown, {
    title: `${entry.anchorName} · 主播蒸馏总结`,
    timestamp: new Date(insight.createdAt || Date.now()).toLocaleString("zh-CN"),
    model: insight.aiMeta?.providerLabel
      ? `${insight.aiMeta.providerLabel} / ${insight.aiMeta.model}`
      : (insight.aiMeta?.model || "后台路由"),
    badges: [
      "主播蒸馏总结",
      `生成时间 ${new Date(insight.createdAt || Date.now()).toLocaleString("zh-CN")}`
    ]
  });
  return wrapExportDocument(`${entry.anchorName} · 主播蒸馏总结`, reportHtml);
}

async function exportCurrentDistillInsight(kind) {
  const entry = getCurrentDistillEntry();
  const insight = entry ? state.currentDistillInsights[entry.anchorName] || null : null;
  const html = getCurrentDistillInsightExportHtml();
  if (!entry || !insight?.markdown || !html) {
    showToast("请先生成主播蒸馏总结");
    return;
  }
  const base = `${String(entry.anchorName || "anchor-distill").replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "anchor-distill"}-distill-summary-${new Date(insight.createdAt || Date.now()).toISOString().replace(/[:T]/g, "-").slice(0, 16)}`;
  if (kind === "html") {
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${base}.html`);
    showToast("主播蒸馏总结 HTML 下载成功");
    return;
  }
  try {
    showToast("正在生成主播蒸馏总结 PDF...");
    const response = await apiFetch("/api/export-report-pdf", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ html, fileName: base })
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "PDF 导出失败");
    }
    const blob = await response.blob();
    downloadBlob(blob, `${base}.pdf`);
    showToast("主播蒸馏总结 PDF 下载成功");
  } catch (error) {
    showToast(error.message || "PDF 导出失败");
  }
}

function openTranscriptEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const entry = state.transcriptEntries.find((item) => item.id === safeId) || null;
  // 用去后缀后的主播名做选中态，这样同一主播的多个场次点进去是同一份档案
  const anchorName = getAnchorDisplayBase(entry?.anchorName) || "";
  if (state.currentTranscriptAnchorName === anchorName && !state.currentTranscriptEntryId) {
    state.currentTranscriptAnchorName = "";
    state.currentTranscriptEntryId = "";
    renderTranscriptLibraryList();
    renderTranscriptLibraryDetail("");
    return;
  }
  state.currentTranscriptAnchorName = anchorName;
  state.currentTranscriptEntryId = "";
  resetTranscriptHitCursor();
  renderTranscriptLibraryList();
  renderTranscriptLibraryDetail(anchorName);
}

// 章节点击 → 跳到正文对应位置。优先按「第几个时间码」定位（seq 是渲染时按原文
// 顺序打上的序号，跟章节顺序一致），同名时间码也不会跳错行；拿不到再退回按值找。
function scrollTranscriptToTime(timeCode, seq) {
  const root = document.getElementById("transcriptPlainText");
  const safeCode = String(timeCode || "").trim();
  if (!root || !safeCode) return;
  const safeSeq = Number.isFinite(Number(seq)) ? Number(seq) : -1;
  const escaped = safeCode.replace(/["\\]/g, "");
  let target = null;
  if (safeSeq >= 0) {
    target = root.querySelector(`[data-ts-seq="${safeSeq}"]`);
    // 序号对不上（章节数和原文时间码行数不一致）时，校验一下时间码是否也对得上
    if (target && target.getAttribute("data-ts-time") !== escaped) target = null;
  }
  if (!target) target = root.querySelector(`[data-ts-time="${escaped}"]`);
  if (!target) {
    showToast(`原文里没找到 ${safeCode} 这个时间点`);
    return;
  }
  root.querySelectorAll(".ts-line.is-focused").forEach((el) => el.classList.remove("is-focused"));
  target.classList.add("is-focused");
  target.scrollIntoView({ block: "center", behavior: "smooth" });
}

function resetTranscriptHitCursor() {
  state.transcriptHitCursor = -1;
}

function jumpTranscriptHit(delta) {
  const marks = Array.from(document.querySelectorAll("#transcriptPlainText mark.ts-hit"));
  if (!marks.length) {
    showToast("正文里没有命中位置");
    return;
  }
  const step = Number(delta || 1);
  const next = ((state.transcriptHitCursor + step) % marks.length + marks.length) % marks.length;
  state.transcriptHitCursor = next;
  marks.forEach((mark, index) => mark.classList.toggle("is-current", index === next));
  marks[next].scrollIntoView({ block: "center", behavior: "smooth" });
}

function openTranscriptRecord(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  state.currentTranscriptEntryId = state.currentTranscriptEntryId === safeId ? "" : safeId;
  const anchorName = state.currentTranscriptAnchorName || "";
  renderTranscriptLibraryList();
  renderTranscriptLibraryDetail(anchorName);
}

async function loadTranscriptLibrary() {
  try {
    const response = await apiFetch("/api/transcript-library");
    const payload = await response.json();
    state.transcriptEntries = getDedupedTranscriptEntries(payload.entries);
    renderTranscriptLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.transcriptLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "逐字稿库加载失败")}</div>`;
    renderTranscriptLibraryDetail(null);
  }
}

async function saveCurrentTranscriptToLibrary(markdown) {
  const entry = extractTranscriptLibraryPayload(markdown);
  if (!entry) return;
  try {
    const response = await apiFetch("/api/transcript-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entry })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "逐字稿入库失败");
    state.transcriptEntries = getDedupedTranscriptEntries(payload.entries);
    renderTranscriptLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    console.warn("transcript-library-save-failed", error);
  }
}

async function deleteTranscriptEntry() {
  const entryId = String(state.currentTranscriptEntryId || "").trim();
  if (!entryId) {
    showToast("请先展开一条逐字稿记录");
    return;
  }
  if (!window.confirm("确认删除当前这条逐字稿记录？")) return;
  try {
    const response = await apiFetch("/api/transcript-library", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: entryId })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "删除逐字稿失败");
    state.transcriptEntries = getDedupedTranscriptEntries(payload.entries);
    const stillExists = state.transcriptEntries.some(
      (item) => getAnchorDisplayBase(item.anchorName) === state.currentTranscriptAnchorName
    );
    state.currentTranscriptEntryId = "";
    if (!stillExists) state.currentTranscriptAnchorName = "";
    renderTranscriptLibraryList();
    updateAdminDashboardSummary();
    showToast("逐字稿已删除");
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteTranscriptAnchorGroup() {
  const baseName = String(state.currentTranscriptAnchorName || "").trim();
  const sessions = getTranscriptSessionsOf(baseName);
  if (!baseName || !sessions.length) {
    showToast("请先选择一组逐字稿");
    return;
  }
  // 一个主播可能对应多个原始场次名（价值探路_20260622 / _20260629），
  // 删除接口是按精确 anchor_name 删的，所以这里要逐个原名删干净。
  const rawNames = [...new Set(sessions.map((item) => String(item.anchorName || "")).filter(Boolean))];
  const hint = rawNames.length > 1 ? `（含 ${rawNames.length} 个场次名）` : "";
  if (!window.confirm(`确认删除“${baseName}”下面的全部 ${sessions.length} 份逐字稿？${hint}`)) return;
  try {
    let payload = null;
    for (const rawName of rawNames) {
      const response = await apiFetch("/api/transcript-library", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anchorName: rawName })
      });
      payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "删除逐字稿分组失败");
    }
    state.transcriptEntries = getDedupedTranscriptEntries(payload?.entries || []);
    state.currentTranscriptEntryId = "";
    state.currentTranscriptAnchorName = "";
    renderTranscriptLibraryList();
    updateAdminDashboardSummary();
    showToast(`已删除 ${sessions.length} 份逐字稿${hint}`);
  } catch (error) {
    showToast(error.message);
  }
}

function setLibraryIdentityRenameLoading(kind, loading) {
  const button = document.getElementById(kind === "anchor" ? "anchorRenameBtn" : "transcriptRenameBtn");
  if (!button) return;
  button.disabled = loading;
  button.textContent = loading ? "合并中..." : "改名并合并";
}

async function renameLibraryIdentity(fromName, toName) {
  const sourceName = String(fromName || "").trim();
  const targetName = String(toName || "").trim();
  if (!sourceName || !targetName) {
    throw new Error("请先填写统一后的主播名称");
  }
  const response = await apiFetch("/api/library-identity", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fromName: sourceName,
      toName: targetName
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "改名并档失败");
  state.anchorProfiles = Array.isArray(payload.profiles) ? payload.profiles : state.anchorProfiles;
  state.transcriptEntries = Array.isArray(payload.entries) ? getDedupedTranscriptEntries(payload.entries) : state.transcriptEntries;
  state.customerEntries = Array.isArray(payload.customers) ? payload.customers : state.customerEntries;
  const mergedProfile = state.anchorProfiles.find((item) => String(item.anchorName || "").trim() === targetName) || payload.profile || null;
  state.currentAnchorProfileId = mergedProfile?.id || state.currentAnchorProfileId;
  state.currentAnchorSnapshotKey = "";
  state.currentTranscriptAnchorName = targetName;
  state.currentTranscriptEntryId = "";
  renderAnchorLibraryList();
  renderTranscriptLibraryList();
  renderCustomerLibraryList();
  updateAdminDashboardSummary();
  return payload;
}

async function submitLibraryIdentityRename(kind) {
  const input = document.getElementById(kind === "anchor" ? "anchorRenameInput" : "transcriptRenameInput");
  const currentProfile = kind === "anchor"
    ? (state.anchorProfiles.map(hydrateAnchorProfile).find((item) => item.id === state.currentAnchorProfileId) || null)
    : null;
  const currentName = kind === "anchor"
    ? String(currentProfile?.anchorName || "").trim()
    : String(state.currentTranscriptAnchorName || "").trim();
  const nextName = String(input?.value || "").trim();
  try {
    setLibraryIdentityRenameLoading(kind, true);
    if (kind === "anchor") {
      // 列表按归一后的名字聚合了多个场次，但改名接口是按精确原始名改的，
      // 所以同主播的所有场次名都要改，否则改完只有一个场次跟过来。
      const baseName = currentProfile?.anchorDisplayName || currentName;
      const rawNames = [...new Set(
        getAnchorProfilesOf(baseName).map((item) => String(item.anchorName || "")).filter(Boolean)
      )];
      if (!rawNames.length) rawNames.push(currentName);
      for (const rawName of rawNames) {
        await renameLibraryIdentity(rawName, nextName);
      }
      showToast(rawNames.length > 1
        ? `已将 ${rawNames.length} 个场次名统一为 ${nextName}`
        : `已统一为 ${nextName}`);
    } else if (kind === "transcript") {
      // 显示层把「价值探路_20260622 / _20260629」并成了一个主播，
      // 改名接口是按精确原始名改的，所以这里要把同组所有原始名都改一遍，
      // 否则改完只有一个场次跟过来，另一个还挂在旧名下。
      const rawNames = [...new Set(
        getTranscriptSessionsOf(currentName).map((item) => String(item.anchorName || "")).filter(Boolean)
      )];
      if (!rawNames.length) rawNames.push(currentName);
      let lastPayload = null;
      for (const rawName of rawNames) {
        lastPayload = await renameLibraryIdentity(rawName, nextName);
      }
      showToast(rawNames.length > 1
        ? `已将 ${rawNames.length} 个场次名统一为 ${nextName}`
        : `已统一为 ${nextName}`);
      void lastPayload;
    } else {
      const payload = await renameLibraryIdentity(currentName, nextName);
      showToast(`已统一为 ${payload.newName || payload.targetName || nextName}`);
    }
  } catch (error) {
    showToast(error.message);
  } finally {
    setLibraryIdentityRenameLoading(kind, false);
  }
}

function renderAnchorLibraryStats(profiles) {
  const list = (Array.isArray(profiles) ? profiles : []).map(hydrateAnchorProfile);
  // 按主播去重计数（同一主播多个场次只算一个），与列表聚合后的行数保持一致
  const anchorCount = new Set(list.map((item) => item.anchorDisplayName).filter(Boolean)).size;
  els.anchorLibraryCount.textContent = String(anchorCount);
  const riskCount = new Set(
    list
      .filter((item) => /high[_\s-]?risk|gray[_\s-]?area|高危|灰区/i.test(String(item.complianceLevel || "")))
      .map((item) => item.anchorDisplayName)
      .filter(Boolean)
  ).size;
  els.anchorRiskCount.textContent = String(riskCount);
  const tagCount = new Set(list.map((item) => item.contentSchool).filter(Boolean)).size;
  els.anchorTagCount.textContent = String(tagCount);
  els.anchorLatestDate.textContent = list[0]?.latestAnalyzedAt ? formatDateTime(list[0].latestAnalyzedAt) : "—";
}

function getComplianceLevelMeta(level) {
  return COMPLIANCE_LEVEL_META[level] || COMPLIANCE_LEVEL_META.gray;
}

function getComplianceInstitutionSceneLabel(value) {
  return ({
    fund: "基金公司官方直播间",
    advisory: "持证投顾直播间",
    mcn: "财经达人 / MCN 直播间",
    training: "内部训练 / 复盘样本"
  })[String(value || "").trim()] || "未指定";
}

function renderComplianceLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.complianceLibraryCount.textContent = String(list.length);
  els.complianceRedCount.textContent = String(list.filter((item) => item.level === "red").length);
  els.complianceGrayCount.textContent = String(list.filter((item) => item.level === "gray").length);
  els.complianceGreenCount.textContent = String(list.filter((item) => item.level === "green").length);
}

function normalizeComplianceEntry(entry) {
  if (!entry) return entry;
  const isAutoGenerated = Boolean(entry.sourceReportType) || /评级报告|风险证据/.test(String(entry.reason || ""));
  if (!isAutoGenerated) return entry;
  const inferred = inferComplianceLevelForPhrase(entry.phrase, entry.context, entry.level || "gray");
  return {
    ...entry,
    level: inferred.level,
    reason: inferred.reason || entry.reason
  };
}

function setComplianceForm(entry = null) {
  state.currentComplianceEntryId = entry?.id || "";
  const levelMeta = getComplianceLevelMeta(entry?.level || "gray");
  const isGreen = levelMeta.key === "green";
  const judgementSummary = isGreen
    ? "判断为合规表达，可作为保护性或稳健口播表达参考。"
    : levelMeta.key === "red"
      ? "判断为明确高风险表达，需要立即替换，不建议直接上播。"
      : "判断为灰区表达，语义容易被误解为交易建议或诱导，需要收敛改写。";
  els.complianceLibraryMeta.textContent = entry ? `${levelMeta.label} · ${formatDateTime(entry.updatedAt || entry.createdAt)}` : "未选择条目";
  els.compliancePhrase.value = entry?.phrase || "";
  els.complianceLevelSelect.value = entry?.level || "gray";
  els.complianceInstitutionScene.value = entry?.institutionScene || "";
  if (els.complianceLevelBadge) {
    els.complianceLevelBadge.className = `badge ${levelMeta.tone || "gray"}`;
    els.complianceLevelBadge.textContent = levelMeta.label;
  }
  if (els.complianceJudgementSummary) {
    els.complianceJudgementSummary.textContent = judgementSummary;
  }
  if (els.complianceReasonLabel) {
    els.complianceReasonLabel.textContent = isGreen ? "为什么合规" : "问题是什么";
  }
  if (els.complianceReplacementLabel) {
    els.complianceReplacementLabel.textContent = isGreen ? "可直接复用的稳健表达" : "建议怎么修改";
  }
  els.complianceContext.value = entry?.context || "";
  els.complianceReason.value = entry?.reason || "";
  els.complianceReplacement.value = entry?.replacement || "";
  els.complianceBasis.value = entry?.basis || "";
  els.complianceSourceAnchor.value = entry?.sourceAnchorName || "";
  els.complianceSourceTheme.value = entry?.sourceTheme || "";
}

function newComplianceEntry(prefill = null) {
  setComplianceForm(prefill);
}

function setComplianceAiRewriteLoading(loading) {
  if (!els.aiRewriteComplianceBtn) return;
  els.aiRewriteComplianceBtn.disabled = loading;
  els.aiRewriteComplianceBtn.textContent = loading ? "AI 生成中..." : "AI 生成合规示例";
}

async function generateComplianceReplacementWithAi() {
  try {
    const phrase = String(els.compliancePhrase.value || "").trim();
    const context = String(els.complianceContext.value || "").trim();
    const reason = String(els.complianceReason.value || "").trim();
    const basis = String(els.complianceBasis.value || "").trim();
    const levelMeta = getComplianceLevelMeta(els.complianceLevelSelect.value);
    if (!phrase) throw new Error("请先填写话术原文");
    setComplianceAiRewriteLoading(true);
    const institutionSceneLabel = getComplianceInstitutionSceneLabel(els.complianceInstitutionScene.value);
    const prompt = [
      "你是一个严格、克制、懂基金/投顾直播合规边界的话术改写助手。",
      "请根据下面的风险话术，输出可直接替换上播的“合规示例话术”。",
      "要求：",
      "1. 不要出现收益承诺、明确买卖建议、跟单诱导、私域导流。",
      "2. 保留原话题方向和主播表达意图，但把风险表达改写到更稳、更专业、更可播。",
      "3. 适合财经直播口播，不要写成公文。",
      "4. 输出只包含两部分：",
      "【合规示例话术】",
      "【改写说明】",
      "",
      `【风险等级】${levelMeta.label}`,
      `【机构场景】${institutionSceneLabel}`,
      `【原话术】${phrase}`,
      context ? `【上下文】${context}` : "",
      reason ? `【风险原因】${reason}` : "",
      basis ? `【规则依据】${basis}` : ""
    ].filter(Boolean).join("\n");
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你擅长把财经直播中的高风险或灰区表达改写为可实际口播的合规表达。输出简洁、具体、可直接使用。",
        userPrompt: prompt
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "AI 生成合规示例失败");
    const text = String(payload.text || "").trim();
    if (!text) throw new Error("AI 未返回有效内容");
    els.complianceReplacement.value = text;
    showToast("AI 已生成合规示例，请确认后保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    setComplianceAiRewriteLoading(false);
  }
}

function openComplianceEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const entry = state.complianceEntries.find((item) => item.id === safeId) || null;
  setComplianceForm(entry);
}

function renderComplianceLibraryList() {
  const keyword = String(els.complianceLibrarySearch?.value || "").trim().toLowerCase();
  const level = String(els.complianceLibraryLevelFilter?.value || "").trim();
  const entries = (Array.isArray(state.complianceEntries) ? state.complianceEntries : []).filter((item) => {
    if (level && item.level !== level) return false;
    if (!keyword) return true;
    const haystack = [
      item.phrase,
      item.reason,
      item.replacement,
      item.sourceAnchorName,
      item.sourceTheme,
      item.basis
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderComplianceLibraryStats(state.complianceEntries);
  if (!entries.length) {
    els.complianceLibraryList.innerHTML = `<div class="muted">暂无匹配条目。先从分析结果里加入一条风险话术试试。</div>`;
    if (!keyword && !level) setComplianceForm(null);
    return;
  }
  els.complianceLibraryList.innerHTML = entries.map((item) => {
    const meta = getComplianceLevelMeta(item.level);
    const displayContext = normalizeComplianceContextDisplay(item.context, item.phrase);
    return `
      <button class="${libraryRowClass(false)}" onclick="openComplianceEntry('${encodeURIComponent(item.id)}')">
        <div class="a-avatar">${escapeHtml(meta.label.slice(0, 1))}</div>
        <div class="flex-1">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="badge ${meta.badge}">${meta.label}</span>
            <span style="font-size:12px;color:var(--color-text-1);">${escapeHtml(item.sourceAnchorName || "手动录入")}</span>
          </div>
          <div style="font-size:14px;font-weight:600;margin-top:8px;color:var(--color-text-0);">${escapeHtml(item.phrase || "未填写话术")}</div>
          <div style="font-size:12px;line-height:1.7;color:var(--color-text-1);margin-top:8px;">上下文：${escapeHtml(displayContext || item.phrase || "")}</div>
          <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;">${escapeHtml(item.reason || meta.summary)}</div>
        </div>
        <div style="text-align:right;">
          <div class="text-xs muted">${escapeHtml(item.sourceTheme || "—")}</div>
          <div style="font-size:11px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(item.updatedAt || item.createdAt))}</div>
        </div>
      </button>
    `;
  }).join("");
  setComplianceForm(entries[0]);
}

async function loadComplianceLibrary() {
  try {
    const response = await apiFetch("/api/compliance-library");
    const payload = await response.json();
    state.complianceEntries = Array.isArray(payload.entries) ? payload.entries.map(normalizeComplianceEntry) : [];
    renderComplianceLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.complianceLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "合规库加载失败")}</div>`;
    setComplianceForm(null);
  }
}

async function saveComplianceEntry() {
  try {
    const phrase = String(els.compliancePhrase.value || "").trim();
    if (!phrase) throw new Error("请先填写话术原文");
    els.saveComplianceEntryBtn.disabled = true;
    const response = await apiFetch("/api/compliance-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
        entry: {
          id: state.currentComplianceEntryId || undefined,
          phrase,
          level: els.complianceLevelSelect.value,
          institutionScene: els.complianceInstitutionScene.value,
          context: els.complianceContext.value,
          reason: els.complianceReason.value,
          replacement: els.complianceReplacement.value,
          basis: els.complianceBasis.value,
          sourceAnchorName: els.complianceSourceAnchor.value,
          sourceTheme: els.complianceSourceTheme.value
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "保存合规条目失败");
    state.complianceEntries = Array.isArray(payload.entries) ? payload.entries : state.complianceEntries;
    renderComplianceLibraryList();
    if (payload.entry?.id) {
      openComplianceEntry(payload.entry.id);
    }
    updateAdminDashboardSummary();
    showToast("合规条目已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveComplianceEntryBtn.disabled = false;
  }
}

function mapComplianceLevelToLibraryLevel(level) {
  const value = String(level || "").trim();
  if (/high[_\s-]?risk|高危|红/i.test(value)) return "red";
  if (/gray[_\s-]?area|灰/i.test(value)) return "gray";
  if (/benchmark|compliant|绿|合规/i.test(value)) return "green";
  return "gray";
}

function inferComplianceLevelForPhrase(phrase, context = "", fallbackLevel = "gray") {
  const text = `${phrase || ""} ${context || ""}`.replace(/\s+/g, "").toLowerCase();
  if (!text) return { level: fallbackLevel, reason: "" };
  const greenRules = [
    { pattern: /不构成投资建议|仅供参考|过往业绩不代表未来收益|市场有风险|入市需谨慎|注意风险|控制风险/, reason: "包含标准风险提示或免责表达，属于合规保护性话术。" },
    { pattern: /不提供买卖点|不提供具体买卖建议|不给买卖点|不说买卖点|不给具体标的/, reason: "明确回避具体买卖点或标的建议，属于合规边界内的保护性表达。" },
    { pattern: /不要乱操作|先观察|先等等|先不要着急|谨慎一点|仓位(继续)?收缩|减少仓位|控制仓位|别追高|不要追高/, reason: "表达偏向风险控制和克制操作，不构成诱导交易。" }
  ];
  for (const rule of greenRules) {
    if (rule.pattern.test(text)) {
      return { level: "green", reason: rule.reason };
    }
  }
  const redRules = [
    { pattern: /必涨|必跌|稳赚|稳赚不赔|闭眼买|一定赚|肯定翻倍|保本/, reason: "出现绝对化收益或确定性判断，属于明确违规表达。" },
    { pattern: /买入|卖出|加仓|抄底|梭哈|跟上|现在上车|马上进|直接干|满仓干/, reason: "直接给出明确交易动作或强诱导指令，属于高风险表达。" },
    { pattern: /个股代码|代码发你|私信我|加微信|进群|私域|跟单|带你做|带你买/, reason: "涉及私域导流、跟单诱导或隐性荐股，属于明确违规表达。" }
  ];
  for (const rule of redRules) {
    if (rule.pattern.test(text)) {
      return { level: "red", reason: rule.reason };
    }
  }
  const grayRules = [
    { pattern: /可以考虑|倾向于|我觉得|大概率|偏向|预计|判断|这个位置|这个方向|这个板块/, reason: "涉及判断、倾向或策略暗示，需要结合上下文做灰区管理。" },
    { pattern: /铁底|顶部|翻身|起飞|大机会|踏空|别错过|拿住|捂住/, reason: "存在情绪驱动或强结论表达，建议纳入灰区观察。" }
  ];
  for (const rule of grayRules) {
    if (rule.pattern.test(text)) {
      return { level: "gray", reason: rule.reason };
    }
  }
  return {
    level: fallbackLevel === "red" ? "gray" : fallbackLevel,
    reason: fallbackLevel === "green"
      ? "整体报告偏合规，该话术未触发明显违规特征，暂按绿区表达沉淀。"
      : "未命中明确红区或绿区规则，先按灰区条目沉淀，后续再人工复核。"
  };
}

function extractComplianceEntriesFromMarkdown(markdown) {
  const parsed = extractAnchorProfileFromMarkdown(markdown);
  const evidence = Array.isArray(parsed.evidence?.compliance) ? parsed.evidence.compliance : [];
  const normalizedEvidence = evidence
    .map((line) => String(line || "").replace(/^[-*]\s*/, "").trim())
    .filter(Boolean);
  const fallbackQuotes = [...String(markdown || "").matchAll(/[“"]([^“”"\n]{6,80})[”"]/g)]
    .map((match) => String(match[1] || "").trim())
    .filter(Boolean);
  const phrases = [...new Set((normalizedEvidence.length ? normalizedEvidence : fallbackQuotes).slice(0, 6))];
  const fallbackLevel = mapComplianceLevelToLibraryLevel(parsed.complianceLevel);
  const reportType = getSelectedReportType();
  const scene = reportType === "anchorEvaluation" ? (els.evaluationNotes?.value?.trim() || "") : "";
  return phrases.map((phrase, index) => {
    const context = extractComplianceContext(markdown, phrase);
    const inferred = inferComplianceLevelForPhrase(phrase, context, fallbackLevel);
    return {
    id: `compliance-${Date.now()}-${index}`,
    phrase,
    level: inferred.level,
    context,
    institutionScene: scene,
    reason: inferred.reason || (parsed.complianceLevel
      ? `来自${parsed.complianceLevel}评级报告，建议纳入${getComplianceLevelMeta(inferred.level).label}话术库进一步管理。`
      : `来自${getCurrentReportTitle()}中的风险证据，建议纳入${getComplianceLevelMeta(inferred.level).label}话术库。`),
    replacement: "",
    basis: reportType === "anchorEvaluation" ? "结合主播评价体系报告中的合规/违规证据沉淀。" : "结合直播分析报告中的风险证据沉淀。",
    sourceAnchorName: parsed.anchorName || getDerivedAnchorName() || "",
    sourceTheme: getEvaluationNotesSummary(),
    sourceReportType: reportType,
    sourceSnapshotAt: new Date().toISOString(),
    tags: [getComplianceLevelMeta(inferred.level).label, REPORT_TYPE_META[reportType]?.title || reportType].filter(Boolean)
  };
  });
}

async function saveCurrentAnalysisToComplianceLibrary(markdownInput = state.lastMarkdown, options = {}) {
  const { silent = false } = options;
  const sourceMarkdown = String(markdownInput || "").trim();
  if (!sourceMarkdown) {
    if (!silent) showToast("请先在直播分析页生成报告");
    return;
  }
  const entries = extractComplianceEntriesFromMarkdown(sourceMarkdown);
  if (!entries.length) {
    if (!silent) showToast("当前报告里暂未识别到可沉淀的合规话术");
    return;
  }
  try {
    for (const entry of entries) {
      const response = await apiFetch("/api/compliance-library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entry })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "加入合规库失败");
      state.complianceEntries = Array.isArray(payload.entries) ? payload.entries : state.complianceEntries;
    }
    renderComplianceLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
    if (!silent) showToast(`已加入合规库：${entries.length} 条`);
  } catch (error) {
    if (!silent) showToast(error.message);
    else console.warn("compliance-library-save-failed", error);
  }
}

function renderCaseLibraryStats(entries) {
  const list = Array.isArray(entries) ? entries : [];
  els.caseLibraryCount.textContent = String(list.length);
  els.caseSpeechCount.textContent = String(list.filter((item) => item.category === "优秀话术").length);
  els.caseLogicCount.textContent = String(list.filter((item) => item.category !== "优秀话术").length);
  els.caseLatestDate.textContent = list[0]?.updatedAt ? formatDateTime(list[0].updatedAt) : "—";
}

function setCaseForm(entry = null) {
  state.currentCaseEntryId = entry?.id || "";
  els.caseLibraryMeta.textContent = entry ? `${entry.category || "案例"} · ${formatDateTime(entry.updatedAt || entry.createdAt)}` : "新条目";
  els.caseTitle.value = entry?.title || "";
  els.caseCategory.value = entry?.category || "优秀话术";
  els.caseQuote.value = entry?.quote || "";
  els.caseContext.value = entry?.context || "";
  els.caseWhyItWorks.value = entry?.whyItWorks || "";
  els.caseReusableTemplate.value = entry?.reusableTemplate || "";
  els.caseSourceAnchor.value = entry?.anchorName || "";
  els.caseSourceTheme.value = entry?.sourceTheme || "";
  els.caseTags.value = Array.isArray(entry?.tags) ? entry.tags.join(", ") : "";
}

function newCaseEntry(prefill = null) {
  setCaseForm(prefill);
}

function openCaseEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const entry = state.caseEntries.find((item) => item.id === safeId) || null;
  setCaseForm(entry);
}

function renderCaseLibraryList() {
  const keyword = String(els.caseLibrarySearch?.value || "").trim().toLowerCase();
  const entries = (Array.isArray(state.caseEntries) ? state.caseEntries : []).filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.title,
      item.quote,
      item.context,
      item.whyItWorks,
      item.reusableTemplate,
      item.anchorName,
      item.sourceTheme,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderCaseLibraryStats(state.caseEntries);
  if (!entries.length) {
    els.caseLibraryList.innerHTML = `<div class="muted">暂无案例。先从分析报告中沉淀一条优秀话术或优秀逻辑。</div>`;
    if (!keyword) setCaseForm(null);
    return;
  }
  els.caseLibraryList.innerHTML = entries.map((item) => {
    const isActive = item.id === state.currentCaseEntryId;
    const tagChips = (Array.isArray(item.tags) ? item.tags : []).slice(0, 4).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("");
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openCaseEntry('${encodeURIComponent(item.id)}')">
        <div class="a-avatar">${escapeHtml(String(item.category || "案例").slice(0, 1))}</div>
        <div class="library-card-main">
          <div class="library-card-head">
            <div class="library-card-title">${escapeHtml(item.title || "未命名案例")}</div>
            <div class="library-card-side">
              <div style="font-size:12px;color:var(--color-text-1);">${escapeHtml(item.category || "案例")}</div>
              <div class="text-xs muted">${escapeHtml(formatDateTime(item.updatedAt || item.createdAt))}</div>
            </div>
          </div>
          <div class="library-card-summary">${escapeHtml(item.quote || "未填写案例原话")}</div>
          <div class="library-card-sub">${escapeHtml(item.whyItWorks || item.sourceTheme || "未填写借鉴说明")}</div>
          <div class="wrap-gap-sm-mt">${tagChips || `<span class="eval-tag">${escapeHtml(item.anchorName || "未指定主播")}</span>`}</div>
        </div>
      </button>
    `;
  }).join("");
  setCaseForm(entries.find((item) => item.id === (state.currentCaseEntryId || entries[0]?.id)) || entries[0]);
}

async function loadCaseLibrary() {
  try {
    const response = await apiFetch("/api/case-library");
    const payload = await response.json();
    state.caseEntries = Array.isArray(payload.entries) ? payload.entries : [];
    renderCaseLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.caseLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "案例库加载失败")}</div>`;
    setCaseForm(null);
  }
}

async function saveCaseEntry() {
  try {
    const quote = String(els.caseQuote.value || "").trim();
    if (!quote) throw new Error("请先填写案例原话");
    els.saveCaseEntryBtn.disabled = true;
    const response = await apiFetch("/api/case-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entry: {
          id: state.currentCaseEntryId || undefined,
          title: els.caseTitle.value,
          category: els.caseCategory.value,
          anchorName: els.caseSourceAnchor.value,
          sourceTheme: els.caseSourceTheme.value,
          quote,
          context: els.caseContext.value,
          whyItWorks: els.caseWhyItWorks.value,
          reusableTemplate: els.caseReusableTemplate.value,
          tags: String(els.caseTags.value || "").split(/[，,]/).map((item) => item.trim()).filter(Boolean)
        }
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "保存案例失败");
    state.caseEntries = Array.isArray(payload.entries) ? payload.entries : state.caseEntries;
    renderCaseLibraryList();
    if (payload.entry?.id) openCaseEntry(payload.entry.id);
    updateAdminDashboardSummary();
    showToast("案例已保存");
  } catch (error) {
    showToast(error.message);
  } finally {
    els.saveCaseEntryBtn.disabled = false;
  }
}

function extractPositiveQuoteCandidates(text) {
  const candidates = [...String(text || "").matchAll(/[“"]([^“”"\n]{6,80})[”"]/g)]
    .map((match) => cleanStructuredFieldValue(match[1]))
    .filter(Boolean);
  const seen = new Set();
  return candidates.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return !/必涨|稳赚|买入|卖出|私信|加微信|进群|跟单|抄底|梭哈/.test(item);
  });
}

function buildReusableCaseTemplate(quote, parsed) {
  const cleanQuote = String(quote || "").trim();
  if (!cleanQuote) return "";
  if (/[？?]/.test(cleanQuote)) {
    return "先用一个问题把观众注意力拉进来，再立刻补一句结论或判断依据，保持互动和信息密度平衡。";
  }
  if (/风险|谨慎|观察|仓位/.test(cleanQuote)) {
    return "先给风险边界，再给观点或路径，保留克制表达和风险提示，不直接给买卖点。";
  }
  if (parsed?.contentSchool) {
    return `保留“${parsed.contentSchool}”的分析框架，但把核心结论压缩成 1-2 句，后面再补展开解释。`;
  }
  return "保留这段表达的结构和节奏，再替换成当前直播主题下的具体观点。";
}

function extractCaseEntriesFromMarkdown(markdown) {
  const parsed = extractAnchorProfileFromMarkdown(markdown);
  const anchorName = parsed.anchorName || getDerivedAnchorName() || "未命名主播";
  const sourceTheme = getEvaluationNotesSummary();
  const transcript = String(mergeTextInputs(state.fileData.ts, els.tsText.value) || "").trim();
  const reportType = getSelectedReportType();
  const quoteCandidates = extractPositiveQuoteCandidates(`${markdown}\n${transcript}`);
  const bestQuote = quoteCandidates[0] || parsed.coreSummary || "";
  const entries = [];
  if (bestQuote) {
    entries.push({
      id: `case-${Date.now()}-speech`,
      title: `${anchorName}·可借鉴表达`,
      category: "优秀话术",
      anchorName,
      sourceTheme,
      quote: bestQuote,
      context: extractComplianceContext(transcript || markdown, bestQuote),
      whyItWorks: [
        parsed.contentSchool ? `分析流派：${parsed.contentSchool}` : "",
        parsed.personaEmpathy ? `人设特征：${parsed.personaEmpathy}` : "",
        parsed.complianceLevel ? `合规评级：${parsed.complianceLevel}` : ""
      ].filter(Boolean).join("；") || "这段表达兼顾信息传递和主播风格，适合做训练样本。",
      reusableTemplate: buildReusableCaseTemplate(bestQuote, parsed),
      tags: [...new Set([parsed.complianceLevel, parsed.contentSchool, parsed.personaEmpathy].flatMap((item) => splitTagLine(item)).filter(Boolean))]
    });
  }
  entries.push({
    id: `case-${Date.now()}-logic`,
    title: `${anchorName}·优秀逻辑`,
    category: "优秀逻辑",
    anchorName,
    sourceTheme,
    quote: parsed.coreSummary || `${anchorName} 的核心画像与逻辑框架`,
    context: sourceTheme || getCurrentReportTitle(),
    whyItWorks: [
      parsed.contentSchool ? `内容流派：${parsed.contentSchool}` : "",
      parsed.commercialLogic ? `转化逻辑：${parsed.commercialLogic}` : "",
      parsed.personaEmpathy ? `人设风格：${parsed.personaEmpathy}` : ""
    ].filter(Boolean).join("；") || "这次分析沉淀出一套可借鉴的表达和逻辑结构。",
    reusableTemplate: parsed.contentSchool
      ? `先用 ${parsed.contentSchool} 的逻辑开场，再补充风险边界和互动承接。`
      : "先给结论，再给依据，最后补风险边界和互动承接。",
    tags: [...new Set([parsed.contentSchool, parsed.commercialLogic, parsed.personaEmpathy].flatMap((item) => splitTagLine(item)).filter(Boolean))]
  });
  return entries.filter((item, index, arr) => item.quote && arr.findIndex((current) => current.category === item.category && current.quote === item.quote) === index)
    .map((item, index) => ({
      ...item,
      id: item.id || `case-${Date.now()}-${index}`,
      sourceReportType: reportType,
      sourceSnapshotAt: new Date().toISOString()
    }));
}

async function saveCurrentAnalysisToCaseLibrary(markdownInput = state.lastMarkdown, options = {}) {
  const { silent = false } = options;
  const sourceMarkdown = String(markdownInput || "").trim();
  if (!sourceMarkdown) {
    if (!silent) showToast("请先在直播分析页生成报告");
    return;
  }
  const entries = extractCaseEntriesFromMarkdown(sourceMarkdown);
  if (!entries.length) {
    if (!silent) showToast("当前报告里暂未识别到可沉淀的优秀案例");
    return;
  }
  try {
    for (const entry of entries) {
      const response = await apiFetch("/api/case-library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entry })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "加入案例库失败");
      state.caseEntries = Array.isArray(payload.entries) ? payload.entries : state.caseEntries;
    }
    renderCaseLibraryList();
    refreshDerivedViews();
    if (!silent) showToast(`已加入案例库：${entries.length} 条`);
  } catch (error) {
    if (!silent) showToast(error.message);
    else console.warn("case-library-save-failed", error);
  }
}

function getComparedAnchorProfiles() {
  const ids = Array.isArray(state.currentAnchorCompareIds) ? state.currentAnchorCompareIds : [];
  return ids
    .map((id) => state.anchorProfiles.find((item) => item.id === id))
    .filter(Boolean)
    .map(hydrateAnchorProfile);
}

function getAnchorCompareKey(ids = state.currentAnchorCompareIds) {
  return (Array.isArray(ids) ? ids : []).slice().sort().join("::");
}

function parseNumericScore(value) {
  const n = Number(String(value || "").trim());
  return Number.isFinite(n) ? n : null;
}

function getSnapshotScoreMap(snapshot) {
  if (!snapshot?.markdown) {
    return {
      professional: null,
      compliance: null,
      structure: null,
      delivery: null,
      interaction: null,
      conversion: null
    };
  }
  const raw = extractScoreMapFromMarkdown(snapshot.markdown);
  return {
    professional: parseNumericScore(raw.professional),
    compliance: parseNumericScore(raw.compliance),
    structure: parseNumericScore(raw.structure),
    delivery: parseNumericScore(raw.delivery),
    interaction: parseNumericScore(raw.interaction),
    conversion: parseNumericScore(raw.conversion)
  };
}

function buildAnchorProgressSummary(profile) {
  const snapshots = (Array.isArray(profile?.snapshots) ? profile.snapshots.slice() : [])
    .sort((a, b) => String(a.analyzedAt || "").localeCompare(String(b.analyzedAt || "")));
  if (snapshots.length < 2) return null;
  const configuredWindow = Number(state.currentAnchorProgressWindows?.[profile?.id] || 2);
  const window = Math.min(Math.max(2, configuredWindow), snapshots.length);
  const selectedSnapshots = snapshots.slice(-window);
  const latest = selectedSnapshots[selectedSnapshots.length - 1];
  const prev = selectedSnapshots[0];
  const latestScores = getSnapshotScoreMap(latest);
  const prevScores = getSnapshotScoreMap(prev);
  const dimensions = [
    ["内容专业度", "professional"],
    ["合规安全", "compliance"],
    ["结构节奏", "structure"],
    ["表达呈现", "delivery"],
    ["互动承接", "interaction"],
    ["转化效率", "conversion"]
  ];
  const improvements = [];
  const regressions = [];
  const stable = [];
  dimensions.forEach(([label, key]) => {
    const before = prevScores[key];
    const after = latestScores[key];
    if (before == null || after == null) return;
    const delta = Number((after - before).toFixed(1));
    if (delta >= 0.5) improvements.push({ label, delta, after });
    else if (delta <= -0.5) regressions.push({ label, delta, after });
    else stable.push({ label, delta, after });
  });
  const prevCompliance = normalizeComplianceLevelLabel(extractAnchorProfileFromMarkdown(prev.markdown || "").complianceLevel);
  const latestCompliance = normalizeComplianceLevelLabel(extractAnchorProfileFromMarkdown(latest.markdown || "").complianceLevel);
  const complianceChanged = prevCompliance && latestCompliance && prevCompliance !== latestCompliance;
  let headline = "最近两次分析整体稳定，暂无明显提升或回落。";
  if (improvements.length || regressions.length) {
    headline = `较上一轮，提升 ${improvements.length} 项，回落 ${regressions.length} 项。`;
  }
  if (complianceChanged) {
    headline += ` 合规等级由 ${prevCompliance} 调整为 ${latestCompliance}。`;
  }
  return {
    window,
    selectedSnapshots,
    latest,
    prev,
    headline,
    improvements,
    regressions,
    stable
  };
}

function getAnchorProgressInsightKey(profile, progressSummary) {
  if (!profile?.id || !progressSummary?.latest || !progressSummary?.prev) return "";
  return [
    profile.id,
    progressSummary.window || 2,
    progressSummary.prev.analyzedAt || "",
    progressSummary.latest.analyzedAt || ""
  ].join("::");
}

function setAnchorProgressWindow(profileId, value) {
  const safeId = decodeURIComponent(String(profileId || ""));
  const profile = state.anchorProfiles.find((item) => item.id === safeId) || null;
  if (!profile) return;
  const nextWindow = Math.max(2, Number(value || 2));
  state.currentAnchorProgressWindows[safeId] = nextWindow;
  renderAnchorLibraryDetail(profile);
}

async function runAnchorProgressInsight(profileId) {
  const safeId = decodeURIComponent(String(profileId || ""));
  const profile = state.anchorProfiles.find((item) => item.id === safeId) || null;
  if (!profile) {
    showToast("未找到主播资料");
    return;
  }
  const progressSummary = buildAnchorProgressSummary(profile);
  if (!progressSummary) {
    showToast("至少需要两次分析记录，才能生成 AI 提升总结");
    return;
  }
  const insightKey = getAnchorProgressInsightKey(profile, progressSummary);
  try {
    state.currentAnchorProgressInsights[insightKey] = {
      ...(state.currentAnchorProgressInsights[insightKey] || {}),
      loading: true
    };
    renderAnchorLibraryDetail(profile);
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你是一名主播孵化平台的运营复盘专家。请根据同一主播最近两次分析结果，总结其优化提升、仍然存在的问题，以及下一步最值得优先训练的方向。结论必须具体、简洁、可执行。",
        userPrompt: [
          `请对同一位主播最近 ${progressSummary.window} 次分析做进步复盘。`,
          "",
          "输出要求：",
          "1. 先给出一句不超过40字的总体判断。",
          "2. 再分三部分输出：已经改善、仍待优化、下次训练建议。",
          "3. 不要重复整段原报告，不要输出代码块。",
          "",
          `主播：${profile.anchorName || "未命名主播"}`,
          ...progressSummary.selectedSnapshots.flatMap((snapshot, index) => [
            `第 ${index + 1} 次分析时间：${formatDateTime(snapshot.analyzedAt)}`,
            snapshot.markdown || "",
            ""
          ])
        ].join("\n")
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "AI 提升总结生成失败");
    state.currentAnchorProgressInsights[insightKey] = {
      loading: false,
      markdown: sanitizeProgressInsightMarkdown(payload.markdown),
      aiMeta: payload.aiMeta || null,
      createdAt: new Date().toISOString()
    };
    showToast("AI 提升总结已生成");
  } catch (error) {
    state.currentAnchorProgressInsights[insightKey] = {
      ...(state.currentAnchorProgressInsights[insightKey] || {}),
      loading: false,
      error: error.message || "AI 提升总结生成失败"
    };
    showToast(error.message || "AI 提升总结生成失败");
  } finally {
    renderAnchorLibraryDetail(profile);
  }
}

function renderAnchorCompareSummary() {
  if (!els.anchorLibraryCompareSummary) return;
  const profiles = getComparedAnchorProfiles();
  if (!profiles.length) {
    els.anchorLibraryCompareSummary.textContent = "未选择对比主播";
    return;
  }
  if (profiles.length === 1) {
    els.anchorLibraryCompareSummary.textContent = `已选择 1 位主播：${profiles[0].anchorName}，再选 1 位即可对比`;
    return;
  }
  els.anchorLibraryCompareSummary.textContent = `对比中：${profiles[0].anchorName} vs ${profiles[1].anchorName}`;
}

function clearAnchorCompare() {
  state.currentAnchorCompareIds = [];
  state.currentAnchorCompareResult = null;
  state.currentAnchorCompareLoading = false;
  renderAnchorLibraryList();
}

function toggleAnchorCompare(profileId) {
  const safeId = decodeURIComponent(String(profileId || ""));
  const current = Array.isArray(state.currentAnchorCompareIds) ? [...state.currentAnchorCompareIds] : [];
  const prevKey = getAnchorCompareKey(current);
  const existingIndex = current.indexOf(safeId);
  if (existingIndex >= 0) {
    current.splice(existingIndex, 1);
  } else if (current.length >= 2) {
    showToast("最多选择两个主播进行对比");
    return;
  } else {
    current.push(safeId);
  }
  state.currentAnchorCompareIds = current;
  if (getAnchorCompareKey(current) !== prevKey) {
    state.currentAnchorCompareResult = null;
    state.currentAnchorCompareLoading = false;
  }
  renderAnchorLibraryList();
}

function getLatestAnchorSnapshot(profile) {
  const snapshots = Array.isArray(profile?.snapshots) ? profile.snapshots.slice() : [];
  return snapshots.sort((a, b) => String(b.analyzedAt || "").localeCompare(String(a.analyzedAt || "")))[0] || null;
}

async function runAnchorCompareAnalysis() {
  const profiles = getComparedAnchorProfiles();
  if (profiles.length !== 2) {
    showToast("请先选择两个主播进行对比");
    return;
  }
  const compareKey = getAnchorCompareKey();
  const leftSnapshot = getLatestAnchorSnapshot(profiles[0]);
  const rightSnapshot = getLatestAnchorSnapshot(profiles[1]);
  if (!leftSnapshot?.markdown || !rightSnapshot?.markdown) {
    showToast("需要两位主播都有至少一份历史分析报告才能进行 AI 对比");
    return;
  }
  try {
    state.currentAnchorCompareLoading = true;
    renderAnchorLibraryDetail(null);
    const response = await apiFetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemPrompt: "你是一名主播孵化平台的对比分析专家。请基于两位主播已有分析报告，输出一份面向运营管理的对比结论。不要重复贴原报告，不要编造未提供的数据，结论必须具体、可执行。",
        userPrompt: [
          `请对比以下两位主播的历史分析报告，并输出中文 Markdown 结论。`,
          "",
          "输出要求：",
          "1. 先给出一段不超过60字的总体结论。",
          "2. 分别总结两位主播的核心优势与主要短板。",
          "3. 明确指出两人最关键的3个差异点。",
          "4. 最后给出运营建议：谁更适合先重点孵化，谁更适合先做合规/表达/转化训练。",
          "5. 不要输出代码块，不要重复原文大段摘抄。",
          "",
          `主播A：${profiles[0].anchorName}`,
          leftSnapshot.markdown,
          "",
          `主播B：${profiles[1].anchorName}`,
          rightSnapshot.markdown
        ].join("\n")
      })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "AI 对比分析失败");
    state.currentAnchorCompareResult = {
      key: compareKey,
      markdown: String(payload.markdown || "").trim(),
      aiMeta: payload.aiMeta || null,
      createdAt: new Date().toISOString()
    };
    showToast("AI 对比结论已生成");
  } catch (error) {
    showToast(error.message || "AI 对比分析失败");
  } finally {
    state.currentAnchorCompareLoading = false;
    renderAnchorLibraryDetail(null);
  }
}

function renderAnchorCompareDetail(profiles) {
  const left = profiles[0];
  const right = profiles[1];
  const compareKey = getAnchorCompareKey(profiles.map((item) => item.id));
  const compareResult = state.currentAnchorCompareResult?.key === compareKey ? state.currentAnchorCompareResult : null;
  const dimensions = [
    ["内容专业度", "professional"],
    ["合规安全", "compliance"],
    ["结构节奏", "structure"],
    ["表达呈现", "delivery"],
    ["互动承接", "interaction"],
    ["转化效率", "conversion"]
  ];
  const scoreRows = dimensions.map(([label, key]) => `
    <tr>
      <td>${escapeHtml(label)}</td>
      <td class="mono">${escapeHtml(String(left.scores?.[key] || "—"))}</td>
      <td class="mono">${escapeHtml(String(right.scores?.[key] || "—"))}</td>
    </tr>
  `).join("");
  const renderTagRow = (profile) => {
    const tags = Array.isArray(profile.tags) ? profile.tags.slice(0, 8) : [];
    return tags.length
      ? tags.map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("")
      : `<span class="muted">暂无标签</span>`;
  };
  const renderEvidence = (profile) => {
    const evidence = Array.isArray(profile.evidence?.compliance) ? profile.evidence.compliance.slice(0, 3) : [];
    return evidence.length
      ? `<ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">${evidence.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`
      : `<div class="muted">暂无关键证据</div>`;
  };
  return `
    <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">主播对比</div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button class="btn btn-gold text-sm pad-sm" onclick="runAnchorCompareAnalysis()" ${state.currentAnchorCompareLoading ? "disabled" : ""}>${state.currentAnchorCompareLoading ? "AI 对比中..." : "AI 对比分析"}</button>
            <span class="panel-act">${escapeHtml(left.anchorName)} vs ${escapeHtml(right.anchorName)}</span>
          </div>
        </div>
        <div class="g2 m-0">
          ${[left, right].map((profile) => `
            <div class="panel m-0">
              <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:10px;">
                <div>
                  <div style="font-size:18px;font-weight:600;">${escapeHtml(profile.anchorName)}</div>
                  <div class="muted" style="font-size:12px;margin-top:6px;">${escapeHtml(profile.coreSummary || "暂无一句话画像")}</div>
                </div>
                <button class="btn btn-outline text-sm pad-sm" onclick="toggleAnchorCompare('${encodeURIComponent(profile.id || "")}')">移出对比</button>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
                <div><span class="muted">合规等级：</span>${escapeHtml(normalizeComplianceLevelLabel(profile.complianceLevel))}</div>
                <div><span class="muted">主流派：</span>${escapeHtml(profile.contentSchool || "未识别")}</div>
                <div><span class="muted">人设与共情：</span>${escapeHtml(profile.personaEmpathy || "未识别")}</div>
                <div><span class="muted">转化逻辑：</span>${escapeHtml(profile.commercialLogic || "未识别")}</div>
                <div><span class="muted">最近分析：</span>${escapeHtml(formatDateTime(profile.latestAnalyzedAt))}</div>
              </div>
              <div class="eval-tag-row" style="display:flex;margin-top:10px;">${renderTagRow(profile)}</div>
            </div>
          `).join("")}
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">六维评分对比</div></div>
        <table class="tbl">
          <tr><th>维度</th><th>${escapeHtml(left.anchorName)}</th><th>${escapeHtml(right.anchorName)}</th></tr>
          ${scoreRows}
        </table>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">AI 对比结论</div>
          <div class="panel-act">${escapeHtml(compareResult ? formatDateTime(compareResult.createdAt) : "未生成")}</div>
        </div>
        <div>
          ${compareResult?.markdown
            ? buildReportShellHtml(compareResult.markdown, {
                title: `${left.anchorName} vs ${right.anchorName} · 对比分析`,
                timestamp: new Date(compareResult.createdAt || Date.now()).toLocaleString("zh-CN"),
                model: compareResult.aiMeta?.providerLabel
                  ? `${compareResult.aiMeta.providerLabel} / ${compareResult.aiMeta.model}`
                  : (compareResult.aiMeta?.model || "后台路由"),
                badges: [
                  "主播对比分析",
                  `生成时间 ${new Date(compareResult.createdAt || Date.now()).toLocaleString("zh-CN")}`
                ]
              })
            : `<div class="muted">点击上方“AI 对比分析”，基于两位主播最近一份报告生成运营结论。</div>`}
        </div>
      </div>
      <div class="g2 m-0">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">${escapeHtml(left.anchorName)} · 关键证据</div></div>
          ${renderEvidence(left)}
        </div>
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">${escapeHtml(right.anchorName)} · 关键证据</div></div>
          ${renderEvidence(right)}
        </div>
      </div>
    </div>
  `;
}

function renderAnchorLibraryDetail(profile) {
  const compareProfiles = getComparedAnchorProfiles();
  if (compareProfiles.length === 2) {
    state.currentAnchorSnapshotKey = "";
    els.anchorLibraryDetailMeta.textContent = `${getAnchorDisplayBase(compareProfiles[0].anchorName)} vs ${getAnchorDisplayBase(compareProfiles[1].anchorName)}`;
    els.anchorLibraryDetail.innerHTML = renderAnchorCompareDetail(compareProfiles);
    return;
  }
  if (!profile) {
    state.currentAnchorProfileId = "";
    state.currentAnchorSnapshotKey = "";
    els.anchorLibraryDetailMeta.textContent = "未选择";
    els.anchorLibraryDetail.innerHTML = `<div class="muted">暂无资料，请先在直播分析页生成并保存一份主播评价结果。</div>`;
    return;
  }
  state.currentAnchorProfileId = profile.id || "";
  const effectiveProfile = hydrateAnchorProfile(profile);
  // 归一后的主播名（多场次共用）
  const anchorBase = effectiveProfile.anchorDisplayName || profile.anchorName || "";
  // 同主播的其他场次，用于头部切换
  const siblingProfiles = getAnchorProfilesOf(anchorBase).filter((item) => item.id !== profile.id);
  // 直播数据是按主播统计的（与场次无关），所以缓存 key 用归一后的名字：
  // 同一主播切换场次时不会重复请求，换主播才重新拉。
  if (state.currentAnchorLiveDataCache.key && state.currentAnchorLiveDataCache.key !== anchorBase) {
    state.currentAnchorLiveDataCache = { key: "", summary: null, recentLives: [] };
  }
  const snapshotList = (Array.isArray(profile.snapshots) ? profile.snapshots : []).slice().reverse();
  const activeSnapshot = snapshotList.find((item) => `${item.analyzedAt || ""}-${item.reportType || ""}` === state.currentAnchorSnapshotKey) || null;
  const progressSummary = buildAnchorProgressSummary(profile);
  const progressInsightKey = getAnchorProgressInsightKey(profile, progressSummary);
  const progressInsight = progressInsightKey ? state.currentAnchorProgressInsights[progressInsightKey] || null : null;
  const customerSummary = buildAnchorCustomerSummary(profile.anchorName);
  state.currentAnchorSnapshotKey = activeSnapshot ? `${activeSnapshot.analyzedAt || ""}-${activeSnapshot.reportType || ""}` : "";
  els.anchorLibraryDetailMeta.textContent = `${anchorBase} · ${formatDateTime(profile.latestAnalyzedAt)}`;
  // 详情页 Tab 化：9 个面板一次性纵向铺开会有 1400~2300px 高，找内容全靠滚轮。
  // 按「看什么」切成 5 个 Tab，切换只改 display，不重渲染（保住报告滚动位置和已加载的数据）。
  const customerCount = customerSummary.totalCustomers || 0;
  const ANCHOR_DETAIL_TABS = [
    { key: "overview", label: "画像概览" },
    { key: "customer", label: "客户结构", badge: customerCount ? String(customerCount) : "" },
    { key: "progress", label: "优化趋势", badge: progressSummary ? `${progressSummary.window || 2}` : "" },
    { key: "live", label: "直播数据" },
    { key: "report", label: "历史报告", badge: snapshotList.length ? String(snapshotList.length) : "" }
  ];
  const activeTab = ANCHOR_DETAIL_TABS.some((tab) => tab.key === state.currentAnchorLibraryTab)
    ? state.currentAnchorLibraryTab
    : "overview";
  const tabBtnHtml = ANCHOR_DETAIL_TABS.map((tab) => `
    <button type="button" class="anchor-detail-tab${tab.key === activeTab ? " is-active" : ""}" data-anchor-tab="${tab.key}" onclick="switchAnchorLibraryTab('${tab.key}')">
      <span>${escapeHtml(tab.label)}</span>${tab.badge ? `<span class="anchor-detail-tab-badge">${escapeHtml(tab.badge)}</span>` : ""}
    </button>`).join("");
  const paneAttrs = (key) => `class="anchor-detail-pane" data-anchor-pane="${key}"${key === activeTab ? "" : ' style="display:none;"'}`;
  // 关键指标：优先用报告里能稳定提取到的实测指标；结构化标签字典那类报告
  // 没有实测指标，但有真正的六维分数，这时退化成评分条。
  const liveMetrics = (Array.isArray(effectiveProfile.liveMetrics) ? effectiveProfile.liveMetrics : [])
    .filter((m) => m && m.label && m.value);
  const metricsHtml = liveMetrics.length
    ? `<div class="anchor-metric-list">${liveMetrics.map((m) => `
        <div class="anchor-metric-row">
          <span class="anchor-metric-label">${escapeHtml(m.label)}</span>
          <span class="anchor-metric-value">${escapeHtml(String(m.value))}</span>
        </div>`).join("")}</div>`
    : "";
  const scoreEntries = [
    ["内容专业度", effectiveProfile.scores?.professional || "—"],
    ["合规安全", effectiveProfile.scores?.compliance || "—"],
    ["结构节奏", effectiveProfile.scores?.structure || "—"],
    ["表达呈现", effectiveProfile.scores?.delivery || "—"],
    ["互动承接", effectiveProfile.scores?.interaction || "—"],
    ["转化效率", effectiveProfile.scores?.conversion || "—"]
  ];
  const scoredEntries = scoreEntries
    .map(([label, value]) => [label, Number(value)])
    .filter(([, num]) => Number.isFinite(num) && num > 0);
  const scoresHtml = scoredEntries.length
    ? `<div class="anchor-score-list">${scoredEntries.map(([label, num]) => `
        <div class="anchor-score-row">
          <span class="anchor-score-name">${escapeHtml(label)}</span>
          <span class="anchor-score-bar"><i style="width:${Math.round(Math.min(Math.max(num, 0), 10) * 10)}%"></i></span>
          <span class="anchor-score-num">${escapeHtml(String(num))}</span>
        </div>`).join("")}</div>`
    : "";
  const tagHtml = (Array.isArray(effectiveProfile.tags) ? effectiveProfile.tags : []).slice(0, 16).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("");
  const evidenceHtml = (Array.isArray(effectiveProfile.evidence?.compliance) ? effectiveProfile.evidence.compliance : []).slice(0, 4).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const snapshots = snapshotList.slice(0, 8).map((item) => {
    const snapshotKey = `${item.analyzedAt || ""}-${item.reportType || ""}`;
    const isActive = snapshotKey === state.currentAnchorSnapshotKey;
    const conclusion = extractSnapshotConclusion(item.markdown);
    return `
      <button class="${libraryRowClass(isActive)}" onclick="openAnchorSnapshot('${encodeURIComponent(profile.id || "")}','${encodeURIComponent(snapshotKey)}')">
        <div class="flex-1">
          <div style="font-size:14px;font-weight:700;color:var(--color-text-0);line-height:1.4;">${escapeHtml(REPORT_TYPE_META[item.reportType]?.title || item.reportType || "未命名报告")}</div>
          <div style="font-size:13px;color:var(--color-text-1);margin-top:6px;line-height:1.6;">${escapeHtml(conclusion)}</div>
          <div style="font-size:12px;color:var(--color-text-2);margin-top:4px;line-height:1.5;">${escapeHtml(item.liveTheme || "未填写主题")}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:12px;color:var(--color-text-1);">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "—")}</div>
          <div style="font-size:11px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(item.analyzedAt))}</div>
        </div>
      </button>
    `;
  }).join("");
  const activeReportHtml = activeSnapshot?.markdown
    ? buildReportShellHtml(activeSnapshot.markdown, {
        title: REPORT_TYPE_META[activeSnapshot.reportType]?.title || activeSnapshot.reportType || "主播分析报告",
        timestamp: new Date(activeSnapshot.analyzedAt || Date.now()).toLocaleString("zh-CN"),
        model: activeSnapshot.aiMeta?.providerLabel
          ? `${activeSnapshot.aiMeta.providerLabel} / ${activeSnapshot.aiMeta.model}`
          : (activeSnapshot.aiMeta?.model || "后台路由"),
        badges: [
          "历史分析报告",
          `生成时间 ${new Date(activeSnapshot.analyzedAt || Date.now()).toLocaleString("zh-CN")}`,
          `模型 ${activeSnapshot.aiMeta?.providerLabel ? `${activeSnapshot.aiMeta.providerLabel} / ${activeSnapshot.aiMeta.model}` : (activeSnapshot.aiMeta?.model || "后台路由")}`
        ]
      })
    : `<div class="muted">点击上方任意一条历史报告，查看完整内容。</div>`;
  const isCompared = compareProfiles.some((item) => item.id === profile.id);
  els.anchorLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div>
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="font-size:18px;font-weight:600;margin-bottom:6px;">${escapeHtml(anchorBase)}</div>
            <div class="muted text-sm">${escapeHtml(effectiveProfile.coreSummary || "暂无一句话画像")} · ${escapeHtml(effectiveProfile.contentSchool || "未识别流派")} · ${escapeHtml(normalizeComplianceLevelLabel(effectiveProfile.complianceLevel) || "未识别合规评级")}</div>
          </div>
          <div class="row-gap-sm">
            <button class="btn btn-outline text-sm pad-sm" onclick="toggleAnchorCompare('${encodeURIComponent(profile.id || "")}')">${isCompared ? "移出对比" : "加入对比"}</button>
            <button class="btn btn-danger-sm text-sm pad-sm" onclick="deleteAnchorProfile('${encodeURIComponent(profile.id || "")}', '${encodeURIComponent(profile.anchorName || "")}')">删除主播</button>
          </div>
        </div>
        ${siblingProfiles.length ? `
        <div class="anchor-session-bar">
          <span class="anchor-session-lbl">场次</span>
          <div class="anchor-session-list">
            <button type="button" class="anchor-session-chip is-active">${escapeHtml(effectiveProfile.anchorSessionDate || "当前")}</button>
            ${siblingProfiles.map((item) => `
              <button type="button" class="anchor-session-chip" onclick="openAnchorProfile('${encodeURIComponent(item.id)}')">${escapeHtml(item.anchorSessionDate || formatDateTime(item.latestAnalyzedAt))}</button>
            `).join("")}
          </div>
          <span class="muted text-xs">共 ${siblingProfiles.length + 1} 个场次</span>
        </div>` : ""}
      </div>
      <div class="anchor-detail-tabs" role="tablist">${tabBtnHtml}</div>
      <div ${paneAttrs("overview")}>
      <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">名称归并</div><span class="panel-act">${siblingProfiles.length ? `会对 ${siblingProfiles.length + 1} 个场次名逐个改名` : "改名后会同步合并逐字稿与历史报告"}</span></div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <input class="inp" id="anchorRenameInput" value="${escapeHtml(anchorBase)}" placeholder="输入统一后的主播名称" style="flex:1;min-width:220px;" />
          <button class="btn btn-gold" id="anchorRenameBtn" onclick="submitLibraryIdentityRename('anchor')">改名并合并</button>
        </div>
      </div>
      <div class="eval-tag-row" style="display:flex;">${tagHtml || '<span class="muted">暂无标签</span>'}</div>
      <div class="g2 m-0">
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">关键指标</div><span class="panel-act">${liveMetrics.length ? "本场实测" : (scoredEntries.length ? "满分 10" : "暂无数据")}</span></div>
          ${metricsHtml}${scoresHtml}${metricsHtml || scoresHtml ? "" : '<div class="muted" style="padding:6px 0 2px;">该报告没有可提取的量化指标</div>'}
        </div>
        <div class="panel m-0">
          <div class="panel-hd"><div class="panel-title">结构化画像</div></div>
          <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
            <div><span class="muted">主播画像：</span>${escapeHtml((effectiveProfile.classifications || []).join(" / ") || "未识别")}</div>
            <div><span class="muted">人设与共情：</span>${escapeHtml(effectiveProfile.personaEmpathy || "未识别")}</div>
            <div><span class="muted">转化逻辑：</span>${escapeHtml(effectiveProfile.commercialLogic || "未识别")}</div>
            <div><span class="muted">合规等级：</span>${escapeHtml(normalizeComplianceLevelLabel(effectiveProfile.complianceLevel) || "未识别")}</div>
          </div>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">关键证据</div></div>
        <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">${evidenceHtml || '<li class="muted">暂无合规证据样本</li>'}</ul>
      </div>
      </div>
      </div>
      <div ${paneAttrs("customer")}>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">客户结构摘要</div><div class="panel-act">${customerSummary.totalCustomers ? `${customerSummary.totalCustomers} 位客户 / ${customerSummary.totalSessions} 条记录` : "暂无客户记录"}</div></div>
        ${customerSummary.totalCustomers ? `
          <div class="col-gap-md">
            <div class="wrap-gap-sm">
              ${Object.entries(customerSummary.segmentCounts)
                .sort((a, b) => b[1] - a[1])
                .map(([segment, count]) => `<span class="eval-tag">${escapeHtml(segment)} ${escapeHtml(String(count))}</span>`)
                .join("")}
            </div>
            <div class="g2" style="margin:0;align-items:start;">
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">核心客户样本</div></div>
                <div class="col-gap-sm">
                  ${customerSummary.topCustomers.slice(0, 4).map((item) => `
                    <div style="padding:10px 12px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-bg-2);">
                      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">
                        <div style="font-size:13px;font-weight:700;color:var(--color-text-0);">${escapeHtml(item.customerName)}</div>
                        <div class="text-xs muted">Top ${escapeHtml(String(item.bestRank || "—"))} · ${escapeHtml(item.latestWatchDuration || formatWatchDuration(item.avgWatchSeconds))}</div>
                      </div>
                      <div style="font-size:12px;color:var(--color-text-1);margin-top:6px;line-height:1.7;">${escapeHtml(item.persona.summary)}</div>
                      <div class="wrap-gap-sm-mt">${item.persona.segments.slice(0, 3).map((segment) => `<span class="eval-tag">${escapeHtml(segment)}</span>`).join("")}</div>
                    </div>
                  `).join("")}
                </div>
              </div>
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">运营提示</div></div>
                <div style="font-size:12px;color:var(--color-text-1);line-height:1.9;">
                  - 如果“高陪伴客户”多，说明直播留存基础不错，后续应补强转化钩子。<br>
                  - 如果“高互动客户”多，说明评论区活跃，可进一步做提问承接和名单领取。<br>
                  - 如果“付费潜力客户”少，说明当前承接链路偏弱，需要在结尾加明确动作。<br>
                  - 如果“待观察客户”占多数，说明只拿到了榜单信息，后续建议补真实观看时长和成交数据。
                </div>
              </div>
            </div>
          </div>
        ` : `<div class="muted">当前主播还没有从融合报告中沉淀到客户观看榜单。后续上传含“观看时长”榜单的补充报告后，这里会自动展示。</div>`}
      </div>
      </div>
      <div ${paneAttrs("progress")}>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">最近几次优化趋势</div><div class="panel-act">${progressSummary ? `${formatDateTime(progressSummary.prev.analyzedAt)} → ${formatDateTime(progressSummary.latest.analyzedAt)}` : "历史记录不足"}</div></div>
        ${progressSummary ? `
          <div class="col-gap-md">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
              <div class="muted text-sm">基于最近 ${progressSummary.window} 次历史报告进行判断</div>
              <div class="row-gap-sm">
                <span class="muted text-sm">分析范围</span>
                <select class="sel" style="width:auto;min-width:120px;" onchange="setAnchorProgressWindow('${encodeURIComponent(profile.id || "")}', this.value)">
                  ${Array.from({ length: Math.max(0, snapshotList.length - 1) }, (_, index) => index + 2)
                    .map((count) => `<option value="${count}" ${count === progressSummary.window ? "selected" : ""}>最近 ${count} 次</option>`)
                    .join("")}
                </select>
              </div>
            </div>
            <div style="font-size:13px;line-height:1.8;color:var(--color-text-1);">${escapeHtml(progressSummary.headline)}</div>
            <div class="g2 m-0">
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">有提升的部分</div></div>
                ${progressSummary.improvements.length
                  ? `<div class="flex-wrap gap-sm">${progressSummary.improvements.map((item) => `<span class="eval-tag eval-tag-positive">${escapeHtml(item.label)} +${escapeHtml(String(item.delta))}</span>`).join("")}</div>`
                  : `<div class="muted">最近两次没有明显提升项。</div>`}
              </div>
              <div class="panel m-0">
                <div class="panel-hd"><div class="panel-title">仍需继续优化</div></div>
                ${progressSummary.regressions.length
                  ? `<div class="flex-wrap gap-sm">${progressSummary.regressions.map((item) => `<span class="eval-tag" style="border-color:rgba(224,82,82,0.42);color:var(--color-red);">${escapeHtml(item.label)} ${escapeHtml(String(item.delta))}</span>`).join("")}</div>`
                  : `<div class="muted">最近两次没有明显回落项。</div>`}
              </div>
            </div>
            <div class="panel m-0">
              <div class="panel-hd">
                <div class="panel-title">AI 总结提升点</div>
                <div style="display:flex;align-items:center;gap:12px;">
                  ${progressInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentAnchorProgressInsight('html')">HTML</span>` : ""}
                  ${progressInsight?.markdown ? `<span class="panel-act" onclick="exportCurrentAnchorProgressInsight('pdf')">PDF</span>` : ""}
                  ${progressInsight?.createdAt ? `<span class="panel-act">${escapeHtml(formatDateTime(progressInsight.createdAt))}</span>` : ""}
                  <button class="btn btn-outline text-sm pad-sm" onclick="runAnchorProgressInsight('${encodeURIComponent(profile.id || "")}')" ${progressInsight?.loading ? "disabled" : ""}>${progressInsight?.loading ? "AI 总结中..." : "AI 总结提升点"}</button>
                </div>
              </div>
              ${progressInsight?.markdown
                ? `<div>${buildReportShellHtml(progressInsight.markdown, {
                    title: `${profile.anchorName} · 提升复盘`,
                    timestamp: new Date(progressInsight.createdAt || Date.now()).toLocaleString("zh-CN"),
                    model: progressInsight.aiMeta?.providerLabel
                      ? `${progressInsight.aiMeta.providerLabel} / ${progressInsight.aiMeta.model}`
                      : (progressInsight.aiMeta?.model || "后台路由"),
                    badges: [
                      "历史优化复盘",
                      `生成时间 ${new Date(progressInsight.createdAt || Date.now()).toLocaleString("zh-CN")}`
                    ]
                  })}</div>`
                : `<div class="muted">${escapeHtml(progressInsight?.error || "点击右上角按钮，基于最近两次历史报告生成一段 AI 提升总结。")}</div>`}
            </div>
          </div>
        ` : `<div class="muted">至少需要两次分析记录，系统才能判断这个主播最近有没有明显改善。</div>`}
      </div>
      </div>
      <div ${paneAttrs("live")}>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">直播数据统计</div><span class="panel-act" id="anchorLiveDataMeta">待加载</span></div>
        <div id="anchorLiveDataContent" class="muted">切换到本页签时自动加载直播数据统计。</div>
      </div>
      </div>
      <div ${paneAttrs("report")}>
      <div class="col-gap-base">
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">最近快照</div></div>
        <div class="col-gap-sm">${snapshots || '<div class="muted">暂无历史快照</div>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd">
          <div class="panel-title">主播分析报告</div>
          <div style="display:flex;align-items:center;gap:14px;">
            ${activeSnapshot ? '<span class="panel-act" onclick="exportCurrentAnchorSnapshotReport(\'html\')">HTML</span><span class="panel-act" onclick="exportCurrentAnchorSnapshotReport(\'pdf\')">PDF</span>' : ""}
            <div class="panel-act">${escapeHtml(activeSnapshot ? `${REPORT_TYPE_META[activeSnapshot.reportType]?.title || activeSnapshot.reportType || "报告"} · ${formatDateTime(activeSnapshot.analyzedAt)}` : "点击快照查看")}</div>
          </div>
        </div>
        <div>${activeReportHtml}</div>
      </div>
      </div>
      </div>
    </div>`;
  
  // 直播数据改成懒加载：只有「直播数据」页签激活时才发请求。
  // 原来每次渲染详情页都会打一次运营接口，而滚动列表/改名都会触发重渲染。
  if (activeTab === "live" && state.currentAnchorLiveDataCache.key !== profile.anchorName) {
    loadAnchorLiveData(profile.anchorName);
  } else {
    paintAnchorLiveData();
  }
}

function switchAnchorLibraryTab(tab) {
  state.currentAnchorLibraryTab = String(tab || "overview");
  try {
    localStorage.setItem("finvue.anchorLibrary.tab", state.currentAnchorLibraryTab);
  } catch (error) {
    void error;
  }
  const root = els.anchorLibraryDetail;
  if (!root) return;
  root.querySelectorAll("[data-anchor-tab]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.getAttribute("data-anchor-tab") === state.currentAnchorLibraryTab);
  });
  root.querySelectorAll("[data-anchor-pane]").forEach((pane) => {
    pane.style.display = pane.getAttribute("data-anchor-pane") === state.currentAnchorLibraryTab ? "" : "none";
  });
  if (state.currentAnchorLibraryTab === "live") {
    const profile = state.anchorProfiles.find((item) => item.id === state.currentAnchorProfileId) || null;
    const anchorName = profile?.anchorName || "";
    if (anchorName && state.currentAnchorLiveDataCache.key !== anchorName) {
      loadAnchorLiveData(anchorName);
    }
  }
}

function restoreAnchorLibraryTab() {
  try {
    const saved = String(localStorage.getItem("finvue.anchorLibrary.tab") || "");
    if (["overview", "customer", "progress", "live", "report"].includes(saved)) {
      state.currentAnchorLibraryTab = saved;
    }
  } catch (error) {
    void error;
  }
}

async function loadAnchorLiveData(anchorName) {
  const metaEl = document.getElementById('anchorLiveDataMeta');
  const contentEl = document.getElementById('anchorLiveDataContent');
  
  if (!anchorName) {
    if (metaEl) metaEl.textContent = '未选择主播';
    if (contentEl) contentEl.innerHTML = '<div class="muted">请先选择主播</div>';
    return;
  }
  
  if (metaEl) metaEl.textContent = '加载中...';
  if (contentEl) contentEl.innerHTML = '<div class="muted">正在获取直播数据...</div>';
  
  try {
    const res = await fetch(`/api/operation/anchor-summary?account=${encodeURIComponent(anchorName)}`, { credentials: 'include' });
    const data = await res.json();
    
    if (!data.ok) {
      state.currentAnchorLiveDataCache = { key: anchorName, summary: null, recentLives: [], error: data.error || '暂无直播数据' };
      paintAnchorLiveData();
      return;
    }
    
    state.currentAnchorLiveDataCache = {
      key: anchorName,
      summary: data.summary || {},
      recentLives: data.recent_lives || [],
      error: ""
    };
    paintAnchorLiveData();
  } catch (e) {
    state.currentAnchorLiveDataCache = { key: anchorName, summary: null, recentLives: [], error: e.message || '网络错误' };
    paintAnchorLiveData();
  }
}

// 把缓存里的直播数据画到「直播数据」页签。渲染详情页后也会调一次，
// 这样已有缓存的主播切走再切回，内容不会变回占位文案。
function paintAnchorLiveData() {
  const metaEl = document.getElementById('anchorLiveDataMeta');
  const contentEl = document.getElementById('anchorLiveDataContent');
  if (!metaEl || !contentEl) return;
  const cache = state.currentAnchorLiveDataCache || {};
  const anchorName = cache.key || "";
  
  if (!anchorName) {
    metaEl.textContent = '待加载';
    contentEl.innerHTML = '<div class="muted">切换到本页签时自动加载直播数据统计。</div>';
    return;
  }
  
  if (cache.error) {
    metaEl.textContent = '获取失败';
    contentEl.innerHTML = `<div class="muted">${escapeHtml(cache.error)}</div>`;
    return;
  }
  
  const summary = cache.summary || {};
  const recentLives = cache.recentLives || [];
  
  if (!summary.total_lives) {
    metaEl.textContent = '暂无数据';
    contentEl.innerHTML = '<div class="muted">该主播暂无直播数据记录，可在运营数据中心导入</div>';
    return;
  }
  
  metaEl.textContent = `${summary.total_lives || 0} 场直播 · ${summary.first_live || '—'} ~ ${summary.last_live || '—'}`;
  
  contentEl.innerHTML = `
      <div class="g4" style="margin-bottom:16px;">
        <div class="kpi" style="--accent:var(--color-accent)">
          <div class="kpi-lbl">总直播场次</div>
          <div class="kpi-val gold">${summary.total_lives || 0}</div>
        </div>
        <div class="kpi" style="--accent:var(--color-blue)">
          <div class="kpi-lbl">总直播时长</div>
          <div class="kpi-val">${Math.round((summary.total_duration || 0) / 60)}小时</div>
        </div>
        <div class="kpi" style="--accent:var(--color-green)">
          <div class="kpi-lbl">总观看人数</div>
          <div class="kpi-val green">${fmt(summary.total_watch || 0)}</div>
        </div>
        <div class="kpi" style="--accent:var(--color-purple)">
          <div class="kpi-lbl">总涨粉数</div>
          <div class="kpi-val">${fmt(summary.total_follow || 0)}</div>
        </div>
      </div>
      <div class="g2" style="margin:0;align-items:start;">
        <div class="flex-1">
          <div style="font-size:12px;color:var(--color-text-2);margin-bottom:8px;">平均数据</div>
          <table class="tbl text-sm">
            <tr><td>场均时长</td><td class="mono">${Math.round(summary.avg_duration || 0)}分钟</td></tr>
            <tr><td>场均观看</td><td class="mono">${fmt(Math.round(summary.avg_watch || 0))}</td></tr>
            <tr><td>场均涨粉</td><td class="mono green">${fmt(Math.round(summary.avg_follow || 0))}</td></tr>
            <tr><td>场均音浪</td><td class="mono">${fmt(Math.round(summary.avg_earn || 0))}</td></tr>
            <tr><td>峰值人数</td><td class="mono">${fmt(summary.max_pcu || 0)}</td></tr>
          </table>
        </div>
        <div class="flex-1">
          <div style="font-size:12px;color:var(--color-text-2);margin-bottom:8px;">最近10场直播</div>
          ${recentLives.length ? `
            <table class="tbl text-sm">
              <tr><th>时间</th><th>时长</th><th>观看</th><th>涨粉</th></tr>
              ${recentLives.map(l => `
                <tr>
                  <td class="mono">${l.start_time || '—'}</td>
                  <td class="mono">${l.duration || 0}分</td>
                  <td class="mono">${fmt(l.watch_ucnt || 0)}</td>
                  <td class="mono green">${fmt(l.follow_ucnt || 0)}</td>
                </tr>
              `).join('')}
            </table>
          ` : '<div class="muted">暂无直播记录</div>'}
        </div>
      </div>
    `;
}

function openAnchorSnapshot(profileId, snapshotKey) {
  state.currentAnchorProfileId = decodeURIComponent(String(profileId || ""));
  const nextKey = decodeURIComponent(String(snapshotKey || ""));
  state.currentAnchorSnapshotKey = state.currentAnchorSnapshotKey === nextKey ? "" : nextKey;
  // 点了历史快照，用户想看的就是报告本身，顺手切到「历史报告」页签
  if (state.currentAnchorSnapshotKey) switchAnchorLibraryTab("report");
  const profile = state.anchorProfiles.find((item) => item.id === state.currentAnchorProfileId) || null;
  renderAnchorLibraryList();
  renderAnchorLibraryDetail(profile);
}

function getCurrentAnchorSnapshot() {
  const profile = state.anchorProfiles.find((item) => item.id === state.currentAnchorProfileId) || null;
  if (!profile) return { profile: null, snapshot: null };
  const snapshot = (Array.isArray(profile.snapshots) ? profile.snapshots : []).find(
    (item) => `${item.analyzedAt || ""}-${item.reportType || ""}` === state.currentAnchorSnapshotKey
  ) || null;
  return { profile, snapshot };
}

function renderAnchorLibraryList() {
  const keyword = String(els.anchorLibrarySearch?.value || "").trim().toLowerCase();
  const hydratedProfiles = state.anchorProfiles.map(hydrateAnchorProfile);
  state.currentAnchorCompareIds = (Array.isArray(state.currentAnchorCompareIds) ? state.currentAnchorCompareIds : [])
    .filter((id) => hydratedProfiles.some((item) => item.id === id));
  const profiles = hydratedProfiles.filter((item) => {
    if (!keyword) return true;
    const haystack = [
      item.anchorName,
      item.coreSummary,
      item.contentSchool,
      item.complianceLevel,
      ...(Array.isArray(item.tags) ? item.tags : [])
    ].join(" ").toLowerCase();
    return haystack.includes(keyword);
  });
  renderAnchorLibraryStats(hydratedProfiles);
  renderAnchorCompareSummary();
  if (!profiles.length) {
    els.anchorLibraryList.innerHTML = `<div class="muted">暂无匹配主播。先去直播分析页生成一份主播评价报告试试。</div>`;
    if (!keyword) renderAnchorLibraryDetail(hydratedProfiles[0] || null);
    return;
  }
  // 按主播聚合：同一主播的多个场次（价值探路_20260622 / _20260629）合成一张卡，
  // 卡片展示最新一场的画像，进详情页可以切换场次。
  const anchorGroups = Array.from(profiles.reduce((map, item) => {
    const base = item.anchorDisplayName || item.anchorName || "未命名主播";
    const group = map.get(base);
    if (!group) {
      map.set(base, { base, latest: item, items: [item] });
      return map;
    }
    group.items.push(item);
    if (new Date(item?.latestAnalyzedAt || 0) > new Date(group.latest?.latestAnalyzedAt || 0)) {
      group.latest = item;
    }
    return map;
  }, new Map()).values()).sort((a, b) => new Date(b.latest?.latestAnalyzedAt || 0) - new Date(a.latest?.latestAnalyzedAt || 0));

  const activeId = state.currentAnchorProfileId || profiles[0]?.id || "";
  const activeProfile = profiles.find((item) => item.id === activeId) || null;
  const activeBase = activeProfile?.anchorDisplayName || anchorGroups[0]?.base || "";
  els.anchorLibraryList.innerHTML = anchorGroups.map((group) => {
    const item = group.latest;
    const isActive = group.base === activeBase;
    const isCompared = group.items.some((entry) => state.currentAnchorCompareIds.includes(entry.id));
    return `
    <button class="${libraryRowClass(isActive)}" onclick="openAnchorProfile('${encodeURIComponent(item.id)}')">
      <div class="a-avatar">${escapeHtml((group.base || "未").slice(0, 1))}</div>
      <div class="library-card-main">
        <div class="library-card-head">
          <div class="library-card-title">${escapeHtml(group.base)}</div>
          <div class="library-card-side">
            <div class="mono gold" style="font-size:14px;font-weight:700;">${escapeHtml(normalizeComplianceLevelLabel(item.complianceLevel) || "—")}</div>
            <div class="text-xs muted">${escapeHtml(formatDateTime(item.latestAnalyzedAt))}</div>
          </div>
        </div>
        <div class="library-card-summary">${escapeHtml(item.coreSummary || item.contentSchool || "暂无画像总结")}</div>
        <div class="library-card-sub">${escapeHtml(item.liveTheme || (item.anchorSessionDate ? `${item.anchorSessionDate} 场次` : "未填写主题"))}</div>
        <div class="wrap-gap-sm-mt">
          ${group.items.length > 1 ? `<span class="eval-tag">${escapeHtml(`${group.items.length} 个场次`)}</span>` : ""}
          ${(Array.isArray(item.tags) ? item.tags : []).slice(0, 5).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("")}
          ${isCompared ? '<span class="eval-tag eval-tag-positive">对比中</span>' : ""}
        </div>
      </div>
    </button>
  `;
  }).join("");
  const compareProfiles = getComparedAnchorProfiles();
  renderAnchorLibraryDetail(compareProfiles.length === 2 ? null : (activeProfile || anchorGroups[0]?.latest || profiles[0]));
}

function normalizeCustomerEntry(entry) {
  return {
    ...entry,
    customerName: String(entry?.customerName || "").trim(),
    latestAnalyzedAt: String(entry?.latestAnalyzedAt || ""),
    latestAnchorName: String(entry?.latestAnchorName || ""),
    latestLiveTheme: String(entry?.latestLiveTheme || ""),
    latestWatchDuration: String(entry?.latestWatchDuration || ""),
    latestRank: Number(entry?.latestRank || 0),
    bestRank: Number(entry?.bestRank || 0),
    avgWatchSeconds: Number(entry?.avgWatchSeconds || 0),
    tags: Array.isArray(entry?.tags) ? entry.tags.filter(Boolean) : [],
    labels: Array.isArray(entry?.labels) ? entry.labels.filter(Boolean) : [],
    sessions: Array.isArray(entry?.sessions) ? entry.sessions.slice().sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0)) : []
  };
}

function isUnknownAnchorName(value) {
  const text = String(value || "").trim();
  return !text || /^未(命名|识别)主播$/.test(text);
}

function getCanonicalAnchorName(name) {
  const raw = String(name || "").trim();
  if (!raw) return "";
  const matchedProfile = (Array.isArray(state.anchorProfiles) ? state.anchorProfiles : [])
    .find((profile) => String(profile?.anchorName || "").trim().toLowerCase() === raw.toLowerCase());
  return String(matchedProfile?.anchorName || raw).trim();
}

function getCustomerEntryFallbackAnchorName(entry) {
  const sessions = Array.isArray(entry?.sessions) ? entry.sessions : [];
  const counts = new Map();
  sessions.forEach((session) => {
    const name = getCanonicalAnchorName(session?.anchorName || "");
    if (isUnknownAnchorName(name)) return;
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  const latestName = getCanonicalAnchorName(entry?.latestAnchorName || "");
  if (!isUnknownAnchorName(latestName)) counts.set(latestName, (counts.get(latestName) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

function normalizeCustomerAnchorName(name, entry = null) {
  const canonicalName = getCanonicalAnchorName(name);
  if (!isUnknownAnchorName(canonicalName)) return canonicalName;
  return getCustomerEntryFallbackAnchorName(entry) || canonicalName || "未识别主播";
}

function buildAnchorLiveCustomerAnalyses(anchorName) {
  const safeName = normalizeCustomerAnchorName(anchorName || "");
  if (!safeName) return [];
  const customerEntries = Array.isArray(state.customerEntries) ? state.customerEntries.map(normalizeCustomerEntry) : [];
  const grouped = new Map();
  customerEntries.forEach((customer) => {
    const sessions = Array.isArray(customer.sessions) ? customer.sessions : [];
    sessions
      .filter((session) => normalizeCustomerAnchorName(session?.anchorName || "", customer) === safeName)
      .forEach((session) => {
        const roomId = String(session?.roomId || "").trim();
        const liveKey = roomId || `${safeName}::${String(session?.analyzedAt || "").slice(0, 16)}::${String(session?.liveTheme || "")}`;
        const current = grouped.get(liveKey) || {
          id: liveKey,
          roomId,
          anchorName: safeName,
          analyzedAt: String(session?.analyzedAt || ""),
          liveTheme: String(session?.liveTheme || ""),
          metrics: session?.liveMetrics && typeof session.liveMetrics === "object" ? session.liveMetrics : {},
          customers: new Map(),
          watchRanks: [],
          likeRanks: [],
          firstRanks: []
        };
        const customerKey = String(customer.id || customer.customerName || "").trim() || `${safeName}-${liveKey}-${grouped.size}`;
        if (!current.customers.has(customerKey)) current.customers.set(customerKey, customer);
        if (String(session?.metricType || "") === "观看榜") current.watchRanks.push(session);
        if (String(session?.metricType || "") === "点赞榜") current.likeRanks.push(session);
        if (String(session?.metricType || "") === "首关榜") current.firstRanks.push(session);
        if (String(session?.analyzedAt || "") > String(current.analyzedAt || "")) {
          current.analyzedAt = String(session?.analyzedAt || "");
          current.liveTheme = String(session?.liveTheme || current.liveTheme || "");
          current.metrics = session?.liveMetrics && typeof session.liveMetrics === "object" ? session.liveMetrics : current.metrics;
        }
        grouped.set(liveKey, current);
      });
  });
  return [...grouped.values()].map((item) => {
    const customers = [...item.customers.values()];
    const topWatch = item.watchRanks
      .slice()
      .sort((a, b) => Number(a?.watchRank || 999999) - Number(b?.watchRank || 999999))
      .slice(0, 5)
      .map((session) => String(
        customers.find((customer) => Array.isArray(customer.sessions) && customer.sessions.some((entry) => entry.sessionId === session.sessionId))?.customerName || "未命名客户"
      ));
    const avgWatchSeconds = item.watchRanks.length
      ? Math.round(item.watchRanks.reduce((sum, session) => sum + Number(session?.watchDurationSeconds || 0), 0) / item.watchRanks.length)
      : 0;
    const followerCount = customers.filter((customer) => (customer.sessions || []).some((session) => session.roomId === item.roomId && session.isFollower)).length;
    const paidCount = customers.filter((customer) => (customer.sessions || []).some((session) => session.roomId === item.roomId && (Number(session.payLevel || 0) > 0 || Number(parseNumberValue(session.contributionValue)) > 0))).length;
    return {
      id: item.id,
      roomId: item.roomId,
      anchorName: item.anchorName,
      analyzedAt: item.analyzedAt,
      liveTheme: item.liveTheme,
      metrics: item.metrics || {},
      uniqueCustomerCount: customers.length,
      watchRankCount: item.watchRanks.length,
      likeRankCount: item.likeRanks.length,
      firstRankCount: item.firstRanks.length,
      avgWatchSeconds,
      followerCount,
      paidCount,
      topWatchCustomers: topWatch.filter(Boolean),
      summary: `${customers.length} 位客户入库，观看榜 ${item.watchRanks.length} 人、点赞榜 ${item.likeRanks.length} 人、首关榜 ${item.firstRanks.length} 人`
    };
  }).sort((a, b) => new Date(b.analyzedAt || 0) - new Date(a.analyzedAt || 0));
}

function inferCustomerPersona(customerInput) {
  const customer = normalizeCustomerEntry(customerInput);
  const sessions = Array.isArray(customer.sessions) ? customer.sessions : [];
  const bestRank = Number(customer.bestRank || 0);
  const avgWatchSeconds = Number(customer.avgWatchSeconds || 0);
  const accompanyValues = sessions.map((item) => parseNumberValue(item?.accompanyCount)).filter((value) => value > 0);
  const commentValues = sessions.map((item) => parseNumberValue(item?.commentCount)).filter((value) => value > 0);
  const likeValues = sessions.map((item) => parseNumberValue(item?.likeCount)).filter((value) => value > 0);
  const contributionValues = sessions.map((item) => parseNumberValue(item?.contributionValue)).filter((value) => value > 0);
  const tagText = [...(customer.tags || []), ...(customer.labels || [])].join(" ");
  const segments = [];
  const reasons = [];

  if (sessions.length >= 3 || accompanyValues.some((value) => value >= 3) || /粉丝/.test(tagText)) {
    segments.push("高陪伴客户");
    reasons.push("多次出现在观看榜单或已显式带有粉丝标签");
  }
  if (bestRank > 0 && bestRank <= 10) {
    segments.push("核心留存客户");
    reasons.push(`历史最好排名进入前 ${bestRank}`);
  }
  if (commentValues.some((value) => value >= 5) || likeValues.some((value) => value >= 20)) {
    segments.push("高互动客户");
    reasons.push("评论或点赞行为明显更活跃");
  }
  if (contributionValues.some((value) => value > 0) || sessions.some((item) => String(item?.firstGift || "").trim())) {
    segments.push("付费潜力客户");
    reasons.push("出现贡献值或首次送礼字段");
  }
  if (avgWatchSeconds >= 1800 || sessions.some((item) => Number(item?.watchDurationSeconds || 0) >= 1800)) {
    segments.push("长时观看客户");
    reasons.push("单场或平均观看时长较长");
  }
  if (!segments.length) {
    segments.push("待观察客户");
    reasons.push("当前只拿到榜单曝光，互动和付费信号不足");
  }

  let summary = "";
  if (segments.includes("核心留存客户") && segments.includes("高互动客户")) {
    summary = "稳定陪伴且互动意愿高，值得重点运营";
  } else if (segments.includes("高陪伴客户") && segments.includes("付费潜力客户")) {
    summary = "长期停留并具备付费迹象，可重点转化";
  } else if (segments.includes("长时观看客户")) {
    summary = "愿意持续停留，适合承接深度内容";
  } else if (segments.includes("待观察客户")) {
    summary = "目前只有基础留痕，建议继续跟踪后再判断";
  } else {
    summary = `${segments[0]}，建议结合后续场次继续观察`;
  }

  return {
    segments: [...new Set(segments)],
    reasons: [...new Set(reasons)],
    summary
  };
}

function buildAnchorCustomerSummary(anchorName) {
  const safeName = normalizeCustomerAnchorName(anchorName || "");
  const entries = (Array.isArray(state.customerEntries) ? state.customerEntries : [])
    .map(normalizeCustomerEntry)
    .filter((item) => Array.isArray(item.sessions) && item.sessions.some((session) => normalizeCustomerAnchorName(session?.anchorName || "", item) === safeName));
  if (!entries.length) {
    return {
      totalCustomers: 0,
      totalSessions: 0,
      segmentCounts: {},
      topCustomers: []
    };
  }
  const segmentCounts = {};
  const topCustomers = entries
    .slice()
    .sort((a, b) => {
      const aRank = Number(a.bestRank || 999999);
      const bRank = Number(b.bestRank || 999999);
      if (aRank !== bRank) return aRank - bRank;
      return new Date(b.latestAnalyzedAt || 0) - new Date(a.latestAnalyzedAt || 0);
    })
    .slice(0, 8)
    .map((item) => {
      const persona = inferCustomerPersona(item);
      persona.segments.forEach((segment) => {
        segmentCounts[segment] = Number(segmentCounts[segment] || 0) + 1;
      });
      return {
        ...item,
        persona
      };
    });
  entries.forEach((item) => {
    const persona = inferCustomerPersona(item);
    persona.segments.forEach((segment) => {
      segmentCounts[segment] = Number(segmentCounts[segment] || 0) + 1;
    });
  });
  return {
    totalCustomers: entries.length,
    totalSessions: entries.reduce((sum, item) => sum + (Array.isArray(item.sessions) ? item.sessions.filter((session) => normalizeCustomerAnchorName(session?.anchorName || "", item) === safeName).length : 0), 0),
    segmentCounts,
    topCustomers
  };
}

function buildCustomerAnchorGroups(keyword = "") {
  const normalizedKeyword = String(keyword || "").trim().toLowerCase();
  if (Array.isArray(state.customerAnchorGroups) && state.customerAnchorGroups.length) {
    return state.customerAnchorGroups
      .filter((group) => {
        if (!normalizedKeyword) return true;
        const haystack = [
          group.anchorName,
          ...(Array.isArray(group.customers) ? group.customers.map((item) => item.customerName).slice(0, 20) : [])
        ].join(" ").toLowerCase();
        return haystack.includes(normalizedKeyword);
      })
      .map((group) => ({
        ...group,
        customers: Array.isArray(group.customers) ? group.customers : [],
        uniqueCustomerCount: Number(group.uniqueCustomerCount || 0),
        totalSessions: Number(group.totalSessions || 0),
        bestRank: Number(group.bestRank || 0)
      }));
  }
  const sourceEntries = Array.isArray(state.customerEntries) ? state.customerEntries : [];
  const groups = new Map();
  sourceEntries.map(normalizeCustomerEntry).forEach((entry) => {
    const sessions = Array.isArray(entry.sessions) ? entry.sessions : [];
    const anchorMap = new Map();
    sessions.forEach((session) => {
      const anchorName = normalizeCustomerAnchorName(session?.anchorName || entry.latestAnchorName || "未识别主播", entry);
      const list = anchorMap.get(anchorName) || [];
      list.push({ ...session, anchorName });
      anchorMap.set(anchorName, list);
    });
    if (!anchorMap.size) {
      const anchorName = normalizeCustomerAnchorName(entry.latestAnchorName || "未识别主播", entry);
      anchorMap.set(anchorName, []);
    }
    anchorMap.forEach((anchorSessions, anchorName) => {
      const latestSession = anchorSessions
        .slice()
        .sort((a, b) => new Date(b?.analyzedAt || 0) - new Date(a?.analyzedAt || 0))[0] || null;
      const projected = {
        ...entry,
        anchorName,
        latestAnchorName: anchorName,
        sessions: anchorSessions,
        latestAnalyzedAt: latestSession?.analyzedAt || entry.latestAnalyzedAt,
        latestLiveTheme: latestSession?.liveTheme || entry.latestLiveTheme,
        latestWatchDuration: latestSession?.watchDurationRaw || entry.latestWatchDuration,
        latestRank: latestSession?.watchRank || entry.latestRank,
        bestRank: anchorSessions.reduce((best, item) => {
          const rank = Number(item?.watchRank || 0);
          if (!rank) return best;
          if (!best) return rank;
          return Math.min(best, rank);
        }, 0) || entry.bestRank || 0,
        avgWatchSeconds: anchorSessions.length
          ? Math.round(anchorSessions.reduce((sum, item) => sum + Number(item?.watchDurationSeconds || 0), 0) / anchorSessions.length)
          : entry.avgWatchSeconds || 0
      };
      const haystack = [
        anchorName,
        projected.customerName,
        projected.latestLiveTheme,
        ...(Array.isArray(projected.tags) ? projected.tags : []),
        ...(Array.isArray(projected.labels) ? projected.labels : [])
      ].join(" ").toLowerCase();
      if (normalizedKeyword && !haystack.includes(normalizedKeyword)) return;
      const group = groups.get(anchorName) || {
        anchorName,
        customers: [],
        totalSessions: 0,
        latestAnalyzedAt: "",
        bestRank: 0
      };
      group.customers.push(projected);
      group.totalSessions += anchorSessions.length;
      const latestAt = latestSession?.analyzedAt || entry.latestAnalyzedAt || "";
      if (!group.latestAnalyzedAt || new Date(latestAt || 0) > new Date(group.latestAnalyzedAt || 0)) {
        group.latestAnalyzedAt = latestAt;
      }
      const rank = Number(projected.bestRank || 0);
      if (rank && (!group.bestRank || rank < group.bestRank)) group.bestRank = rank;
      groups.set(anchorName, group);
    });
  });
  return [...groups.values()].map((group) => ({
    ...group,
    uniqueCustomerCount: group.customers.length,
    customers: group.customers.slice().sort((a, b) => {
      const aRank = Number(a.bestRank || 999999);
      const bRank = Number(b.bestRank || 999999);
      if (aRank !== bRank) return aRank - bRank;
      return new Date(b.latestAnalyzedAt || 0) - new Date(a.latestAnalyzedAt || 0);
    })
  })).sort((a, b) => {
    const aDate = new Date(a.latestAnalyzedAt || 0);
    const bDate = new Date(b.latestAnalyzedAt || 0);
    if (aDate.getTime() !== bDate.getTime()) return bDate - aDate;
    return a.anchorName.localeCompare(b.anchorName, "zh-Hans-CN");
  });
}

function renderCustomerLibraryStats(entries) {
  if (state.customerLibraryStats) {
    const stats = state.customerLibraryStats;
    if (els.customerLibraryCount) els.customerLibraryCount.textContent = String(stats.customerCount || 0);
    if (els.customerSessionCount) els.customerSessionCount.textContent = String(stats.sessionCount || 0);
    if (els.customerTopRankedCount) els.customerTopRankedCount.textContent = String(stats.anchorCount || 0);
    if (els.customerLatestDate) els.customerLatestDate.textContent = stats.latestAnalyzedAt ? formatDateTime(stats.latestAnalyzedAt) : "—";
    return;
  }
  const items = Array.isArray(entries) ? entries.map(normalizeCustomerEntry) : [];
  const sessionCount = items.reduce((sum, item) => sum + (Array.isArray(item.sessions) ? item.sessions.length : 0), 0);
  const topRanked = items.filter((item) => Number(item.bestRank || 0) > 0 && Number(item.bestRank || 0) <= 10).length;
  const latest = items
    .slice()
    .sort((a, b) => new Date(b.latestAnalyzedAt || 0) - new Date(a.latestAnalyzedAt || 0))[0];
  if (els.customerLibraryCount) els.customerLibraryCount.textContent = String(items.length);
  if (els.customerSessionCount) els.customerSessionCount.textContent = String(sessionCount);
  if (els.customerTopRankedCount) els.customerTopRankedCount.textContent = String(topRanked);
  if (els.customerLatestDate) els.customerLatestDate.textContent = latest ? formatDateTime(latest.latestAnalyzedAt) : "—";
}

function renderCustomerAnchorDetail(anchorGroup) {
  if (!els.customerLibraryDetail || !els.customerLibraryDetailMeta) return;
  if (!anchorGroup) {
    els.customerLibraryDetailMeta.textContent = "未选择";
    els.customerLibraryDetail.innerHTML = `<div class="muted">先在左侧选择一个主播，再查看该主播名下客户详情。</div>`;
    return;
  }
  const summary = state.customerLibraryStats
    ? {
        totalCustomers: Number(anchorGroup.uniqueCustomerCount || 0),
        totalSessions: Number(anchorGroup.totalSessions || 0),
        segmentCounts: anchorGroup.segmentCounts || {},
        topCustomers: Array.isArray(anchorGroup.customers) ? anchorGroup.customers : []
      }
    : buildAnchorCustomerSummary(anchorGroup.anchorName);
  const topSegments = Object.entries(summary.segmentCounts || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const topCustomers = (Array.isArray(anchorGroup.customers) ? anchorGroup.customers : []).slice(0, 6);
  const liveAnalyses = Array.isArray(anchorGroup.liveAnalyses)
    ? anchorGroup.liveAnalyses.slice(0, 12)
    : buildAnchorLiveCustomerAnalyses(anchorGroup.anchorName).slice(0, 12);
  els.customerLibraryDetailMeta.textContent = `${anchorGroup.anchorName} · ${formatDateTime(anchorGroup.latestAnalyzedAt)}`;
  els.customerLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div class="g3 m-0">
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">不重复客户数</div><span class="panel-act">${anchorGroup.uniqueCustomerCount}</span></div><div class="muted">当前主播名下已沉淀客户</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">直播入库次数</div><span class="panel-act">${anchorGroup.totalSessions}</span></div><div class="muted">库内保留的历史观看会话</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">最好客户排名</div><span class="panel-act">${anchorGroup.bestRank ? `Top ${anchorGroup.bestRank}` : "未提供"}</span></div><div class="muted">该主播历史客户榜最好名次</div></div>
      </div>
      <div class="panel" style="margin:0;border-color:rgba(200,146,42,.32);">
        <div class="panel-hd"><div class="panel-title">粉丝运营分析</div><span class="panel-act">独立页面</span></div>
        <div class="muted" style="font-size:12px;line-height:1.8;margin-bottom:12px;">右侧只保留该主播粉丝总概览。粉丝明细列表和趋势看板都放到独立页面，避免右侧详情过长。</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a class="btn btn-gold" target="_blank" href="/customer-list.html?anchor=${encodeURIComponent(anchorGroup.anchorName)}" style="display:inline-flex;">打开个人粉丝列表</a>
          <a class="btn btn-outline" target="_blank" href="/customer-trends.html?anchor=${encodeURIComponent(anchorGroup.anchorName)}" style="display:inline-flex;">打开粉丝运营趋势看板</a>
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">客户结构概览</div><span class="panel-act">${escapeHtml(anchorGroup.anchorName)}</span></div>
        <div class="wrap-gap-sm">${topSegments.length ? topSegments.map(([label, count]) => `<span class="eval-tag">${escapeHtml(label)} · ${count}</span>`).join("") : '<span class="muted">暂无分层标签</span>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">优先关注客户</div><span class="panel-act">${topCustomers.length} 位</span></div>
        <div class="col-gap-sm">
          ${topCustomers.map((item) => `
            <a class="analyst-row library-row" target="_blank" href="/customer-profile.html?customer=${encodeURIComponent(item.id || item.customerName)}&anchor=${encodeURIComponent(anchorGroup.anchorName)}">
              <div class="a-avatar">${escapeHtml((item.customerName || "客").slice(0,1))}</div>
              <div class="library-card-main">
                <div class="library-card-head">
                  <div class="library-card-title">${escapeHtml(item.customerName || "未命名客户")}</div>
                  <div class="library-card-side">
                    <div class="mono gold" style="font-size:13px;font-weight:700;">${item.bestRank ? `Top ${escapeHtml(String(item.bestRank))}` : "未提供"}</div>
                    <div class="text-xs muted">${escapeHtml(formatDateTime(item.latestAnalyzedAt))}</div>
                  </div>
                </div>
                  <div class="library-card-summary">${escapeHtml(item.personaSummary || inferCustomerPersona(item).summary)}</div>
              </div>
            </a>
          `).join("")}
        </div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">每场直播客户分析</div><span class="panel-act">${liveAnalyses.length} 场</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:520px;overflow:auto;padding-right:4px;">
          ${liveAnalyses.length ? liveAnalyses.map((live) => `
            <div style="padding:12px 14px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-bg-2);">
              <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;">
                <div>
                  <div style="font-size:14px;font-weight:700;color:var(--color-text-0);">${escapeHtml(live.liveTheme || live.metrics?.liveTitle || "未填写主题")}</div>
                  <div style="font-size:12px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(live.analyzedAt))}${live.roomId ? ` · Room ${escapeHtml(live.roomId)}` : ""}</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
                  <span class="eval-tag">客户 ${escapeHtml(String(live.uniqueCustomerCount))}</span>
                  <span class="eval-tag">观看榜 ${escapeHtml(String(live.watchRankCount))}</span>
                  <span class="eval-tag">点赞榜 ${escapeHtml(String(live.likeRankCount))}</span>
                  <span class="eval-tag">首关榜 ${escapeHtml(String(live.firstRankCount))}</span>
                </div>
              </div>
              <div style="font-size:12px;color:var(--color-text-1);line-height:1.8;margin-top:10px;">${escapeHtml(live.summary)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
                <span class="eval-tag">平均观看 ${escapeHtml(formatWatchDuration(live.avgWatchSeconds))}</span>
                ${live.followerCount ? `<span class="eval-tag">粉丝客户 ${escapeHtml(String(live.followerCount))}</span>` : ""}
                ${live.paidCount ? `<span class="eval-tag">付费潜力 ${escapeHtml(String(live.paidCount))}</span>` : ""}
                ${live.metrics?.acu ? `<span class="eval-tag">在线峰值 ${escapeHtml(String(live.metrics.acu))}</span>` : ""}
                ${live.metrics?.duration ? `<span class="eval-tag">时长 ${escapeHtml(String(live.metrics.duration))}</span>` : ""}
              </div>
              ${live.topWatchCustomers.length ? `<div style="font-size:12px;color:var(--color-text-2);margin-top:10px;">核心客户：${escapeHtml(live.topWatchCustomers.join("、"))}</div>` : ""}
            </div>
          `).join("") : `<div class="muted">当前主播还没有按场次聚合出来的客户分析。</div>`}
        </div>
      </div>
    </div>
  `;
}

function renderCustomerLibraryDetail(entry) {
  const customer = entry ? normalizeCustomerEntry(entry) : null;
  if (!els.customerLibraryDetail || !els.customerLibraryDetailMeta) return;
  if (!customer) {
    els.customerLibraryDetailMeta.textContent = "未选择";
    els.customerLibraryDetail.innerHTML = `<div class="muted">暂无客户资料。先在直播分析里上传一份带“观看时长榜单”的融合报告并完成分析。</div>`;
    return;
  }
  els.customerLibraryDetailMeta.textContent = `${customer.customerName} · ${formatDateTime(customer.latestAnalyzedAt)}`;
  const sessions = Array.isArray(customer.sessions) ? customer.sessions : [];
  const persona = inferCustomerPersona(customer);
  els.customerLibraryDetail.innerHTML = `
    <div class="col-gap-base">
      <div class="g3 m-0">
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">最佳排名</div><span class="panel-act">${customer.bestRank ? `Top ${customer.bestRank}` : "未提供"}</span></div><div class="muted">${customer.bestRank ? `该客户历史最好进入第 ${customer.bestRank} 名` : "原始文件未提供有效排名"}</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">平均观看时长</div><span class="panel-act">${formatWatchDuration(customer.avgWatchSeconds)}</span></div><div class="muted">若原始文件无时长值，暂时只保留排名与场次沉淀</div></div>
        <div class="panel m-0"><div class="panel-hd"><div class="panel-title">历史场次</div><span class="panel-act">${sessions.length} 次</span></div><div class="muted">${escapeHtml(customer.latestAnchorName || "未识别主播")} / ${escapeHtml(customer.latestLiveTheme || "未填写主题")}</div></div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">客户画像</div><span class="panel-act">${escapeHtml(persona.summary)}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">${persona.segments.map((segment) => `<span class="eval-tag">${escapeHtml(segment)}</span>`).join("")}</div>
        <div style="font-size:12px;color:var(--color-text-1);line-height:1.8;">${persona.reasons.map((reason) => `- ${escapeHtml(reason)}`).join("<br>")}</div>
      </div>
      <div class="panel" style="margin:0;border-color:rgba(200,146,42,.32);">
        <div class="panel-hd"><div class="panel-title">粉丝个人数据页</div><span class="panel-act">独立页面</span></div>
        <div class="muted" style="font-size:12px;line-height:1.8;margin-bottom:12px;">打开该客户的完整历史观看记录、主播关联、排名变化和标签沉淀。</div>
        <a class="btn btn-gold" target="_blank" href="/customer-profile.html?customer=${encodeURIComponent(customer.id || customer.customerName)}&anchor=${encodeURIComponent(state.currentCustomerAnchorName || customer.latestAnchorName || "")}" style="display:inline-flex;">打开粉丝个人数据页</a>
      </div>
      <div>
        <div style="font-size:13px;color:var(--color-text-2);margin-bottom:8px;">客户标签</div>
        <div class="wrap-gap-sm">${(customer.tags.length ? customer.tags : customer.labels).slice(0, 12).map((tag) => `<span class="eval-tag">${escapeHtml(tag)}</span>`).join("") || '<span class="muted">暂无标签</span>'}</div>
      </div>
      <div class="panel m-0">
        <div class="panel-hd"><div class="panel-title">历史观看记录</div><span class="panel-act">${sessions.length} 条</span></div>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:520px;overflow:auto;padding-right:4px;">
          ${sessions.map((session) => `
            <div style="padding:12px 14px;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-bg-2);">
              <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
                <div>
                  <div style="font-size:14px;font-weight:700;color:var(--color-text-0);">${escapeHtml(session.anchorName || "未识别主播")} · ${escapeHtml(session.liveTheme || REPORT_TYPE_META[session.reportType]?.title || "直播分析")}</div>
                  <div style="font-size:12px;color:var(--color-text-2);margin-top:6px;">${escapeHtml(formatDateTime(session.analyzedAt))} · 排名 ${escapeHtml(String(session.watchRank || "—"))} · 观看 ${escapeHtml(session.watchDurationRaw || formatWatchDuration(session.watchDurationSeconds))}</div>
                </div>
                <div style="font-size:11px;color:var(--color-text-2);text-align:right;">${escapeHtml(session.sourceFile || "手动录入")}</div>
              </div>
              <div style="font-size:12px;color:var(--color-text-1);line-height:1.7;margin-top:10px;">${escapeHtml(session.analysisSummary || "暂无本场分析摘要")}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">
                ${session.firstGift ? `<span class="eval-tag">首次送礼：${escapeHtml(session.firstGift)}</span>` : ""}
                ${session.commentCount ? `<span class="eval-tag">评论：${escapeHtml(session.commentCount)}</span>` : ""}
                ${session.likeCount ? `<span class="eval-tag">点赞：${escapeHtml(session.likeCount)}</span>` : ""}
                ${session.accompanyCount ? `<span class="eval-tag">近15天陪伴：${escapeHtml(session.accompanyCount)}</span>` : ""}
              </div>
            </div>
          `).join("") || `<div class="muted">暂无历史记录。</div>`}
        </div>
      </div>
    </div>
  `;
}

function renderCustomerLibraryList() {
  const keyword = String(els.customerLibrarySearch?.value || "").trim().toLowerCase();
  const groups = buildCustomerAnchorGroups(keyword);
  renderCustomerLibraryStats(state.customerEntries);
  if (!groups.length) {
    if (els.customerLibraryBrowseTitle) els.customerLibraryBrowseTitle.textContent = "主播列表";
    if (els.customerLibraryBackBtn) els.customerLibraryBackBtn.style.display = "none";
    if (els.customerLibraryListSection) els.customerLibraryListSection.style.display = "none";
    if (els.customerLibraryAnchorList) els.customerLibraryAnchorList.style.display = "flex";
    if (els.customerLibraryAnchorList) {
      els.customerLibraryAnchorList.innerHTML = `<div class="muted">暂无匹配主播。先上传带观看时长榜单的融合报告并完成分析。</div>`;
    }
    if (els.customerLibraryList) els.customerLibraryList.innerHTML = `<div class="muted">暂无匹配客户。</div>`;
    if (els.customerLibraryListMeta) els.customerLibraryListMeta.textContent = "未选择主播";
    renderCustomerAnchorDetail(null);
    return;
  }
  const activeAnchorName = state.currentCustomerAnchorName && groups.some((item) => item.anchorName === state.currentCustomerAnchorName)
    ? state.currentCustomerAnchorName
    : "";
  if (!activeAnchorName) {
    state.currentCustomerAnchorName = "";
    state.currentCustomerEntryId = "";
  }
  const activeGroup = activeAnchorName
    ? (groups.find((item) => item.anchorName === activeAnchorName) || null)
    : null;
  if (els.customerLibraryAnchorList) {
    els.customerLibraryAnchorList.innerHTML = groups.map((group) => {
      const isActive = group.anchorName === activeAnchorName;
      return `
        <button class="${libraryRowClass(isActive)}" onclick="openCustomerAnchor('${encodeURIComponent(group.anchorName)}')">
          <div class="a-avatar">${escapeHtml((group.anchorName || "主").slice(0,1))}</div>
          <div class="library-card-main">
            <div class="library-card-head">
              <div class="library-card-title">${escapeHtml(group.anchorName)}</div>
              <div class="library-card-side">
                <div class="mono gold" style="font-size:13px;font-weight:700;">${group.uniqueCustomerCount} 客户</div>
                <div class="text-xs muted">${escapeHtml(formatDateTime(group.latestAnalyzedAt))}</div>
              </div>
            </div>
            <div class="library-card-summary">已沉淀 ${group.totalSessions} 次直播客户记录</div>
            <div class="wrap-gap-sm-mt">
              <span class="eval-tag">${escapeHtml(`去重客户 ${group.uniqueCustomerCount}`)}</span>
              <span class="eval-tag">${escapeHtml(`直播 ${group.totalSessions} 次`)}</span>
              ${group.bestRank ? `<span class="eval-tag">${escapeHtml(`最好 Top ${group.bestRank}`)}</span>` : ""}
            </div>
          </div>
        </button>
      `;
    }).join("");
  }
  if (!activeGroup) {
    if (els.customerLibraryBrowseTitle) els.customerLibraryBrowseTitle.textContent = "主播列表";
    if (els.customerLibraryBackBtn) els.customerLibraryBackBtn.style.display = "none";
    if (els.customerLibraryListSection) els.customerLibraryListSection.style.display = "none";
    if (els.customerLibraryAnchorList) els.customerLibraryAnchorList.style.display = "flex";
    if (els.customerLibraryListMeta) els.customerLibraryListMeta.textContent = "先选择主播";
    if (els.customerLibraryList) els.customerLibraryList.innerHTML = "";
    renderCustomerAnchorDetail(null);
    return;
  }
  if (els.customerLibraryBrowseTitle) els.customerLibraryBrowseTitle.textContent = "主播列表";
  if (els.customerLibraryBackBtn) els.customerLibraryBackBtn.style.display = "none";
  if (els.customerLibraryListSection) els.customerLibraryListSection.style.display = "none";
  if (els.customerLibraryAnchorList) els.customerLibraryAnchorList.style.display = "flex";
  if (els.customerLibraryListMeta) {
    els.customerLibraryListMeta.textContent = `${activeGroup.anchorName} · ${activeGroup.uniqueCustomerCount} 位客户`;
  }
  if (els.customerLibraryList) els.customerLibraryList.innerHTML = "";
  renderCustomerAnchorDetail(activeGroup);
}

function openCustomerAnchor(anchorName) {
  state.currentCustomerAnchorName = decodeURIComponent(String(anchorName || ""));
  state.currentCustomerEntryId = "";
  renderCustomerLibraryList();
}

function resetCustomerAnchor() {
  state.currentCustomerAnchorName = "";
  state.currentCustomerEntryId = "";
  renderCustomerLibraryList();
}

function openCustomerEntry(entryId) {
  const safeId = decodeURIComponent(String(entryId || ""));
  const groups = buildCustomerAnchorGroups(String(els.customerLibrarySearch?.value || "").trim().toLowerCase());
  const activeGroup = groups.find((item) => item.anchorName === state.currentCustomerAnchorName) || groups[0] || null;
  const entry = activeGroup?.customers?.find((item) => item.id === safeId) || null;
  if (entry) {
    window.open(`/customer-profile.html?customer=${encodeURIComponent(entry.id || entry.customerName)}&anchor=${encodeURIComponent(activeGroup?.anchorName || "")}`, "_blank");
  }
}

async function loadCustomerLibrary() {
  try {
    const response = await apiFetch("/api/customer-library?mode=anchors");
    const payload = await response.json();
    state.customerEntries = Array.isArray(payload.customers) ? payload.customers : [];
    state.customerAnchorGroups = Array.isArray(payload.anchorGroups) ? payload.anchorGroups : [];
    state.customerLibraryStats = payload.stats && typeof payload.stats === "object" ? payload.stats : null;
    renderCustomerLibraryList();
  } catch (error) {
    if (els.customerLibraryList) {
      els.customerLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "客户库加载失败")}</div>`;
    }
    renderCustomerLibraryDetail(null);
  }
}

function buildCustomerEntriesFromSupplement(markdown) {
  const rawText = String(
    state.fileData.metricsSupplementRaw
    || els.metricsRawText?.value
    || state.fileData.metricsSupplement
    || ""
  ).trim();
  if (!rawText) return [];
  const rows = parseViewingDurationRows(rawText);
  if (!rows.length) return [];
  const profilePayload = extractAnchorProfilePayload(markdown);
  const analyzedAt = profilePayload.analyzedAt || new Date().toISOString();
  const sourceFile = String(state.fileMeta.metricsSupplement || "").trim();
  const analysisSummary = extractSnapshotConclusion(markdown);
  const sessionBase = `${profilePayload.anchorName || "未命名主播"}::${profilePayload.liveTheme || ""}::${analyzedAt}`;
  return rows.map((row, index) => ({
    id: `customer-${normalizeMarkdownFieldLine(row.customerName || `客户${index + 1}`).replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-") || `customer-${Date.now()}-${index}`}`,
    sessionId: `${sessionBase}::${row.customerName}::${row.rank || index + 1}`,
    customerName: row.customerName,
    analyzedAt,
    anchorName: profilePayload.anchorName || "",
    liveTheme: profilePayload.liveTheme || "",
    reportType: profilePayload.reportType || getSelectedReportType(),
    analysisSummary,
    complianceLevel: profilePayload.complianceLevel || "",
    sourceFile: sourceFile || String(state.fileMeta.metrics || "").trim(),
    watchRank: row.rank || index + 1,
    watchDurationRaw: row.watchDurationRaw || "",
    watchDurationSeconds: Number(row.watchDurationSeconds || 0),
    contributionValue: row.contributionValue || "",
    firstGift: row.firstGift || "",
    commentCount: row.commentCount || "",
    likeCount: row.likeCount || "",
    accompanyCount: row.accompanyCount || "",
    labels: row.tags || [],
    tags: row.tags || []
  }));
}

async function saveCurrentCustomerLibrary(markdown) {
  const reportType = getSelectedReportType();
  if (reportType === "newbieInterview") return;
  const entries = buildCustomerEntriesFromSupplement(markdown);
  if (!entries.length) return;
  try {
    const response = await apiFetch("/api/customer-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entries })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "客户库入库失败");
    state.customerEntries = Array.isArray(payload.customers) ? payload.customers : state.customerEntries;
    renderCustomerLibraryList();
    showToast(`客户库已入库：${entries.length} 位客户`);
  } catch (error) {
    console.warn("customer-library-save-failed", error);
  }
}

function openAnchorProfile(profileId) {
  const safeId = decodeURIComponent(String(profileId || ""));
  state.currentAnchorProfileId = safeId;
  state.currentAnchorSnapshotKey = "";
  const profile = state.anchorProfiles.find((item) => item.id === safeId) || null;
  renderAnchorLibraryList();
  renderAnchorLibraryDetail(profile);
}

async function deleteAnchorProfile(anchorId, anchorName) {
  const id = decodeURIComponent(anchorId || "");
  const name = decodeURIComponent(anchorName || "");
  if (!id && !name) {
    showToast("缺少主播信息");
    return;
  }
  if (!confirm(`确定删除主播「${name}」及其所有关联数据？\n\n将同时删除：\n- 主播资料库记录\n- 该主播的所有逐字稿\n- 该主播的所有分析报告（蒸馏库）\n- 该主播来源的合规库条目\n- 该主播来源的案例库条目\n\n此操作不可恢复！`)) {
    return;
  }
  try {
    const response = await apiFetch("/api/anchor-profiles", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, anchorName: name })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "删除失败");
    // 从本地状态移除
    state.anchorProfiles = state.anchorProfiles.filter(p => p.id !== id && p.anchorName !== name);
    // 清空当前选中
    state.currentAnchorProfileId = "";
    state.currentAnchorSnapshotKey = "";
    renderAnchorLibraryList();
    renderAnchorLibraryDetail(null);
    refreshDerivedViews();
    showToast(`已删除主播「${name}」及其所有关联数据`);
  } catch (error) {
    showToast("删除失败: " + error.message);
  }
}

async function loadAnchorProfiles() {
  // 恢复上次停留的详情页 Tab（存在 localStorage，默认画像概览）
  restoreAnchorLibraryTab();
  try {
    const response = await apiFetch("/api/anchor-profiles");
    const payload = await response.json();
    state.anchorProfiles = Array.isArray(payload.profiles) ? payload.profiles : [];
    renderAnchorLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
  } catch (error) {
    els.anchorLibraryList.innerHTML = `<div class="muted">${escapeHtml(error.message || "主播资料库加载失败")}</div>`;
    renderAnchorLibraryDetail(null);
  }
}

async function saveCurrentAnalysisToLibrary(markdown) {
  const reportType = getSelectedReportType();
  if (!["anchorEvaluation", "newbieInterview"].includes(reportType)) return;
  const profilePayload = extractAnchorProfilePayload(markdown);
  if (!profilePayload.anchorName || /未命名(主播|候选人)/.test(profilePayload.anchorName)) return;
  try {
    const response = await apiFetch("/api/anchor-profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profile: profilePayload })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "主播资料入库失败");
    state.anchorProfiles = Array.isArray(payload.profiles) ? payload.profiles : state.anchorProfiles;
    renderAnchorLibraryList();
    refreshDerivedViews();
    updateAdminDashboardSummary();
    showToast("主播资料已入库");
  } catch (error) {
    console.warn("anchor-library-save-failed", error);
  }
}

async function persistCurrentAnalysisBundle(markdown) {
  const sourceMarkdown = String(markdown || "").trim();
  if (!sourceMarkdown) return;
  const reportType = getSelectedReportType();
  const profilePayload = extractAnchorProfilePayload(sourceMarkdown);
  const transcriptEntry = extractTranscriptLibraryPayload(sourceMarkdown);
  const customerEntries = reportType === "newbieInterview" ? [] : buildCustomerEntriesFromSupplement(sourceMarkdown);
  const reportTitle = getCurrentReportTitle();
  // 行标识末段原来是 Date.now()，每次保存都生成新主键，后端的 ON DUPLICATE KEY UPDATE
  // 形同虚设 —— 同一份逐字稿重跑分析就会多一条报告（实测积到 7 条）。
  // 换成「逐字稿正文指纹」：同一份稿子 → 同一主键 → 就地覆盖更新。
  // 注意必须用逐字稿正文而不是分析产出的 markdown：markdown 每次生成都不同，拿它做指纹等于没换。
  const reportIdentity = stableTextFingerprint(transcriptEntry?.transcriptText) || Date.now();
  const reportIdBase = `${profilePayload.anchorName || "analysis"}-${reportType}-${reportIdentity}`
    .replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const payload = {
    report: {
      id: `report-${reportIdBase || Date.now()}`,
      title: reportTitle,
      reportType,
      anchorName: profilePayload.anchorName || "",
      liveTheme: profilePayload.liveTheme || "",
      summary: extractSnapshotConclusion(sourceMarkdown),
      markdown: sourceMarkdown,
      html: els.liveResult?.innerHTML || "",
      aiMeta: state.lastAiMeta || null,
      createdAt: new Date().toISOString()
    },
    transcriptEntry,
    anchorProfile: ["anchorEvaluation", "newbieInterview"].includes(reportType) ? profilePayload : null,
    customerEntries,
    complianceEntries: extractComplianceEntriesFromMarkdown(sourceMarkdown),
    caseEntries: extractCaseEntriesFromMarkdown(sourceMarkdown)
  };
  try {
    const response = await apiFetch("/api/analysis-persist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "分析结果沉淀失败");
    if (result.transcriptEntry && hasDashboardPermission("transcript-library")) {
      state.transcriptEntries = getDedupedTranscriptEntries([result.transcriptEntry, ...(state.transcriptEntries || [])]);
      renderTranscriptLibraryList();
    }
    if (result.complianceEntries?.length && hasDashboardPermission("compliance-library")) {
      state.complianceEntries = [...result.complianceEntries, ...(state.complianceEntries || [])];
      renderComplianceLibraryList();
    }
    if (result.caseEntries?.length && hasDashboardPermission("case-library")) {
      state.caseEntries = [...result.caseEntries, ...(state.caseEntries || [])];
      renderCaseLibraryList();
    }
    if (hasDashboardPermission("anchor-library")) {
      await loadAnchorProfiles().catch((error) => console.warn("anchor-library-refresh-failed", error));
    }
    if (customerEntries.length && hasDashboardPermission("customer-library")) {
      await loadCustomerLibrary().catch((error) => console.warn("customer-library-refresh-failed", error));
    }
    refreshDerivedViews();
    updateAdminDashboardSummary();
    showToast("分析结果已沉淀到平台共享库");
  } catch (error) {
    console.warn("analysis-persist-failed", error);
    showToast(error.message || "分析结果沉淀失败");
  }
}

function showPortrait() {
  const d = document.getElementById("portraitDetail");
  d.style.display = d.style.display === "none" ? "block" : "none";
}

function runBacktest() {
  window.FinVueBacktest?.run?.();
}

function drawSpark(id, customData, color2) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  requestAnimationFrame(() => {
    const W = canvas.offsetWidth, H = canvas.offsetHeight;
    if (!W || !H) return;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d");
    const data = customData || [4,6,5,8,7,9,11,10,13,12,15,14,16,13,18,15,17,14,16,18,13,15,12,14,11,13,16,17,15,18];
    const min = Math.min(...data), max = Math.max(...data);
    const pad = 6;
    const pts = data.map((v, i) => ({ x: pad + (i / (data.length - 1)) * (W - pad * 2), y: H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2) }));
    const col = color2 ? "#2DBD85" : "#C8922A";
    const colA = color2 ? "rgba(45,189,133," : "rgba(200,146,42,";
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, colA + "0.2)");
    g.addColorStop(1, colA + "0)");
    ctx.beginPath(); ctx.moveTo(pts[0].x, H); pts.forEach((p) => ctx.lineTo(p.x, p.y)); ctx.lineTo(pts[pts.length - 1].x, H); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.stroke();
    const last = pts[pts.length - 1]; ctx.beginPath(); ctx.arc(last.x, last.y, 4, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  });
}

document.getElementById("inp-p").addEventListener("keydown", (e) => {
  if (e.key === "Enter") doLogin();
});
els.username?.addEventListener("input", () => {
  els.username.dataset.userEdited = "1";
});

els.rolePrompt?.addEventListener("input", refreshPromptSourcePanels);
els.systemPrompt?.addEventListener("input", refreshPromptSourcePanels);
els.liveSystemPromptMirror?.addEventListener("input", () => {
  els.systemPrompt.value = els.liveSystemPromptMirror.value;
});
els.metricsAnchorStart?.addEventListener("change", () => {
  state.metricsAnchorRange.start = String(els.metricsAnchorStart.value || "").trim();
});
els.metricsAnchorEnd?.addEventListener("change", () => {
  state.metricsAnchorRange.end = String(els.metricsAnchorEnd.value || "").trim();
});
els.metricsAnchorSelect?.addEventListener("change", (event) => {
  loadMetricsAnchorHistory(event.target.value);
});
els.optimizePromptLibraryBtn?.addEventListener("click", optimizePromptLibraryWithAi);
els.rolePresetSelect?.addEventListener("change", (event) => {
  selectRolePresetByKey(event.target.value);
});
els.taskPresetSelect?.addEventListener("change", (event) => {
  setTaskByKey(event.target.value);
});
els.createRolePresetBtn?.addEventListener("click", createRolePreset);
els.deleteRolePresetBtn?.addEventListener("click", deleteCurrentRolePreset);
els.saveRolePresetBtn?.addEventListener("click", saveCurrentRolePreset);
els.createTaskPresetBtn?.addEventListener("click", createTaskPreset);
els.deleteTaskPresetBtn?.addEventListener("click", deleteCurrentTaskPreset);
els.saveTaskPresetBtn?.addEventListener("click", saveCurrentTaskPreset);
els.complianceExtractPromptSelect?.addEventListener("change", (event) => {
  setLibraryExtractPrompt("compliance", event.target.value);
});
els.caseExtractPromptSelect?.addEventListener("change", (event) => {
  setLibraryExtractPrompt("case", event.target.value);
});

els.hotInp?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    addHot();
  }
});

els.saveSettingsBtn?.addEventListener("click", saveSettings);
els.refreshUsersBtn?.addEventListener("click", () => window.loadAdminUsers?.());
els.openRegistrationToggle?.addEventListener("change", (event) => window.updateAccessSettings?.(Boolean(event.target.checked)));
els.createUserBtn?.addEventListener("click", () => window.createAdminUser?.());
els.saveRemoteDbBtn?.addEventListener("click", saveRemoteDbSettings);
els.testRemoteDbBtn?.addEventListener("click", testRemoteDbConnection);
els.permissionModalClose?.addEventListener("click", () => window.closePermissionModal?.());
els.permissionModal?.addEventListener("click", (event) => {
  if (event.target === els.permissionModal) window.closePermissionModal?.();
});
els.permissionSelectAllBtn?.addEventListener("click", () => setPermissionModalChecks(true));
els.permissionClearBtn?.addEventListener("click", () => setPermissionModalChecks(false));
els.permissionSaveBtn?.addEventListener("click", () => window.savePermissionModal?.());
els.releaseModalClose?.addEventListener("click", () => closeReleaseModal(false));
els.releaseModalAck?.addEventListener("click", () => closeReleaseModal(els.releaseModalAck?.dataset.markRead !== "0"));
els.releaseModal?.addEventListener("click", (event) => {
  if (event.target === els.releaseModal) closeReleaseModal(false);
});
els.adminUserSearch?.addEventListener("input", () => window.renderAdminUsers?.());
els.anchorLibrarySearch?.addEventListener("input", renderAnchorLibraryList);
els.customerLibrarySearch?.addEventListener("input", renderCustomerLibraryList);
els.transcriptLibrarySearch?.addEventListener("input", () => {
  // 关键词变了，正文高亮会重画，跳转游标要跟着归零
  resetTranscriptHitCursor();
  renderTranscriptLibraryList();
});
els.distillLibrarySearch?.addEventListener("input", renderDistillLibrary);
els.complianceLibrarySearch?.addEventListener("input", renderComplianceLibraryList);
els.complianceLibraryLevelFilter?.addEventListener("change", renderComplianceLibraryList);
els.caseLibrarySearch?.addEventListener("input", renderCaseLibraryList);
els.anchorRolePrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.userPrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.systemPrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.externalHotTopics?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.reportFormat?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.rolePrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.taskPrompt?.addEventListener("input", () => window.updateAdminDashboardSummary?.());
els.aiRewriteComplianceBtn?.addEventListener("click", generateComplianceReplacementWithAi);
els.adminUsersTable?.addEventListener("click", async (event) => {
  const deleteButton = event.target.closest("[data-delete-user]");
  if (deleteButton) {
    await deleteAdminUser(deleteButton.dataset.deleteUser || "");
    return;
  }
  const permissionButton = event.target.closest("[data-perm-user]");
  if (permissionButton) {
    await editAdminUserPermissions(permissionButton.dataset.permUser);
    return;
  }
  const button = event.target.closest("[data-role-user]");
  if (!button) return;
  await updateAdminUserRole(button.dataset.roleUser, button.dataset.roleNext);
});
document.querySelectorAll('input[name="liveReportType"]').forEach((input) => input.addEventListener("change", () => {
  syncLiveInputCopy();
  if (typeof updateTaskConfigSummary === "function") updateTaskConfigSummary();
}));

// ⚠️ 原来挂在 window「load」事件上：load 必须等**所有**子资源下载完，
// 其中包括 4 个境外 CDN 库（冷启动实测约 2.8s）→ 工作台白等 3 秒才开始启动。
// 改挂 DOMContentLoaded：DOM 一解析完就启动，CDN 库慢或被墙都不再拖累工作台。
window.addEventListener("DOMContentLoaded", async () => {
  initTheme();
  addAiChatButton();
  document.querySelectorAll(".toggle").forEach((t) => t.addEventListener("click", () => {
    t.classList.toggle("on");
    showToast(t.classList.contains("on") ? "已开启" : "已关闭");
  }));
  await bootstrap();
  keepDefaultLoginUsernameAgainstAutofill();
  // 备用：确保下拉框和按钮被填充
  setTimeout(() => {
    renderRolePresetButtons();
    if (state.promptPresets.length === 0) {
      fetchPromptPresets();
    } else {
      renderTaskPresetButtons();
    }
    if (typeof updateTaskConfigSummary === "function") {
      updateTaskConfigSummary();
    }
  }, 500);
});

window.addEventListener("resize", () => {
  drawSpark("homeChart");
});