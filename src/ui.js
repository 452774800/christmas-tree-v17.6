/* ==========================================================================
   ui.js — 场景编排 / 交互 / 定制面板 / 对外 API
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var T = window.TREE;
  var G = window.GIFTS;

  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  var ptr = { x: 0, y: 0, downX: 0, downY: 0, moved: false, has: false };
  var pointerYaw = 0, pointerPitch = 0;
  var blessingShown = false;

  /* ---------- 渲染顺序：背景 → 树体光雾 → GL 粒子 → 螺旋光带 → 礼物 → 近景星 → 顶饰 ---------- */
  A.addModule(window.STARS.bg);
  A.addModule({ layer: 'bg', name: 'tree', draw: T.drawBody });
  A.addModule({ layer: 'gl', draw: function (t, dt) { T.draw(t, dt); } });
  A.addModule({ layer: 'top', name: 'spiral', draw: T.drawSpiral });
  A.addModule(G);
  A.addModule(window.STARS.near);
  A.addModule({ layer: 'top', draw: T.drawSparkle });

  /* ---------- 场景切换 ---------- */
  function setMode(m) {
    if (window.PHOTOS && window.PHOTOS.isOpen()) return;
    if (T.isIntro()) return;                 // 开场期间不打断
    T.setMode(m);
    if (m === 'TREE') G.setEnabled(false);
    syncModeBtn();
  }
  function syncModeBtn() {
    if (!el.treeBtn) return;
    var m = T.getMode();
    el.treeBtn.classList.toggle('active', m === 'TREE');
    el.scatterBtn.classList.toggle('active', m === 'SCATTER');
  }

  /* ---------- 每帧 UI 同步 ---------- */
  function uiFrame(ctx, t, dt) {
    var prog = T.getProg();
    var intro = T.isIntro();
    G.setEnabled(!intro && prog > 0.95 && !(window.PHOTOS && window.PHOTOS.isOpen()));

    /* 开场：只显示跳过按钮，其余 UI 淡出 */
    document.body.classList.toggle('introing', intro);
    document.body.classList.toggle('scattered', prog > 0.85);
    if (el.introSkip) el.introSkip.classList.toggle('show', intro && T.getIntro() > 0.10);

    if (intro) A.topCv.classList.remove('pointing');

    if (!blessingShown && T.getIntro() > 0.78 && T.getProg() < 0.2) {
      if (el.blessing) { el.blessing.classList.add('visible'); blessingShown = true; }
      else el.blessing = document.querySelector('.blessing');
    }
    var showHint = !intro && prog > 0.97 && !(window.PHOTOS && window.PHOTOS.isOpen());
    if (el.giftHint) el.giftHint.classList.toggle('show', showHint);

    /* 回忆计数 */
    if (el.photoCount && window.PHOTOS && PHOTOS.count) {
      var n = PHOTOS.count();
      var txt = n < 10 ? '0' + n : '' + n;
      if (el.photoCount.textContent !== txt) el.photoCount.textContent = txt;
    }

    A.yawT = pointerYaw + Math.sin(t * 0.11) * 0.045;
    A.pitchT = pointerPitch + Math.cos(t * 0.09) * 0.02;

    if (T.getMode() === 'SCATTER' && G.isBusy()) syncModeBtn();
  }
  A.addModule({ draw: uiFrame });

  /* ---------- 指针交互 ---------- */
  function toLocal(e) { return { x: e.clientX, y: e.clientY }; }

  A.topCv.addEventListener('pointermove', function (e) {
    var p = toLocal(e);
    if (ptr.has) {
      if (Math.abs(p.x - ptr.downX) > 9 || Math.abs(p.y - ptr.downY) > 9) ptr.moved = true;
    }
    pointerYaw = (p.x / A.W - 0.5) * 0.22;
    pointerPitch = -(p.y / A.H - 0.5) * 0.14;

    var hit = T.isIntro() ? null : G.hit(p.x, p.y);
    G.setHover(hit);
    A.topCv.classList.toggle('pointing', !!hit);
  }, { passive: true });

  A.topCv.addEventListener('pointerleave', function () {
    pointerYaw = 0; pointerPitch = 0;
    G.setHover(null);
    A.topCv.classList.remove('pointing');
  });

  A.topCv.addEventListener('pointerdown', function (e) {
    ptr.has = true; ptr.moved = false;
    ptr.downX = e.clientX; ptr.downY = e.clientY;
  }, { passive: true });

  A.topCv.addEventListener('pointerup', function (e) {
    ptr.has = false;
    if (ptr.moved || T.isIntro()) return;
    var p = toLocal(e);
    var box = G.hit(p.x, p.y);
    if (box) G.open(box);
  }, { passive: true });

  document.addEventListener('dblclick', function (e) {
    if (e.target.closest && e.target.closest('.v176-bar, .v176-panel, .photo-view, .mg, .intro-skip')) return;
    var p = toLocal(e);
    if (G.hit(p.x, p.y)) return;
    T.replay();
  });

  /* ---------- 键盘 ---------- */
  document.addEventListener('keydown', function (e) {
    if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    var k = (e.key || '').toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); setMode('TREE'); }
    else if (k === 'z') setMode('SCATTER');
    else if (k === 'x') T.replay();
    else if (k === 'h') document.body.classList.toggle('v176-hidden');
    else if (k === 'm') window.PHOTOS && window.PHOTOS.openManage();
    else if (k === 'escape' && T.isIntro()) T.skipIntro();
  });

  /* ---------- 面板 ---------- */
  function initPanel() {
    el.blessing = document.querySelector('.blessing');
    el.giftHint = document.querySelector('.gift-hint');
    el.photoCount = $('photo-count');
    el.introSkip = $('intro-skip');
    el.treeBtn = $('v176-tree');
    el.scatterBtn = $('v176-scatter');
    var panel = $('v176-panel');

    $('v176-toggle').onclick = function () { panel.classList.toggle('open'); };
    $('v176-fs').onclick = function () {
      var d = document.documentElement;
      if (document.fullscreenElement) document.exitFullscreen();
      else if (d.requestFullscreen) d.requestFullscreen();
      else if (d.webkitRequestFullscreen) d.webkitRequestFullscreen();
    };
    $('v176-replay').onclick = function () { T.replay(); };
    if (el.introSkip) el.introSkip.onclick = function () { T.skipIntro(); };

    el.treeBtn.onclick = function () { setMode('TREE'); };
    el.scatterBtn.onclick = function () { setMode('SCATTER'); };

    /* ---- 设置保存（文字 / 样式 / 光影）；照片由 photos.js 存 IndexedDB ---- */
    var SKEY = 'xmas-tree-settings-v1';
    function readSettings() {
      try { return JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; }
      catch (e) { return {}; }
    }
    function writeSettings() {
      var s = {
        to: $('v176-l1').value,
        poem: $('v176-poem').value,
        size: +$('v176-size').value,
        color: $('v176-color').value,
        bright: +$('v176-bright').value,
        snow: +$('v176-ribbon').value
      };
      try {
        localStorage.setItem(SKEY, JSON.stringify(s));
        var st = $('save-status');
        if (st) { st.textContent = '✓ 已保存 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) + ' · 照片保存在本机'; st.classList.add('saved'); }
        return true;
      } catch (e) {
        var st2 = $('save-status');
        if (st2) st2.textContent = '保存失败：浏览器禁用了本地存储';
        return false;
      }
    }
    var saveTimer = 0;
    function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(writeSettings, 500); }
    window.__SAVE__ = { save: writeSettings, get: readSettings };

    function setPoem(text) {
      var box = document.querySelector('.blessing-poem');
      if (!box) return;
      box.innerHTML = '';
      String(text || '').split('\n').forEach(function (line) {
        if (!line.trim()) return;
        var p = document.createElement('p');
        p.textContent = line;
        box.appendChild(p);
      });
      if (!box.children.length) { var p0 = document.createElement('p'); p0.textContent = '圣诞快乐！'; box.appendChild(p0); }
    }
    window.__TREE__.setPoem = setPoem;
    window.__TREE__.setBlessing = function (a, b) {
      if (a != null) { var to = $('blessing-to'); if (to) to.textContent = a; }
      if (b != null) setPoem(b);
    };

    $('v176-l1').oninput = function () {
      var to = $('blessing-to'); if (to) to.textContent = this.value;
      scheduleSave();
    };
    $('v176-poem').oninput = function () { setPoem(this.value); scheduleSave(); };

    function bind(id, ev, fn) { var n = $(id); if (n) n[ev] = fn; }
    bind('v176-size', 'oninput', function () { window.__TREE__.setFontSize(+this.value); scheduleSave(); });
    bind('v176-color', 'oninput', function () { window.__TREE__.setTextColor(this.value); scheduleSave(); });
    bind('v176-bright', 'oninput', function () { T.setBrightness(this.value / 100); scheduleSave(); });
    bind('v176-ribbon', 'oninput', function () { window.STARS.setBands(this.value / 100); scheduleSave(); });
    bind('v176-aurora', 'oninput', function () { window.STARS.setBands(this.value / 100); scheduleSave(); });
    var saveBtn = $('btn-save');
    if (saveBtn) saveBtn.onclick = function () {
      var ok = writeSettings();
      if (window.PHOTOS && window.PHOTOS.toast) {
        var n = window.PHOTOS.count();
        window.PHOTOS.toast(ok ? ('已保存 · 祝福文字与设置 + ' + n + ' 张照片') : '本地存储不可用');
      }
    };

    /* 恢复已保存设置 */
    var sv = readSettings();
    if (sv.to != null) { $('v176-l1').value = sv.to; var to = $('blessing-to'); if (to) to.textContent = sv.to; }
    if (sv.poem != null) { $('v176-poem').value = sv.poem; setPoem(sv.poem); }
    if (sv.size != null) { $('v176-size').value = sv.size; window.__TREE__.setFontSize(sv.size); }
    if (sv.color != null) { $('v176-color').value = sv.color; window.__TREE__.setTextColor(sv.color); }
    if (sv.bright != null) { $('v176-bright').value = sv.bright; T.setBrightness(sv.bright / 100); }
    if (sv.snow != null) { $('v176-ribbon').value = sv.snow; window.STARS.setBands(sv.snow / 100); }

    document.body.classList.add('ready');
  }

  /* ---------- 对外 API（保持与原版兼容，手势模块直接复用） ---------- */
  window.__TREE__ = {
    version: 'v26-snow',
    replay: function () { T.replay(); },
    setFontSize: function (v) {
      var s = document.querySelector('.blessing-script');
      if (s) s.style.fontSize = v + 'px';
    },
    setTextColor: function (c) {
      ['.blessing-script', '.blessing-to', '.blessing-poem'].forEach(function (q) {
        var n = document.querySelector(q);
        if (n) n.style.color = c;
      });
    },
    setBrightness: function (v) { T.setBrightness(v); },
    setRibbon: function (v) { window.STARS.setBands(v); },
    setMode: function (m) { setMode(m); },
    getMode: function () { return T.getMode(); },
    fullscreen: function () { $('v176-fs').click(); }
  };

  window.__AURORA__ = {
    setStrength: function (v) { window.STARS.setBands(v); },
    getStrength: function () { return 1; }
  };

  /* 供手势模块驱动视差 */
  window.__PARALLAX__ = function (u, v) {
    pointerYaw = (u - 0.5) * 0.22;
    pointerPitch = -(v - 0.5) * 0.14;
  };

  /* ---------- 启动 ---------- */
  function boot() {
    initPanel();
    if (window.PHOTOS) window.PHOTOS.init();
    if (window.GESTURE && window.GESTURE.init) window.GESTURE.init();
    syncModeBtn();
    /* 调试：?nointro=1 跳过开场；?intro=0.5 定格开场 */
    var m = /[?&]intro=([\d.]+)/.exec(location.search);
    if (/[?&]nointro=1/.test(location.search)) T.skipIntro();
    else if (m) T.seekIntro(parseFloat(m[1]));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
