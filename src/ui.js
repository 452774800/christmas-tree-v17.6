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

  /* ---------- 渲染顺序：背景 → 树 → 礼物 → 近景星 ---------- */
  A.addModule(window.STARS.bg);
  A.addModule({ layer: 'bg', name: 'tree', draw: T.drawBody });
  A.addModule({ layer: 'gl', draw: function (t, dt) { T.draw(t, dt); } });
  A.addModule({ layer: 'top', draw: T.drawGlow });
  A.addModule(G);
  A.addModule(window.STARS.near);
  A.addModule({ layer: 'top', draw: T.drawSparkle });

  /* ---------- 场景切换 ---------- */
  function setMode(m) {
    if (window.PHOTOS && window.PHOTOS.isOpen()) return;   // 查看照片时不打断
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
    G.setEnabled(prog > 0.95 && !(window.PHOTOS && window.PHOTOS.isOpen()));

    if (!blessingShown && t > 1.15 && T.getProg() < 0.2) {
      if (el.blessing) {
        el.blessing.classList.add('visible');
        blessingShown = true;
      } else {
        el.blessing = document.querySelector('.blessing');
      }
    }
    var showHint = prog > 0.97 && !(window.PHOTOS && window.PHOTOS.isOpen());
    if (el.giftHint) el.giftHint.classList.toggle('show', showHint);

    A.yawT = pointerYaw + Math.sin(t * 0.11) * 0.045;
    A.pitchT = pointerPitch + Math.cos(t * 0.09) * 0.02;

    if (T.getMode() === 'SCATTER' && G.isBusy()) syncModeBtn();
  }
  A.addModule({ draw: uiFrame });

  /* ---------- 指针交互 ---------- */
  function toLocal(e) {
    return { x: e.clientX, y: e.clientY };
  }

  A.topCv.addEventListener('pointermove', function (e) {
    var p = toLocal(e);
    if (ptr.has) {
      if (Math.abs(p.x - ptr.downX) > 9 || Math.abs(p.y - ptr.downY) > 9) ptr.moved = true;
    }
    pointerYaw = (p.x / A.W - 0.5) * 0.22;
    pointerPitch = -(p.y / A.H - 0.5) * 0.14;

    var hit = G.hit(p.x, p.y);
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
    if (ptr.moved) return;
    var p = toLocal(e);
    var box = G.hit(p.x, p.y);
    if (box) G.open(box);
  }, { passive: true });

  document.addEventListener('dblclick', function (e) {
    if (e.target.closest && e.target.closest('.v176-bar, .v176-panel, .photo-view, .mg')) return;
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
  });

  /* ---------- 面板 ---------- */
  function initPanel() {
    el.blessing = document.querySelector('.blessing');
    el.giftHint = document.querySelector('.gift-hint');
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

    el.treeBtn.onclick = function () { setMode('TREE'); };
    el.scatterBtn.onclick = function () { setMode('SCATTER'); };

    var l1 = $('v176-l1'), l2 = $('v176-l2');
    function blessing() { window.__TREE__.setBlessing(l1.value, l2.value); }
    l1.oninput = blessing;
    l2.oninput = blessing;

    function bind(id, ev, fn) {
      var n = $(id);
      if (n) n[ev] = fn;
    }
    bind('v176-size', 'oninput', function () { window.__TREE__.setFontSize(+this.value); });
    bind('v176-color', 'oninput', function () { window.__TREE__.setTextColor(this.value); });
    bind('v176-bright', 'oninput', function () { T.setBrightness(this.value / 100); });
    bind('v176-ribbon', 'oninput', function () { window.STARS.setBands(this.value / 100); });
    bind('v176-aurora', 'oninput', function () { window.STARS.setBands(this.value / 100); });

    document.body.classList.add('ready');
  }

  /* ---------- 对外 API（保持与原版兼容，手势模块直接复用） ---------- */
  window.__TREE__ = {
    version: 'v18-pink-galaxy',
    replay: function () { T.replay(); },
    setBlessing: function (a, b) {
      if (a != null) document.querySelector('.blessing-line-main').textContent = a;
      if (b != null) document.querySelector('.blessing-line-sub').textContent = b;
    },
    setFontSize: function (v) {
      document.querySelector('.blessing-line-main').style.fontSize = v + 'px';
    },
    setTextColor: function (c) {
      document.querySelector('.blessing-line-main').style.color = c;
      document.querySelector('.blessing-line-sub').style.color = c;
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
    /* 首屏自动生长完毕后，5.5s 展示一次散开→星辰的引导（只做一次） */
    setTimeout(function () {
      if (T.getProg() < 0.05 && !(window.PHOTOS && window.PHOTOS.isOpen())) {
        /* 不自动散开，保持树为默认主体；仅提示可交互 */
      }
    }, 5500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
