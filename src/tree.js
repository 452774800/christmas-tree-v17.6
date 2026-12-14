/* ==========================================================================
   tree.js — 实体分层冷杉（可散开成星辰）
   · 树体：6 层裙状枝叶，烘焙成 6 张离屏图（针叶纹理 + 内暗外亮体积 + 亮边）
   · 装饰：灯串 / 闪烁星点走 WebGL 点精灵；彩球与树顶金星走 2D
   · 散开：每颗粒子保存「体表位置 p0」与「星辰目标」，双向插值；树体逐层淡出上飘
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var TREE = window.TREE = {};

  var H_TREE = 11.8;
  var BASE_Y = -6.05;
  var TOP_Y = BASE_Y + H_TREE;          // 5.75
  var NT = 6;                           // 层数

  /* ---------- 体色（粉 / 酒红 / 玫瑰） ---------- */
  var DEEP = [28, 6, 20], DARK = [56, 12, 38], MID = [106, 26, 68],
      EDGE = [176, 62, 118], TIP = [255, 188, 220], RIM = [255, 210, 236];

  function mixc(a, b, t) {
    return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' +
      Math.round(a[1] + (b[1] - a[1]) * t) + ',' +
      Math.round(a[2] + (b[2] - a[2]) * t) + ')';
  }
  function rgbaOf(a, al) { return 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + al + ')'; }

  /* ---------- 烘焙画布几何（与屏幕无关） ---------- */
  var BW = 620, BH = 1240, CX = 310, AYP = 10, BYP = 1230;
  var THpx = BYP - AYP;                 // 1220
  var SPANpx = THpx / (1 + 0.32 / 6);   // 层排布高度（给叶梢下垂留余量）
  var HWpx = 278;                       // 半宽（= THpx * 半宽比）
  var HW_W = HWpx * H_TREE / THpx;      // 世界坐标半宽 ≈ 2.776

  function rAt(t) { return HWpx * Math.pow(Math.max(0, t), 0.94); }

  /* ---------- 状态 ---------- */
  var prog = 0, target = 0, reveal = 0, bright = 1;
  var MODE = 'TREE';
  var onSettle = null, settled = false;
  var tiers = [];            // { cv, y0, h, i }
  var orns = [];             // 彩球
  var motes = [];            // 漂浮微粒
  var drawn = 0;

  /* ======================================================================
     一、烘焙树体
     ====================================================================== */
  function paintTier(i) {
    var t0 = i / NT, t1 = (i + 1) / NT;
    var yT = AYP + t0 * SPANpx, yB = AYP + t1 * SPANpx;
    var rT = 0, rB = rAt(t1) * 1.10;
    var dip = (yB - yT) * 0.34;
    var h = Math.ceil((yB - yT) + dip + 10);

    var cv = document.createElement('canvas');
    cv.width = BW; cv.height = h + 6;
    var g = cv.getContext('2d');
    g.translate(0, -yT + 4);

    var lobes = Math.max(4, Math.round(2 * rB / 48));
    var step = (2 * rB) / lobes;
    var dips = [];
    for (var d0 = 0; d0 < lobes; d0++) dips.push(dip * (0.62 + Math.random() * 0.72));

    function edge() {
      g.beginPath();
      g.moveTo(CX - rB - 1, yB - dip * 0.16);
      for (var j = 0; j < lobes; j++) {
        var x0 = CX - rB + j * step;
        var xm = x0 + step * (0.42 + Math.random() * 0.16);
        var x1 = x0 + step;
        var dp = dips[j];
        g.quadraticCurveTo(x0 + step * 0.20, yB + dp * 0.84, xm, yB + dp);
        g.quadraticCurveTo(x1 - step * 0.20, yB + dp * 0.84, x1, yB - dip * 0.12);
      }
    }

    function path() {
      g.beginPath();
      g.moveTo(CX, yT - 6);
      g.lineTo(CX - rB - 1, yB - dip * 0.16);
      for (var j = 0; j < lobes; j++) {
        var x0 = CX - rB + j * step;
        var xm = x0 + step * (0.42 + Math.random() * 0.16);
        var x1 = x0 + step;
        var dp = dips[j];
        g.quadraticCurveTo(x0 + step * 0.20, yB + dp * 0.84, xm, yB + dp);
        g.quadraticCurveTo(x1 - step * 0.20, yB + dp * 0.84, x1, yB - dip * 0.12);
      }
      g.lineTo(CX, yT - 6);
      g.closePath();
    }

    /* 体积：内暗外亮 */
    path();
    var rg = g.createRadialGradient(CX, yB - (yB - yT) * 0.30, rB * 0.04,
      CX, yB - (yB - yT) * 0.30, rB * 1.10);
    rg.addColorStop(0, rgbaOf(DARK, 1));
    rg.addColorStop(0.30, mixc(DARK, MID, 0.55));
    rg.addColorStop(0.66, rgbaOf(MID, 1));
    rg.addColorStop(0.90, rgbaOf(EDGE, 1));
    rg.addColorStop(1, mixc(EDGE, TIP, 0.22));
    g.fillStyle = rg;
    g.fill();

    /* 针叶纹理 */
    g.save();
    path();
    g.clip();

    var area = (rT + rB) * 0.5 * (yB - yT);
    var n = Math.round(area / (BW * THpx) * (A.mobile ? 9000 : 15000));
    for (var k = 0; k < n; k++) {
      var yy = yT + Math.random() * ((yB - yT) + dip * 0.86);
      var rr = (yy - yT) / (yB - yT);
      if (rr > 1) rr = 1;
      var rAllow = rT + (rB - rT) * rr;
      var ux = (Math.random() * 2 - 1);
      var x = CX + ux * rAllow;
      var rf = Math.abs(ux);
      var len = 3.2 + Math.random() * (4 + 8 * rf);
      var sgn = ux >= 0 ? 1 : -1;
      var ang = sgn * (0.25 + Math.random() * 1.05);
      var ex = x + Math.cos(ang) * len * sgn;
      var ey = yy + Math.abs(Math.sin(ang)) * len * 1.15;
      var light = 0.22 + 0.9 * Math.pow(rf, 1.35);
      var col = mixc(MID, TIP, Math.min(1, light + Math.random() * 0.26));
      g.strokeStyle = col;
      g.lineWidth = 0.9 + Math.random() * 1.6;
      g.globalAlpha = 0.26 + Math.random() * 0.46;
      g.beginPath();
      g.moveTo(x, yy);
      g.lineTo(ex, ey);
      g.stroke();
    }

    /* 上层投影（层次感） */
    var sh = g.createLinearGradient(0, yT, 0, yT + (yB - yT) * 0.42);
    sh.addColorStop(0, 'rgba(12,2,10,0.62)');
    sh.addColorStop(0.55, 'rgba(12,2,10,0.20)');
    sh.addColorStop(1, 'rgba(14,3,12,0)');
    g.globalAlpha = 1;
    g.fillStyle = sh;
    g.fillRect(0, yT - 4, BW, (yB - yT) * 0.42 + 4);

    /* 底部自发光（地面/星光的反照） */
    var fl = g.createLinearGradient(0, yB - (yB - yT) * 0.36, 0, yB + dip);
    fl.addColorStop(0, 'rgba(255,190,225,0)');
    fl.addColorStop(0.7, 'rgba(255,178,216,0.05)');
    fl.addColorStop(1, 'rgba(255,206,236,0.11)');
    g.fillStyle = fl;
    g.fillRect(0, yB - (yB - yT) * 0.36, BW, (yB - yT) * 0.36 + dip);

    g.restore();

    /* 枝梢溢出轮廓的针叶（打散硬边） */
    g.save();
    g.beginPath();
    g.rect(0, yT - 4, BW, (yB - yT) + dip + 10);
    g.clip();
    for (var e2 = 0; e2 < lobes * 22; e2++) {
      var lj = (Math.random() * lobes) | 0;
      var aa0 = (lj + 0.15 + Math.random() * 0.7) * step;
      var xx = CX - rB + aa0;
      var yy2 = yB + dips[lj] * (0.55 + Math.random() * 0.55);
      var ang2 = (xx >= CX ? 1 : -1) * (0.9 + Math.random() * 0.9);
      var ln2 = 4 + Math.random() * 12;
      g.strokeStyle = mixc(EDGE, TIP, 0.3 + Math.random() * 0.7);
      g.lineWidth = 0.8 + Math.random() * 1.2;
      g.globalAlpha = 0.18 + Math.random() * 0.42;
      g.beginPath();
      g.moveTo(xx, yy2 - ln2 * 0.6);
      g.lineTo(xx + Math.cos(ang2) * ln2 * 0.55, yy2 + Math.abs(Math.sin(ang2)) * ln2 * 0.5);
      g.stroke();
    }
    g.restore();

    /* 底缘受光：只沿叶梢亮一点点 */
    g.save();
    g.globalCompositeOperation = 'lighter';
    edge();
    var rimG = g.createLinearGradient(0, yB - (yB - yT) * 0.4, 0, yB + dip);
    rimG.addColorStop(0, 'rgba(255,180,216,0.0)');
    rimG.addColorStop(0.55, 'rgba(255,196,226,0.10)');
    rimG.addColorStop(1, 'rgba(255,232,246,0.40)');
    g.strokeStyle = rimG;
    g.lineWidth = 1.1;
    g.shadowColor = 'rgba(255,176,216,0.55)';
    g.shadowBlur = 4;
    g.globalAlpha = 1;
    g.stroke();
    g.restore();

    return { cv: cv, y0: yT - 4, h: cv.height, i: i };
  }

  function bake() {
    tiers = [];
    for (var i = 0; i < NT; i++) tiers.push(paintTier(i));
  }

  /* ======================================================================
     二、粒子（灯串 / 星点）—— 体表分布
     ====================================================================== */
  var N = 0, data = null, STRIDE = 17;
  var gl = null, progGL = null, u = {}, box = null;

  function radAtWorld(h) { return HW_W * Math.pow(Math.max(0, 1 - h), 0.94); }

  function build() {
    N = A.mobile ? 4200 : 7200;
    data = new Float32Array(N * STRIDE);
    var pal = A.TREE_PAL;
    var garland = Math.round(N * 0.34);       // 灯串
    var i, o;

    for (i = 0; i < N; i++) {
      o = i * STRIDE;
      var h, ang, radius, y, size, alpha, ci, isFlow = 0;
      var strand = -1;

      if (i < garland) {
        /* 灯串：每层一条环绕的灯带 */
        var perTier = Math.ceil(garland / NT);
        strand = Math.floor(i / perTier);
        if (strand >= NT) strand = NT - 1;
        var idx = i - strand * perTier;
        var q = idx / perTier;
        h = 1 - (strand + 0.90 * q) / NT;
        if (h < 0.02) h = 0.02;
        ang = q * TAU * 1.02 + strand * 0.85;
        radius = radAtWorld(h) * A.rnd(0.94, 1.0);
        y = BASE_Y + h * H_TREE + (Math.random() < 0.5 ? 0.05 : -0.05);
        size = 0.030 + Math.random() * 0.016;
        alpha = 0.80 + Math.random() * 0.20;
        ci = Math.random() < 0.5 ? 7 : (Math.random() < 0.6 ? 0 : 1);   // 金 / 珍珠白
        isFlow = 2;
      } else if (Math.random() < 0.20) {
        /* 枝梢亮点 */
        h = Math.pow(Math.random(), 0.78);
        ang = Math.random() * TAU;
        radius = radAtWorld(h) * (0.97 + Math.random() * 0.05);
        y = BASE_Y + h * H_TREE - 0.05;
        size = 0.05 + Math.random() * 0.06;
        alpha = 0.55 + Math.random() * 0.42;
        ci = Math.random() < 0.62 ? 0 : (Math.random() < 0.5 ? 1 : 2);
      } else {
        /* 体表细星 */
        h = Math.pow(Math.random(), 0.72);
        ang = Math.random() * TAU;
        radius = radAtWorld(h) * (0.30 + Math.pow(Math.random(), 0.55) * 0.68);
        y = BASE_Y + h * H_TREE + A.rnd(-0.12, 0.12);
        size = 0.022 + Math.random() * 0.032;
        alpha = 0.16 + Math.random() * 0.34;
        ci = [0, 1, 2, 2, 4, 5][(Math.random() * 6) | 0];
      }

      var x = Math.cos(ang) * radius;
      var z = Math.sin(ang) * radius * 0.52;

      /* 散开目标：铺满全屏 */
      var uu, vv;
      if (h > 0.62) { uu = A.rnd(-1.04, 1.04); vv = -A.rnd(0.0, 1.04); }
      else if (h > 0.32) { uu = (Math.random() < 0.5 ? -1 : 1) * A.rnd(0.06, 1.04); vv = A.rnd(-1.0, 1.0); }
      else { uu = A.rnd(-1.04, 1.04); vv = A.rnd(0.0, 1.04); }
      if (Math.random() < 0.34) { uu = A.rnd(-1.04, 1.04); vv = A.rnd(-1.04, 1.04); }

      /* 爆发弧线 */
      var bx, by;
      if (h > 0.62) { bx = A.rnd(-1.5, 1.5); by = A.rnd(0.5, 2.6); }
      else if (h > 0.32) { bx = (Math.random() < 0.5 ? -1 : 1) * A.rnd(1.2, 2.9); by = A.rnd(-0.9, 0.9); }
      else { bx = A.rnd(-1.5, 1.5); by = -A.rnd(0.4, 2.2); }

      var c = A.rgb(pal[ci].c);
      data[o] = x; data[o + 1] = y; data[o + 2] = z;
      data[o + 3] = uu; data[o + 4] = vv; data[o + 5] = A.rnd(14, 42);
      data[o + 6] = c[0]; data[o + 7] = c[1]; data[o + 8] = c[2];
      data[o + 9] = bx; data[o + 10] = by;
      data[o + 11] = size;
      data[o + 12] = alpha;
      data[o + 13] = Math.random();
      data[o + 14] = 0.42 * (1 - h) + Math.random() * 0.14;
      data[o + 15] = isFlow;
      data[o + 16] = h;
    }

    /* 彩球（2D 绘制，需要球面质感） */
    orns = [];
    var nOrn = A.mobile ? 18 : 26;
    var OC = ['#FFD9EC', '#FF9ECF', '#FFF0FA', '#F7D9A0', '#D3B0EF', '#FF7FB8'];
    for (i = 0; i < nOrn; i++) {
      var oh = 0.10 + Math.pow(Math.random(), 0.72) * 0.80;
      var oa = A.rnd(-1.15, 1.15);                 // 只放在正面半圈
      var orr = radAtWorld(oh) * A.rnd(0.86, 0.98);
      orns.push({
        x: Math.sin(oa) * orr,
        z: Math.cos(oa) * orr * 0.55,
        y: BASE_Y + oh * H_TREE - 0.06,
        r: A.rnd(0.085, 0.155),
        c: OC[i % OC.length],
        ph: Math.random() * TAU
      });
    }

    /* 漂浮微粒 */
    motes = [];
    var nm = A.mobile ? 26 : 44;
    for (i = 0; i < nm; i++) motes.push({
      a: Math.random() * TAU,
      r: A.rnd(0.9, 3.6),
      y: A.rnd(BASE_Y + 0.4, TOP_Y + 0.4),
      sp: A.rnd(0.20, 0.55),
      size: A.rnd(0.026, 0.062),
      ph: Math.random() * TAU,
      c: ['#FFF0FA', '#F6C9E9', '#FFB6D9'][i % 3]
    });
  }

  /* ======================================================================
     三、WebGL
     ====================================================================== */
  var VS = [
    'precision highp float;',
    'attribute vec3 aP0;',
    'attribute vec3 aT;',
    'attribute vec3 aC;',
    'attribute vec2 aB;',
    'attribute float aS;',
    'attribute float aA;',
    'attribute float aPh;',
    'attribute float aD;',
    'attribute float aF;',
    'attribute float aH;',
    'uniform float uProg, uSpan, uTime, uBright, uReveal, uFocal, uCamZ, uYaw, uPitch, uPR, uLtOff, uAlphaMul;',
    'uniform vec2 uCenter, uWH;',
    'varying vec3 vC;',
    'varying float vA;',
    'float easeIO(float t){ return t < 0.5 ? 4.0*t*t*t : 1.0 - pow(-2.0*t+2.0, 3.0)*0.5; }',
    'void main(){',
    '  float lt = clamp((uProg - aD) / uSpan - uLtOff, 0.0, 1.0);',
    '  float e = easeIO(lt);',
    '  vec3 p = aP0;',
    '  if (aF > 1.5) {',
    '    float ch = sin(uTime * 1.35 - aH * 26.0);',
    '    p.x += sin(uTime * 0.7 + aPh * 6.2831) * 0.012;',
    '    p.y += ch * 0.006;',
    '  } else {',
    '    p.y += sin(uTime * 0.9 + aPh * 6.2831) * 0.016;',
    '  }',
    '  float s1 = uFocal / aT.z;',
    '  vec3 g = vec3((aT.x * uWH.x * 0.5) / s1, (-aT.y * uWH.y * 0.5) / s1, uCamZ - aT.z);',
    '  g.xy += aB * sin(3.14159 * lt);',
    '  vec3 pos = mix(p, g, e);',
    '  float rv = smoothstep(0.0, 0.05, uReveal - aH);',
    '  float cyw = cos(uYaw), syw = sin(uYaw);',
    '  vec3 qq = vec3(pos.x*cyw + pos.z*syw, pos.y, -pos.x*syw + pos.z*cyw);',
    '  float cp = cos(uPitch), sp = sin(uPitch);',
    '  vec3 r = vec3(qq.x, qq.y*cp - qq.z*sp, qq.y*sp + qq.z*cp);',
    '  float d = uCamZ - r.z;',
    '  if (d < 4.0) d = 4.0;',
    '  float s = uFocal / d;',
    '  vec2 sc = vec2(uCenter.x + r.x * s, uCenter.y - r.y * s);',
    '  gl_Position = vec4(sc.x / uWH.x * 2.0 - 1.0, 1.0 - sc.y / uWH.y * 2.0, 0.0, 1.0);',
    '  float tw = 0.74 + 0.26 * sin(uTime * 1.9 + aPh * 41.0);',
    '  float fl = 1.0;',
    '  if (aF > 1.5) {',
    '    float wv = sin((aH * 4.4 - uTime * 0.85) * 6.2831 + aPh * 2.0);',
    '    fl = 0.52 + 2.1 * pow(max(0.0, wv), 7.0);',
    '  } else {',
    '    fl = 0.70 + 1.5 * pow(max(0.0, sin(uTime * 1.15 + aPh * 23.0)), 9.0);',
    '  }',
    '  float starA = 1.0 + e * (0.72 * (22.0 / d) + 0.02);',
    '  float al = aA * rv * tw * fl * uBright * starA;',
    '  al *= mix(1.0, 0.66 + 0.5 * pow(max(0.0, sin(uTime * 2.1 + aPh * 17.0)), 2.0), e);',
    '  al *= clamp(1.16 - d * 0.012, 0.66, 1.05);',
    '  vA = clamp(al, 0.0, 1.0) * uAlphaMul;',
    '  float ps = aS * s * 3.9 * uPR * (1.0 - e * 0.26);',
    '  gl_PointSize = clamp(ps, 1.0 * uPR, 66.0 * uPR);',
    '  vC = aC;',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying vec3 vC;',
    'varying float vA;',
    'void main(){',
    '  vec2 q = gl_PointCoord - 0.5;',
    '  float r = length(q) * 2.0;',
    '  float f = max(0.0, 1.0 - r);',
    '  float a = pow(f, 2.2);',
    '  float core = pow(f, 10.0);',
    '  vec3 col = vC * (0.92 + 0.34 * core) + vec3(0.12 * core);',
    '  float alpha = a * vA;',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('[tree] shader', gl.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  }

  var ATTR = ['aP0', 'aT', 'aC', 'aB', 'aS', 'aA', 'aPh', 'aD', 'aF', 'aH'];
  var UNIF = ['uProg', 'uSpan', 'uTime', 'uBright', 'uReveal', 'uFocal', 'uCamZ',
    'uYaw', 'uPitch', 'uPR', 'uLtOff', 'uAlphaMul', 'uCenter', 'uWH'];

  function initGL() {
    gl = A.gl;
    if (!gl) { console.warn('[tree] no webgl'); return; }
    var vs = compile(gl.VERTEX_SHADER, VS);
    var fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    progGL = gl.createProgram();
    gl.attachShader(progGL, vs);
    gl.attachShader(progGL, fs);
    gl.linkProgram(progGL);
    if (!gl.getProgramParameter(progGL, gl.LINK_STATUS)) {
      console.error('[tree] link', gl.getProgramInfoLog(progGL));
      progGL = null; return;
    }
    gl.useProgram(progGL);
    box = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, box);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    var fsz = 4, stride = STRIDE * fsz;
    var offsets = [0, 3, 6, 9, 11, 12, 13, 14, 15, 16];
    var sizes = [3, 3, 3, 2, 1, 1, 1, 1, 1, 1];
    for (var i = 0; i < ATTR.length; i++) {
      var loc = gl.getAttribLocation(progGL, ATTR[i]);
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, sizes[i], gl.FLOAT, false, stride, offsets[i] * fsz);
    }
    for (i = 0; i < UNIF.length; i++) u[UNIF[i]] = gl.getUniformLocation(progGL, UNIF[i]);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
  }

  build();
  bake();
  initGL();

  /* ======================================================================
     四、状态 API
     ====================================================================== */
  var SPAN = 0.5;
  TREE.setMode = function (m) {
    MODE = (m === 'SCATTER') ? 'SCATTER' : 'TREE';
    target = MODE === 'SCATTER' ? 1 : 0;
    settled = false;
  };
  TREE.getMode = function () { return MODE; };
  TREE.getProg = function () { return prog; };
  TREE.getReveal = function () { return reveal; };
  TREE.setBrightness = function (v) { bright = A.clamp(v, 0, 2.4); };
  TREE.replay = function () { reveal = 0; prog = 0; target = 0; MODE = 'TREE'; if (onSettle) onSettle('replay'); };
  TREE.onSettle = function (fn) { onSettle = fn; };
  TREE.count = function () { return N; };
  TREE._tiers = function () { return tiers; };
  TREE.seek = function (v) { prog = target = A.clamp(v, 0, 1); reveal = 1; };
  TREE.BASE_Y = BASE_Y;
  TREE.TOP_Y = TOP_Y;
  TREE.needFast = function () { return reveal < 1 || (prog > 0.001 && prog < 0.999); };

  /* ======================================================================
     五、树体绘制（bg 层）
     ====================================================================== */
  function bodyScale() {
    A.proj(0, TOP_Y, 0);
    return { ty: A.projY(), pp: A.projS() * H_TREE / THpx };
  }

  TREE.drawBody = function (ctx, t) {
    if (!window.STARS || !STARS.tookFrame) return;   // 与背景同帧刷新，避免叠影
    if (reveal < 0.02) return;
    var bs = bodyScale();
    var pp = bs.pp, ty = bs.ty;
    var left = A.cx - CX * pp;
    var p = prog;

    /* 树体背后的粉紫光雾 */
    var ga = (1 - p * 0.85) * Math.min(1, reveal * 1.6);
    var gy = ty + 0.46 * (BYP - AYP) * pp;
    var gr = HWpx * pp * 3.1;
    ctx.globalCompositeOperation = 'lighter';
    var aura = ctx.createRadialGradient(A.cx, gy, 0, A.cx, gy, gr);
    aura.addColorStop(0, 'rgba(255,166,214,' + (0.16 * ga) + ')');
    aura.addColorStop(0.42, 'rgba(198,132,214,' + (0.08 * ga) + ')');
    aura.addColorStop(1, 'rgba(140,90,170,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(A.cx - gr, gy - gr, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over';

    /* 树干 + 地面阴影 */
    var baseY = ty + THpx * pp;
    var trunkW = 0.052 * 620 * pp;
    var trunkTop = baseY - THpx * pp * 0.10;
    var tg = ctx.createLinearGradient(A.cx - trunkW, 0, A.cx + trunkW, 0);
    tg.addColorStop(0, 'rgba(34,10,24,0.9)');
    tg.addColorStop(0.42, 'rgba(92,36,62,0.95)');
    tg.addColorStop(1, 'rgba(34,10,24,0.9)');
    ctx.fillStyle = tg;
    ctx.globalAlpha = ga;
    ctx.fillRect(A.cx - trunkW, trunkTop, trunkW * 2, baseY - trunkTop + 4 * pp);
    ctx.globalAlpha = 1;

    var shg = ctx.createRadialGradient(A.cx, baseY, 0, A.cx, baseY, 0.42 * 620 * pp);
    shg.addColorStop(0, 'rgba(20,4,16,' + (0.5 * ga) + ')');
    shg.addColorStop(1, 'rgba(20,4,16,0)');
    ctx.fillStyle = shg;
    ctx.save();
    ctx.translate(A.cx, baseY);
    ctx.scale(1, 0.24);
    ctx.translate(-A.cx, -baseY);
    ctx.fillRect(A.cx - 300 * pp, baseY - 300 * pp, 600 * pp, 600 * pp);
    ctx.restore();

    /* 逐层（自下而上） */
    for (var k = NT - 1; k >= 0; k--) {
      var tr = tiers[k];
      var d = (k + 1) * 0.028;
      var lt = A.clamp((p - d) / (1 - d), 0, 1);
      var e = A.easeInOut(lt);
      var rv = A.clamp((reveal - (NT - 1 - k) * 0.045) / 0.45, 0, 1);
      var al = (1 - e) * A.easeOut(rv);
      if (al <= 0.008) continue;

      var wpp = A.focal / A.CAMZ;
      var ox = (k % 2 ? -1 : 1) * e * 0.78;
      var oy = -e * 1.30;
      var sway = Math.sin(t * 0.62 + k * 0.55) * 0.016 * (k / NT);

      ctx.globalAlpha = al;
      ctx.drawImage(
        tr.cv,
        0, 0, BW, tr.h,
        left + (ox + sway) * wpp,
        ty + tr.y0 * pp + oy * wpp,
        BW * pp, tr.h * pp
      );
    }
    ctx.globalAlpha = 1;
  };

  /* ======================================================================
     六、粒子绘制（gl 层）
     ====================================================================== */
  TREE.draw = function (t, dt) {
    if (reveal < 1) reveal = Math.min(1, reveal + dt * 0.44);
    var spd = 0.44;
    if (prog < target) prog = Math.min(target, prog + dt * spd);
    else if (prog > target) prog = Math.max(target, prog - dt * spd);

    var settling = (prog >= 0.995 && target === 1);
    if (settling && !settled) { settled = true; if (onSettle) onSettle('scatter'); }
    if (!settling && settled && prog < 0.995) settled = false;
    if (window.STARS) window.STARS.setScatter(prog);

    if (!gl || !progGL) return;
    gl.viewport(0, 0, A.glCv.width, A.glCv.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(progGL);
    gl.uniform1f(u.uProg, prog);
    gl.uniform1f(u.uSpan, SPAN);
    gl.uniform1f(u.uTime, t);
    gl.uniform1f(u.uBright, bright);
    gl.uniform1f(u.uReveal, reveal);
    gl.uniform1f(u.uFocal, A.focal);
    gl.uniform1f(u.uCamZ, A.CAMZ);
    gl.uniform1f(u.uYaw, A.yaw);
    gl.uniform1f(u.uPitch, A.pitch);
    gl.uniform1f(u.uPR, A.dpr);
    gl.uniform2f(u.uCenter, A.cx, A.oy);
    gl.uniform2f(u.uWH, A.W, A.H);
    gl.uniform1f(u.uLtOff, 0);
    gl.uniform1f(u.uAlphaMul, 1);
    gl.drawArrays(gl.POINTS, 0, N);

    if (prog > 0.015 && prog < 0.992) {
      gl.uniform1f(u.uLtOff, 0.05);
      gl.uniform1f(u.uAlphaMul, 0.28);
      gl.drawArrays(gl.POINTS, 0, N);
    }
    drawn = N;
  };

  /* ======================================================================
     七、地面反光（top 层，在礼物之前）
     ====================================================================== */
  TREE.drawGlow = function (ctx, t) {
    if (reveal < 0.2) return;
    var ga = (1 - prog) * Math.min(1, (reveal - 0.2) / 0.6);
    if (ga <= 0.01) return;
    var bs = bodyScale();
    var baseY = bs.ty + THpx * bs.pp;
    var rx = HWpx * bs.pp * 1.5;
    ctx.globalCompositeOperation = 'lighter';
    var g = ctx.createRadialGradient(A.cx, baseY, 0, A.cx, baseY, rx);
    g.addColorStop(0, 'rgba(255,206,234,' + (0.26 * ga) + ')');
    g.addColorStop(0.42, 'rgba(255,150,205,' + (0.10 * ga) + ')');
    g.addColorStop(1, 'rgba(255,120,190,0)');
    ctx.save();
    ctx.translate(A.cx, baseY);
    ctx.scale(1, 0.26);
    ctx.translate(-A.cx, -baseY);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(A.cx, baseY, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  /* ======================================================================
     八、彩球 / 树顶星 / 漂浮微粒（top 层）
     ====================================================================== */
  function drawOrn(ctx, o, t) {
    A.proj(o.x, o.y, o.z);
    var sx = A.projX(), sy = A.projY(), s = A.projS();
    var r = o.r * s;
    if (r < 0.6) return;
    var pulse = 0.86 + 0.14 * Math.sin(t * 1.5 + o.ph);
    var rg = ctx.createRadialGradient(sx - r * 0.34, sy - r * 0.38, r * 0.06, sx, sy, r * 1.06);
    rg.addColorStop(0, 'rgba(255,255,255,0.98)');
    rg.addColorStop(0.22, o.c);
    rg.addColorStop(0.72, o.c);
    rg.addColorStop(1, 'rgba(90,20,60,0.92)');
    ctx.globalAlpha = 0.96 * pulse;
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();

    /* 下缘反光 */
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.42 * pulse;
    ctx.strokeStyle = 'rgba(255,236,246,0.9)';
    ctx.lineWidth = Math.max(0.7, r * 0.14);
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.82, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();

    var gr = r * 3.4;
    ctx.globalAlpha = 0.20 * pulse;
    ctx.drawImage(A.softGlow(o.c), sx - gr, sy - gr, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawStar(ctx, t) {
    var pulse = 0.86 + 0.14 * Math.sin(t * 1.35);
    A.proj(0, TOP_Y + 0.34, 0);
    var sx = A.projX(), sy = A.projY(), s = A.projS();
    var R = 0.44 * s * pulse;

    ctx.globalCompositeOperation = 'lighter';
    var gr = R * 4.6;
    var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, gr);
    g.addColorStop(0, 'rgba(255,232,180,0.55)');
    g.addColorStop(0.34, 'rgba(255,196,150,0.16)');
    g.addColorStop(1, 'rgba(255,170,130,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.fillRect(sx - gr, sy - gr, gr * 2, gr * 2);

    /* 长芒 */
    var ray = R * 3.5;
    for (var k = 0; k < 2; k++) {
      var lg = ctx.createLinearGradient(sx, sy - ray, sx, sy + ray);
      lg.addColorStop(0, 'rgba(255,240,196,0)');
      lg.addColorStop(0.5, 'rgba(255,226,168,0.5)');
      lg.addColorStop(1, 'rgba(255,240,196,0)');
      ctx.strokeStyle = lg;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (k === 0) { ctx.moveTo(sx - ray * 0.75, sy); ctx.lineTo(sx + ray * 0.75, sy); }
      else { ctx.moveTo(sx, sy - ray); ctx.lineTo(sx, sy + ray); }
      ctx.stroke();
    }

    /* 五角星实体 */
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      var rr = i % 2 === 0 ? R : R * 0.42;
      var px = sx + Math.cos(ang) * rr, py = sy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    var sg = ctx.createRadialGradient(sx, sy - R * 0.2, R * 0.05, sx, sy, R * 1.05);
    sg.addColorStop(0, '#FFFDF0');
    sg.addColorStop(0.42, '#FFE6A8');
    sg.addColorStop(0.86, '#FFC06A');
    sg.addColorStop(1, '#F19A4A');
    ctx.fillStyle = sg;
    ctx.globalAlpha = 1;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,214,0.85)';
    ctx.lineWidth = Math.max(0.6, R * 0.055);
    ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55 * pulse;
    ctx.drawImage(A.flare('#FFF2C8'), sx - R * 2.4, sy - R * 2.4, R * 4.8, R * 4.8);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  TREE.drawSparkle = function (ctx, t) {
    if (reveal < 0.35) return;
    var ga = (1 - prog) * A.smooth(0.35, 1, reveal);
    if (ga <= 0.01) return;
    var gorn = A.clamp(1 - prog * 2.6, 0, 1);
    ctx.globalAlpha = gorn;

    for (var i = 0; i < orns.length; i++) drawOrn(ctx, orns[i], t);

    /* 漂浮微粒 */
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < motes.length; i++) {
      var m = motes[i];
      var my = m.y + ((t * m.sp + m.ph) % 3.2);
      if (my > TOP_Y + 0.8) my = BASE_Y + 0.3;
      var aa = m.a + t * 0.06;
      A.proj(Math.cos(aa) * m.r, my, Math.sin(aa) * m.r * 0.6);
      var ms = A.projS();
      var mr = Math.max(1, m.size * ms * 1.6);
      ctx.globalAlpha = (0.2 + 0.24 * Math.sin(t * 1.4 + m.ph)) * ga;
      ctx.drawImage(A.sprite(m.c), A.projX() - mr, A.projY() - mr, mr * 2, mr * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (prog < 0.86) {
      ctx.save();
      ctx.globalAlpha = ga * (1 - A.smooth(0.6, 0.86, prog));
      drawStar(ctx, t);
      ctx.restore();
    }
  };

  TREE.drawnGetter = function () { return drawn; };
  TREE.HW_W = HW_W;
})();
