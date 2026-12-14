/* ==========================================================================
   core.js — 三层画布 / 相机 / 投影 / 调色板 / 精灵缓存 / 主循环
   bg（2D 背景）→ fx（WebGL 粒子）→ top（2D 特效与礼物）
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP = {};

  A.TAU = Math.PI * 2;
  A.mobile = /Android|iPhone|iPad|iPod|Windows Phone|Mobile/i.test(navigator.userAgent) ||
    (Math.min(window.screen.width, window.screen.height) < 700 && 'ontouchstart' in window);

  A.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  A.lerp = function (a, b, t) { return a + (b - a) * t; };
  A.rnd = function (a, b) { return a + Math.random() * (b - a); };
  A.easeInOut = function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  A.easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  A.smooth = function (a, b, x) { var t = A.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- 调色板：Pink Galaxy ---------- */
  A.C = {
    bg: '#21172F', amb: '#57416F', neb: '#BD91C9',
    pink: '#F6C9E9', rose: '#FFB6D9', roseDeep: '#FF8FC5',
    pearl: '#FFF0FA', lilac: '#D3B0EF', purple: '#B98FD6',
    blue: '#A8C8ED', gold: '#F7D9A0'
  };

  A.TREE_PAL = [
    { c: '#FFF0FA', w: 25 },
    { c: '#FCE2F2', w: 20 },
    { c: '#F6C9E9', w: 20 },
    { c: '#FFB6D9', w: 14 },
    { c: '#FF9ECF', w: 8 },
    { c: '#E2C2F7', w: 8 },
    { c: '#C9A0E8', w: 4 },
    { c: '#F7D9A0', w: 3 }
  ];
  A.STAR_PAL = ['#FFF0FA', '#F6C9E9', '#D3B0EF', '#A8C8ED', '#F7D9A0', '#FFB6D9'];

  A.pickTreeColor = function () {
    var r = Math.random() * 100, i;
    for (i = 0; i < A.TREE_PAL.length; i++) {
      r -= A.TREE_PAL[i].w;
      if (r <= 0) return A.TREE_PAL[i].c;
    }
    return A.TREE_PAL[0].c;
  };

  A.rgba = function (hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };

  A.rgb = function (hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };

  /* ---------- 2D 精灵 ---------- */
  var sprites = {};
  function makeSprite(col, size) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    var r = size / 2;
    var grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.98)');
    grd.addColorStop(0.16, A.rgba(col, 0.92));
    grd.addColorStop(0.36, A.rgba(col, 0.38));
    grd.addColorStop(0.64, A.rgba(col, 0.10));
    grd.addColorStop(1, A.rgba(col, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    return c;
  }
  A.sprite = function (col) {
    return sprites[col] || (sprites[col] = makeSprite(col, 32));
  };

  var glows = {};
  A.softGlow = function (col) {
    if (glows[col]) return glows[col];
    var size = 256, c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d'), r = size / 2;
    var grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, A.rgba(col, 0.78));
    grd.addColorStop(0.24, A.rgba(col, 0.38));
    grd.addColorStop(0.55, A.rgba(col, 0.12));
    grd.addColorStop(1, A.rgba(col, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    glows[col] = c;
    return c;
  };

  var flares = {};
  A.flare = function (col) {
    if (flares[col]) return flares[col];
    var size = 128, c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d'), r = size / 2;

    /* 柔和外晕（弱） */
    var grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, A.rgba(col, 0.55));
    grd.addColorStop(0.16, A.rgba(col, 0.14));
    grd.addColorStop(0.5, A.rgba(col, 0.04));
    grd.addColorStop(1, A.rgba(col, 0));
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);

    /* 四芒星：长轴 + 短轴锐利星芒 */
    function spike(len, wid, alpha, rot, color) {
      g.save();
      g.translate(r, r);
      g.rotate(rot);
      var lg = g.createLinearGradient(0, 0, 0, -len);
      lg.addColorStop(0, A.rgba(color, alpha));
      lg.addColorStop(0.45, A.rgba(color, alpha * 0.5));
      lg.addColorStop(1, A.rgba(color, 0));
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-wid, 0);
      g.quadraticCurveTo(0, -len * 0.55, 0, -len);
      g.quadraticCurveTo(0, -len * 0.55, wid, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
    for (var k = 0; k < 4; k++) {
      spike(r * 0.98, r * 0.085, 0.85, k * Math.PI / 2, col);
      spike(r * 0.5, r * 0.045, 0.4, k * Math.PI / 2 + Math.PI / 4, col);
    }

    /* 亮核 */
    var cg = g.createRadialGradient(r, r, 0, r, r, r * 0.16);
    cg.addColorStop(0, 'rgba(255,255,255,1)');
    cg.addColorStop(0.5, A.rgba(col, 0.7));
    cg.addColorStop(1, A.rgba(col, 0));
    g.fillStyle = cg;
    g.fillRect(0, 0, size, size);

    flares[col] = c;
    return c;
  };

  /* ---------- 画布 ---------- */
  A.bgCv = document.getElementById('bg');
  A.bgCtx = A.bgCv.getContext('2d');
  A.topCv = document.getElementById('top');
  A.topCtx = A.topCv.getContext('2d');
  A.glCv = document.getElementById('fx');
  A.gl = A.glCv.getContext('webgl', {
    alpha: true, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: true, preserveDrawingBuffer: false,
    powerPreference: 'high-performance'
  }) || A.glCv.getContext('experimental-webgl');

  A.CAMZ = 22;
  A.W = 0; A.H = 0; A.dpr = 1; A.cx = 0; A.oy = 0; A.focal = 900;
  /* 树在世界坐标中的水平偏移（桌面把树推到左侧，给右侧手写祝福留白） */
  A.treeX = 0;
  A.yaw = 0; A.pitch = 0; A.yawT = 0; A.pitchT = 0;
  A.t = 0; A.dt = 0.016;
  A.handlers = [];
  A.onResize = function (fn) { A.handlers.push(fn); };

  A.resize = function () {
    var W = Math.max(1, window.innerWidth);
    var H = Math.max(1, window.innerHeight);
    A.W = W; A.H = H;
    A.dpr = Math.min(window.devicePixelRatio || 1, A.mobile ? 2 : 2);

    A.cx = W * 0.5;
    A.oy = H * (A.mobile ? 0.470 : 0.452);
    A.focal = Math.min(H * 1.34, W * 2.55);
    /* 桌面：树偏左；竖屏：居中 */
    A.treeX = (W / H < 0.86) ? 0 : -1.72;

    [A.bgCv, A.topCv, A.glCv].forEach(function (cv) {
      cv.width = Math.round(W * A.dpr);
      cv.height = Math.round(H * A.dpr);
      cv.style.width = W + 'px';
      cv.style.height = H + 'px';
    });
    A.bgCtx.setTransform(A.dpr, 0, 0, A.dpr, 0, 0);
    A.topCtx.setTransform(A.dpr, 0, 0, A.dpr, 0, 0);

    for (var i = 0; i < A.handlers.length; i++) A.handlers[i](A);
  };

  /* ---------- 投影（供 2D 礼物盒使用） ---------- */
  var _px = 0, _py = 0, _ps = 1, _pd = 22;
  A.projX = function () { return _px; };
  A.projY = function () { return _py; };
  A.projS = function () { return _ps; };

  A.proj = function (x, y, z) {
    var cy = Math.cos(A.yaw), sy = Math.sin(A.yaw);
    var X = x * cy + z * sy;
    var Z = -x * sy + z * cy;
    var cp = Math.cos(A.pitch), sp = Math.sin(A.pitch);
    var Y = y * cp - Z * sp;
    var Z2 = y * sp + Z * cp;
    var d = A.CAMZ - Z2;
    if (d < 4) d = 4;
    var s = A.focal / d;
    _px = A.cx + X * s;
    _py = A.oy - Y * s;
    _ps = s;
    _pd = d;
  };

  A.screenToWorld = function (u, v, d) {
    var s = A.focal / d;
    return { x: (u * A.W * 0.5) / s, y: (-v * A.H * 0.5) / s, z: A.CAMZ - d };
  };

  A.resize();
  window.addEventListener('resize', function () { A.resize(); });
  window.addEventListener('orientationchange', function () { setTimeout(A.resize, 260); });

  /* ---------- 主循环 ---------- */
  var last = 0, mods = [];
  A.mods = mods;
  A.prof = {};
  A.profOn = /[?&]prof/.test(location.search);
  A.addModule = function (m) { mods.push(m); };

  function frame(now) {
    var t = now / 1000;
    var dt = last ? Math.min(0.1, t - last) : 0.016;
    last = t;
    A.t = t; A.dt = dt;

    A.yaw += (A.yawT - A.yaw) * Math.min(1, dt * 2.6);
    A.pitch += (A.pitchT - A.pitch) * Math.min(1, dt * 2.6);

    var i, m;
    var topCleared = false;

    for (i = 0; i < mods.length; i++) {
      m = mods[i];
      var _t0 = A.profOn ? performance.now() : 0;
      if (m.layer === 'top') {
        if (!topCleared) {
          A.topCtx.setTransform(1, 0, 0, 1, 0, 0);
          A.topCtx.clearRect(0, 0, A.topCv.width, A.topCv.height);
          A.topCtx.setTransform(A.dpr, 0, 0, A.dpr, 0, 0);
          topCleared = true;
        }
        A.topCtx.globalAlpha = 1;
        A.topCtx.globalCompositeOperation = 'source-over';
        m.draw(A.topCtx, t, dt);
      } else if (m.layer === 'gl') {
        m.draw(t, dt);
      } else {
        m.draw(A.bgCtx, t, dt);
      }
      if (A.profOn) {
        var key = m.name || m.layer || 'mod';
        A.prof[key] = (A.prof[key] || 0) * 0.9 + (performance.now() - _t0) * 0.1;
      }
    }
    if (A.profOn) A.frameMs = A.frameMs ? A.frameMs * 0.9 + dt * 100 * 0.1 : dt * 100;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
