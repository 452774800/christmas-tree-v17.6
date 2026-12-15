/* ==========================================================================
   gifts.js — 20 只经典圣诞礼物（v21）：立体盒身 + 宽缎带 + 大蝴蝶结 + 圣诞装饰
   · 六款圣诞配色：红丝绒/松绿/雪白/玫瑰粉/香槟金/冰蓝
   · 冬青叶与红浆果、松枝、雪花、礼品吊牌等随机小装饰
   · 雪地蓝灰接触阴影；沿雪地弧线有序排布；开箱掀盖 + 光屑绽放
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var GIFTS = window.GIFTS = {};

  var COUNT = 20;

  /* 经典圣诞配色：盒身 / 盒盖 / 缎带 / 蝴蝶结 / 光晕 / 小装饰 */
  var SKIN = [
    { body: '#C4364C', lid: '#D94A5E', ribbon: '#F2D38A', bow: '#F7E5B4', glow: '#E8657A', deco: 'berry' },
    { body: '#2E6B57', lid: '#3C7E68', ribbon: '#D6485A', bow: '#E96C7C', glow: '#74B89A', deco: 'holly' },
    { body: '#F4EFE9', lid: '#FFFFFF', ribbon: '#B9C6DA', bow: '#E3EBF6', glow: '#FFFFFF', deco: 'snow' },
    { body: '#E58BB2', lid: '#F19CC1', ribbon: '#9E3F63', bow: '#BC567C', glow: '#F5A9C9', deco: 'tag' },
    { body: '#D9AF6B', lid: '#E6C084', ribbon: '#C4364C', bow: '#DC5266', glow: '#F0CE92', deco: 'pine' },
    { body: '#9FBEE0', lid: '#B6D0EE', ribbon: '#F7FAFF', bow: '#FFFFFF', glow: '#C9DDF3', deco: 'snow' }
  ];

  var boxes = [], burst = [];
  var enabled = false;
  var current = null;
  var hover = null;

  /* 手势选中：当前聚焦的礼物序号、是否绘制选中光环、树态下排队的意图 */
  var cursor = 0;
  var gestureActive = false;
  var pendingGesture = null;
  var gestureHoldUntil = 0;   // 手势切换/开照片后短暂保持礼物可见，避免闪一下

  /* ---------- 颜色工具 ---------- */
  function shade(hex, k) {
    var c = A.rgb(hex);
    return 'rgb(' + Math.round(Math.min(255, c[0] * 255 * k)) + ',' +
      Math.round(Math.min(255, c[1] * 255 * k)) + ',' +
      Math.round(Math.min(255, c[2] * 255 * k)) + ')';
  }
  function rgbaShade(hex, k, a) {
    var c = A.rgb(hex);
    return 'rgba(' + Math.round(Math.min(255, c[0] * 255 * k)) + ',' +
      Math.round(Math.min(255, c[1] * 255 * k)) + ',' +
      Math.round(Math.min(255, c[2] * 255 * k)) + ',' + a + ')';
  }

  /* 稳定伪随机：窗口尺寸变化时礼物位置不跳动 */
  function hashRand(seed) {
    var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  /* ---------- 融入雪花的散布布局（参照抖音散开画面） ----------
     20 只礼物不再只围树脚一圈，而是按「分层抖动网格」铺满可用画面：
     隔行错峰 + 格内小抖动形成雪花般错落，越靠下越近越大形成前后景；
     桌面右侧 / 手机顶部留给祝福文字，保证每只都看得清、点得开。 */
  function trackPoint(i) {
    var portrait = A.W / A.H < 0.86;
    var cols = portrait ? 4 : 5;
    var rows = Math.ceil(COUNT / cols);
    var col = i % cols, row = Math.floor(i / cols);
    var shift = (row % 2) * 0.42;
    var u = (col + 0.5 + shift) / (cols + 0.42);
    var v = (row + 0.5) / rows;
    var jx = (hashRand(i * 3 + 1) - 0.5) * 0.115;
    var jy = (hashRand(i * 3 + 2) - 0.5) * 0.105;
    /* ax / ay 是以画面中心为原点、半屏为单位的归一化屏幕偏移（ay 正方向向下） */
    var x0 = portrait ? -0.82 : -0.86, x1 = portrait ? 0.82 : 0.22;
    var y0 = portrait ? -0.26 : -0.52, y1 = portrait ? 0.86 : 0.86;
    var ax = x0 + (x1 - x0) * u + jx;
    var ay = y0 + (y1 - y0) * v + jy;
    var front = v * 0.64 + hashRand(i * 7 + 5) * 0.36;
    var d = (portrait ? 34 : 33) - front * 15;
    var s = (portrait ? 0.27 : 0.31) + front * (portrait ? 0.18 : 0.25);
    return {
      ax: A.clamp(ax, -0.90, 0.90),
      ay: A.clamp(ay, -0.62, 0.90),
      d: d, s: s
    };
  }

  function makeBoxes() {
    boxes.length = 0;
    for (var i = 0; i < COUNT; i++) {
      boxes.push({
        slot: 'g' + (i + 1),
        skin: SKIN[i % SKIN.length],
        ax: 0, ay: 0, d: 20, size: 0.5,
        ph: Math.random() * TAU,
        rot: A.rnd(0.12, 0.36),
        rotSpeed: A.rnd(0.015, 0.045) * (Math.random() < 0.5 ? -1 : 1),
        bobSpeed: A.rnd(0.32, 0.62),
        bobAmp: A.rnd(0.08, 0.16),
        reveal: 0, wait: 0, delay: i * 0.072,
        state: 'idle', anim: 0, open: 0, pop: 1,
        burstDone: false, photoUp: false,
        sx: 0, sy: 0, hw: 0, bh: 0
      });
    }
    layout();
  }
  function layout() {
    for (var i = 0; i < boxes.length; i++) {
      var p = trackPoint(i);
      boxes[i].ax = p.ax; boxes[i].ay = p.ay;
      boxes[i].d = p.d; boxes[i].size = p.s;
    }
  }
  A.onResize(layout);
  makeBoxes();

  /* ---------------- 饱满的双环蝴蝶结 ---------------- */
  function drawBow(ctx, x, y, sc, col, dark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.lineJoin = 'round';

    /* 两条飘带（先画，压在环下） */
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-2, 1); ctx.quadraticCurveTo(-9, 8, -15, 17);
    ctx.lineTo(-8, 16); ctx.lineTo(-3, 5); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(2, 1); ctx.quadraticCurveTo(9, 8, 15, 16);
    ctx.lineTo(8, 17); ctx.lineTo(3, 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgbaShade(dark, 0.8, 0.42);
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(-2, 1); ctx.quadraticCurveTo(-9, 8, -15, 17); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(2, 1); ctx.quadraticCurveTo(9, 8, 15, 16); ctx.stroke();

    /* 左环 */
    var lg = ctx.createLinearGradient(-17, -11, 0, 4);
    lg.addColorStop(0, shade(col, 1.12)); lg.addColorStop(0.6, col); lg.addColorStop(1, shade(dark, 0.9));
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-7, -14, -20, -13, -18, -2);
    ctx.bezierCurveTo(-17, 6, -7, 5, 0, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.8; ctx.stroke();

    /* 右环 */
    var rg = ctx.createLinearGradient(0, -12, 18, 3);
    rg.addColorStop(0, shade(col, 1.16)); rg.addColorStop(0.55, col); rg.addColorStop(1, shade(dark, 0.86));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(7, -14, 20, -13, 18, -2);
    ctx.bezierCurveTo(17, 6, 7, 5, 0, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.stroke();

    /* 中心结 + 高光 */
    ctx.fillStyle = shade(dark, 0.94);
    ctx.beginPath(); ctx.ellipse(0, 0, 3.1, 4.0, 0, 0, TAU); ctx.fill();
    var kg = ctx.createRadialGradient(-1, -1.6, 0.2, 0, 0, 3.4);
    kg.addColorStop(0, 'rgba(255,255,255,0.90)');
    kg.addColorStop(1, rgbaShade(col, 0.88, 0.9));
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.ellipse(0, -0.4, 2.5, 3.3, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  /* ---------------- 圣诞小装饰 ---------------- */
  function drawDeco(ctx, kind, x, y, sc, t) {
    if (!kind || sc < 0.12) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    if (kind === 'berry' || kind === 'holly') {
      /* 冬青叶 + 红浆果 */
      ctx.fillStyle = kind === 'holly' ? '#2F7A57' : '#3B8A63';
      for (var i = 0; i < 2; i++) {
        var s = i ? -1 : 1;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(s * 5, -7, s * 14, -8, s * 16, -2);
        ctx.bezierCurveTo(s * 13, 3, s * 6, 3, 0, 0);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.6; ctx.stroke();
      }
      ctx.fillStyle = '#D5394F';
      for (i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc((i - 1) * 3.2, 1 + Math.sin(i * 2.1) * 1.6, 2.1, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath(); ctx.arc((i - 1) * 3.2 - 0.6, 0.4, 0.7, 0, TAU); ctx.fill();
        ctx.fillStyle = '#D5394F';
      }
    } else if (kind === 'pine') {
      /* 小松枝 */
      ctx.strokeStyle = '#2F6B4F'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-12, 4); ctx.lineTo(9, -4); ctx.stroke();
      ctx.lineWidth = 1;
      for (i = 0; i < 7; i++) {
        var px = -10 + i * 3;
        var py = 3.4 - i * 1.1;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 2, py - 4.5); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 1.5, py + 4); ctx.stroke();
      }
      ctx.fillStyle = '#D5A44A';
      ctx.beginPath(); ctx.arc(9, -4, 1.9, 0, TAU); ctx.fill();
    } else if (kind === 'snow') {
      /* 六角雪花 */
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      for (i = 0; i < 3; i++) {
        var a = i * Math.PI / 3;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * 8, -Math.sin(a) * 8);
        ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, TAU); ctx.fill();
    } else {
      /* 礼品吊牌 */
      ctx.rotate(-0.22);
      ctx.fillStyle = '#FFF6E8';
      ctx.strokeStyle = 'rgba(150,120,100,0.5)'; ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-6, -5); ctx.lineTo(6, -5); ctx.lineTo(6, 6); ctx.lineTo(-6, 6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#C4364C'; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(-3, -1); ctx.lineTo(3, -1); ctx.moveTo(-3, 2); ctx.lineTo(2, 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(150,120,100,0.6)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3, -10); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------------- 礼物上的积雪：盖沿厚雪 + 盒身雪渍 + 落雪点 ---------------- */
  function drawFrost(ctx, b, alpha, t) {
    /* 局部坐标已在 drawBox 内 translate+scale 过：用 hw/bh 尺度画盖沿积雪 */
    var fw = b._fw, bh = b._bh, sw = b._sw, dz = b._dz, lidH = b._lidH;
    var seed = b.ph;
    ctx.save();
    ctx.globalAlpha = alpha * 0.92;
    /* 盖子上表面的雪（一条白色不规则雪脊） */
    ctx.fillStyle = 'rgba(255,255,255,0.94)';
    ctx.beginPath();
    var x0 = -fw * 1.06, x1 = fw * 1.06 + sw;
    ctx.moveTo(x0, -lidH - dz * 0.85);
    for (var i = 0; i <= 9; i++) {
      var u = i / 9;
      var px = x0 + (x1 - x0) * u;
      var lump = Math.sin(u * 11 + seed) * 0.16 + Math.sin(u * 27 + seed * 2) * 0.08;
      ctx.lineTo(px, -lidH - dz * 0.85 - 0.10 - Math.max(0, lump) * lidH * 0.9);
    }
    ctx.lineTo(x1, -lidH - dz * 0.85);
    ctx.closePath(); ctx.fill();
    /* 雪的冷蓝阴影，增加体积 */
    ctx.fillStyle = 'rgba(198,220,244,0.42)';
    ctx.beginPath();
    ctx.moveTo(x0, -lidH - dz * 0.85);
    ctx.lineTo(x1, -lidH - dz * 0.85);
    ctx.lineTo(x1, -lidH - dz * 0.85 + lidH * 0.14);
    ctx.lineTo(x0, -lidH - dz * 0.85 + lidH * 0.14);
    ctx.closePath(); ctx.fill();
    /* 盒身正面零散雪渍 */
    ctx.globalAlpha = alpha * 0.55;
    ctx.fillStyle = '#FFFFFF';
    for (var k = 0; k < 11; k++) {
      var rx = (Math.sin(seed + k * 12.9) * 0.5 + 0.5) * fw * 2 - fw;
      var ry = -bh * (0.06 + (Math.sin(seed * 2 + k * 7.3) * 0.5 + 0.5) * 0.5);
      var rr = 0.45 + (Math.sin(seed + k * 3.7) * 0.5 + 0.5) * 1.15;
      ctx.beginPath(); ctx.ellipse(rx, ry, rr * 1.5, rr, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  /* ---------------- 盒身淡纹样 ---------------- */
  function drawPattern(ctx, kind, x0, y0, w, h, ribbon) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    ctx.globalAlpha = 0.13;
    if (kind === 'snow') {
      ctx.strokeStyle = ribbon; ctx.lineWidth = 1;
      for (var i = 0; i < 6; i++) {
        var px = x0 + (i + 0.5) / 6 * w, py = y0 + ((i * 3) % 5 + 0.5) / 5 * h;
        for (var k = 0; k < 3; k++) {
          var a = k * Math.PI / 3;
          ctx.beginPath();
          ctx.moveTo(px - Math.cos(a) * 4, py - Math.sin(a) * 4);
          ctx.lineTo(px + Math.cos(a) * 4, py + Math.sin(a) * 4);
          ctx.stroke();
        }
      }
    } else if (kind === 'tag' || kind === 'berry') {
      ctx.fillStyle = ribbon;
      for (i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.arc(x0 + ((i * 7) % 10 + 0.5) / 10 * w, y0 + ((i * 3) % 8 + 0.5) / 8 * h, 1.3, 0, TAU);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = ribbon; ctx.lineWidth = 1.6;
      for (i = -2; i < 10; i++) {
        ctx.beginPath();
        ctx.moveTo(x0 + i * w / 7, y0);
        ctx.lineTo(x0 + i * w / 7 + h * 0.45, y0 + h);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ---------------- 迷你礼盒（开场：雪地圆盘上的那只） ---------------- */
  GIFTS.drawMini = function (ctx, sc, lift, t) {
    var w = sc, h = sc * 0.86, dep = sc * 0.42;
    var S = SKIN[3];
    var body = S.body, rib = S.ribbon;
    var rw = w * 0.20;

    /* 盒身 */
    var g = ctx.createLinearGradient(-w, -h, w * 1.2, 0);
    g.addColorStop(0, shade(body, 1.10));
    g.addColorStop(0.55, shade(body, 0.98));
    g.addColorStop(1, shade(body, 0.74));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.rect(-w, -h, w * 2, h); ctx.fill();
    drawPattern(ctx, S.deco, -w, -h, w * 2, h, rib);

    /* 侧面 */
    ctx.fillStyle = shade(body, 0.66);
    ctx.beginPath();
    ctx.moveTo(w, -h); ctx.lineTo(w + dep, -h - dep * 0.7);
    ctx.lineTo(w + dep, -dep * 0.7); ctx.lineTo(w, 0); ctx.closePath(); ctx.fill();

    /* 宽缎带 */
    var rg = ctx.createLinearGradient(-rw, 0, rw, 0);
    rg.addColorStop(0, shade(rib, 0.80)); rg.addColorStop(0.45, shade(rib, 1.12)); rg.addColorStop(1, shade(rib, 0.78));
    ctx.fillStyle = rg;
    ctx.fillRect(-rw, -h, rw * 2, h);
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    ctx.fillRect(-rw * 0.22, -h, Math.max(0.5, rw * 0.18), h);

    /* 盒盖（掀开） */
    ctx.save();
    ctx.translate(0, -h - lift * h * 0.9);
    if (lift > 0.01) { ctx.translate(-w, 0); ctx.rotate(-lift * 0.42); ctx.translate(w, 0); }
    var lh = h * 0.16;
    ctx.fillStyle = shade(S.lid, 1.10);
    ctx.beginPath(); ctx.rect(-w * 1.06, -lh, w * 2.12, lh); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-w * 1.06, -lh, w * 2.12, lh * 0.36);
    ctx.fillStyle = shade(S.lid, 0.98);
    ctx.beginPath();
    ctx.moveTo(-w * 1.06, -lh); ctx.lineTo(w * 1.06, -lh);
    ctx.lineTo(w * 1.06 + dep, -lh - dep * 0.7); ctx.lineTo(-w * 1.06 + dep, -lh - dep * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = rg;
    ctx.fillRect(-rw * 1.06, -lh, rw * 2.12, lh);
    if (lift < 0.7) {
      drawBow(ctx, dep * 0.3, -lh - 1, Math.max(0.26, w / 13), S.bow, rib);
      drawDeco(ctx, S.deco, dep * 0.3 + w * 0.42, -lh - w * 0.18, Math.max(0.26, w / 16), t);
    }
    ctx.restore();

    /* 盒内光柱（亮底：淡金白） */
    if (lift > 0.05) {
      var beam = ctx.createLinearGradient(0, -h - h * 1.5 * lift, 0, -h);
      beam.addColorStop(0, 'rgba(255,240,220,0)');
      beam.addColorStop(1, 'rgba(255,244,228,' + (0.62 * lift) + ')');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-w * 0.9, -h); ctx.lineTo(w * 0.9, -h);
      ctx.lineTo(w * 0.34, -h - h * 1.5 * lift); ctx.lineTo(-w * 0.34, -h - h * 1.5 * lift);
      ctx.closePath(); ctx.fill();
    }
  };

  /* ---------------- 单只圣诞礼物 ---------------- */
  function drawBox(ctx, b, t) {
    var k = A.focal / b.d;
    var hw = b.size * 0.92 * k;
    var bh = b.size * 1.00 * k;

    var a = (b.rot + t * b.rotSpeed) % (Math.PI / 2);
    if (a < 0) a += Math.PI / 2;
    a = 0.16 + a * 0.52;
    var fw = hw * Math.cos(a);
    var sw = hw * Math.sin(a);
    var dz = hw * 0.56;
    b._fw = fw; b._bh = bh; b._sw = sw; b._dz = dz; b._lidH = bh * 0.14;

    A.proj(b.wx, b.wy, b.wz);
    var sx = A.projX(), sy = A.projY();
    b.sx = sx; b.sy = sy; b.hw = hw; b.bh = bh;

    var rv = b.reveal;
    if (rv <= 0.004) return;

    /* 手势选中的礼物：淡玫红虚线光环 + 序号，让「切换下一个礼物盒」看得见 */
    if (gestureActive && boxes[cursor] === b && rv > 0.3) {
      ctx.save();
      ctx.globalAlpha = A.clamp(rv, 0, 1);
      var ringY = sy - bh * 0.5, rx = hw * 1.68, ry = bh * 1.38;
      /* 先铺一圈白色外发光，密集雪花背景上也能看清 */
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.ellipse(sx, ringY, rx, ry, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(194,65,107,0.95)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.ellipse(sx, ringY, rx, ry, 0, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      /* 序号胶囊 */
      var ly = ringY - ry - 12;
      ctx.fillStyle = 'rgba(194,65,107,0.96)';
      ctx.beginPath(); ctx.arc(sx, ly, 9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(cursor + 1), sx, ly + 0.5);
      ctx.restore();
    }

    var hovered = (hover === b && b.state === 'idle');
    var scale = b.pop * (hovered ? 1.09 : 1) * (0.80 + 0.20 * A.easeOut(rv));
    var alpha = A.clamp(rv * 1.2, 0, 1);
    var dim = (current && current !== b) ? 0.42 : 1;
    alpha *= dim;
    var S = b.skin, body = S.body, ribbon = S.ribbon;

    /* 柔光晕（亮底：淡色径向，不用 lighter） */
    var gr = hw * (2.3 + 0.30 * Math.sin(t * 1.3 + b.ph)) * (0.55 + 0.45 * rv);
    var hg = ctx.createRadialGradient(sx, sy - bh * 0.5, 0, sx, sy - bh * 0.5, gr);
    hg.addColorStop(0, rgbaShade(S.glow, 1, 0.20 * alpha));
    hg.addColorStop(1, rgbaShade(S.glow, 1, 0));
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(sx, sy - bh * 0.5, gr, 0, TAU); ctx.fill();
    if (rv < 0.85) {
      var kk = 1 - rv / 0.85;
      ctx.fillStyle = '#FFFFFF';
      for (var j = 0; j < 7; j++) {
        var ang = j / 7 * TAU + t * 1.2 + b.ph;
        var rr = hw * (0.4 + 2.2 * kk);
        ctx.globalAlpha = 0.62 * kk * dim;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(ang) * rr, sy - bh * 0.45 + Math.sin(ang) * rr * 0.7, 2.6, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    ctx.scale(scale, scale);

    /* 雪地蓝灰接触阴影：悬浮在空中的礼物不画，只有靠近雪地的才有 */
    var grounded = b.ay > 0.16;
    ctx.save();
    ctx.globalAlpha = alpha * (grounded ? 0.34 : 0.045);
    ctx.fillStyle = 'rgba(146,174,208,0.72)';
    ctx.beginPath(); ctx.ellipse(sw * 0.4, 2, hw * 1.12, bh * 0.22, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = alpha;

    var lidLift = b.open * bh * 0.95;
    var lidH = bh * 0.14;
    var rw = Math.max(1, fw * 0.20);          // 宽缎带

    /* 盒身正面 */
    var gFront = ctx.createLinearGradient(-fw, -bh, fw * 1.1, 0);
    gFront.addColorStop(0, shade(body, 1.14));
    gFront.addColorStop(0.48, shade(body, 1.00));
    gFront.addColorStop(1, shade(body, 0.76));
    ctx.fillStyle = gFront;
    ctx.fillRect(-fw, -bh, fw * 2, bh);
    drawPattern(ctx, S.deco, -fw, -bh, fw * 2, bh, ribbon);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(-fw, -bh); ctx.lineTo(fw, -bh); ctx.lineTo(fw, 0); ctx.stroke();

    /* 侧面 */
    var gSide = ctx.createLinearGradient(fw, -bh, fw + sw, 0);
    gSide.addColorStop(0, shade(body, 0.72));
    gSide.addColorStop(1, shade(body, 0.52));
    ctx.fillStyle = gSide;
    ctx.beginPath();
    ctx.moveTo(fw, -bh); ctx.lineTo(fw + sw, -bh - dz * 0.85);
    ctx.lineTo(fw + sw, -dz * 0.85); ctx.lineTo(fw, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.moveTo(fw + sw, -bh - dz * 0.85); ctx.lineTo(fw + sw, -dz * 0.85); ctx.stroke();

    /* 顶面（开盖后是暗盒口） */
    var topPath = function () {
      ctx.beginPath();
      ctx.moveTo(-fw, -bh); ctx.lineTo(fw, -bh);
      ctx.lineTo(fw + sw, -bh - dz * 0.85); ctx.lineTo(-fw + sw, -bh - dz * 0.85);
      ctx.closePath();
    };
    if (b.open > 0.04) {
      ctx.fillStyle = 'rgba(74,44,62,0.92)'; topPath(); ctx.fill();
      ctx.fillStyle = rgbaShade(body, 0.55, 0.38); topPath(); ctx.fill();
    } else {
      ctx.fillStyle = shade(S.lid, 1.10); topPath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.20)'; topPath(); ctx.fill();
    }

    /* 宽缎带：竖 + 横 + 缎面高光 */
    var gRib = ctx.createLinearGradient(-rw, 0, rw, 0);
    gRib.addColorStop(0, shade(ribbon, 0.78));
    gRib.addColorStop(0.38, shade(ribbon, 1.14));
    gRib.addColorStop(0.66, shade(ribbon, 1.02));
    gRib.addColorStop(1, shade(ribbon, 0.76));
    ctx.fillStyle = gRib;
    ctx.fillRect(-rw, -bh, rw * 2, bh);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(-rw * 0.24, -bh, Math.max(0.5, rw * 0.16), bh);
    /* 横向缎带 */
    ctx.fillStyle = rgbaShade(ribbon, 1.04, 0.90);
    ctx.fillRect(-fw, -bh * 0.66, fw * 2, bh * 0.12);
    ctx.fillStyle = 'rgba(255,255,255,0.30)';
    ctx.fillRect(-fw, -bh * 0.66, fw * 2, bh * 0.022);
    /* 顶面缎带 */
    ctx.fillStyle = rgbaShade(ribbon, 1.08, b.open > 0.04 ? 0.30 : 0.92);
    ctx.beginPath();
    ctx.moveTo(-rw, -bh); ctx.lineTo(rw, -bh);
    ctx.lineTo(rw + sw, -bh - dz * 0.85); ctx.lineTo(-rw + sw, -bh - dz * 0.85);
    ctx.closePath(); ctx.fill();

    /* 盒盖 */
    ctx.save();
    ctx.translate(0, -bh - lidLift);
    if (b.open > 0.01) {
      ctx.translate(-fw * 0.9, 0); ctx.rotate(-b.open * 0.42); ctx.translate(fw * 0.9, 0);
    }
    ctx.fillStyle = shade(S.lid, 1.20);
    ctx.fillRect(-fw * 1.06, -lidH, fw * 2.12, lidH);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(-fw * 1.06, -lidH, fw * 2.12, lidH * 0.34);

    var lidTop = function () {
      ctx.beginPath();
      ctx.moveTo(-fw * 1.06, -lidH); ctx.lineTo(fw * 1.06, -lidH);
      ctx.lineTo(fw * 1.06 + sw, -lidH - dz * 0.85); ctx.lineTo(-fw * 1.06 + sw, -lidH - dz * 0.85);
      ctx.closePath();
    };
    ctx.fillStyle = shade(S.lid, 1.08); lidTop(); ctx.fill();
    ctx.fillStyle = shade(S.lid, 0.66);
    ctx.beginPath();
    ctx.moveTo(fw * 1.06, -lidH); ctx.lineTo(fw * 1.06 + sw, -lidH - dz * 0.85);
    ctx.lineTo(fw * 1.06 + sw, -dz * 0.85); ctx.lineTo(fw * 1.06, 0);
    ctx.closePath(); ctx.fill();
    if (rw > 0.8) {
      ctx.fillStyle = shade(ribbon, 1.08);
      ctx.fillRect(-rw * 1.04, -lidH, rw * 2.08, lidH);
      ctx.fillStyle = rgbaShade(ribbon, 1.12, 0.42);
      ctx.beginPath();
      ctx.moveTo(-rw * 1.04, -lidH); ctx.lineTo(rw * 1.04, -lidH);
      ctx.lineTo(rw * 1.04 + sw, -lidH - dz * 0.85); ctx.lineTo(-rw * 1.04 + sw, -lidH - dz * 0.85);
      ctx.closePath(); ctx.fill();
    }
    var bowA = A.clamp(1 - b.open * 2.4, 0, 1);
    if (bowA > 0.03) {
      ctx.globalAlpha = alpha * bowA;
      var bs = Math.max(0.42, hw / 30);
      drawBow(ctx, sw * 0.32, -lidH - bs * 2.2, bs, S.bow, ribbon);
      drawDeco(ctx, S.deco, sw * 0.32 + bs * 9, -lidH - bs * 3.4, Math.max(0.30, bs * 0.66), t);
      ctx.globalAlpha = alpha;
    }
    ctx.restore();

    /* 盒内光（亮底：暖白光柱） */
    if (b.open > 0.03) {
      var ow = fw * 1.02;
      var beam = ctx.createLinearGradient(0, -bh - bh * 0.95 * b.open, 0, -bh + 3);
      beam.addColorStop(0, 'rgba(255,246,226,0)');
      beam.addColorStop(1, 'rgba(255,246,230,' + (0.56 * b.open) + ')');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-ow, -bh + 3); ctx.lineTo(ow, -bh + 3);
      ctx.lineTo(ow * 0.42, -bh - bh * 0.95 * b.open);
      ctx.lineTo(-ow * 0.42, -bh - bh * 0.95 * b.open);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = alpha * b.open * 0.5;
      var bg = ctx.createRadialGradient(0, -bh, 0, 0, -bh, ow * 2);
      bg.addColorStop(0, 'rgba(255,236,208,0.9)');
      bg.addColorStop(1, 'rgba(255,236,208,0)');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(0, -bh, ow * 2, 0, TAU); ctx.fill();
      ctx.globalAlpha = alpha;
    }
    /* 盖沿与盒身积雪（开盖时不画盖沿雪，避免悬空） */
    if (b.open < 0.25) drawFrost(ctx, b, alpha, t);
    ctx.restore();

    /* 环绕小冰晶 */
    if (rv > 0.6) {
      ctx.fillStyle = '#FFFFFF';
      for (var o = 0; o < 3; o++) {
        var oa = t * (0.4 + o * 0.11) + b.ph + o * 1.7;
        ctx.globalAlpha = 0.48 * rv * dim;
        ctx.beginPath();
        ctx.arc(sx + Math.cos(oa) * hw * 1.5, sy - bh * 0.5 + Math.sin(oa * 1.3) * hw * 0.75, 2.4, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  /* 不再画椭圆环轨：礼物已改为融入雪花的散布，环线会把它拉回「一圈」的观感 */

  /* ---------------- 光屑绽放 ---------------- */
  function spawnBurst(b) {
    var n = A.mobile ? 26 : 42;
    for (var i = 0; i < n; i++) {
      var ang = A.rnd(-Math.PI * 0.96, -Math.PI * 0.04) + (i / n) * 1.2;
      var sp = A.rnd(0.7, 2.8);
      burst.push({
        x: b.sx + A.rnd(-6, 6), y: b.sy - b.bh + A.rnd(-5, 5),
        vx: Math.cos(ang) * sp * 24, vy: Math.sin(ang) * sp * 28,
        life: 0, max: A.rnd(0.7, 1.2), size: A.rnd(1.3, 3.4),
        c: [b.skin.ribbon, b.skin.bow, '#FFFFFF'][i % 3]
      });
    }
  }
  function drawBurst(ctx, dt) {
    if (!burst.length) return;
    for (var i = burst.length - 1; i >= 0; i--) {
      var p = burst[i];
      p.life += dt;
      if (p.life > p.max) { burst.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += 22 * dt; p.vx *= 0.985;
      var k = 1 - p.life / p.max;
      var r = p.size * (0.6 + k * 0.9) * 1.5;
      ctx.globalAlpha = 0.82 * k * k;
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- 状态推进 ---------------- */
  function update(dt, t) {
    var prog = window.TREE.getProg();
    /* 树态下触发的手势，等散开动画基本到位再兑现，避免照片从不可见的盒子弹出 */
    if (pendingGesture && prog > 0.94) {
      var pg = pendingGesture; pendingGesture = null;
      if (pg.action === 'open') openSelected();
    }
    var want = ((enabled || performance.now() < gestureHoldUntil) && prog > 0.93) ? 1 : 0;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (want) {
        b.wait += dt;
        if (b.wait > b.delay) b.reveal = Math.min(1, b.reveal + dt / 0.8);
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
        if (at > 0.72 && !b.photoUp) { b.photoUp = true; if (window.PHOTOS) window.PHOTOS.rise(b); }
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

  /* ---------------- 散开态：星尘云中悬浮的小礼物与发光照片卡 ---------------- */
  var floaties = [];
  (function () {
    var C = ['#E5485C', '#2E8B6B', '#F7FAFF', '#E58BB2', '#D9AF6B', '#9FBEE0'];
    for (var i = 0; i < 48; i++) {
      floaties.push({
        x: A.rnd(-1, 1), y: A.rnd(-1, 1), z: A.rnd(0.45, 1),
        size: A.rnd(4, 10), color: C[i % C.length],
        ph: Math.random() * TAU, sp: A.rnd(0.4, 1.2)
      });
    }
  })();
  var photoImgs = {};

  function photoImage(url) {
    if (!url) return null;
    if (photoImgs[url]) return photoImgs[url].complete && photoImgs[url].naturalWidth ? photoImgs[url] : null;
    var im = new Image(); im.src = url; photoImgs[url] = im;
    return null;
  }

  /* 坐标计算抽成公共函数：绘制与雪花遮罩共用，避免两处位置不一致 */
  function floatyPos(f, t) {
    return {
      x: A.cx + f.x * A.W * 0.47 + Math.sin(t * f.sp + f.ph) * 8,
      y: A.oy * 0.92 + f.y * A.H * 0.42 + Math.cos(t * f.sp * 0.8 + f.ph) * 7
    };
  }
  function collectSlides() {
    var slides = [];
    if (window.PHOTOS) {
      for (var j = 1; j <= COUNT && slides.length < 4; j++) {
        var rec = window.PHOTOS.get('g' + j);
        if (rec && rec.url) slides.push(rec.url);
      }
    }
    if (!slides.length) slides = [null, null, null];
    return slides;
  }
  function photoCardPos(k, n, t) {
    var ang = k / n * TAU + t * 0.07;
    var w = Math.min(64, A.W * 0.14);
    return {
      x: A.cx + Math.cos(ang) * A.W * 0.13,
      y: A.oy * 0.92 + Math.sin(ang) * A.H * 0.11,
      w: w, h: w * 0.74
    };
  }

  function drawFloaties(ctx, t, prog) {
    var a = A.smooth(0.42, 0.96, prog);
    if (a <= 0.01) return;

    /* 悬浮小礼物：极坐标铺满星尘云，与六角雪花混排 */
    for (var i = 0; i < floaties.length; i++) {
      var f = floaties[i], p = floatyPos(f, t), s = f.size * f.z;
      var tw = 0.52 + 0.40 * Math.sin(t * 2.2 + f.ph);
      ctx.save();
      ctx.globalAlpha = a * tw;
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(t * 0.5 + f.ph) * 0.10);
      ctx.fillStyle = f.color;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.fillRect(-s * 0.18, -s, s * 0.36, s * 2);
      ctx.fillRect(-s, -s * 0.18, s * 2, s * 0.36);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(0.7, s * 0.12);
      ctx.beginPath(); ctx.arc(-s * 0.52, -s * 1.22, s * 0.48, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.52, -s * 1.22, s * 0.48, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    /* 发光照片卡：取已放入礼物的照片，围绕星尘云中心缓缓转动 */
    var slides = collectSlides();
    for (var k = 0; k < slides.length; k++) {
      var q = photoCardPos(k, slides.length, t), w = q.w, h = q.h;
      ctx.save();
      ctx.globalAlpha = a * 0.94;
      ctx.translate(q.x, q.y);
      ctx.rotate(Math.sin(t * 0.6 + k) * 0.05);
      var gg = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 1.7);
      gg.addColorStop(0, 'rgba(226,240,255,0.70)');
      gg.addColorStop(1, 'rgba(226,240,255,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(-w * 1.7, -w * 1.7, w * 3.4, w * 3.4);
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.fillRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6);
      ctx.fillStyle = 'rgba(120,160,210,0.28)';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      var im = photoImage(slides[k]);
      if (im) {
        var sc = Math.min(w / im.naturalWidth, h / im.naturalHeight);
        var iw = im.naturalWidth * sc, ih = im.naturalHeight * sc;
        ctx.drawImage(im, -iw / 2, -ih / 2, iw, ih);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.font = Math.round(w * 0.42) + 'px Georgia, serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✦', 0, 0);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /* 供 tree.js 的雪花遮罩使用：把画面里所有「图案」的屏幕占位交出去，
     让六角雪花在这些位置淡出、在相接处柔和过渡。 */
  GIFTS.maskRects = function (t, prog) {
    var out = [], i, b;
    for (i = 0; i < boxes.length; i++) {
      b = boxes[i];
      if (b.reveal < 0.35 || b.hw < 2) continue;
      out.push({ x: b.sx, y: b.sy - b.bh * 0.5, rx: b.hw * 1.24, ry: b.bh * 1.18 });
    }
    if (A.smooth(0.42, 0.96, prog) > 0.01) {
      for (i = 0; i < floaties.length; i++) {
        var f = floaties[i], p = floatyPos(f, t), s = f.size * f.z;
        out.push({ x: p.x, y: p.y - s * 0.8, rx: s * 1.6, ry: s * 1.7 });
      }
      var slides = collectSlides();
      for (var k = 0; k < slides.length; k++) {
        var q = photoCardPos(k, slides.length, t);
        out.push({ x: q.x, y: q.y, rx: q.w * 0.72, ry: q.h * 0.86 });
      }
    }
    return out;
  };

  /* ---------------- 对外 ---------------- */
  GIFTS.setEnabled = function (v) { enabled = !!v; };
  GIFTS.count = function () { return COUNT; };
  GIFTS.hit = function (sx, sy) {
    if (!enabled || current) return null;
    var best = null, bestD = 1e9;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      if (b.reveal < 0.7) continue;
      var cx = b.sx, cy = b.sy - b.bh * 0.5;
      var dx = (sx - cx) / (b.hw * 1.55);
      var dy = (sy - cy) / (b.bh * 1.05);
      var d = dx * dx + dy * dy;
      if (d < 1 && d < bestD) { bestD = d; best = b; }
    }
    return best;
  };
  GIFTS.setHover = function (b) { hover = b; };
  GIFTS.open = function (b) {
    if (!b || current || b.state !== 'idle') return;
    b.state = 'opening'; b.anim = 0; b.open = 0;
    b.burstDone = false; b.photoUp = false;
    current = b;
    if (window.PHOTOS) window.PHOTOS.peek(b);
  };
  GIFTS.closeCurrent = function () {
    var b = current;
    if (!b) return;
    current = null; b.state = 'closing'; b.anim = 0;
  };
  GIFTS.isBusy = function () { return !!current; };

  /* ---------------- 手势操控：切换礼物 / 打开礼盒里的照片 ---------------- */
  function ensureScatter() {
    if (window.TREE && window.TREE.getProg() < 0.9) {
      if (window.__TREE__) window.__TREE__.setMode('SCATTER');
      return false;
    }
    return true;
  }
  function clearOpened() {
    if (window.PHOTOS && window.PHOTOS.isOpen && window.PHOTOS.isOpen()) window.PHOTOS.hide();
    if (current) GIFTS.closeCurrent();
    /* 照片视图关闭会让 uiFrame 把 enabled 置 false 一帧，礼物会闪一下；
       手势操作期间强制保持 reveal，让选中光环与礼物连续可见 */
    gestureHoldUntil = performance.now() + 1600;
  }
  function openSelected() {
    var b = boxes[cursor];
    clearOpened();
    /* 目标盒可能正处于 closing，直接复位以便立刻重新打开 */
    b.state = 'idle'; b.anim = 0; b.open = 0;
    b.photoUp = false; b.burstDone = false;
    b.reveal = 1; b.wait = b.delay + 1;
    GIFTS.open(b);
    return {
      index: cursor, slot: b.slot, pending: false,
      hasPhoto: !!(window.PHOTOS && window.PHOTOS.has && window.PHOTOS.has(b.slot))
    };
  }
  /* 手掌向右挥 → 下一个礼物；向左挥 → 上一个（只切换选中，不打开） */
  GIFTS.gestureMove = function (dir) {
    var d = dir > 0 ? 1 : -1;
    cursor = (cursor + d + COUNT) % COUNT;
    gestureActive = true;
    var b = boxes[cursor];
    hover = b;
    clearOpened();
    if (!ensureScatter()) pendingGesture = { action: 'move' };
    return { index: cursor, slot: b.slot, dir: d, pending: !!pendingGesture };
  };
  /* 两指并拢 → 打开当前选中的礼盒，照片从盒中升起 */
  GIFTS.gestureOpen = function () {
    gestureActive = true;
    var b = boxes[cursor];
    hover = b;
    if (!ensureScatter()) {
      pendingGesture = { action: 'open' };
      return { index: cursor, slot: b.slot, pending: true };
    }
    return openSelected();
  };
  GIFTS.gestureCursor = function () { return cursor; };
  GIFTS.setGestureActive = function (v) { gestureActive = !!v; };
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
    drawFloaties(ctx, t, window.TREE.getProg());
    drawBurst(ctx, dt);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };
})();
