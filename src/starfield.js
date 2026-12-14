/* ==========================================================================
   starfield.js — 粉紫星空：星云 + 极光帘 + 流动光带 + 雪山剪影 + 发光地面
   · 静态部分（星云/极光帘/雪山/地面）烘焙缓存，逐帧只叠流动光带与星尘
   · 背景层每 2~3 帧刷新；树体生长/散开时切到逐帧
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var STARS = window.STARS = {};

  var neb = document.createElement('canvas');
  var scenery = document.createElement('canvas');
  var far = [], mid = [], near = [], bands = [], meteors = [];
  var scatter = 0, bandLevel = 1;
  var bgFrame = 0, bgDirty = true;
  STARS.tookFrame = true;
  var horizon = 0.845;

  /* ---------------- 星云（0.5 倍缓存） ---------------- */
  function buildNebula() {
    var sc = 0.5;
    var w = Math.max(2, Math.round(A.W * sc));
    var h = Math.max(2, Math.round(A.H * sc));
    neb.width = w; neb.height = h;
    var g = neb.getContext('2d');
    var cx = w * 0.5, cy = h * 0.40;

    var base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#1A1030');
    base.addColorStop(0.28, '#2E1B41');
    base.addColorStop(0.56, '#3A2350');
    base.addColorStop(0.78, '#2B1A3E');
    base.addColorStop(1, '#170E24');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    var blobs = [
      { x: 0.50, y: 0.30, r: 0.62, c: '#C79BD8', a: 0.26 },
      { x: 0.20, y: 0.22, r: 0.46, c: '#B98FD6', a: 0.20 },
      { x: 0.82, y: 0.26, r: 0.44, c: '#E3A9D6', a: 0.18 },
      { x: 0.50, y: 0.46, r: 0.40, c: '#FFC4E4', a: 0.16 },
      { x: 0.14, y: 0.62, r: 0.36, c: '#8E7BC8', a: 0.13 },
      { x: 0.88, y: 0.66, r: 0.34, c: '#F7D9A0', a: 0.08 }
    ];
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i];
      var bx = b.x * w, by = b.y * h, br = b.r * Math.max(w, h) * 0.66;
      var rg = g.createRadialGradient(bx, by, 0, bx, by, br);
      rg.addColorStop(0, A.rgba(b.c, b.a));
      rg.addColorStop(0.45, A.rgba(b.c, b.a * 0.36));
      rg.addColorStop(1, A.rgba(b.c, 0));
      g.fillStyle = rg;
      g.fillRect(bx - br, by - br, br * 2, br * 2);
    }

    /* 极光帘（竖向柔光柱） */
    var curtains = [
      { x: 0.18, w: 0.16, c: '#7FD8E8', a: 0.10 },
      { x: 0.36, w: 0.10, c: '#B98FD6', a: 0.11 },
      { x: 0.62, w: 0.14, c: '#E7A6E0', a: 0.10 },
      { x: 0.84, w: 0.12, c: '#A8C8ED', a: 0.09 }
    ];
    for (i = 0; i < curtains.length; i++) {
      var cu = curtains[i];
      var cxp = cu.x * w, cwp = cu.w * w;
      var lg = g.createLinearGradient(0, 0, 0, h * 0.74);
      lg.addColorStop(0, A.rgba(cu.c, 0));
      lg.addColorStop(0.30, A.rgba(cu.c, cu.a));
      lg.addColorStop(0.72, A.rgba(cu.c, cu.a * 0.22));
      lg.addColorStop(1, A.rgba(cu.c, 0));
      g.save();
      g.translate(cxp, 0);
      g.transform(1, 0, -0.22, 1, 0, 0);
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(-cwp, 0); g.lineTo(cwp, 0);
      g.lineTo(cwp * 1.5, h * 0.74); g.lineTo(-cwp * 1.5, h * 0.74);
      g.closePath();
      g.fill();
      g.restore();
    }

    var vg = g.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, h * 0.5, Math.max(w, h) * 0.86);
    vg.addColorStop(0, 'rgba(10,5,18,0)');
    vg.addColorStop(0.6, 'rgba(10,5,18,0.10)');
    vg.addColorStop(1, 'rgba(8,4,14,0.42)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
  }

  /* ---------------- 雪山 + 地面（全分辨率缓存） ---------------- */
  function ridge(g, W, H, baseY, peaks, amp, col, rimCol) {
    g.beginPath();
    g.moveTo(-10, H);
    var n = peaks;
    g.lineTo(-10, baseY);
    var step = (W + 20) / n;
    var pts = [];
    for (var i = 0; i <= n; i++) {
      var x = -10 + i * step;
      var t = i / n;
      var y = baseY - (0.35 + 0.65 * Math.abs(Math.sin(t * 7.3 + 1.7))) * amp * (0.45 + 0.55 * Math.sin(t * 3.1 + 0.6));
      pts.push([x, y]);
      if (i === 0) g.lineTo(x, y);
      else {
        var pm = pts[i - 1];
        g.lineTo((pm[0] + x) / 2, Math.min(pm[1], y) - amp * 0.10);
        g.lineTo(x, y);
      }
    }
    g.lineTo(W + 10, baseY);
    g.lineTo(W + 10, H);
    g.closePath();
    g.fillStyle = col;
    g.fill();
    if (rimCol) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = rimCol;
      g.lineWidth = 1.2;
      g.beginPath();
      for (i = 0; i < pts.length; i++) {
        if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
        else g.lineTo(pts[i][0], pts[i][1]);
      }
      g.stroke();
      g.restore();
    }
  }

  function buildScenery() {
    var W = Math.max(2, Math.round(A.W)), H = Math.max(2, Math.round(A.H));
    scenery.width = W; scenery.height = H;
    var g = scenery.getContext('2d');
    g.clearRect(0, 0, W, H);
    var hz = H * horizon;

    /* 远山 */
    ridge(g, W, H, hz - H * 0.055, 14, H * 0.11, 'rgba(70,50,100,0.55)', 'rgba(180,150,220,0.20)');
    /* 近山 */
    ridge(g, W, H, hz - H * 0.012, 9, H * 0.075, 'rgba(40,24,62,0.85)', 'rgba(210,160,220,0.16)');

    /* 地面 */
    var fg = g.createLinearGradient(0, hz, 0, H);
    fg.addColorStop(0, 'rgba(58,34,74,0.92)');
    fg.addColorStop(0.35, 'rgba(36,20,52,0.95)');
    fg.addColorStop(1, 'rgba(18,10,28,0.98)');
    g.fillStyle = fg;
    g.fillRect(0, hz, W, H - hz);

    /* 地平线亮带 */
    g.globalCompositeOperation = 'lighter';
    var hg = g.createLinearGradient(0, hz - H * 0.035, 0, hz + H * 0.045);
    hg.addColorStop(0, 'rgba(255,170,220,0)');
    hg.addColorStop(0.55, 'rgba(255,186,226,0.22)');
    hg.addColorStop(1, 'rgba(200,150,230,0)');
    g.fillStyle = hg;
    g.fillRect(0, hz - H * 0.035, W, H * 0.085);

    /* 地面反光条纹 */
    for (var i = 0; i < 26; i++) {
      var x = Math.random() * W;
      var y = hz + Math.random() * (H - hz);
      var len = A.rnd(20, 120) * (0.4 + (y - hz) / (H - hz));
      var a = A.rnd(0.02, 0.07) * (1 - (y - hz) / (H - hz) * 0.6);
      var lg = g.createLinearGradient(x, y, x + len, y);
      lg.addColorStop(0, 'rgba(255,190,228,' + a + ')');
      lg.addColorStop(1, 'rgba(255,190,228,0)');
      g.fillStyle = lg;
      g.fillRect(x, y, len, A.rnd(1, 2.2));
    }
    g.globalCompositeOperation = 'source-over';
  }

  /* ---------------- 星尘 ---------------- */
  function buildStars() {
    var i;
    far.length = 0; mid.length = 0; near.length = 0;
    var nFar = A.mobile ? 190 : 330;
    var nMid = A.mobile ? 70 : 120;
    var nNear = A.mobile ? 8 : 14;

    for (i = 0; i < nFar; i++) far.push({
      x: Math.random(), y: Math.random() * 0.82,
      r: A.rnd(0.35, 1.2), a: A.rnd(0.12, 0.46),
      sp: A.rnd(0.004, 0.014), ph: A.rnd(0, TAU),
      c: A.STAR_PAL[(Math.random() * 4) | 0]
    });
    for (i = 0; i < nMid; i++) mid.push({
      x: Math.random(), y: Math.random() * 0.86,
      r: A.rnd(0.9, 2.0), a: A.rnd(0.24, 0.62),
      sp: A.rnd(0.5, 1.9), ph: A.rnd(0, TAU),
      c: A.STAR_PAL[(Math.random() * A.STAR_PAL.length) | 0]
    });
    for (i = 0; i < nNear; i++) near.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(1.4, 2.7), a: A.rnd(0.45, 0.9),
      sp: A.rnd(0.4, 1.3), ph: A.rnd(0, TAU),
      c: ['#FFF0FA', '#F6C9E9', '#D3B0EF', '#F7D9A0', '#A8C8ED'][i % 5],
      drift: A.rnd(0.6, 2.2)
    });
  }

  function buildBands() {
    bands.length = 0;
    var kinds = [
      ['#8FE3F0', '#C9A6EA', '#FFA6D5'],
      ['#D3A0EC', '#F6C9E9', '#FFE3B0'],
      ['#FFA6D5', '#D9BCF2', '#9FE6F2']
    ];
    for (var i = 0; i < 3; i++) {
      bands.push({
        y: 0.20 + i * 0.17 + A.rnd(-0.03, 0.03),
        amp: A.rnd(0.05, 0.11),
        freq: A.rnd(0.7, 1.15),
        sp: A.rnd(0.05, 0.11) * (i % 2 ? -1 : 1),
        ph: A.rnd(0, TAU),
        w: A.rnd(1.0, 1.75),
        a: A.rnd(0.7, 1.0),
        c: kinds[i % 3]
      });
    }
  }

  A.onResize(function () {
    buildNebula(); buildScenery(); bgDirty = true;
  });
  buildNebula();
  buildScenery();
  buildStars();
  buildBands();

  /* ---------------- 流动光带 ---------------- */
  function bandPath(ctx, b, t) {
    var W = A.W, H = A.H;
    ctx.beginPath();
    for (var x = -80; x <= W + 80; x += 26) {
      var u = x / W;
      var y = b.y * H
        + Math.sin(u * b.freq * TAU + t * b.sp * TAU + b.ph) * b.amp * H
        + Math.sin(u * 3.3 + t * 0.32 + b.ph * 1.7) * b.amp * H * 0.45;
      if (x === -80) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
  }

  function drawBands(ctx, t) {
    if (bandLevel < 0.02) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      var breathe = 0.62 + 0.38 * Math.sin(t * 0.33 + b.ph);
      var grad = ctx.createLinearGradient(0, 0, A.W, 0);
      grad.addColorStop(0, A.rgba(b.c[0], 0.92));
      grad.addColorStop(0.5, A.rgba(b.c[1], 0.92));
      grad.addColorStop(1, A.rgba(b.c[2], 0.92));
      ctx.strokeStyle = grad;

      ctx.globalAlpha = 0.10 * b.a * breathe * bandLevel;
      ctx.lineWidth = 54 * b.w;
      bandPath(ctx, b, t); ctx.stroke();

      ctx.globalAlpha = 0.09 * b.a * breathe * bandLevel;
      ctx.lineWidth = 16 * b.w;
      bandPath(ctx, b, t); ctx.stroke();

      ctx.globalAlpha = 0.14 * b.a * breathe * bandLevel;
      ctx.lineWidth = 2.0 * b.w;
      bandPath(ctx, b, t); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawFar(ctx, t) {
    ctx.globalCompositeOperation = 'lighter';
    var par = A.yaw * 16, parY = A.pitch * 10;
    for (var i = 0; i < far.length; i++) {
      var s = far[i];
      ctx.globalAlpha = s.a * (0.6 + 0.4 * Math.sin(t * s.sp * 12 + s.ph)) * (0.9 + scatter * 0.5);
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
    var par = A.yaw * 28, parY = A.pitch * 18;
    for (var i = 0; i < mid.length; i++) {
      var s = mid[i];
      var tw = 0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 1.6);
      var r = s.r * 5.5;
      ctx.globalAlpha = s.a * tw * (0.9 + scatter * 0.45) * 0.85;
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
    ctx.drawImage(scenery, 0, 0, A.W, A.H);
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
      var r = s.r * 7;
      ctx.globalAlpha = s.a * tw * (0.85 + scatter * 0.5);
      ctx.drawImage(A.flare(s.c), s.x * A.W + par - r, s.y * A.H + parY + bob - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  var nextMeteor = 6;
  function drawMeteors(ctx, t) {
    if (t > nextMeteor) {
      nextMeteor = t + A.rnd(8, 16);
      meteors.push({ x: A.rnd(0.1, 0.9), y: A.rnd(0.05, 0.32), life: 0, dir: Math.random() < 0.5 ? 1 : -1 });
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
      g.addColorStop(1, 'rgba(255,240,250,' + (0.6 * (1 - k)) + ')');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y0); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------- 对外 ---------------- */
  STARS.bg = {
    layer: 'bg',
    name: 'stars',
    draw: function (ctx, t) {
      var every = (window.TREE && TREE.needFast()) ? 1 : 2;
      STARS.tookFrame = !!(bgDirty || bgFrame % every === 0);
      if (STARS.tookFrame) {
        renderBg(ctx, t);
        bgDirty = false;
      }
      bgFrame++;
    }
  };

  STARS.near = {
    layer: 'top',
    name: 'near',
    draw: function (ctx, t) {
      drawNear(ctx, t);
      drawMeteors(ctx, t);
    }
  };

  STARS.setScatter = function (p) { scatter = p; };
  STARS.setBands = function (v) { bandLevel = A.clamp(v, 0, 1.6); };
})();
