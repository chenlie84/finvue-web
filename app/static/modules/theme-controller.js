/* ═══════════════════════════════════════════════════════════════════════════
   FinVue Theme Controller v2 — 统一主题切换
   兼容两种用法:
     1) 单按钮切换: <button data-theme-toggle>...</button>
     2) 双按钮切换: <button data-theme-btn="dark"> / <button data-theme-btn="light">
   加载即自动初始化(localStorage 记忆)
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  "use strict";

  var KEY = "finvue-theme";

  var SUN_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  var MOON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

  function getCurrent() {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function apply(theme) {
    var t = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem(KEY, t); } catch (e) {}
    syncButtons(t);
    if (window.pushVentureTheme) window.pushVentureTheme();
  }

  function toggle() {
    apply(getCurrent() === "dark" ? "light" : "dark");
  }

  function syncButtons(theme) {
    var btns = document.querySelectorAll("[data-theme-btn]");
    btns.forEach(function (b) {
      var on = b.getAttribute("data-theme-btn") === theme;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var toggles = document.querySelectorAll("[data-theme-toggle]");
    toggles.forEach(function (b) {
      var isLight = theme === "light";
      b.innerHTML = isLight ? MOON_SVG : SUN_SVG;
      b.title = isLight ? "切换到深色主题" : "切换到浅色主题";
      b.setAttribute("aria-label", b.title);
    });
  }

  function preferred() {
    var saved;
    try { saved = localStorage.getItem(KEY) || localStorage.getItem("theme"); } catch (e) {}
    return saved === "dark" ? "dark" : "light";
  }
  // Apply before painting without persisting the default as a user choice.
  document.documentElement.setAttribute("data-theme", preferred());
  let initialized = false;
  function init() {
    if (initialized) return;
    initialized = true;
    syncButtons(getCurrent());
    document.querySelectorAll("[data-theme-btn]").forEach(function (b) {
      if (b._fvThemeBound) return;
      b._fvThemeBound = true;
      b.addEventListener("click", function () { apply(b.getAttribute("data-theme-btn")); });
    });
    document.querySelectorAll("[data-theme-toggle]").forEach(function (b) {
      if (b._fvThemeBound) return;
      b._fvThemeBound = true;
      b.addEventListener("click", toggle);
    });
    window.addEventListener("storage", function (e) {
      if (e.key === KEY && e.newValue) apply(e.newValue);
    });
  }

  window.FinVueTheme = { apply: apply, toggle: toggle, getCurrent: getCurrent, init: init };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
