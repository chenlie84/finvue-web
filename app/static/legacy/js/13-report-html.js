/* FinVue legacy module: 13-report-html (index.html 拆分产物, 顺序敏感, 勿单独调整顺序) */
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
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeHtmlAttr(text) {
  return escapeHtml(text);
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

function _isUnsafeUrlValue(value) {
  const normalized = String(value || "").replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return (
    normalized.startsWith("javascript:") ||
    normalized.startsWith("vbscript:") ||
    normalized.startsWith("data:text/html") ||
    normalized.startsWith("data:image/svg+xml")
  );
}

function _stripUnsafeDomNodes(root) {
  if (!root) return;
  const blockedTags = "script,iframe,object,embed,applet,meta,base,link,form,svg";
  root.querySelectorAll(blockedTags).forEach((el) => el.remove());
  root.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || name === "srcdoc") {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((name === "href" || name === "src" || name === "xlink:href" || name === "action" || name === "formaction") && _isUnsafeUrlValue(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
}

function sanitizeHtmlFragment(html) {
  const raw = String(html || "");
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(`<body>${raw}</body>`, "text/html");
    _stripUnsafeDomNodes(doc.body);
    return doc.body.innerHTML;
  }
  return raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

function sanitizeHtmlDocumentForIframe(content) {
  let text = unwrapHtmlReportContent(content).replace(/\\n/g, "\n");
  if (typeof DOMParser !== "undefined") {
    const isFullDoc = /^<!doctype\b/i.test(text) || /^<html\b/i.test(text);
    const parsed = new DOMParser().parseFromString(isFullDoc ? text : `<body>${text}</body>`, "text/html");
    _stripUnsafeDomNodes(parsed);
    text = isFullDoc ? `<!DOCTYPE html>\n${parsed.documentElement.outerHTML}` : parsed.body.innerHTML;
  } else {
    text = sanitizeHtmlFragment(text);
  }
  text = text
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
      return sanitizeHtmlFragment(bodyMatch[1]);
    }
    // 如果没有 body 标签，尝试提取 .container 内容
    if (htmlContent.includes("<!DOCTYPE") || htmlContent.includes("<html")) {
      const containerMatch = htmlContent.match(/<div[^>]*class=["']container["'][^>]*>([\s\S]*?)<\/div>/i);
      if (containerMatch) {
        return sanitizeHtmlFragment(containerMatch[1]);
      }
      // 去掉外层 html/head/style 结构
      const headRemoved = htmlContent.replace(/<!DOCTYPE[^>]*>[\s\S]*?<\/head>/i, "").replace(/<html[^>]*>|<\/html>/gi, "").replace(/<body[^>]*>|<\/body>/gi, "").replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
      return sanitizeHtmlFragment(headRemoved.trim());
    }
    return sanitizeHtmlFragment(htmlContent);
  }

  // 检测是否直接是 HTML 内容（没有代码块标记）
  if (rawText.trim().startsWith("<!DOCTYPE") || rawText.trim().startsWith("<html")) {
    const bodyMatch = rawText.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch) {
      return sanitizeHtmlFragment(bodyMatch[1]);
    }
  }

  // 检测是否是大量 HTML 内容（包含多个 HTML 标签，如表格、卡片等）
  // 如果内容中 HTML 标签密度较高，直接返回经净化后的 HTML 内容
  const htmlTagCount = (rawText.match(/<(div|table|thead|tbody|tr|td|th|h1|h2|h3|h4|p|ul|ol|li|blockquote|span|strong|em|br|hr)[^>]*>/gi) || []).length;
  const totalLength = rawText.length;
  // 如果 HTML 标签占比超过 5%（每 20 个字符就有 1 个 HTML 标签），认为是 HTML 内容
  if (htmlTagCount > 5 && htmlTagCount > totalLength / 20) {
    // 去掉可能的 <style> 标签并净化危险标签/事件，保留安全 HTML 内容
    return sanitizeHtmlFragment(rawText.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ""));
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
