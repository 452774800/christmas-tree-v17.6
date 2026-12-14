/* ==========================================================================
   starfield.js — 深夜星空：纯黑底 + 稀疏白星 + 树底发光圆盘
   · 参考图二：去掉星云/极光帘/雪山/彩色流光带，留黑与粉光的高对比
   · 静态部分烘焙缓存，逐帧只叠星尘；圆盘上有细碎星沙反光
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var STARS = window.STARS = {};

  var neb = document.createElement('canvas');
  var scenery = document.createElement('canvas');
  var far = [], mid = [], near = [], meteors = [], sand = [];
  var scatter = 0, starLevel = 1;
  var bgFrame = 0, bgDirty = true;
  STARS.tookFrame = true;

  /* ---------------- 底色 + 暗角（0.5 倍缓存） ---------------- */
  function buildNebula() {
    var sc = 0.5;
    var w = Math.max(2, Math.round(A.W * sc));
    var h = Math.max(2, Math.round(A.H * sc));
    neb.width = w; neb.height = h;
    var g = neb.getContext('2d');

    var base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#050308');
    base.addColorStop(0.55, '#08040E');
    base.addColorStop(0.84, '#0C0714');
    base.addColorStop(1, '#120A1B');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    /* 极淡的粉紫地平雾（只在底部，避免把黑底弄花） */
    var fg = g.createLinearGradient(0, h * 0.72, 0, h);
    fg.addColorStop(0, 'rgba(120,54,110,0)');
    fg.addColorStop(0.72, 'rgba(120,54,110,0.035)');
    fg.addColorStop(1, 'rgba(150,80,130,0.065)');
    g.fillStyle = fg;
    g.fillRect(0, h * 0.72, w, h * 0.28);

    /* 暗角 */
    var vg = g.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.22,
      w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(0.62, 'rgba(0,0,0,0.10)');
    vg.addColorStop(1, 'rgba(0,0,0,0.48)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
  }

  /* ---------------- 树底发光圆盘（全分辨率缓存） ---------------- */
  function diskGeom() {
    A.proj(A.treeX, -6.05, 0);
    var s = A.projS();
    return {
      x: A.projX(),
      y: A.projY() + s * 0.16,
      rx: 3.55 * s,
      ry: 0.62 * s
    };
  }

  function buildScenery() {
    var W = Math.max(2, Math.round(A.W)), H = Math.max(2, Math.round(A.H));
    scenery.width = W; scenery.height = H;
    var g = scenery.getContext('2d');
    g.clearRect(0, 0, W, H);
    var d = diskGeom();

    /* 地面投影雾 */
    g.globalCompositeOperation = 'lighter';
    var haze = g.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.rx * 1.75);
    haze.addColorStop(0, 'rgba(214,126,190,0.20)');
    haze.addColorStop(0.45, 'rgba(150,80,150,0.09)');
    haze.addColorStop(1, 'rgba(90,40,100,0)');
    g.save();
    g.translate(d.x, d.y); g.scale(1, 0.30); g.translate(-d.x, -d.y);
    g.fillStyle = haze;
    g.beginPath(); g.arc(d.x, d.y, d.rx * 1.75, 0, TAU); g.fill();
    g.restore();

    /* 椭圆盘体：紫粉渐变 */
    g.save();
    g.translate(d.x, d.y); g.scale(1, d.ry / d.rx); g.translate(-d.x, -d.y);
    var pg = g.createRadialGradient(d.x, d.y, d.rx * 0.04, d.x, d.y, d.rx);
    pg.addColorStop(0, 'rgba(255,214,240,0.38)');
    pg.addColorStop(0.24, 'rgba(226,150,205,0.24)');
    pg.addColorStop(0.62, 'rgba(140,74,150,0.15)');
    pg.addColorStop(0.88, 'rgba(88,44,110,0.09)');
    pg.addColorStop(1, 'rgba(70,34,90,0)');
    g.fillStyle = pg;
    g.beginPath(); g.arc(d.x, d.y, d.rx, 0, TAU); g.fill();
    g.restore();

    /* 上缘一道柔亮弧（图二盘口的光） */
    g.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 3; k++) {
      g.strokeStyle = 'rgba(255,' + (196 + k * 14) + ',238,' + (0.13 - k * 0.032) + ')';
      g.lineWidth = 6 - k * 1.7;
      g.beginPath();
      g.ellipse(d.x, d.y + k * 1.4, d.rx * (0.93 - k * 0.07), d.ry * (0.90 - k * 0.06), 0, Math.PI * 1.04, Math.PI * 1.96);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';

    /* 盘面星沙（固定不动的细碎反光） */
    sand.length = 0;
    var ns = A.mobile ? 90 : 160;
    for (var i = 0; i < ns; i++) {
      var ang = Math.random() * TAU;
      var rr = Math.sqrt(Math.random());
      var px = d.x + Math.cos(ang) * d.rx * rr;
      var py = d.y + Math.sin(ang) * d.ry * rr;
      var a = A.rnd(0.10, 0.55) * (1 - rr * 0.55);
      sand.push({ x: px, y: py, r: A.rnd(0.4, 1.5), a: a, ph: A.rnd(0, TAU) });
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgba(255,' + (215 + ((Math.random() * 30) | 0)) + ',245,' + a.toFixed(3) + ')';
      g.beginPath(); g.arc(px, py, A.rnd(0.4, 1.4), 0, TAU); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
  }
  STARS.diskGeom = diskGeom;

  /* ---------------- 星尘 ---------------- */
  function buildStars() {
    var i;
    far.length = 0; mid.length = 0; near.length = 0;
    var nFar = A.mobile ? 200 : 360;
    var nMid = A.mobile ? 42 : 78;
    var nNear = A.mobile ? 6 : 11;

    for (i = 0; i < nFar; i++) far.push({
      x: Math.random(), y: Math.random() * 0.92,
      r: A.rnd(0.30, 1.05), a: A.rnd(0.10, 0.48),
      sp: A.rnd(0.004, 0.016), ph: A.rnd(0, TAU),
      c: Math.random() < 0.82 ? '#FFFFFF' : '#FFE6F5'
    });
    for (i = 0; i < nMid; i++) mid.push({
      x: Math.random(), y: Math.random() * 0.90,
      r: A.rnd(0.9, 1.8), a: A.rnd(0.20, 0.58),
      sp: A.rnd(0.5, 1.9), ph: A.rnd(0, TAU),
      c: Math.random() < 0.75 ? '#FFF0FA' : '#F6C9E9'
    });
    for (i = 0; i < nNear; i++) near.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(1.4, 2.5), a: A.rnd(0.32, 0.72),
      sp: A.rnd(0.4, 1.3), ph: A.rnd(0, TAU),
      c: ['#FFFFFF', '#FFE6F5', '#FFC6E6'][i % 3],
      drift: A.rnd(0.6, 2.2)
    });
  }

  A.onResize(function () { buildNebula(); buildScenery(); bgDirty = true; });
  buildNebula();
  buildScenery();
  buildStars();

  function drawFar(ctx, t) {
    ctx.globalCompositeOperation = 'lighter';
    var par = A.yaw * 16, parY = A.pitch * 10;
    for (var i = 0; i < far.length; i++) {
      var s = far[i];
      ctx.globalAlpha = s.a * (0.62 + 0.38 * Math.sin(t * s.sp * 12 + s.ph)) * (0.9 + scatter * 0.5) * starLevel;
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
      var tw = 0.5 + 0.5 * Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 1.6);
      var r = s.r * 4.2;
      ctx.globalAlpha = s.a * tw * (0.9 + scatter * 0.45) * starLevel;
      ctx.drawImage(A.sprite(s.c), s.x * A.W + par - r, s.y * A.H + parY - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function renderBg(ctx, t) {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(neb, 0, 0, A.W, A.H);
    ctx.drawImage(scenery, 0, 0, A.W, A.H);
    drawFar(ctx, t);
    drawMid(ctx, t);
  }

  /* ---------------- 近景十字星 + 流星（top 层） ---------------- */
  function drawNear(ctx, t) {
    ctx.globalCompositeOperation = 'lighter';
    var par = A.yaw * 46, parY = A.pitch * 30;
    for (var i = 0; i < near.length; i++) {
      var s = near[i];
      var tw = 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);
      var bob = Math.sin(t * 0.3 + s.ph) * s.drift * 5;
      var r = s.r * 6.2;
      ctx.globalAlpha = s.a * tw * (0.85 + scatter * 0.5) * starLevel;
      ctx.drawImage(A.flare(s.c), s.x * A.W + par - r, s.y * A.H + parY + bob - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  var nextMeteor = 9;
  function drawMeteors(ctx, t) {
    if (t > nextMeteor) {
      nextMeteor = t + A.rnd(12, 22);
      meteors.push({ x: A.rnd(0.1, 0.9), y: A.rnd(0.05, 0.32), life: 0, dir: Math.random() < 0.5 ? 1 : -1 });
    }
    if (!meteors.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = meteors.length - 1; i >= 0; i--) {
      var m = meteors[i];
      m.life += 0.016;
      var k = m.life / 0.85;
      if (k >= 1) { meteors.splice(i, 1); continue; }
      var x0 = m.x * A.W + m.dir * k * 180;
      var y0 = m.y * A.H + k * 110;
      var x1 = x0 - m.dir * 120, y1 = y0 - 72;
      var g = ctx.createLinearGradient(x1, y1, x0, y0);
      g.addColorStop(0, 'rgba(255,214,235,0)');
      g.addColorStop(1, 'rgba(255,240,250,' + (0.42 * (1 - k)) + ')');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y0); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------- 对外 ---------------- */
  STARS.bg = {
    layer: 'bg',
    name: 'stars',
    draw: function (ctx, t) {
      var every = (window.TREE && TREE.needFast()) ? 1 : 2;
      STARS.tookFrame = !!(bgDirty || bgFrame % every === 0);
      if (STARS.tookFrame) { renderBg(ctx, t); bgDirty = false; }
      bgFrame++;
    }
  };

  STARS.near = {
    layer: 'top',
    name: 'near',
    draw: function (ctx, t) { drawNear(ctx, t); drawMeteors(ctx, t); }
  };

  STARS.setScatter = function (p) { scatter = p; };
  STARS.setBands = function (v) { starLevel = A.clamp(v, 0, 1.6); };
})();
