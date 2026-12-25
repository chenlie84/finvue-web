/* ═══════════════════════════════════════════════════════════════════════════
   FinVue 动效库 (motion.js) — 零依赖，原生 CSS/JS 实现
   参考思路（不直接引外部依赖，保持本项目「无构建 / 自托管」的约束）：
     · number-flow  → 数字逐位滚动（参考：github.com/barvian/number-flow）
     · react-rewards → 撒花/奖励反馈（参考：github.com/thedevelobear/react-rewards）
     · Magic UI     → 流光边框 / 光泽按钮（参考：github.com/magicuidesign/magicui）
     · SmoothUI     → 元素进出场过渡（参考：github.com/educlopez/smoothui）
   全部尊重系统「减少动效」设置：prefers-reduced-motion: reduce 时直接落终态。
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var reduceMotion = function () {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (e) { return false; }
  };

  /* ── 1. 数字逐位滚动（number-flow） ─────────────────────────────────────
     用法：FinMotion.digits(el, 1234, { duration: 700 })
     支持前缀/后缀（如 ¥ / 亿），非数字字符原样保留。 */
  function digits(el, target, opts) {
    if (!el) return;
    opts = opts || {};
    var duration = opts.duration == null ? 700 : opts.duration;
    var value = Number(target);
    if (!isFinite(value)) { el.textContent = String(target); return; }

    var text = String(value);
    var numeric = text.replace(/[^\d.-]/g, "");
    if (reduceMotion() || duration <= 0) { el.textContent = text; return; }

    el.classList.add("fm-digits");
    // 每个字符一个 span，数字位滑动
    el.textContent = "";
    var nodes = [];
    text.split("").forEach(function (ch) {
      var span = document.createElement("span");
      span.className = /[0-9]/.test(ch) ? "fm-digit" : "fm-digit-static";
      span.textContent = ch;
      el.appendChild(span);
      if (/[0-9]/.test(ch)) nodes.push(span);
    });

    var startDigits = numeric.split("").map(function () { return 0; });
    var endDigits = numeric.split("").map(Number);
    var startTime = performance.now();
    var digitNodes = nodes;

    function frame(now) {
      var t = Math.min((now - startTime) / duration, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      digitNodes.forEach(function (node, i) {
        var to = endDigits[i] == null ? 0 : endDigits[i];
        var from = startDigits[i] == null ? 0 : startDigits[i];
        node.textContent = String(Math.round(from + (to - from) * eased));
      });
      if (t < 1) requestAnimationFrame(frame);
      else el.textContent = text; // 收尾还原为纯文本，避免残留 span
    }
    requestAnimationFrame(frame);
  }

  /* ── 2. 撒花 / 奖励反馈（react-rewards） ───────────────────────────────
     用法：FinMotion.burst(anchorEl, { count: 18 })
     在元素中心炸开一圈彩色纸屑，1s 后自动清理，不残留 DOM。 */
  var BURST_COLORS = ["#2383E2", "#0F7B6C", "#DFAB01", "#D9730D", "#E03E3E", "#6940A5"];
  function burst(anchor, opts) {
    if (!anchor || reduceMotion()) return;
    opts = opts || {};
    var count = opts.count == null ? 18 : opts.count;
    var rect = anchor.getBoundingClientRect();
    var cx = rect.left + rect.width / 2;
    var cy = rect.top + rect.height / 2;

    var layer = document.getElementById("fm-burst-layer");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "fm-burst-layer";
      layer.className = "fm-burst-layer";
      layer.setAttribute("aria-hidden", "true");
      document.body.appendChild(layer);
    }

    for (var i = 0; i < count; i++) {
      var p = document.createElement("i");
      p.className = "fm-particle";
      var angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      var dist = 42 + Math.random() * 46;
      var dx = Math.cos(angle) * dist;
      var dy = Math.sin(angle) * dist - 12; // 略微上抛
      var size = 4 + Math.random() * 5;
      p.style.cssText =
        "left:" + cx + "px;top:" + cy + "px;" +
        "width:" + size + "px;height:" + (size * (Math.random() > 0.5 ? 1 : 0.55)) + "px;" +
        "background:" + BURST_COLORS[i % BURST_COLORS.length] + ";" +
        "transform:rotate(" + (Math.random() * 360) + "deg);" +
        "--dx:" + dx.toFixed(1) + "px;--dy:" + dy.toFixed(1) + "px;" +
        "--rot:" + (Math.random() * 720 - 360) + "deg;" +
        "animation-delay:" + (Math.random() * 60) + "ms";
      layer.appendChild(p);
      (function (node) {
        setTimeout(function () { node.remove(); }, 1100);
      })(p);
    }
  }

  /* ── 3. 元素进出场过渡（SmoothUI） ─────────────────────────────────────
     用法：FinMotion.reveal(container)  给子元素依次淡入上浮
          FinMotion.revealAfter(container) 内容替换后重新播放 */
  function reveal(root) {
    if (reduceMotion()) return;
    var host = root || document;
    var nodes = host.querySelectorAll("[data-fm-reveal]");
    Array.prototype.forEach.call(nodes, function (el, i) {
      if (el.dataset.fmRevealed === "1") return;
      el.dataset.fmRevealed = "1";
      el.style.animationDelay = (i * 45) + "ms";
      el.classList.add("fm-reveal");
    });
  }
  /** 内容被 innerHTML 重写后调用：先移除标记，再重新入场。 */
  function revealAfter(root) {
    var host = root || document;
    var nodes = host.querySelectorAll("[data-fm-reveal]");
    Array.prototype.forEach.call(nodes, function (el) {
      el.classList.remove("fm-reveal");
      delete el.dataset.fmRevealed;
      el.style.animationDelay = "";
    });
    reveal(host);
  }

  /* ── 4. 数字变化高亮（涨绿跌红闪一下） ────────────────────────────────
     用法：FinMotion.flashDelta(el, +12) */
  function flashDelta(el, delta) {
    if (!el || reduceMotion()) return;
    el.classList.remove("fm-up", "fm-down");
    void el.offsetWidth; // 强制重排以重放动画
    if (delta > 0) el.classList.add("fm-up");
    else if (delta < 0) el.classList.add("fm-down");
  }

  var FinMotion = { digits: digits, burst: burst, reveal: reveal, revealAfter: revealAfter, flashDelta: flashDelta, reduceMotion: reduceMotion };
  window.FinMotion = FinMotion;

  /* 自动：DOM 就绪后为 data-fm-reveal 元素播放入场 */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { reveal(document); });
  } else {
    reveal(document);
  }
})();
