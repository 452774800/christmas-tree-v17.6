/* ==========================================================================
   ui.js — 场景编排 / 交互 / 定制面板 / 保存与分享 / 对外 API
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
    else if (k === 'p' && window.MUSIC) window.MUSIC.toggle();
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

    /* ====================================================================
       保存：本机 localStorage（文字/样式）+ 照片 IndexedDB
       跨设备：把文字与设置编码进分享链接；仓库 config.json 提供线上默认
       注意：静态 Pages 没有后端，浏览器无法直接写 GitHub 仓库（把有写权限
       的 token 放进前端等于公开泄露），因此用「仓库内置默认 + 分享链接」。
       ==================================================================== */
    var SKEY = 'xmas-tree-settings-v2';
    var OLDKEY = 'xmas-tree-settings-v1';
    var DEFAULT = {
      to: '美丽的岁岁老师',
      poem: '圣诞快乐！\n但愿这个冬天，暖意常在\n在无法预知的未来里\n我们平安就好。\n祝眉目舒展，顺遂无虞',
      size: 44, color: '#b03a6b', bright: 100, snow: 100
    };
    var appliedSource = 'builtin';

    function readSettings() {
      try { return JSON.parse(localStorage.getItem(SKEY) || '{}') || {}; }
      catch (e) { return {}; }
    }
    /* 迁移旧版本：旧默认值「亲爱的你」不要再盖掉新的默认称呼 */
    function legacySettings() {
      try {
        var s = JSON.parse(localStorage.getItem(OLDKEY) || '{}') || {};
        if (s.to === '亲爱的你') delete s.to;
        return s;
      } catch (e) { return {}; }
    }
    function collectSettings() {
      return {
        to: $('v176-l1').value,
        poem: $('v176-poem').value,
        size: +$('v176-size').value,
        color: $('v176-color').value,
        bright: +$('v176-bright').value,
        snow: +$('v176-ribbon').value
      };
    }
    function writeSettings() {
      var s = collectSettings();
      try {
        localStorage.setItem(SKEY, JSON.stringify(s));
        var st = $('save-status');
        if (st) {
          st.textContent = '✓ 已保存 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) + ' · 照片保存在本机';
          st.classList.add('saved');
        }
        return true;
      } catch (e) {
        var st2 = $('save-status');
        if (st2) st2.textContent = '保存失败：浏览器禁用了本地存储';
        return false;
      }
    }
    var saveTimer = 0;
    function scheduleSave() {
      appliedSource = 'user';
      clearTimeout(saveTimer);
      saveTimer = setTimeout(writeSettings, 500);
    }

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

    /* 统一应用一组设置（来自本机 / 仓库 / 分享链接） */
    function applySettings(s, persist) {
      if (!s) return;
      if (s.to != null) {
        $('v176-l1').value = s.to;
        var to = $('blessing-to'); if (to) to.textContent = s.to;
      }
      if (s.poem != null) {
        $('v176-poem').value = Array.isArray(s.poem) ? s.poem.join('\n') : s.poem;
        setPoem($('v176-poem').value);
      }
      if (s.size != null) { $('v176-size').value = s.size; if (window.__TREE__) window.__TREE__.setFontSize(+s.size); }
      if (s.color != null) { $('v176-color').value = s.color; if (window.__TREE__) window.__TREE__.setTextColor(s.color); }
      if (s.bright != null) { $('v176-bright').value = s.bright; T.setBrightness(+s.bright / 100); }
      if (s.snow != null) { $('v176-ribbon').value = s.snow; window.STARS.setBands(+s.snow / 100); }
      if (persist) writeSettings();
    }

    /* ---- 分享链接：UTF-8 → base64url，中文不乱码 ---- */
    function pack(s) {
      var bytes = new TextEncoder().encode(JSON.stringify(s));
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function unpack(code) {
      var b64 = code.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    function hashSettings() {
      var m = /^#s=([A-Za-z0-9_-]+)/.exec(location.hash || '');
      if (!m) return null;
      try { return unpack(m[1]); } catch (e) { return null; }
    }
    function toastMsg(msg, ms) {
      if (window.PHOTOS && window.PHOTOS.toast) window.PHOTOS.toast(msg, ms);
      else {
        var n = $('toast');
        if (n) { n.textContent = msg; n.classList.add('show'); setTimeout(function () { n.classList.remove('show'); }, ms || 3000); }
      }
    }
    function legacyCopy(text) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (e) { return false; }
    }
    function share() {
      var code = pack(collectSettings());
      var base = (location.href || '').replace(/#.*$/, '');
      var url = base + '#s=' + code;
      var ok = function () { toastMsg('分享链接已复制 · 发给别人或换设备打开即可还原祝福', 3800); };
      var no = function () { toastMsg('链接已生成，请从下方状态栏或地址栏复制', 4200); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(ok).catch(function () { legacyCopy(url) ? ok() : no(); });
      } else { legacyCopy(url) ? ok() : no(); }
      var st = $('save-status');
      if (st) { st.textContent = '分享链接已生成（文字与设置随链接走，照片不含在内）'; st.classList.add('saved'); }
      return url;
    }

    window.__SAVE__ = {
      save: writeSettings,
      get: readSettings,
      collect: collectSettings,
      apply: applySettings,
      share: share,
      pack: pack,
      unpack: unpack,
      defaults: DEFAULT,
      source: function () { return appliedSource; }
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
      toastMsg(ok ? ('已保存 · 祝福文字与设置 + ' + (window.PHOTOS ? window.PHOTOS.count() : 0) + ' 张照片') : '本地存储不可用');
    };
    var shareBtn = $('btn-share');
    if (shareBtn) shareBtn.onclick = share;

    /* 恢复优先级：分享链接 > 本机保存 > 线上仓库 config.json > 内置默认 */
    var hs = hashSettings();
    var sv = readSettings();
    if (!Object.keys(sv).length) sv = legacySettings();
    if (hs) {
      applySettings(hs, true);
      appliedSource = 'hash';
      /* 用掉一次即清掉 hash，避免之后改了文字又被链接里的旧值覆盖 */
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
    } else if (Object.keys(sv).length) {
      applySettings(sv, false);
      appliedSource = 'local';
    } else {
      /* 仓库里的默认文字：改 config.json 重新发布即可，不必重新构建页面 */
      if (window.fetch) {
        fetch('./config.json', { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (cfg) {
            if (!cfg || appliedSource !== 'builtin') return;
            appliedSource = 'config';
            applySettings(cfg, false);
          }).catch(function () { });
      }
    }

    document.body.classList.add('ready');
  }

  /* ---------- 对外 API（保持与原版兼容，手势模块直接复用） ---------- */
  window.__TREE__ = {
    version: 'v28-music',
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
    isIntro: function () { return T.isIntro(); },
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
    if (window.MUSIC && window.MUSIC.init) window.MUSIC.init();
    syncModeBtn();
    /* 调试：?nointro=1 跳过开场；?intro=0.5 定格开场 */
    var m = /[?&]intro=([\d.]+)/.exec(location.search);
    if (/[?&]nointro=1/.test(location.search)) T.skipIntro();
    else if (m) T.seekIntro(parseFloat(m[1]));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
