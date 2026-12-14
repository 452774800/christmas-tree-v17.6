/* ==========================================================================
   starfield.js — 模块 B：粉紫星空背景
   · 底层星云 + 三层星尘（远/中/近）+ 环绕树体的流动光带（中心避让）
   · 背景层不逐帧重绘：每 3 帧刷新一次（光带是重笔触，视觉上无差别）
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var STARS = window.STARS = {};

  var neb = document.createElement('canvas');
  var far = [], mid = [], near = [], bands = [], meteors = [];
  var scatter = 0;
  var bandLevel = 1;
  var bgFrame = 0, bgDirty = true;

  /* ---------------- 星云底图（0.5 倍缓存） ---------------- */
  function buildNebula() {
    var sc = 0.5;
    var w = Math.max(2, Math.round(A.W * sc));
    var h = Math.max(2, Math.round(A.H * sc));
    neb.width = w;
    neb.height = h;
    var g = neb.getContext('2d');
    var cx = w * 0.5, cy = h * 0.46;

    var base = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.8);
    base.addColorStop(0, '#48325F');
    base.addColorStop(0.3, '#362344');
    base.addColorStop(0.6, '#271934');
    base.addColorStop(1, '#1B1029');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    var blobs = [
      { x: 0.22, y: 0.24, r: 0.54, c: '#BD91C9', a: 0.32 },
      { x: 0.80, y: 0.30, r: 0.48, c: '#8E6BB5', a: 0.28 },
      { x: 0.50, y: 0.44, r: 0.42, c: '#F6C9E9', a: 0.22 },
      { x: 0.30, y: 0.80, r: 0.44, c: '#A87FC9', a: 0.17 },
      { x: 0.87, y: 0.82, r: 0.38, c: '#F7D9A0', a: 0.10 },
      { x: 0.10, y: 0.62, r: 0.34, c: '#A8C8ED', a: 0.11 }
    ];
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i];
      var bx = b.x * w, by = b.y * h, br = b.r * Math.max(w, h) * 0.64;
      var rg = g.createRadialGradient(bx, by, 0, bx, by, br);
      rg.addColorStop(0, A.rgba(b.c, b.a));
      rg.addColorStop(0.45, A.rgba(b.c, b.a * 0.4));
      rg.addColorStop(1, A.rgba(b.c, 0));
      g.fillStyle = rg;
      g.fillRect(bx - br, by - br, br * 2, br * 2);
    }

    var vg = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.3, cx, cy, Math.max(w, h) * 0.84);
    vg.addColorStop(0, 'rgba(12,6,20,0)');
    vg.addColorStop(0.62, 'rgba(14,7,22,0.14)');
    vg.addColorStop(1, 'rgba(10,5,16,0.5)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
  }

  /* ---------------- 星尘 ---------------- */
  function buildStars() {
    var i;
    far.length = 0; mid.length = 0; near.length = 0;
    var nFar = A.mobile ? 170 : 300;
    var nMid = A.mobile ? 80 : 140;
    var nNear = A.mobile ? 8 : 14;

    for (i = 0; i < nFar; i++) far.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(0.35, 1.15), a: A.rnd(0.10, 0.42),
      sp: A.rnd(0.004, 0.014), ph: A.rnd(0, TAU),
      c: A.STAR_PAL[(Math.random() * 4) | 0]
    });
    for (i = 0; i < nMid; i++) mid.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(0.9, 2.1), a: A.rnd(0.25, 0.66),
      sp: A.rnd(0.5, 1.9), ph: A.rnd(0, TAU),
      c: A.STAR_PAL[(Math.random() * A.STAR_PAL.length) | 0]
    });
    for (i = 0; i < nNear; i++) near.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(1.5, 2.9), a: A.rnd(0.5, 0.95),
      sp: A.rnd(0.4, 1.3), ph: A.rnd(0, TAU),
      c: ['#FFF0FA', '#F6C9E9', '#D3B0EF', '#F7D9A0', '#A8C8ED'][i % 5],
      drift: A.rnd(0.6, 2.2)
    });
  }

  function buildBands() {
    bands.length = 0;
    var kinds = [
      ['#7FD8E8', '#B98FD6', '#FF9ECF'],
      ['#C88FE0', '#F6C9E9', '#F7D9A0'],
      ['#FF9ECF', '#D3B0EF', '#8FE0F0'],
      ['#A8C8ED', '#F6C9E9', '#FFB6D9']
    ];
    for (var i = 0; i < 4; i++) {
      bands.push({
        y: 0.16 + i * 0.23 + A.rnd(-0.05, 0.05),
        amp: A.rnd(0.02, 0.065),
        freq: A.rnd(1.0, 1.9),
        sp: A.rnd(0.05, 0.13) * (i % 2 ? -1 : 1),
        ph: A.rnd(0, TAU),
        w: A.rnd(0.9, 1.7),
        a: A.rnd(0.55, 1.0),
        c: kinds[i % 4]
      });
    }
  }

  A.onResize(function () { buildNebula(); bgDirty = true; });
  buildNebula();
  buildStars();
  buildBands();

  /* ---------------- 光带（中心避让） ---------------- */
  function bandPath(ctx, b, t) {
    var W = A.W, H = A.H, cx = A.cx, cy = A.oy;
    var rx = W * 0.23, ry = H * 0.33;
    ctx.beginPath();
    var started = false;
    for (var x = -60; x <= W + 60; x += 22) {
      var u = x / W;
      var y = b.y * H
        + Math.sin(u * b.freq * TAU + t * b.sp * TAU + b.ph) * b.amp * H
        + Math.sin(u * 4.1 + t * 0.4 + b.ph) * b.amp * H * 0.34;
      var dx = (x - cx) / rx, dy = (y - cy) / ry;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) {
        var k = 1 + (1 - d) * 1.18;
        y = cy + (y - cy) * k;
        x = cx + (x - cx) * (1 + (1 - d) * 0.16);
      }
      if (!started) { ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    }
  }

  function drawBands(ctx, t) {
    if (bandLevel < 0.02) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      var breathe = 0.7 + 0.3 * Math.sin(t * 0.35 + b.ph);
      var grad = ctx.createLinearGradient(0, 0, A.W, 0);
      grad.addColorStop(0, A.rgba(b.c[0], 0.9));
      grad.addColorStop(0.5, A.rgba(b.c[1], 0.9));
      grad.addColorStop(1, A.rgba(b.c[2], 0.9));
      ctx.strokeStyle = grad;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.globalAlpha = 0.11 * b.a * breathe * bandLevel;
      ctx.lineWidth = 46 * b.w;
      bandPath(ctx, b, t); ctx.stroke();

      ctx.globalAlpha = 0.10 * b.a * breathe * bandLevel;
      ctx.lineWidth = 14 * b.w;
      bandPath(ctx, b, t); ctx.stroke();

      ctx.globalAlpha = 0.13 * b.a * breathe * bandLevel;
      ctx.lineWidth = 2.2 * b.w;
      bandPath(ctx, b, t); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawFar(ctx, t) {
    ctx.globalCompositeOperation = 'lighter';
    var par = A.yaw * 14, parY = A.pitch * 10;
    for (var i = 0; i < far.length; i++) {
      var s = far[i];
      ctx.globalAlpha = s.a * (0.62 + 0.38 * Math.sin(t * s.sp * 12 + s.ph)) * (0.9 + scatter * 0.5);
      ctx.fillStyle = s.c;
      ctx.beginPath();
      ctx.arc(s.x * A.W + par, s.y * A.H + parY, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawMid(ctx, t) {
    ctx.globalCompositeOperation = 'lighter';
    var par = A.yaw * 26, parY = A.pitch * 18;
    for (var i = 0; i < mid.length; i++) {
      var s = mid[i];
      var tw = 0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 1.6);
      var r = s.r * 6;
      ctx.globalAlpha = s.a * tw * (0.9 + scatter * 0.45) * 0.9;
      ctx.drawImage(A.sprite(s.c), s.x * A.W + par - r, s.y * A.H + parY - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function renderBg(ctx, t) {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(neb, 0, 0, A.W, A.H);
    drawBands(ctx, t);
    drawFar(ctx, t);
    drawMid(ctx, t);
  }

  /* ---------------- 近景星 + 流星（top 层） ---------------- */
  function drawNear(ctx, t) {
    ctx.globalCompositeOperation = 'lighter';
    var par = A.yaw * 46, parY = A.pitch * 30;
    for (var i = 0; i < near.length; i++) {
      var s = near[i];
      var tw = 0.6 + 0.4 * Math.sin(t * s.sp + s.ph);
      var bob = Math.sin(t * 0.3 + s.ph) * s.drift * 5;
      var r = s.r * 8;
      ctx.globalAlpha = s.a * tw * (0.85 + scatter * 0.5);
      ctx.drawImage(A.flare(s.c), s.x * A.W + par - r, s.y * A.H + parY + bob - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  var nextMeteor = 5;
  function drawMeteors(ctx, t) {
    if (t > nextMeteor) {
      nextMeteor = t + A.rnd(7, 15);
      meteors.push({ x: A.rnd(0.1, 0.9), y: A.rnd(0.05, 0.4), life: 0, dir: Math.random() < 0.5 ? 1 : -1 });
    }
    if (!meteors.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = meteors.length - 1; i >= 0; i--) {
      var m = meteors[i];
      m.life += 0.016;
      var k = m.life / 0.85;
      if (k >= 1) { meteors.splice(i, 1); continue; }
      var x0 = m.x * A.W + m.dir * k * 200;
      var y0 = m.y * A.H + k * 120;
      var x1 = x0 - m.dir * 130, y1 = y0 - 78;
      var g = ctx.createLinearGradient(x1, y1, x0, y0);
      g.addColorStop(0, 'rgba(255,214,235,0)');
      g.addColorStop(1, 'rgba(255,240,250,' + (0.65 * (1 - k)) + ')');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y0); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------- 对外 ---------------- */
  STARS.bg = {
    layer: 'bg',
    draw: function (ctx, t) {
      if (bgDirty || bgFrame % 3 === 0) {
        renderBg(ctx, t);
        bgDirty = false;
      }
      bgFrame++;
    }
  };

  STARS.near = {
    layer: 'top',
    draw: function (ctx, t) {
      drawNear(ctx, t);
      drawMeteors(ctx, t);
    }
  };

  STARS.setScatter = function (p) { scatter = p; };
  STARS.setBands = function (v) { bandLevel = A.clamp(v, 0, 1.6); };
})();
