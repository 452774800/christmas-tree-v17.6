/* ==========================================================================
   gifts.js — 模块 C/D：星辰中的礼物盒 + 开箱动画 + 局部粒子绽放
   · 等距立体盒体 / 盒盖 / 丝带 / 蝴蝶结，缓慢漂浮与自转
   · 点击 → 放大反馈 → 开盖 → 粒子绽放 → 照片升起（交给 PHOTOS）
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var GIFTS = window.GIFTS = {};

  var LAND = [
    { ax: -0.66, ay: 0.30, d: 18.5, s: 1.00 },
    { ax: 0.65, ay: 0.26, d: 24.0, s: 0.88 },
    { ax: -0.73, ay: -0.16, d: 30.0, s: 0.80 },
    { ax: 0.72, ay: -0.22, d: 20.0, s: 0.95 },
    { ax: -0.34, ay: 0.55, d: 33.0, s: 0.72 },
    { ax: 0.40, ay: 0.53, d: 16.5, s: 1.05 }
  ];
  var PORT = [
    { ax: -0.50, ay: -0.28, d: 18.5, s: 0.94 },
    { ax: 0.52, ay: -0.15, d: 23.0, s: 0.82 },
    { ax: -0.56, ay: 0.12, d: 27.0, s: 0.74 },
    { ax: 0.54, ay: 0.24, d: 20.0, s: 0.86 },
    { ax: -0.34, ay: -0.45, d: 32.0, s: 0.62 },
    { ax: 0.30, ay: 0.40, d: 17.5, s: 0.92 }
  ];

  var SKIN = [
    { body: '#E9A6C6', ribbon: '#FFF3FA', glow: '#FF9ECF' },  // 玫瑰粉
    { body: '#B98FD6', ribbon: '#F7D9A0', glow: '#C9A0E8' },  // 淡紫
    { body: '#DFBC85', ribbon: '#B98FD6', glow: '#F7D9A0' },  // 香槟金
    { body: '#EBD0DF', ribbon: '#FF9ECF', glow: '#FFF0FA' },  // 珍珠粉白
    { body: '#DD7CA6', ribbon: '#FFF3FA', glow: '#FF8FC5' },  // 亮玫瑰
    { body: '#C6A0E2', ribbon: '#F7D9A0', glow: '#D3B0EF' }   // 紫罗兰
  ];

  var boxes = [], burst = [];
  var enabled = false;
  var current = null;
  var hover = null;

  /* ---------- 颜色工具 ---------- */
  function shade(hex, k) {
    var c = A.rgb(hex);
    return 'rgb(' + Math.round(Math.min(255, c[0] * 255 * k)) + ',' +
      Math.round(Math.min(255, c[1] * 255 * k)) + ',' +
      Math.round(Math.min(255, c[2] * 255 * k)) + ')';
  }
  function rgbaShade(hex, k, a) {
    var c = A.rgb(hex);
    return 'rgba(' + Math.round(c[0] * 255 * k) + ',' + Math.round(c[1] * 255 * k) + ',' +
      Math.round(c[2] * 255 * k) + ',' + a + ')';
  }

  function makeBoxes() {
    boxes.length = 0;
    for (var i = 0; i < 6; i++) {
      boxes.push({
        slot: 'g' + (i + 1),
        skin: SKIN[i],
        ax: 0, ay: 0, d: 20, size: 1,
        ph: Math.random() * TAU,
        rot: A.rnd(0.10, 0.40),
        rotSpeed: A.rnd(0.02, 0.06) * (Math.random() < 0.5 ? -1 : 1),
        bobSpeed: A.rnd(0.35, 0.7),
        bobAmp: A.rnd(0.14, 0.26),
        reveal: 0, wait: 0, delay: i * 0.17,
        state: 'idle', anim: 0, open: 0, pop: 1,
        burstDone: false, photoUp: false,
        sx: 0, sy: 0, hw: 0, bh: 0
      });
    }
    layout();
  }

  function layout() {
    var portrait = A.W / A.H < 0.86;
    var L = portrait ? PORT : LAND;
    for (var i = 0; i < boxes.length; i++) {
      boxes[i].ax = L[i].ax;
      boxes[i].ay = L[i].ay;
      boxes[i].d = L[i].d;
      boxes[i].size = L[i].s;
    }
  }
  A.onResize(layout);
  makeBoxes();

  /* ---------------- 蝴蝶结 ---------------- */
  function drawBow(ctx, x, y, sc, col) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);

    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.6;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-12, -10, -14, 3, -1.4, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(12, -10, 14, 3, 1.4, 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-0.8, 1.4);
    ctx.quadraticCurveTo(-4.5, 8.4, -9, 11);
    ctx.lineTo(-5.8, 3.8);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0.8, 1.4);
    ctx.quadraticCurveTo(4.5, 8.4, 9, 10.4);
    ctx.lineTo(5.8, 3.8);
    ctx.closePath(); ctx.fill();

    ctx.beginPath(); ctx.arc(0, 0.4, 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.beginPath(); ctx.arc(-0.5, -0.2, 0.9, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* ---------------- 绘制单个礼盒 ---------------- */
  function drawBox(ctx, b, t) {
    var k = A.focal / b.d;
    var hw = b.size * 1.02 * k;
    var bh = b.size * 1.05 * k;

    var a = (b.rot + t * b.rotSpeed) % (Math.PI / 2);
    if (a < 0) a += Math.PI / 2;
    a = 0.2 + a * 0.58;

    var fw = hw * Math.cos(a);
    var sw = hw * Math.sin(a);
    var dz = hw * 0.62;

    A.proj(b.wx, b.wy, b.wz);
    var sx = A.projX(), sy = A.projY();
    b.sx = sx; b.sy = sy; b.hw = hw; b.bh = bh;

    var rv = b.reveal;
    if (rv <= 0.004) return;

    var hovered = (hover === b && b.state === 'idle');
    var scale = b.pop * (hovered ? 1.06 : 1) * (0.76 + 0.24 * A.easeOut(rv));
    var alpha = A.clamp(rv * 1.2, 0, 1);
    var dim = (current && current !== b) ? 0.45 : 1;
    alpha *= dim;

    var body = b.skin.body, ribbon = b.skin.ribbon;

    /* 光晕 */
    ctx.globalCompositeOperation = 'lighter';
    var gr = hw * (2.6 + 0.4 * Math.sin(t * 1.3 + b.ph)) * (0.55 + 0.45 * rv);
    ctx.globalAlpha = 0.42 * alpha;
    ctx.drawImage(A.softGlow(b.skin.glow), sx - gr, sy - bh * 0.5 - gr, gr * 2, gr * 2);

    /* 显现时星尘汇聚 */
    if (rv < 0.85) {
      var kk = 1 - rv / 0.85;
      for (var j = 0; j < 9; j++) {
        var ang = j / 9 * TAU + t * 1.2 + b.ph;
        var rr = hw * (0.4 + 2.4 * kk);
        ctx.globalAlpha = 0.5 * kk * dim;
        ctx.drawImage(A.sprite(b.skin.glow),
          sx + Math.cos(ang) * rr - 4, sy - bh * 0.45 + Math.sin(ang) * rr * 0.7 - 4, 8, 8);
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);

    var lidLift = b.open * bh * 0.85;
    var lidH = bh * 0.16;
    var rw = Math.max(1, fw * 0.26);

    /* 暗底：让盒子从亮星空中脱离出来 */
    ctx.save();
    ctx.globalAlpha = alpha * 0.42;
    ctx.fillStyle = 'rgba(26,10,38,0.55)';
    ctx.beginPath();
    ctx.ellipse(sw * 0.5, -bh * 0.45, hw * 1.2, bh * 0.95, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = alpha;

    /* 盒身：正面 */
    var gFront = ctx.createLinearGradient(0, -bh, 0, 0);
    gFront.addColorStop(0, shade(body, 1.06));
    gFront.addColorStop(0.6, shade(body, 0.94));
    gFront.addColorStop(1, shade(body, 0.72));
    ctx.fillStyle = gFront;
    ctx.beginPath();
    ctx.rect(-fw, -bh, fw * 2, bh);
    ctx.fill();

    /* 盒身：右侧面 */
    ctx.fillStyle = shade(body, 0.66);
    ctx.beginPath();
    ctx.moveTo(fw, -bh);
    ctx.lineTo(fw + sw, -bh - dz * 0.85);
    ctx.lineTo(fw + sw, -dz * 0.85);
    ctx.lineTo(fw, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(42,18,58,0.22)';
    ctx.fill();

    /* 盒身：顶面 */
    var topPath = function () {
      ctx.beginPath();
      ctx.moveTo(-fw, -bh);
      ctx.lineTo(fw, -bh);
      ctx.lineTo(fw + sw, -bh - dz * 0.85);
      ctx.lineTo(-fw + sw, -bh - dz * 0.85);
      ctx.closePath();
    };
    if (b.open > 0.04) {
      ctx.fillStyle = 'rgba(48,20,62,0.92)';
      topPath(); ctx.fill();
      ctx.fillStyle = rgbaShade(body, 0.5, 0.5);
      topPath(); ctx.fill();
    } else {
      ctx.fillStyle = shade(body, 1.16);
      topPath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      topPath(); ctx.fill();
    }

    /* 丝带 */
    var gRib = ctx.createLinearGradient(-rw, 0, rw, 0);
    gRib.addColorStop(0, shade(ribbon, 0.86));
    gRib.addColorStop(0.45, shade(ribbon, 1.04));
    gRib.addColorStop(1, shade(ribbon, 0.8));
    ctx.fillStyle = gRib;
    ctx.fillRect(-rw, -bh, rw * 2, bh);
    ctx.fillRect(-fw, -bh * 0.66, fw * 2, bh * 0.14);
    ctx.fillStyle = rgbaShade(ribbon, 1, b.open > 0.04 ? 0.35 : 0.9);
    ctx.beginPath();
    ctx.moveTo(-rw, -bh);
    ctx.lineTo(rw, -bh);
    ctx.lineTo(rw + sw, -bh - dz * 0.85);
    ctx.lineTo(-rw + sw, -bh - dz * 0.85);
    ctx.closePath();
    ctx.fill();

    /* 轮廓 */
    ctx.strokeStyle = 'rgba(45,18,60,0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-fw, 0); ctx.lineTo(fw, 0); ctx.lineTo(fw + sw, -dz * 0.85);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(-fw, -bh); ctx.lineTo(fw, -bh);
    ctx.stroke();

    /* 盒盖 */
    ctx.save();
    ctx.translate(0, -bh - lidLift);
    if (b.open > 0.01) {
      ctx.translate(-fw * 0.9, 0);
      ctx.rotate(-b.open * 0.4);
      ctx.translate(fw * 0.9, 0);
    }

    var lidTop = function () {
      ctx.beginPath();
      ctx.moveTo(-fw * 1.05, -lidH);
      ctx.lineTo(fw * 1.05, -lidH);
      ctx.lineTo(fw * 1.05 + sw * 1.1, -lidH - dz * 0.85);
      ctx.lineTo(-fw * 1.05 + sw * 1.1, -lidH - dz * 0.85);
      ctx.closePath();
    };
    ctx.fillStyle = shade(body, 1.2);
    lidTop(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    lidTop(); ctx.fill();

    var gLid = ctx.createLinearGradient(0, -lidH, 0, lidH * 0.15);
    gLid.addColorStop(0, shade(body, 1.02));
    gLid.addColorStop(1, shade(body, 0.8));
    ctx.fillStyle = gLid;
    ctx.fillRect(-fw * 1.05, -lidH, fw * 2.1, lidH * 1.02);

    ctx.fillStyle = shade(body, 0.6);
    ctx.beginPath();
    ctx.moveTo(fw * 1.05, -lidH);
    ctx.lineTo(fw * 1.05 + sw * 1.1, -lidH - dz * 0.85);
    ctx.lineTo(fw * 1.05 + sw * 1.1, -dz * 0.85);
    ctx.lineTo(fw * 1.05, lidH * 0.02);
    ctx.closePath();
    ctx.fill();

    if (rw > 0.8) {
      ctx.fillStyle = shade(ribbon, 0.98);
      ctx.fillRect(-rw * 1.02, -lidH, rw * 2.04, lidH * 1.02);
      ctx.fillStyle = rgbaShade(ribbon, 1.06, 0.35);
      ctx.beginPath();
      ctx.moveTo(-rw * 1.02, -lidH);
      ctx.lineTo(rw * 1.02, -lidH);
      ctx.lineTo(rw * 1.02 + sw * 1.05, -lidH - dz * 0.85);
      ctx.lineTo(-rw * 1.02 + sw * 1.05, -lidH - dz * 0.85);
      ctx.closePath();
      ctx.fill();
    }

    var bowA = A.clamp(1 - b.open * 2.4, 0, 1);
    if (bowA > 0.03) {
      ctx.globalAlpha = alpha * bowA;
      drawBow(ctx, sw * 0.35, -lidH - 1.5, Math.max(0.42, hw / 34), shade(ribbon, 0.98));
      ctx.globalAlpha = alpha;
    }
    ctx.restore();

    /* 盒内光 */
    if (b.open > 0.03) {
      ctx.globalCompositeOperation = 'lighter';
      var ow = fw * 1.05;
      var beam = ctx.createLinearGradient(0, -bh - bh * 0.95 * b.open, 0, -bh + 3);
      beam.addColorStop(0, 'rgba(255,220,240,0)');
      beam.addColorStop(1, 'rgba(255,226,244,' + (0.36 * b.open) + ')');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-ow, -bh + 3);
      ctx.lineTo(ow, -bh + 3);
      ctx.lineTo(ow * 0.45, -bh - bh * 0.95 * b.open);
      ctx.lineTo(-ow * 0.45, -bh - bh * 0.95 * b.open);
      ctx.closePath();
      ctx.fill();

      ctx.globalAlpha = alpha * b.open;
      ctx.globalAlpha = alpha * b.open * 0.8;
      ctx.drawImage(A.softGlow('#FFC7E6'), -ow * 2.4, -bh - ow * 1.6, ow * 4.8, ow * 3.2);
      ctx.globalAlpha = alpha;
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.restore();

    /* 环绕静尘 */
    if (rv > 0.6) {
      ctx.globalCompositeOperation = 'lighter';
      for (var o = 0; o < 5; o++) {
        var oa = t * (0.4 + o * 0.09) + b.ph + o * 1.7;
        ctx.globalAlpha = 0.3 * rv * dim;
        ctx.drawImage(A.sprite(b.skin.ribbon),
          sx + Math.cos(oa) * hw * 1.6 - 3,
          sy - bh * 0.55 + Math.sin(oa * 1.3) * hw * 0.8 - 3, 6, 6);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /* ---------------- 粒子绽放 ---------------- */
  function spawnBurst(b) {
    var n = A.mobile ? 32 : 52;
    for (var i = 0; i < n; i++) {
      var ang = A.rnd(-Math.PI * 0.96, -Math.PI * 0.04) + (i / n) * 1.2;
      var sp = A.rnd(0.7, 3.0);
      burst.push({
        x: b.sx + A.rnd(-8, 8),
        y: b.sy - b.bh + A.rnd(-6, 6),
        vx: Math.cos(ang) * sp * 26,
        vy: Math.sin(ang) * sp * 30,
        life: 0,
        max: A.rnd(0.7, 1.25),
        size: A.rnd(1.6, 4.2),
        c: [b.skin.ribbon, b.skin.glow, '#FFF0FA'][i % 3]
      });
    }
  }

  function drawBurst(ctx, dt) {
    if (!burst.length) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = burst.length - 1; i >= 0; i--) {
      var p = burst[i];
      p.life += dt;
      if (p.life > p.max) { burst.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 24 * dt;
      p.vx *= 0.985;
      var k = 1 - p.life / p.max;
      var r = p.size * (0.6 + k * 0.9) * 2.2;
      ctx.globalAlpha = 0.8 * k * k;
      ctx.drawImage(A.sprite(p.c), p.x - r, p.y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------------- 状态推进 ---------------- */
  function update(dt, t) {
    var want = (enabled && window.TREE.getProg() > 0.93) ? 1 : 0;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];

      if (want) {
        b.wait += dt;
        if (b.wait > b.delay) b.reveal = Math.min(1, b.reveal + dt / 0.85);
      } else {
        b.wait = 0;
        b.reveal = Math.max(0, b.reveal - dt / 0.5);
      }

      var k = A.focal / b.d;
      b.wx = (b.ax * A.W * 0.5) / k;
      b.wy = (-b.ay * A.H * 0.5) / k + Math.sin(t * b.bobSpeed + b.ph) * b.bobAmp;
      b.wz = A.CAMZ - b.d + Math.sin(t * 0.3 + b.ph) * 0.6;

      if (b.state === 'opening') {
        b.anim += dt;
        var at = b.anim;
        b.pop = at < 0.3 ? 1 + 0.15 * Math.sin((at / 0.3) * Math.PI) : 1;
        b.open = A.clamp((at - 0.24) / 0.46, 0, 1);
        if (at > 0.5 && !b.burstDone) { b.burstDone = true; spawnBurst(b); }
        if (at > 0.72 && !b.photoUp) {
          b.photoUp = true;
          if (window.PHOTOS) window.PHOTOS.rise(b);
        }
        if (at > 1.05) { b.state = 'open'; b.pop = 1; }
      } else if (b.state === 'closing') {
        b.anim += dt;
        b.open = A.clamp(1 - b.anim / 0.5, 0, 1);
        if (b.anim > 0.55) { b.state = 'idle'; b.open = 0; b.photoUp = false; b.burstDone = false; }
      } else if (b.state === 'idle') {
        b.open += (0 - b.open) * Math.min(1, dt * 6);
        b.pop += (1 - b.pop) * Math.min(1, dt * 8);
      }
    }
  }

  /* ---------------- 对外 ---------------- */
  GIFTS.setEnabled = function (v) { enabled = !!v; };

  GIFTS.hit = function (sx, sy) {
    if (!enabled || current) return null;
    var best = null, bestD = 1e9;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.reveal < 0.7) continue;
      var cx = b.sx, cy = b.sy - b.bh * 0.5;
      var dx = (sx - cx) / (b.hw * 1.35);
      var dy = (sy - cy) / (b.bh * 0.9);
      var d = dx * dx + dy * dy;
      if (d < 1 && d < bestD) { bestD = d; best = b; }
    }
    return best;
  };

  GIFTS.setHover = function (b) { hover = b; };

  GIFTS.open = function (b) {
    if (!b || current || b.state !== 'idle') return;
    b.state = 'opening';
    b.anim = 0; b.open = 0; b.burstDone = false; b.photoUp = false;
    current = b;
    if (window.PHOTOS) window.PHOTOS.peek(b);
  };

  GIFTS.closeCurrent = function () {
    var b = current;
    if (!b) return;
    current = null;
    b.state = 'closing';
    b.anim = 0;
  };

  GIFTS.isBusy = function () { return !!current; };
  GIFTS.reset = function () {
    current = null; hover = null; burst.length = 0;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      b.state = 'idle'; b.open = 0; b.pop = 1; b.reveal = 0; b.wait = 0;
      b.photoUp = false; b.burstDone = false; b.anim = 0;
    }
  };
  GIFTS.boxes = boxes;
  GIFTS.layer = 'top';

  GIFTS.draw = function (ctx, t, dt) {
    update(dt, t);
    for (var i = 0; i < boxes.length; i++) drawBox(ctx, boxes[i], t);
    drawBurst(ctx, dt);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };
})();
