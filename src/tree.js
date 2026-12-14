/* ==========================================================================
   tree.js — 复刻「noel.js 圣诞树代码」形象（v21）+ 雪白背景适配
   · 树体：5 层裙状（伞状）粉玫粒子冷杉，层底外翻喷溅霜花
   · 缎带：贴着裙边盘旋 3.5 圈的连续粉色螺旋光带
   · 顶饰：亮片心形；树底：雪地霜光圆盘上的小礼物
   · 开场：中央礼盒掀盖 → 光屑盘旋上升 → 自下而上长成螺旋树
   · 散开/聚合：每颗粒子保存树体位置 p0 与屏幕目标，双向插值
   · 亮底：WebGL 使用预乘 alpha 混合，Canvas2D 使用 source-over
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var TREE = window.TREE = {};

  var H_TREE = 11.8;
  var BASE_Y = -6.05;
  var TOP_Y = BASE_Y + H_TREE;
  var TURNS = 3.5;                  // 螺旋缎带圈数
  var HW_W = A.mobile ? 3.32 : 3.95;   // 树底半宽（世界坐标），复刻参考图的饱满树冠
  var INTRO_DUR = 3.6;

  /* 16 层细密横向枝簇（复刻参考图的多层冷杉）
     y0=层底、y1=层顶（归一化树高），rb=层底半径（相对 HW_W） */
  var NT = 16;
  var TIERS = [], TW = [];
  for (var _i = 0; _i < NT; _i++) {
    var _u0 = (_i / NT) * 0.96;
    var _u1 = Math.min(1, _u0 + (1 / NT) * 1.80);
    TIERS.push({ y0: _u0, y1: _u1, rb: Math.pow(1 - _u0, 0.88) });
    TW.push(Math.pow(1 - _u0, 0.60));
  }
  var _twSum = 0;
  for (_i = 0; _i < TW.length; _i++) _twSum += TW[_i];
  for (_i = 0; _i < TW.length; _i++) TW[_i] /= _twSum;

  /* 单层裙形：层底宽而外翻、层顶快速收尖（伞状枝叶） */
  function skirt(u) {
    return (1 - Math.pow(A.clamp(u, 0, 1), 1.55)) * (1 + 0.10 * Math.pow(1 - A.clamp(u, 0, 1), 6));
  }

  /* 某高度处树的最大半径（5 层裙状轮廓，供缎带贴合） */
  function profile(h) {
    h = A.clamp(h, 0, 1);
    var best = 0.001;
    for (var i = 0; i < TIERS.length; i++) {
      var T = TIERS[i];
      if (h < T.y0 || h > T.y1) continue;
      var u = (h - T.y0) / (T.y1 - T.y0);
      var r = T.rb * skirt(u);
      if (r > best) best = r;
    }
    return best * HW_W;
  }

  function spiralY(q) { return BASE_Y + (1 - q) * H_TREE; }
  function spiralR(q) { return profile(1 - q) * 0.985; }
  function spiralA(q) { return 0.55 + q * TURNS * TAU; }

  /* ---------- 状态 ---------- */
  var prog = 0, target = 0, reveal = 0, bright = 1;
  var MODE = 'TREE';
  var onSettle = null, settled = false;
  var introT = 0, introOn = true, frozen = false;
  var orns = [], motes = [], heartDust = [];
  var drawn = 0;

  /* ======================================================================
     一、粒子构造
     ====================================================================== */
  var N = 0, data = null, STRIDE = 17;
  var gl = null, progGL = null, u = {}, box = null;

  /* 散开雪花的屏幕避让遮罩（低分辨率即可，边缘羽化靠 canvas blur + 线性采样） */
  var MASK_DIV = 3;
  var maskCv = document.createElement('canvas');
  var maskCtx = maskCv.getContext('2d', { willReadFrequently: true });
  var maskTex = null, maskTick = 0, maskOK = false;
  var MASK_SELECTORS = '.blessing, .code-card, .gift-hint, .v176-bar, .v176-mode, ' +
    '.v176-panel.open, .intro-skip.show, .photo-view.open, .mg.open';

  /* 亮底专用：饱和玫粉为主 + 少量白高光，白底上依然清晰 */
  var PAL = [
    '#D95296',  // 0 深玫粉（内层/阴影）
    '#EA6BAA',  // 1 玫粉（主体）
    '#F78CC0',  // 2 亮粉
    '#FFB8DC',  // 3 浅粉（外缘）
    '#C25E9C',  // 4 紫玫（层内变化）
    '#FFFFFF',  // 5 白高光
    '#FFE1F1',  // 6 粉白
    '#F56AA8'   // 7 缎带粉
  ];

  /* 散开目标：以画面中心为原点的立体星尘云（复刻抖音视频的飞散形态）
     半径偏向中心密集、边缘稀疏；aB 让粒子在过渡期沿径向向外飞散成拖尾。 */
  function setScatter(o, h) {
    var ang = Math.random() * TAU;
    var rr = Math.pow(Math.random(), 1.45) * 1.06;
    var uu = Math.cos(ang) * rr;
    var vv = Math.sin(ang) * rr * 0.84;
    var bx = Math.cos(ang) * A.rnd(0.35, 1.55);
    var by = Math.sin(ang) * A.rnd(0.30, 1.25);
    data[o + 3] = uu; data[o + 4] = vv;
    data[o + 5] = A.rnd(11, 40) * (1 - rr * 0.18);
    data[o + 9] = bx; data[o + 10] = by;
  }

  function writeP(i, p, size, alpha, ci, isFlow, delay) {
    var o = i * STRIDE;
    var h = A.clamp((p.y - BASE_Y) / H_TREE, 0, 1);
    var c = A.rgb(PAL[ci]);
    data[o] = p.x; data[o + 1] = p.y; data[o + 2] = p.z;
    data[o + 6] = c[0]; data[o + 7] = c[1]; data[o + 8] = c[2];
    data[o + 11] = size;
    data[o + 12] = alpha;
    data[o + 13] = Math.random();
    data[o + 14] = delay;
    data[o + 15] = isFlow;
    data[o + 16] = h;
    setScatter(o, h);
  }

  function pickTier() {
    var r = Math.random(), acc = 0;
    for (var i = 0; i < TIERS.length; i++) { acc += TW[i]; if (r <= acc) return i; }
    return 0;
  }

  function build() {
    N = A.mobile ? 6800 : 12000;
    data = new Float32Array(N * STRIDE);
    var i, j, k, q, h, ang, r, y, p, idx = 0;

    /* ---- 1) 螺旋缎带：贴着 5 层裙边盘旋的连续亮粉带（约 26%） ---- */
    var nSpiral = Math.round(N * 0.26);
    var sub = 2;
    var per = Math.floor(nSpiral / sub);
    for (k = 0; k < sub; k++) {
      for (j = 0; j < per && idx < N; j++, idx++) {
        q = j / per;
        h = 1 - q;
        ang = spiralA(q) + A.rnd(-0.010, 0.010) + (k - 0.5) * 0.020;
        r = spiralR(q) + A.rnd(-0.030, 0.030) + (k - 0.5) * 0.050;
        y = spiralY(q) + A.rnd(-0.026, 0.026) + (k - 0.5) * 0.040;
        p = { x: Math.cos(ang) * r, y: y, z: Math.sin(ang) * r * 0.58 };
        writeP(idx, p, A.rnd(0.034, 0.054), A.rnd(0.76, 1.0),
          Math.random() < 0.42 ? 5 : (Math.random() < 0.62 ? 3 : 7), 2,
          0.40 * (1 - h) + Math.random() * 0.10);
      }
    }

    /* ---- 2) 5 层裙边亮带：沿每层底缘密布的一圈亮粒子 ---- */
    var nEdge = Math.round(N * 0.11);
    for (k = 0; k < nEdge && idx < N; k++, idx++) {
      var Te = TIERS[k % TIERS.length];
      var ue = A.rnd(0, 0.10);
      var he = Te.y0 + ue * (Te.y1 - Te.y0);
      var ange = (k / nEdge) * TAU * 7 + A.rnd(-0.02, 0.02);
      var re = Te.rb * skirt(ue) * HW_W * A.rnd(0.94, 1.14);
      writeP(idx, {
        x: Math.cos(ange) * re,
        y: BASE_Y + he * H_TREE + A.rnd(-0.035, 0.040),
        z: Math.sin(ange) * re * 0.58
      }, A.rnd(0.026, 0.046), A.rnd(0.72, 1.0),
        Math.random() < 0.42 ? 5 : (Math.random() < 0.65 ? 3 : 6), 0,
        0.42 * (1 - he) + Math.random() * 0.12);
    }

    /* ---- 3) 5 层裙状粒子冷杉：层顶收尖、层底外翻喷溅 ---- */
    var nBody = Math.round(N * 0.51);
    for (i = 0; i < nBody && idx < N; i++, idx++) {
      var ti = pickTier(), T = TIERS[ti];
      /* u 明显偏向层底，让裙边更厚更亮 */
      var u = Math.pow(Math.random(), 1.48);
      h = T.y0 + u * (T.y1 - T.y0);
      ang = Math.random() * TAU + A.rnd(-0.02, 0.02);
      var rMax = T.rb * skirt(u) * HW_W;
      /* 粒子集中在裙的外表面；层底额外喷溅溢出，形成霜花边 */
      var rr = 0.55 + 0.45 * Math.pow(Math.random(), 0.45);
      var splash = u < 0.14 && Math.random() < 0.34;
      r = rMax * rr * (splash ? A.rnd(1.06, 1.34) : 1);
      y = BASE_Y + h * H_TREE + A.rnd(-0.055, 0.065);
      var z = Math.sin(ang) * r * 0.58;
      /* 内深外亮：靠外缘更亮更白 */
      var edge = r / rMax;
      var ci;
      if (splash) ci = Math.random() < 0.55 ? 3 : 5;
      else if (edge > 0.82) ci = Math.random() < 0.34 ? 5 : (Math.random() < 0.56 ? 3 : 2);
      else if (edge > 0.55) ci = Math.random() < 0.62 ? 1 : 2;
      else ci = Math.random() < 0.52 ? 0 : (Math.random() < 0.6 ? 4 : 1);
      writeP(idx, { x: Math.cos(ang) * r, y: y, z: z },
        A.rnd(0.019, 0.032) + 0.016 * edge,
        (0.46 + 0.50 * Math.pow(edge, 1.1)) * A.rnd(0.80, 1.12),
        ci, 0, 0.42 * (1 - h) + Math.random() * 0.14);
    }

    /* ---- 4) 裙边霜花 / 体表细闪 ---- */
    while (idx < N) {
      h = Math.pow(Math.random(), 0.86);
      ang = Math.random() * TAU;
      r = profile(h) * A.rnd(0.90, 1.18);
      y = BASE_Y + h * H_TREE + A.rnd(-0.08, 0.10);
      p = { x: Math.cos(ang) * r, y: y, z: Math.sin(ang) * r * 0.58 };
      writeP(idx, p, A.rnd(0.024, 0.056), A.rnd(0.40, 0.86),
        Math.random() < 0.40 ? 5 : (Math.random() < 0.6 ? 6 : 3), 1,
        0.42 * (1 - h) + Math.random() * 0.14);
      idx++;
    }

    /* 少量球形小灯（保留彩球质感，极淡） */
    orns = [];
    var nOrn = A.mobile ? 9 : 14;
    var OC = ['#FFFFFF', '#FFE7F4', '#F7D9A0', '#FFD0EA'];
    for (i = 0; i < nOrn; i++) {
      var oh = 0.15 + Math.pow(Math.random(), 0.7) * 0.74;
      var oa = A.rnd(-1.1, 1.1);
      var orr = profile(oh) * A.rnd(0.72, 0.94);
      orns.push({
        x: Math.sin(oa) * orr, z: Math.cos(oa) * orr * 0.58,
        y: BASE_Y + oh * H_TREE, r: A.rnd(0.045, 0.085),
        c: OC[i % OC.length], ph: Math.random() * TAU
      });
    }

    motes = [];
    var nm = A.mobile ? 26 : 46;
    for (i = 0; i < nm; i++) motes.push({
      a: Math.random() * TAU, r: A.rnd(0.9, 3.8),
      y: A.rnd(BASE_Y + 0.3, TOP_Y + 0.5), sp: A.rnd(0.18, 0.5),
      size: A.rnd(0.024, 0.058), ph: Math.random() * TAU,
      c: ['#FFFFFF', '#FFC6E6', '#F78CC0'][i % 3]
    });

    heartDust = [];
    for (i = 0; i < 150; i++) heartDust.push({
      x: A.rnd(-1, 1), y: A.rnd(-1, 1), r: A.rnd(0.5, 1.5), a: A.rnd(0.4, 1)
    });
  }

  /* ======================================================================
     二、WebGL（预乘 alpha 混合，适配雪白背景）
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
    'uniform float uTreeX, uIntroT;',
    'uniform vec2 uCenter, uWH;',
    'varying vec3 vC;',
    'varying float vA;',
    'varying float vE;',
    'varying float vRot;',
    'float easeIO(float t){ return t < 0.5 ? 4.0*t*t*t : 1.0 - pow(-2.0*t+2.0, 3.0)*0.5; }',
    'void main(){',
    '  float lt = clamp((uProg - aD) / uSpan - uLtOff, 0.0, 1.0);',
    '  float e = easeIO(lt);',
    '  float iv = clamp(uIntroT, 0.0, 1.0);',
    '  float ie = easeIO(clamp((iv - 0.24 - aH * 0.20) / 0.56, 0.0, 1.0));',
    '  float ph = aPh * 6.2831;',
    '  vec3 spawn = vec3(cos(ph) * 0.34, -6.42, sin(ph) * 0.20);',
    '  float sw = (1.0 - ie) * 5.2;',
    '  vec3 swirl = vec3(sin(ph + sw * 6.2831) * 0.46 * (1.0 - ie), 0.0,',
    '                    cos(ph + sw * 6.2831) * 0.30 * (1.0 - ie));',
    '  vec3 p = mix(spawn + swirl, aP0, ie);',
    '  if (aF > 1.5) {',
    '    p.x += sin(uTime * 0.7 + ph) * 0.010 * ie;',
    '    p.y += sin(uTime * 1.35 - aH * 26.0) * 0.006 * ie;',
    '  } else {',
    '    p.y += sin(uTime * 0.9 + ph) * 0.014 * ie;',
    '  }',
    '  float s1 = uFocal / aT.z;',
    '  vec3 g = vec3((aT.x * uWH.x * 0.5) / s1, (-aT.y * uWH.y * 0.5) / s1, uCamZ - aT.z);',
    '  g.xy += aB * sin(3.14159 * lt);',
    '  vec3 pos = mix(p, g, e);',
    '  pos.x += uTreeX * (1.0 - e);',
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
    '  float tw = 0.76 + 0.24 * sin(uTime * 1.9 + ph * 6.6);',
    '  float fl = 1.0;',
    '  if (aF > 1.5) {',
    '    float wv = sin((aH * 3.2 - uTime * 0.7) * 6.2831 + aPh * 2.0);',
    '    fl = 0.62 + 0.86 * pow(max(0.0, wv), 6.0);',
    '  } else if (aF > 0.5) {',
    '    fl = 0.72 + 0.74 * pow(max(0.0, sin(uTime * 1.15 + ph * 3.7)), 8.0);',
    '  } else {',
    '    fl = 0.84 + 0.28 * pow(max(0.0, sin(uTime * 0.9 + ph * 4.1)), 6.0);',
    '  }',
    '  float starA = 1.0 + e * (0.60 * (22.0 / d) + 0.10);',
    '  float al = aA * rv * tw * fl * uBright * starA * mix(1.0, 0.94, e);',
    '  al *= mix(0.02, 1.0, ie);',
    '  al *= mix(1.0, 0.72 + 0.4 * pow(max(0.0, sin(uTime * 2.1 + ph * 2.7)), 2.0), e);',
    '  al *= clamp(1.14 - d * 0.010, 0.70, 1.05);',
    '  vA = clamp(al, 0.0, 0.96) * uAlphaMul;',
    '  float ps = aS * s * 3.9 * uPR * (1.0 + e * 0.95) * (0.55 + 0.45 * ie);',
    '  gl_PointSize = clamp(ps, 1.0 * uPR, 72.0 * uPR);',
    /* 散开后变成冰蓝雪花：雪地上用冷白+淡蓝才看得清，不用金白（白底会糊） */
    '  vec3 ice = mix(vec3(0.58,0.76,0.96), vec3(0.80,0.89,1.0), fract(aPh * 5.37));',
    '  vC = mix(aC, ice, e * 0.96);',
    '  vE = e;',
    '  vRot = uTime * (0.25 + fract(aPh * 3.1) * 0.55) * (fract(aPh * 9.7) < 0.5 ? -1.0 : 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying vec3 vC;',
    'varying float vA;',
    'varying float vE;',
    'varying float vRot;',
    'uniform sampler2D uMaskTex;',
    'uniform vec2 uRes;',
    'uniform float uMaskOn;',
    'void main(){',
    '  vec2 q = gl_PointCoord - 0.5;',
    '  float sn = sin(vRot), cs = cos(vRot);',
    '  q = vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs);',
    '  float r = length(q) * 2.0;',
    '  float ang = atan(q.y, q.x);',
    /* 六角雪花：三条主轴 ±60° 的细臂 + 分叉 */
    '  float arm = pow(abs(cos(ang * 3.0)), 16.0);',
    '  float branch = pow(abs(cos((ang + 0.52) * 3.0)), 28.0) * smoothstep(0.30, 0.72, r);',
    '  float flake = max(arm, branch * 0.75) * smoothstep(1.02, 0.20, r);',
    '  float hub = smoothstep(0.26, 0.0, r) * 0.9;',
    '  flake = max(flake, hub);',
    /* 树态是柔和圆点，散开态按 vE 过渡成雪花 */
    '  float roundA = pow(max(0.0, 1.0 - r), 1.7);',
    '  float shape = mix(roundA, flake, clamp(vE * 1.35, 0.0, 1.0));',
    '  vec3 col = min(vec3(1.0), vC * (0.96 + 0.16 * hub));',
    '  float alpha = shape * vA;',
    /* 文字 / 图案 / 礼物区域不着雪：遮罩白=保留、黑=排除，羽化边缘实现相接处淡化 */
    '  if (uMaskOn > 0.001) {',
    '    vec2 muv = vec2(gl_FragCoord.x / uRes.x, 1.0 - gl_FragCoord.y / uRes.y);',
    '    float keep = texture2D(uMaskTex, clamp(muv, 0.0, 1.0)).r;',
    '    alpha *= mix(1.0, keep, uMaskOn);',
    '  }',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('[tree] shader', gl.getShaderInfoLog(sh)); return null;
    }
    return sh;
  }

  var ATTR = ['aP0', 'aT', 'aC', 'aB', 'aS', 'aA', 'aPh', 'aD', 'aF', 'aH'];
  var UNIF = ['uProg', 'uSpan', 'uTime', 'uBright', 'uReveal', 'uFocal', 'uCamZ',
    'uYaw', 'uPitch', 'uPR', 'uLtOff', 'uAlphaMul', 'uCenter', 'uWH', 'uTreeX', 'uIntroT',
    'uMaskTex', 'uRes', 'uMaskOn'];

  function initGL() {
    gl = A.gl;
    if (!gl) { console.warn('[tree] no webgl'); return; }
    var vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    progGL = gl.createProgram();
    gl.attachShader(progGL, vs); gl.attachShader(progGL, fs);
    gl.linkProgram(progGL);
    if (!gl.getProgramParameter(progGL, gl.LINK_STATUS)) {
      console.error('[tree] link', gl.getProgramInfoLog(progGL)); progGL = null; return;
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
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    /* 亮底：预乘 alpha 混合（片元已输出 col*alpha, alpha） */
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    /* 遮罩纹理：默认 1×1 纯白（不排除任何雪花） */
    maskTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255]));
  }

  build();
  initGL();

  /* ======================================================================
     二·一、雪花避让遮罩：文字 / 图案 / 礼物处不着雪，相接处柔和淡化
     ====================================================================== */
  function resizeMask() {
    var w = Math.max(8, Math.round(A.W / MASK_DIV));
    var h = Math.max(8, Math.round(A.H / MASK_DIV));
    if (maskCv.width !== w || maskCv.height !== h) { maskCv.width = w; maskCv.height = h; }
  }

  function paintMask(t, prog) {
    if (!maskCtx || !A.W || !A.H) return;
    resizeMask();
    var w = maskCv.width, h = maskCv.height;
    var kx = w / A.W, ky = h / A.H;
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.globalAlpha = 1;
    maskCtx.fillStyle = '#ffffff';
    maskCtx.fillRect(0, 0, w, h);

    var blurable = (typeof maskCtx.filter === 'string');
    if (blurable) maskCtx.filter = 'blur(' + Math.max(2.4, w * 0.011).toFixed(2) + 'px)';
    maskCtx.fillStyle = '#000000';

    function rect(cx, cy, rx, ry) {
      var X = cx * kx, Y = cy * ky, RX = Math.max(2, rx * kx), RY = Math.max(2, ry * ky);
      maskCtx.fillRect(X - RX, Y - RY, RX * 2, RY * 2);
    }
    function ell(cx, cy, rx, ry) {
      var X = cx * kx, Y = cy * ky, RX = Math.max(2, rx * kx), RY = Math.max(2, ry * ky);
      maskCtx.beginPath();
      if (maskCtx.ellipse) maskCtx.ellipse(X, Y, RX, RY, 0, 0, TAU);
      else {
        maskCtx.save();
        maskCtx.translate(X, Y);
        maskCtx.scale(RX / Math.max(1, RY), 1);
        maskCtx.arc(0, 0, RY, 0, TAU);
        maskCtx.restore();
      }
      maskCtx.fill();
    }

    /* DOM 上的文字块 / 图案块：矩形略放大，边缘由 blur 羽化 */
    var nodes = document.querySelectorAll(MASK_SELECTORS);
    for (var i = 0; i < nodes.length; i++) {
      var r = nodes[i].getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      var st = window.getComputedStyle(nodes[i]);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') < 0.05) continue;
      rect(r.left + r.width / 2, r.top + r.height / 2, r.width / 2 + 16, r.height / 2 + 12);
    }

    /* 20 只礼物 + 悬浮小礼物 + 发光照片卡 */
    if (window.GIFTS && window.GIFTS.maskRects) {
      var rs = window.GIFTS.maskRects(t, prog);
      for (var j = 0; j < rs.length; j++) ell(rs[j].x, rs[j].y, rs[j].rx, rs[j].ry);
    }

    if (blurable) maskCtx.filter = 'none';
    maskOK = true;
  }

  function uploadMask() {
    if (!gl || !maskTex) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskCv);
  }

  A.onResize(function () { resizeMask(); maskOK = false; });
  resizeMask();

  /* ======================================================================
     二·五、实体枝簇烘焙（v22）
     参考视频里的树是高密度、不透明的实体枝簇；这里为 5 层各烘焙一张
     带径向体积渐变 + 针叶纹理 + 层底亮边的伞状枝叶，粒子只做表面亮片。
     ====================================================================== */
  var tierBakes = [];
  function bakeTiers() {
    tierBakes.length = 0;
    if (!A.W || !A.H) return;
    var dpr = A.dpr;
    var s = A.focal / A.CAMZ;
    for (var i = 0; i < TIERS.length; i++) {
      var T = TIERS[i];
      var rb = T.rb * HW_W * s * 1.10;
      var th = (T.y1 - T.y0) * H_TREE * s;
      var pad = 22;
      var w = Math.max(10, Math.ceil(rb * 2 + pad * 2));
      var h = Math.max(10, Math.ceil(th + pad * 2));
      var cv = document.createElement('canvas');
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      var g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      var CX = w / 2, BY = h - pad, TY = pad;

      /* 细长横向枝簇：层顶收尖、底缘外展并带下垂枝梢（16 层冷杉） */
      function tierPath() {
        g.beginPath();
        g.moveTo(CX, TY - 5);
        g.lineTo(CX - rb * 0.42, BY - th * 0.44);
        g.lineTo(CX - rb * 0.96, BY - th * 0.16);
        for (var k = 0; k <= 18; k++) {
          var t = k / 18;
          g.lineTo(CX - rb + 2 * rb * t,
            BY + th * 0.05 + Math.sin(t * Math.PI * 4 + i * 0.55) * th * 0.14);
        }
        g.lineTo(CX + rb * 0.42, BY - th * 0.44);
        g.closePath();
      }

      /* 体积渐变：内深玫粉 → 外亮粉白 */
      tierPath();
      var vg = g.createRadialGradient(CX, TY + th * 0.26, 0, CX, BY, rb * 1.25);
      vg.addColorStop(0, 'rgba(196,96,152,0.95)');
      vg.addColorStop(0.40, 'rgba(224,130,184,0.94)');
      vg.addColorStop(0.76, 'rgba(244,178,216,0.92)');
      vg.addColorStop(1, 'rgba(255,232,246,0.86)');
      g.fillStyle = vg; g.fill();

      /* 针叶纹理：从枝轴斜向外扫出的细丝，外缘更亮 */
      g.save(); tierPath(); g.clip();
      var needles = A.mobile ? 300 : 560;
      for (var j = 0; j < needles; j++) {
        var u = Math.random();
        var yy = TY + u * th;
        var half = rb * Math.min(1, 0.10 + 0.90 * Math.pow(u, 0.58));
        var side = Math.random() < 0.5 ? -1 : 1;
        var xx = CX + side * half * Math.pow(Math.random(), 0.6) * 0.94;
        var len = A.rnd(3, 10) * (0.5 + u * 0.9);
        var edge = Math.min(1, Math.abs(xx - CX) / Math.max(1, half));
        g.strokeStyle = edge > 0.68 ? 'rgba(255,228,246,0.52)' : 'rgba(148,50,106,0.30)';
        g.lineWidth = edge > 0.68 ? 0.9 : 0.7;
        g.beginPath();
        g.moveTo(xx, yy);
        g.lineTo(xx + side * len * 0.55, yy + len);
        g.stroke();
      }
      /* 层顶暗影：让相邻层之间有明显的凹陷 */
      var sg = g.createLinearGradient(0, TY - 8, 0, TY + th * 0.32);
      sg.addColorStop(0, 'rgba(112,40,92,0.24)');
      sg.addColorStop(1, 'rgba(112,40,92,0)');
      g.fillStyle = sg; g.fillRect(0, TY - 10, w, th * 0.42);
      g.restore();

      /* 层底霜亮边 */
      g.strokeStyle = 'rgba(255,242,252,0.40)';
      g.lineWidth = 1.0;
      g.beginPath();
      for (var kk = 0; kk <= 24; kk++) {
        var t2 = kk / 24;
        var x2 = CX - rb + 2 * rb * t2;
        var y2 = BY + th * 0.05 + Math.sin(t2 * Math.PI * 4 + i * 0.55) * th * 0.14;
        if (kk === 0) g.moveTo(x2, y2); else g.lineTo(x2, y2);
      }
      g.stroke();

      tierBakes.push({ cv: cv, w: w, h: h, pad: pad });
    }
  }
  A.onResize(bakeTiers);
  bakeTiers();

  /* ======================================================================
     三、状态 API
     ====================================================================== */
  var SPAN = 0.5;
  TREE.setMode = function (m) {
    if (introOn && introT < 0.98) return;
    MODE = (m === 'SCATTER') ? 'SCATTER' : 'TREE';
    target = MODE === 'SCATTER' ? 1 : 0;
    settled = false;
  };
  TREE.getMode = function () { return MODE; };
  TREE.getProg = function () { return prog; };
  TREE.getReveal = function () { return reveal; };
  TREE.setBrightness = function (v) { bright = A.clamp(v, 0, 2.4); };
  TREE.replay = function () {
    reveal = 0; prog = 0; target = 0; MODE = 'TREE';
    introT = 0; introOn = true; frozen = false; settled = false;
    if (window.GIFTS) window.GIFTS.reset();
    if (onSettle) onSettle('replay');
  };
  TREE.onSettle = function (fn) { onSettle = fn; };
  TREE.count = function () { return N; };
  TREE._tiers = function () { return TIERS; };
  TREE.seek = function (v) { introT = 1; introOn = false; reveal = 1; prog = target = A.clamp(v, 0, 1); };
  TREE.BASE_Y = BASE_Y;
  TREE.TOP_Y = TOP_Y;
  TREE.HW_W = HW_W;
  TREE.needFast = function () { return introOn || reveal < 1 || (prog > 0.001 && prog < 0.999); };
  TREE.getIntro = function () { return introT; };
  TREE.isIntro = function () { return introOn; };
  TREE.seekIntro = function (v) {
    frozen = true; introOn = true; introT = A.clamp(v, 0, 1);
    reveal = A.clamp(introT * 1.3, 0, 1); prog = 0; target = 0; MODE = 'TREE';
  };
  TREE.skipIntro = function () { frozen = false; introT = 1; introOn = false; reveal = 1; };
  TREE.freezeIntro = function (v) { frozen = !!v; };

  /* ======================================================================
     四、树体背后的粉色霜雾（bg 层，与背景同帧刷新）
     ====================================================================== */
  TREE.drawBody = function (ctx, t) {
    if (!window.STARS || !STARS.tookFrame) return;
    if (reveal < 0.02) return;

    /* 保持雪天背景不变：散开时不覆盖深蓝夜空，雪花在雪地上飞散 */
    var ghost = 0.055 * A.smooth(0.82, 1.0, prog);
    var ga = Math.max(ghost, (1 - prog) * Math.min(1, reveal * 1.4));

    /* 树背后的淡粉霜雾 */
    A.proj(A.treeX, BASE_Y + H_TREE * 0.44, 0);
    var gy = A.projY(), s = A.projS();
    var gr = 4.6 * s;
    var aura = ctx.createRadialGradient(A.projX(), gy, 0, A.projX(), gy, gr);
    aura.addColorStop(0, 'rgba(244,138,190,' + (0.13 * ga) + ')');
    aura.addColorStop(0.46, 'rgba(230,150,200,' + (0.065 * ga) + ')');
    aura.addColorStop(1, 'rgba(220,160,205,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(A.projX() - gr, gy - gr, gr * 2, gr * 2);

    /* 5 层实体枝叶：自下而上逐层出现，散开时错相上飘淡出 */
    for (var i = 0; i < tierBakes.length; i++) {
      var T = TIERS[i], bk = tierBakes[i];
      var hMid = (T.y0 + T.y1) * 0.5;
      if (reveal < hMid - 0.08) continue;
      var layerA = ga * A.smooth(hMid - 0.10, hMid + 0.08, reveal) *
        A.smooth(0.16, 0.70, introT);
      if (layerA <= 0.01) continue;
      var sway = Math.sin(t * 0.55 + i * 0.7) * 0.045 * (1 + i * 0.14);
      var ox = prog * 0.85 * (i % 2 ? 1 : -1);
      var rise = prog * 1.35 * (1 + i * 0.12);

      A.proj(A.treeX + sway + ox, BASE_Y + T.y1 * H_TREE + rise, 0);
      var sx = A.projX(), topY = A.projY();
      A.proj(A.treeX + sway + ox, BASE_Y + T.y0 * H_TREE + rise, 0);
      var botY = A.projY();
      var scaleY = (botY - topY) / Math.max(1, bk.h - bk.pad * 2);
      ctx.globalAlpha = layerA * 0.96;
      ctx.drawImage(bk.cv, sx - bk.w / 2, topY - bk.pad * scaleY,
        bk.w, bk.h * scaleY);
    }
    ctx.globalAlpha = 1;
  };

  /* ======================================================================
     五、粒子绘制（gl 层）
     ====================================================================== */
  TREE.draw = function (t, dt) {
    if (introOn && !frozen) {
      introT = Math.min(1, introT + dt / INTRO_DUR);
      reveal = Math.min(1, introT * 1.35);
      if (introT >= 1) { introOn = false; reveal = 1; }
    } else if (reveal < 1) reveal = Math.min(1, reveal + dt * 0.44);

    if (!introOn) {
      var spd = 0.44;
      if (prog < target) prog = Math.min(target, prog + dt * spd);
      else if (prog > target) prog = Math.max(target, prog - dt * spd);
      var settling = (prog >= 0.995 && target === 1);
      if (settling && !settled) { settled = true; if (onSettle) onSettle('scatter'); }
      if (!settling && settled && prog < 0.995) settled = false;
    }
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
    gl.uniform1f(u.uTreeX, A.treeX);
    gl.uniform1f(u.uIntroT, introT);
    gl.uniform1f(u.uLtOff, 0);
    gl.uniform1f(u.uAlphaMul, 1);

    /* 只在散开态启用避让：树态粒子在树上，完全不受影响（零开销） */
    var maskOn = A.smooth(0.25, 0.90, prog);
    if (maskOn > 0.001 && maskTex) {
      if ((maskTick++ % 2) === 0) { paintMask(t, prog); uploadMask(); }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, maskTex);
      gl.uniform1i(u.uMaskTex, 0);
      gl.uniform2f(u.uRes, A.glCv.width, A.glCv.height);
      gl.uniform1f(u.uMaskOn, maskOn);
    } else {
      gl.uniform1f(u.uMaskOn, 0);
    }
    gl.drawArrays(gl.POINTS, 0, N);

    if (prog > 0.015 && prog < 0.992) {
      gl.uniform1f(u.uLtOff, 0.05);
      gl.uniform1f(u.uAlphaMul, 0.26);
      gl.drawArrays(gl.POINTS, 0, N);
    }
    drawn = N;
  };

  /* ======================================================================
     六、连续螺旋缎带（Canvas2D 曲线，随视角转动）
     ====================================================================== */
  TREE.drawSpiral = function (ctx, t) {
    if (introOn && introT < 0.30) return;

    /* 散开态：螺旋缎带化为几圈冰蓝光环，像树的骨架留在雪花中央 */
    var ringA = A.smooth(0.35, 0.92, prog) * 0.65;
    if (ringA > 0.01) {
      ctx.lineCap = 'round';
      for (var rk = 0; rk < 4; rk++) {
        var ry2 = BASE_Y + 0.9 + rk * 1.18;
        var rw = 2.9 - rk * 0.52;
        ctx.beginPath();
        for (var rj = 0; rj <= 96; rj++) {
          var ra = rj / 96 * TAU + t * 0.12 * (rk % 2 ? -1 : 1);
          A.proj(A.treeX + Math.cos(ra) * rw, ry2 + Math.sin(ra * 2) * 0.05,
            Math.sin(ra) * rw * 0.55);
          if (rj === 0) ctx.moveTo(A.projX(), A.projY());
          else ctx.lineTo(A.projX(), A.projY());
        }
        ctx.strokeStyle = 'rgba(150,196,238,' + (0.11 * ringA).toFixed(3) + ')';
        ctx.lineWidth = 7; ctx.stroke();
        ctx.strokeStyle = 'rgba(246,252,255,' + (0.30 * ringA * (1 - rk * 0.12)).toFixed(3) + ')';
        ctx.lineWidth = 2.0; ctx.stroke();
      }
    }

    var ga = (1 - prog) * A.smooth(0.62, 1.0, introT);
    if (ga <= 0.01) return;
    var visible = A.smooth(0.55, 1.0, introT);

    /* 层间淡弧：16 层里隔层勾一条，避免过密 */
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var grown = A.smooth(0.28, 1.0, introT);
    for (var ti = 0; ti < TIERS.length; ti += 2) {
      var T = TIERS[ti];
      if (T.y0 > grown + 0.03) continue;
      var hh = T.y0 + 0.02;
      var rr = T.rb * skirt(0.02) * HW_W;
      var yy = BASE_Y + hh * H_TREE;
      ctx.beginPath();
      for (var s = 0; s <= 64; s++) {
        var aa = Math.PI * s / 64;
        A.proj(Math.cos(aa) * rr + A.treeX, yy, Math.sin(aa) * rr * 0.58);
        if (s === 0) ctx.moveTo(A.projX(), A.projY());
        else ctx.lineTo(A.projX(), A.projY());
      }
      ctx.strokeStyle = 'rgba(196,92,152,' + (0.035 * ga).toFixed(3) + ')';
      ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,236,248,' + (0.10 * ga).toFixed(3) + ')';
      ctx.lineWidth = 1.0; ctx.stroke();
    }

    var steps = A.mobile ? 300 : 460;
    var from = 1 - visible;
    var pts = [];
    for (var i = 0; i <= steps; i++) {
      var q = 1 - (i / steps) * (1 - from);
      if (q > 1) q = 1;
      var ang = spiralA(q);
      var rr = spiralR(q);
      A.proj(Math.cos(ang) * rr + A.treeX, spiralY(q), Math.sin(ang) * rr * 0.58);
      pts.push(A.projX(), A.projY());
    }
    if (pts.length < 4) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    var passes = [
      { w: 13, a: 0.09, c: 'rgba(238,110,175,' },
      { w: 5.2, a: 0.30, c: 'rgba(255,166,212,' },
      { w: 2.4, a: 0.80, c: 'rgba(255,250,253,' }
    ];
    var pulse = 0.86 + 0.14 * Math.sin(t * 0.9);
    for (var k = 0; k < passes.length; k++) {
      var ps = passes[k];
      ctx.strokeStyle = ps.c + (ps.a * ga * pulse).toFixed(3) + ')';
      ctx.lineWidth = ps.w;
      ctx.stroke();
    }
  };

  /* ======================================================================
     七、心形顶饰 / 小灯 / 漂浮冰晶 / 树底小礼物
     ====================================================================== */
  function heartPath(ctx, x, y, R) {
    ctx.beginPath();
    ctx.moveTo(x, y + R * 0.92);
    ctx.bezierCurveTo(x - R * 1.36, y + R * 0.10, x - R * 0.92, y - R * 1.02, x, y - R * 0.36);
    ctx.bezierCurveTo(x + R * 0.92, y - R * 1.02, x + R * 1.36, y + R * 0.10, x, y + R * 0.92);
    ctx.closePath();
  }

  function drawHeart(ctx, t) {
    A.proj(A.treeX, TOP_Y + 0.14, 0);
    var sx = A.projX(), sy = A.projY(), s = A.projS();
    var R = 0.50 * s * (0.94 + 0.06 * Math.sin(t * 1.4));
    if (R < 1) return;

    var gr = R * 3.4;
    var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, gr);
    g.addColorStop(0, 'rgba(246,130,186,0.22)');
    g.addColorStop(1, 'rgba(246,130,186,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - gr, sy - gr, gr * 2, gr * 2);

    heartPath(ctx, sx, sy, R);
    var hg = ctx.createLinearGradient(sx - R, sy - R, sx + R, sy + R);
    hg.addColorStop(0, '#FFE1F2');
    hg.addColorStop(0.38, '#F79BCB');
    hg.addColorStop(0.72, '#D65EA0');
    hg.addColorStop(1, '#FFC4E6');
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.86)';
    ctx.lineWidth = Math.max(0.6, R * 0.055);
    ctx.stroke();

    ctx.save();
    heartPath(ctx, sx, sy, R * 0.96);
    ctx.clip();
    for (var i = 0; i < heartDust.length; i++) {
      var d = heartDust[i];
      var tw = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
      ctx.globalAlpha = d.a * tw * 0.82;
      ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : '#FFE9F6';
      ctx.beginPath();
      ctx.arc(sx + d.x * R, sy + d.y * R, Math.max(0.35, d.r * R / 22), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawOrn(ctx, o, t) {
    A.proj(o.x + A.treeX, o.y, o.z);
    var sx = A.projX(), sy = A.projY(), s = A.projS();
    var r = o.r * s;
    if (r < 0.5) return;
    var pulse = 0.8 + 0.2 * Math.sin(t * 1.5 + o.ph);
    ctx.globalAlpha = 0.20 * pulse;
    var gr = r * 3.0;
    ctx.fillStyle = 'rgba(240,130,180,0.5)';
    ctx.beginPath(); ctx.arc(sx, sy, gr, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.82 * pulse;
    ctx.fillStyle = o.c;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBaseGift(ctx, t) {
    var d = window.STARS && STARS.diskGeom ? STARS.diskGeom() : null;
    if (!d) return;
    var big = 1 - A.smooth(0.34, 0.78, introT);
    var sc = (0.32 + 0.80 * big) * (A.focal / A.CAMZ);
    var alpha = A.smooth(0.01, 0.12, introT) * (1 - prog * 0.85);
    if (alpha <= 0.01) return;
    var lift = A.smooth(0.16, 0.32, introT);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(d.x, d.y - sc * 0.55 + Math.sin(t * 1.6) * (introT < 0.2 ? 1.6 : 0.5));

    var gr = sc * (2.6 + 1.2 * big);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, gr);
    g.addColorStop(0, 'rgba(255,196,228,' + (0.38 + 0.24 * lift) + ')');
    g.addColorStop(1, 'rgba(255,196,228,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, gr, 0, TAU); ctx.fill();

    if (window.GIFTS && GIFTS.drawMini) GIFTS.drawMini(ctx, sc, lift, t);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  TREE.drawSparkle = function (ctx, t) {
    if (reveal < 0.3) { drawBaseGift(ctx, t); return; }
    var ga = (1 - prog) * A.smooth(0.3, 1, reveal);
    if (ga > 0.01) {
      ctx.globalAlpha = A.clamp(1 - prog * 2.6, 0, 1) * ga;
      for (var i = 0; i < orns.length; i++) drawOrn(ctx, orns[i], t);

      for (i = 0; i < motes.length; i++) {
        var m = motes[i];
        var my = m.y + ((t * m.sp + m.ph) % 3.2);
        if (my > TOP_Y + 0.8) my = BASE_Y + 0.3;
        var aa = m.a + t * 0.06;
        A.proj(Math.cos(aa) * m.r + A.treeX, my, Math.sin(aa) * m.r * 0.6);
        var ms = A.projS();
        var mr = Math.max(1, m.size * ms * 1.5);
        ctx.globalAlpha = (0.24 + 0.28 * Math.sin(t * 1.4 + m.ph)) * ga;
        ctx.fillStyle = m.c;
        ctx.beginPath(); ctx.arc(A.projX(), A.projY(), mr, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (prog < 0.86 && introT > 0.62) {
        ctx.save();
        ctx.globalAlpha = ga * (1 - A.smooth(0.6, 0.86, prog)) * A.smooth(0.62, 0.95, introT);
        drawHeart(ctx, t);
        ctx.restore();
      }
    }
    drawBaseGift(ctx, t);
  };

  TREE.drawnGetter = function () { return drawn; };

  /* 遮罩诊断：便于自动化验证「文字/图案区域无雪花、相接处渐变」 */
  TREE.maskInfo = function () {
    return { ready: maskOK, w: maskCv.width, h: maskCv.height, on: A.smooth(0.25, 0.90, prog) };
  };
  TREE.maskAt = function (x, y) {
    if (!maskOK || !maskCtx || !A.W || !A.H) return 1;
    var w = maskCv.width, h = maskCv.height;
    var px = Math.round(A.clamp(x / A.W, 0, 1) * (w - 1));
    var py = Math.round(A.clamp(y / A.H, 0, 1) * (h - 1));
    return maskCtx.getImageData(px, py, 1, 1).data[0] / 255;
  };
  TREE.maskCanvas = function () { return maskCv; };
})();
