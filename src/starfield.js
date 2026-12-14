/* ==========================================================================
   starfield.js — 冬天的雪地（v21）：雪白天空 + 远山雪松 + 起伏雪丘 + 飘雪
   · 整体雪白冷蓝调，让玫粉粒子树保持清晰对比
   · 树底：雪地上的粉色霜光圆盘（视频里那只发光圆盘的雪地版）
   · 静态部分烘焙缓存，逐帧只叠雪花/冰晶；全部 source-over，亮底安全
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var STARS = window.STARS = {};

  var sky = document.createElement('canvas');
  var scenery = document.createElement('canvas');
  var far = [], mid = [], near = [], flecks = [], sand = [];
  var scatter = 0, snowLevel = 1;
  var bgFrame = 0, bgDirty = true;
  STARS.tookFrame = true;

  /* ---------------- 雪白天空（0.5 倍缓存） ---------------- */
  function buildSky() {
    var sc = 0.5;
    var w = Math.max(2, Math.round(A.W * sc));
    var h = Math.max(2, Math.round(A.H * sc));
    sky.width = w; sky.height = h;
    var g = sky.getContext('2d');

    var base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#B9CFEC');       // 冬日暮色蓝紫（给树顶留对比）
    base.addColorStop(0.30, '#D3E2F6');
    base.addColorStop(0.62, '#EAF3FD');
    base.addColorStop(0.84, '#F8FBFF');
    base.addColorStop(1, '#FFFFFF');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    /* 一抹极淡的玫瑰霞光（呼应粉树） */
    var glow = g.createRadialGradient(w * 0.36, h * 0.20, 0, w * 0.36, h * 0.20, w * 0.62);
    glow.addColorStop(0, 'rgba(255,196,226,0.20)');
    glow.addColorStop(0.55, 'rgba(240,206,232,0.08)');
    glow.addColorStop(1, 'rgba(240,206,232,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);

    /* 顶部霜雾 */
    var mist = g.createLinearGradient(0, 0, 0, h * 0.30);
    mist.addColorStop(0, 'rgba(255,255,255,0.34)');
    mist.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = mist;
    g.fillRect(0, 0, w, h * 0.30);

    /* 四周极淡冷白暗角，让中心更亮 */
    var vg = g.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.20,
      w * 0.5, h * 0.52, Math.max(w, h) * 0.82);
    vg.addColorStop(0, 'rgba(255,255,255,0)');
    vg.addColorStop(0.65, 'rgba(196,216,240,0.10)');
    vg.addColorStop(1, 'rgba(160,190,226,0.24)');
    g.fillStyle = vg;
    g.fillRect(0, 0, w, h);
  }

  /* ---------------- 树底霜光圆盘几何 ---------------- */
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

  /* ---------------- 远山 / 雪松 / 雪丘 / 霜光圆盘 ---------------- */
  function ridge(g, W, H, yBase, amp, seed, fill, step) {
    g.beginPath();
    g.moveTo(0, H);
    g.lineTo(0, yBase);
    var x = 0, k = seed;
    while (x < W + step) {
      var y = yBase - (Math.sin(k) * 0.55 + Math.sin(k * 2.13 + 1.7) * 0.30 +
        Math.sin(k * 0.47 + 0.6) * 0.15) * amp;
      g.lineTo(x, y);
      x += step; k += 0.34;
    }
    g.lineTo(W, H); g.closePath();
    g.fillStyle = fill; g.fill();
  }

  function drawPines(g, W, H, horizon, col, alpha) {
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = col;
    var n = Math.round(W / 34);
    for (var i = 0; i < n; i++) {
      var x = (i + 0.5) / n * W + Math.sin(i * 7.3) * 9;
      var hh = H * A.rnd(0.028, 0.072);
      var ww = hh * A.rnd(0.30, 0.44);
      var y = horizon + H * 0.012 + Math.sin(i * 3.1) * H * 0.006;
      for (var j = 0; j < 3; j++) {
        var ty = y - hh * (0.42 + j * 0.28);
        var tw = ww * (1 - j * 0.24);
        g.beginPath();
        g.moveTo(x, ty - hh * 0.46);
        g.lineTo(x - tw, ty);
        g.lineTo(x + tw, ty);
        g.closePath(); g.fill();
      }
    }
    g.restore();
  }

  function buildScenery() {
    var W = Math.max(2, Math.round(A.W)), H = Math.max(2, Math.round(A.H));
    scenery.width = W; scenery.height = H;
    var g = scenery.getContext('2d');
    g.clearRect(0, 0, W, H);
    var horizon = H * 0.705;
    var d = diskGeom();

    /* 远山雪峰 */
    ridge(g, W, H, horizon - H * 0.018, H * 0.075, 0.7, '#CBDCEF', Math.max(8, W / 90));
    ridge(g, W, H, horizon + H * 0.006, H * 0.040, 2.9, '#DCE9F8', Math.max(8, W / 110));
    /* 雪峰亮面 */
    g.save();
    g.globalAlpha = 0.5;
    ridge(g, W, H, horizon - H * 0.020, H * 0.070, 0.72, '#EEF6FF', Math.max(8, W / 90));
    g.restore();

    /* 远处雪松林 */
    drawPines(g, W, H, horizon - H * 0.010, '#BFD3EA', 0.42);

    /* 主雪原 */
    ridge(g, W, H, horizon + H * 0.030, H * 0.020, 4.2, '#F4F9FF', Math.max(10, W / 70));
    ridge(g, W, H, horizon + H * 0.105, H * 0.034, 7.1, '#EAF3FE', Math.max(10, W / 70));
    ridge(g, W, H, horizon + H * 0.205, H * 0.042, 1.4, '#FFFFFF', Math.max(10, W / 70));

    /* 雪面淡蓝阴影带（雪丘的背光） */
    for (var i = 0; i < 5; i++) {
      var yy = horizon + H * (0.06 + i * 0.052);
      var sg = g.createLinearGradient(0, yy, 0, yy + H * 0.045);
      sg.addColorStop(0, 'rgba(196,218,242,0)');
      sg.addColorStop(0.5, 'rgba(196,218,242,' + (0.10 - i * 0.012) + ')');
      sg.addColorStop(1, 'rgba(196,218,242,0)');
      g.fillStyle = sg;
      g.fillRect(0, yy, W, H * 0.05);
    }

    /* 树底：雪地上的粉色霜光圆盘 */
    var haze = g.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.rx * 1.7);
    haze.addColorStop(0, 'rgba(246,164,208,0.26)');
    haze.addColorStop(0.45, 'rgba(232,178,214,0.12)');
    haze.addColorStop(1, 'rgba(220,190,220,0)');
    g.save();
    g.translate(d.x, d.y); g.scale(1, 0.30); g.translate(-d.x, -d.y);
    g.fillStyle = haze;
    g.beginPath(); g.arc(d.x, d.y, d.rx * 1.7, 0, TAU); g.fill();
    g.restore();

    g.save();
    g.translate(d.x, d.y); g.scale(1, d.ry / d.rx); g.translate(-d.x, -d.y);
    var pg = g.createRadialGradient(d.x, d.y, d.rx * 0.04, d.x, d.y, d.rx);
    pg.addColorStop(0, 'rgba(255,226,242,0.72)');
    pg.addColorStop(0.24, 'rgba(250,196,226,0.42)');
    pg.addColorStop(0.62, 'rgba(226,186,220,0.20)');
    pg.addColorStop(0.88, 'rgba(210,196,226,0.09)');
    pg.addColorStop(1, 'rgba(210,196,226,0)');
    g.fillStyle = pg;
    g.beginPath(); g.arc(d.x, d.y, d.rx, 0, TAU); g.fill();
    g.restore();

    /* 盘口白色霜边亮弧 */
    g.strokeStyle = 'rgba(255,255,255,0.72)';
    g.lineWidth = 3.2;
    g.beginPath();
    g.ellipse(d.x, d.y, d.rx * 0.93, d.ry * 0.90, 0, Math.PI * 1.02, Math.PI * 1.98);
    g.stroke();
    g.strokeStyle = 'rgba(246,164,208,0.34)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.ellipse(d.x, d.y + 2, d.rx * 0.86, d.ry * 0.82, 0, Math.PI * 1.04, Math.PI * 1.96);
    g.stroke();

    /* 盘面冰晶细闪 */
    sand.length = 0;
    var ns = A.mobile ? 100 : 180;
    for (i = 0; i < ns; i++) {
      var ang = Math.random() * TAU;
      var rr = Math.sqrt(Math.random());
      var px = d.x + Math.cos(ang) * d.rx * rr;
      var py = d.y + Math.sin(ang) * d.ry * rr;
      var a = A.rnd(0.18, 0.72) * (1 - rr * 0.5);
      sand.push({ x: px, y: py, r: A.rnd(0.4, 1.5), a: a, ph: A.rnd(0, TAU) });
      g.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      g.beginPath(); g.arc(px, py, A.rnd(0.4, 1.4), 0, TAU); g.fill();
    }

    /* 雪地上的零散小雪块 / 冰晶反光（静态） */
    var nf = A.mobile ? 60 : 110;
    flecks.length = 0;
    for (i = 0; i < nf; i++) {
      var fy = horizon + Math.random() * (H - horizon);
      var fx = Math.random() * W;
      var fr = A.rnd(0.6, 2.4) * (0.4 + (fy - horizon) / (H - horizon));
      flecks.push({ x: fx, y: fy, r: fr, a: A.rnd(0.16, 0.52) });
      g.fillStyle = 'rgba(255,255,255,' + A.rnd(0.3, 0.8).toFixed(3) + ')';
      g.beginPath(); g.arc(fx, fy, fr, 0, TAU); g.fill();
    }
  }
  STARS.diskGeom = diskGeom;

  /* ---------------- 三层飘雪 ---------------- */
  function buildSnow() {
    var i;
    far.length = 0; mid.length = 0; near.length = 0;
    var nFar = A.mobile ? 130 : 240;
    var nMid = A.mobile ? 46 : 86;
    var nNear = A.mobile ? 12 : 22;
    for (i = 0; i < nFar; i++) far.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(0.7, 1.7), a: A.rnd(0.22, 0.62),
      sp: A.rnd(0.010, 0.026), ph: A.rnd(0, TAU), sw: A.rnd(0.004, 0.018)
    });
    for (i = 0; i < nMid; i++) mid.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(1.8, 3.2), a: A.rnd(0.34, 0.76),
      sp: A.rnd(0.022, 0.048), ph: A.rnd(0, TAU), sw: A.rnd(0.010, 0.030)
    });
    for (i = 0; i < nNear; i++) near.push({
      x: Math.random(), y: Math.random(),
      r: A.rnd(3.6, 7.2), a: A.rnd(0.42, 0.86),
      sp: A.rnd(0.040, 0.078), ph: A.rnd(0, TAU), sw: A.rnd(0.018, 0.046),
      rot: A.rnd(0, TAU), rs: A.rnd(-0.5, 0.5)
    });
  }

  A.onResize(function () { buildSky(); buildScenery(); bgDirty = true; });
  buildSky();
  buildScenery();
  buildSnow();

  function drawFar(ctx, t) {
    var par = A.yaw * 14, parY = A.pitch * 8;
    for (var i = 0; i < far.length; i++) {
      var s = far[i];
      var y = (s.y + t * s.sp) % 1;
      var x = s.x + Math.sin(t * 0.36 + s.ph) * s.sw;
      ctx.globalAlpha = s.a * (0.72 + 0.28 * Math.sin(t * 1.2 + s.ph)) * snowLevel;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x * A.W + par, y * A.H + parY, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawMid(ctx, t) {
    var par = A.yaw * 26, parY = A.pitch * 16;
    for (var i = 0; i < mid.length; i++) {
      var s = mid[i];
      var y = (s.y + t * s.sp) % 1;
      var x = s.x + Math.sin(t * 0.5 + s.ph) * s.sw;
      ctx.globalAlpha = s.a * (0.68 + 0.32 * Math.sin(t * 1.5 + s.ph)) * snowLevel;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x * A.W + par, y * A.H + parY, s.r, 0, TAU);
      ctx.fill();
      /* 淡蓝阴影，让白雪在白底上有轮廓 */
      ctx.globalAlpha *= 0.34;
      ctx.strokeStyle = '#BBD2EC';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function renderBg(ctx, t) {
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(sky, 0, 0, A.W, A.H);
    ctx.drawImage(scenery, 0, 0, A.W, A.H);
    /* 盘面冰晶随时间闪 */
    for (var i = 0; i < sand.length; i++) {
      var p = sand[i];
      ctx.globalAlpha = p.a * (0.45 + 0.55 * Math.sin(t * 1.6 + p.ph)) * (0.8 + scatter * 0.4);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < flecks.length; i++) {
      var f = flecks[i];
      ctx.globalAlpha = f.a * (0.6 + 0.4 * Math.sin(t * 0.9 + f.x));
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawFar(ctx, t);
    drawMid(ctx, t);
  }

  /* ---------------- 近景六角霜晶（top 层） ---------------- */
  function crystal(ctx, x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(0.8, r * 0.20);
    ctx.lineCap = 'round';
    for (var i = 0; i < 3; i++) {
      var a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.stroke();
      /* 小分枝 */
      var bx = Math.cos(a) * r * 0.58, by = Math.sin(a) * r * 0.58;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 0.85) * r * 0.34, by + Math.sin(a + 0.85) * r * 0.34);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a - 0.85) * r * 0.34, by + Math.sin(a - 0.85) * r * 0.34);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNear(ctx, t) {
    var par = A.yaw * 42, parY = A.pitch * 28;
    for (var i = 0; i < near.length; i++) {
      var s = near[i];
      var y = (s.y + t * s.sp) % 1;
      var x = s.x + Math.sin(t * 0.62 + s.ph) * s.sw;
      ctx.globalAlpha = s.a * (0.62 + 0.38 * Math.sin(t * 1.1 + s.ph)) * snowLevel;
      ctx.fillStyle = 'rgba(214,232,250,0.55)';
      ctx.beginPath();
      ctx.arc(x * A.W + par + 1, y * A.H + parY + 1, s.r * 1.15, 0, TAU);
      ctx.fill();
      crystal(ctx, x * A.W + par, y * A.H + parY, s.r, s.rot + t * s.rs);
    }
    ctx.globalAlpha = 1;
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
    draw: function (ctx, t) { drawNear(ctx, t); }
  };

  STARS.setScatter = function (p) { scatter = p; };
  STARS.setBands = function (v) { snowLevel = A.clamp(v, 0, 1.6); };
})();
