/* ==========================================================================
   tree.js — 粉色螺旋光带粒子冷杉（复刻参考图二）+ 开场礼物盒变树
   · 树体：9 层「羽毛扫掠」状粒子枝丝，内深粉外亮粉白
   · 螺旋：一条连续亮粉光带自顶盘旋到底（3.5 圈），WebGL 密点 + Canvas2D 柔光线
   · 顶饰：粉色亮片心形；树底：发光圆盘上的小礼盒
   · 开场：中央礼盒掀盖 → 光屑盘旋上升 → 自下而上长成螺旋树
   · 散开/聚合：每颗粒子保存树体位置 p0 与屏幕目标，双向插值（功能不丢失）
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var TREE = window.TREE = {};

  var H_TREE = 11.8;
  var BASE_Y = -6.05;
  var TOP_Y = BASE_Y + H_TREE;
  var NT = 9;                       // 羽毛枝层数
  var TURNS = 3.5;                  // 螺旋光带圈数
  var HW_W = 3.05;                  // 树底半宽（世界坐标）
  var INTRO_DUR = 3.6;             // 开场时长（秒）

  function R(h) { return HW_W * Math.pow(Math.max(0, 1 - h), 0.92); }
  function spiralY(q) { return BASE_Y + (1 - q) * H_TREE; }
  function spiralR(q) { return R(1 - q) * 0.99; }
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

  var PAL = ['#FFE9F7', '#FFD0EC', '#FFB6DC', '#F58FC4', '#E07BB4', '#D9A8E8', '#FFF6FC', '#FFC99C'];

  function setScatterTarget(o, h) {
    var uu, vv, bx, by;
    if (h > 0.62) { uu = A.rnd(-1.04, 1.04); vv = -A.rnd(0.0, 1.04); }
    else if (h > 0.32) { uu = (Math.random() < 0.5 ? -1 : 1) * A.rnd(0.06, 1.04); vv = A.rnd(-1.0, 1.0); }
    else { uu = A.rnd(-1.04, 1.04); vv = A.rnd(0.0, 1.04); }
    if (Math.random() < 0.34) { uu = A.rnd(-1.04, 1.04); vv = A.rnd(-1.04, 1.04); }
    if (h > 0.62) { bx = A.rnd(-1.5, 1.5); by = A.rnd(0.5, 2.6); }
    else if (h > 0.32) { bx = (Math.random() < 0.5 ? -1 : 1) * A.rnd(1.2, 2.9); by = A.rnd(-0.9, 0.9); }
    else { bx = A.rnd(-1.5, 1.5); by = -A.rnd(0.4, 2.2); }
    o[3] = uu; o[4] = vv; o[5] = A.rnd(14, 42);
    o[9] = bx; o[10] = by;
  }

  function setScatter(o, h) {
    var uu, vv, bx, by;
    if (h > 0.62) { uu = A.rnd(-1.04, 1.04); vv = -A.rnd(0.0, 1.04); }
    else if (h > 0.32) { uu = (Math.random() < 0.5 ? -1 : 1) * A.rnd(0.06, 1.04); vv = A.rnd(-1.0, 1.0); }
    else { uu = A.rnd(-1.04, 1.04); vv = A.rnd(0.0, 1.04); }
    if (Math.random() < 0.34) { uu = A.rnd(-1.04, 1.04); vv = A.rnd(-1.04, 1.04); }
    if (h > 0.62) { bx = A.rnd(-1.5, 1.5); by = A.rnd(0.5, 2.6); }
    else if (h > 0.32) { bx = (Math.random() < 0.5 ? -1 : 1) * A.rnd(1.2, 2.9); by = A.rnd(-0.9, 0.9); }
    else { bx = A.rnd(-1.5, 1.5); by = -A.rnd(0.4, 2.2); }
    data[o + 3] = uu; data[o + 4] = vv; data[o + 5] = A.rnd(14, 42);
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

  function build() {
    N = A.mobile ? 6400 : 11200;
    data = new Float32Array(N * STRIDE);
    var i, j, k, q, h, ang, r, y, p;
    var idx = 0;

    /* ---- 1) 螺旋光带：连续明亮粉带（约占 27%） ---- */
    var nSpiral = Math.round(N * 0.27);
    var sub = 2;
    var per = Math.floor(nSpiral / sub);
    for (k = 0; k < sub; k++) {
      for (j = 0; j < per && idx < N; j++, idx++) {
        q = j / per;
        h = 1 - q;
        ang = spiralA(q) + A.rnd(-0.012, 0.012) + (k - 0.5) * 0.022;
        r = spiralR(q) + A.rnd(-0.035, 0.035) + (k - 0.5) * 0.055;
        y = spiralY(q) + A.rnd(-0.032, 0.032) + (k - 0.5) * 0.05;
        p = { x: Math.cos(ang) * r, y: y, z: Math.sin(ang) * r * 0.58 };
        writeP(idx, p, A.rnd(0.036, 0.056), A.rnd(0.66, 0.94),
          Math.random() < 0.72 ? 0 : (Math.random() < 0.7 ? 1 : 6), 2, 0.40 * (1 - h) + Math.random() * 0.10);
      }
    }

    /* ---- 2) 羽毛状枝丝：每层若干条由内向外扫出的粒子丝 ---- */
    var nBody = Math.round(N * 0.61);
    var strandsPerTier = A.mobile ? 24 : 34;
    var dotsPerStrand = Math.max(6, Math.floor(nBody / (NT * strandsPerTier)));
    for (i = 0; i < NT && idx < N; i++) {
      var hL = (i + 0.42) / NT;
      var yL = BASE_Y + hL * H_TREE;
      var rL = R(hL);
      for (j = 0; j < strandsPerTier && idx < N; j++) {
        var a0 = (j / strandsPerTier) * TAU + A.rnd(-0.07, 0.07);
        var curl = A.rnd(-0.16, 0.16);
        var rise = A.rnd(0.10, 0.34);
        var maxQ = A.rnd(0.82, 1.14);
        for (k = 0; k < dotsPerStrand && idx < N; k++, idx++) {
          q = (k + Math.random() * 0.7) / dotsPerStrand * maxQ;
          if (q > 1.16) q = 1.16;
          ang = a0 + curl * q + A.rnd(-0.012, 0.012) * (0.4 + q);
          r = rL * Math.pow(q, 0.96) + A.rnd(-0.035, 0.035) * (0.3 + q * 1.4);
          y = yL + rise * q + Math.pow(q, 2) * A.rnd(-0.13, 0.13) + A.rnd(-0.045, 0.045);
          var z = Math.sin(ang) * r * 0.58;
          /* 内深外亮：靠外缘更白更大更亮 */
          var ci = Math.random() < 0.30 ? 0 :
            (Math.random() < 0.35 ? 1 : (Math.random() < 0.45 ? 2 : (Math.random() < 0.5 ? 3 : 5)));
          if (q > 0.82 && Math.random() < 0.5) ci = Math.random() < 0.6 ? 0 : 6;
          writeP(idx, { x: Math.cos(ang) * r, y: y, z: z },
            A.rnd(0.020, 0.034) + 0.020 * q,
            (0.30 + 0.74 * Math.pow(q, 1.25)) * A.rnd(0.78, 1.12),
            ci, 0, 0.42 * (1 - hL) + Math.random() * 0.14);
        }
      }
    }

    /* ---- 3) 枝梢亮点 / 体表细闪 ---- */
    while (idx < N) {
      h = Math.pow(Math.random(), 0.78);
      ang = Math.random() * TAU;
      r = R(h) * (0.86 + Math.random() * 0.20);
      y = BASE_Y + h * H_TREE + A.rnd(-0.10, 0.14);
      p = { x: Math.cos(ang) * r, y: y, z: Math.sin(ang) * r * 0.58 };
      writeP(idx, p, A.rnd(0.026, 0.062), A.rnd(0.34, 0.78),
        Math.random() < 0.72 ? 6 : (Math.random() < 0.6 ? 0 : 1), 1,
        0.42 * (1 - h) + Math.random() * 0.14);
      idx++;
    }

    /* 少量球形小灯（保留彩球质感，但极淡，不破坏图二观感） */
    orns = [];
    var nOrn = A.mobile ? 9 : 14;
    var OC = ['#FFD9EC', '#FFF0FA', '#F7D9A0', '#FFE1F2'];
    for (i = 0; i < nOrn; i++) {
      var oh = 0.15 + Math.pow(Math.random(), 0.7) * 0.74;
      var oa = A.rnd(-1.1, 1.1);
      var orr = R(oh) * A.rnd(0.80, 0.98);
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
      c: ['#FFF0FA', '#FFC6E6', '#FFFFFF'][i % 3]
    });

    /* 心形亮片（烘焙） */
    heartDust = [];
    for (i = 0; i < 150; i++) heartDust.push({
      x: A.rnd(-1, 1), y: A.rnd(-1, 1), r: A.rnd(0.5, 1.5), a: A.rnd(0.4, 1)
    });
  }

  /* ======================================================================
     二、WebGL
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
    'float easeIO(float t){ return t < 0.5 ? 4.0*t*t*t : 1.0 - pow(-2.0*t+2.0, 3.0)*0.5; }',
    'void main(){',
    '  float lt = clamp((uProg - aD) / uSpan - uLtOff, 0.0, 1.0);',
    '  float e = easeIO(lt);',
    /* 开场：粒子从盒口盘旋上升到树上的最终位置 */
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
    '    fl = 0.58 + 1.02 * pow(max(0.0, wv), 6.0);',
    '  } else if (aF > 0.5) {',
    '    fl = 0.72 + 0.9 * pow(max(0.0, sin(uTime * 1.15 + ph * 3.7)), 8.0);',
    '  } else {',
    '    fl = 0.82 + 0.34 * pow(max(0.0, sin(uTime * 0.9 + ph * 4.1)), 6.0);',
    '  }',
    '  float starA = 1.0 + e * (0.46 * (22.0 / d) + 0.02);',
    '  float al = aA * rv * tw * fl * uBright * starA * mix(1.0, 0.60, e);',
    '  al *= mix(0.02, 1.0, ie);',
    '  al *= mix(1.0, 0.66 + 0.5 * pow(max(0.0, sin(uTime * 2.1 + ph * 2.7)), 2.0), e);',
    '  al *= clamp(1.16 - d * 0.012, 0.66, 1.05);',
    '  vA = clamp(al, 0.0, 1.0) * uAlphaMul;',
    '  float ps = aS * s * 3.9 * uPR * (1.0 - e * 0.46) * (0.55 + 0.45 * ie);',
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
      console.error('[tree] shader', gl.getShaderInfoLog(sh)); return null;
    }
    return sh;
  }

  var ATTR = ['aP0', 'aT', 'aC', 'aB', 'aS', 'aA', 'aPh', 'aD', 'aF', 'aH'];
  var UNIF = ['uProg', 'uSpan', 'uTime', 'uBright', 'uReveal', 'uFocal', 'uCamZ',
    'uYaw', 'uPitch', 'uPR', 'uLtOff', 'uAlphaMul', 'uCenter', 'uWH', 'uTreeX', 'uIntroT'];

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
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.clearColor(0, 0, 0, 0);
  }

  build();
  initGL();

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
  TREE._tiers = function () { return []; };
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
     四、树体背后的粉雾（bg 层，与背景同帧刷新）
     ====================================================================== */
  TREE.drawBody = function (ctx, t) {
    if (!window.STARS || !STARS.tookFrame) return;
    if (reveal < 0.02 || prog > 0.9) return;
    A.proj(A.treeX, BASE_Y + H_TREE * 0.44, 0);
    var gy = A.projY(), s = A.projS();
    var gr = 4.6 * s;
    var ga = (1 - prog * 0.9) * Math.min(1, reveal * 1.5);
    ctx.globalCompositeOperation = 'lighter';
    var aura = ctx.createRadialGradient(A.projX(), gy, 0, A.projX(), gy, gr);
    aura.addColorStop(0, 'rgba(255,150,208,' + (0.085 * ga) + ')');
    aura.addColorStop(0.44, 'rgba(190,100,190,' + (0.045 * ga) + ')');
    aura.addColorStop(1, 'rgba(120,60,150,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(A.projX() - gr, gy - gr, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over';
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
    gl.drawArrays(gl.POINTS, 0, N);

    if (prog > 0.015 && prog < 0.992) {
      gl.uniform1f(u.uLtOff, 0.05);
      gl.uniform1f(u.uAlphaMul, 0.28);
      gl.drawArrays(gl.POINTS, 0, N);
    }
    drawn = N;
  };

  /* ======================================================================
     六、连续螺旋光带（Canvas2D 柔光曲线，随视角转动）
     ====================================================================== */
  TREE.drawSpiral = function (ctx, t) {
    if (introOn && introT < 0.30) return;
    var ga = (1 - prog) * A.smooth(0.62, 1.0, introT);
    if (ga <= 0.01) return;
    /* 自下而上"画"出来 */
    var visible = A.smooth(0.55, 1.0, introT);
    var steps = A.mobile ? 260 : 400;
    var from = 1 - visible;   // q 从 1（底）到 from（当前画到的高度）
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
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    var passes = [
      { w: 10, a: 0.062, c: 'rgba(255,140,205,' },
      { w: 3.8, a: 0.105, c: 'rgba(255,182,226,' },
      { w: 1.1, a: 0.16, c: 'rgba(255,226,246,' }
    ];
    var pulse = 0.82 + 0.18 * Math.sin(t * 0.9);
    for (var k = 0; k < passes.length; k++) {
      var ps = passes[k];
      ctx.strokeStyle = ps.c + (ps.a * ga * pulse).toFixed(3) + ')';
      ctx.lineWidth = ps.w;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  };

  /* ======================================================================
     七、心形顶饰 / 小灯 / 漂浮微粒 / 树底小礼盒
     ====================================================================== */
  function heartPath(ctx, x, y, R) {
    ctx.beginPath();
    ctx.moveTo(x, y + R * 0.92);
    ctx.bezierCurveTo(x - R * 1.36, y + R * 0.10, x - R * 0.92, y - R * 1.02, x, y - R * 0.36);
    ctx.bezierCurveTo(x + R * 0.92, y - R * 1.02, x + R * 1.36, y + R * 0.10, x, y + R * 0.92);
    ctx.closePath();
  }

  function drawHeart(ctx, t) {
    A.proj(A.treeX, TOP_Y + 0.48, 0);
    var sx = A.projX(), sy = A.projY(), s = A.projS();
    var R = 0.50 * s * (0.94 + 0.06 * Math.sin(t * 1.4));
    if (R < 1) return;

    ctx.globalCompositeOperation = 'lighter';
    var gr = R * 4.0;
    var g = ctx.createRadialGradient(sx, sy, 0, sx, sy, gr);
    g.addColorStop(0, 'rgba(255,170,220,0.34)');
    g.addColorStop(0.4, 'rgba(255,130,200,0.10)');
    g.addColorStop(1, 'rgba(255,110,190,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - gr, sy - gr, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over';

    heartPath(ctx, sx, sy, R);
    var hg = ctx.createLinearGradient(sx - R, sy - R, sx + R, sy + R);
    hg.addColorStop(0, '#FFE3F3');
    hg.addColorStop(0.38, '#F79BD0');
    hg.addColorStop(0.72, '#D9609F');
    hg.addColorStop(1, '#FFC8E8');
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,245,0.72)';
    ctx.lineWidth = Math.max(0.6, R * 0.055);
    ctx.stroke();

    /* 亮片颗粒 */
    ctx.save();
    heartPath(ctx, sx, sy, R * 0.96);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < heartDust.length; i++) {
      var d = heartDust[i];
      var tw = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
      ctx.globalAlpha = d.a * tw * 0.75;
      ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : '#FFD9F0';
      ctx.beginPath();
      ctx.arc(sx + d.x * R, sy + d.y * R, Math.max(0.35, d.r * R / 22), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawOrn(ctx, o, t) {
    A.proj(o.x + A.treeX, o.y, o.z);
    var sx = A.projX(), sy = A.projY(), s = A.projS();
    var r = o.r * s;
    if (r < 0.5) return;
    var pulse = 0.8 + 0.2 * Math.sin(t * 1.5 + o.ph);
    ctx.globalCompositeOperation = 'lighter';
    var gr = r * 3.2;
    ctx.globalAlpha = 0.24 * pulse;
    ctx.drawImage(A.softGlow(o.c), sx - gr, sy - gr, gr * 2, gr * 2);
    ctx.globalAlpha = 0.72 * pulse;
    ctx.drawImage(A.sprite('#FFFFFF'), sx - r, sy - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /* 树底圆盘中央的小礼盒（开场时放大掀盖，之后留一枚小盒） */
  function drawBaseGift(ctx, t) {
    var d = window.STARS && STARS.diskGeom ? STARS.diskGeom() : null;
    if (!d) return;
    /* 开场：盒子在盘心放大；结束后收成小盒 */
    var big = 1 - A.smooth(0.34, 0.78, introT);
    var sc = (0.22 + 0.74 * big) * (A.focal / A.CAMZ);
    var alpha = A.smooth(0.01, 0.12, introT) * (1 - prog * 0.85);
    if (alpha <= 0.01) return;
    var lift = A.smooth(0.16, 0.32, introT);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(d.x, d.y - sc * 0.55 + Math.sin(t * 1.6) * (introT < 0.2 ? 1.6 : 0.5));

    /* 柔光 */
    ctx.globalCompositeOperation = 'lighter';
    var gr = sc * (3.0 + 1.4 * big);
    ctx.globalAlpha = alpha * (0.28 + 0.32 * lift);
    ctx.drawImage(A.softGlow('#FFB6DC'), -gr, -gr, gr * 2, gr * 2);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;

    if (window.GIFTS && GIFTS.drawMini) {
      GIFTS.drawMini(ctx, sc, lift, t);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  TREE.drawSparkle = function (ctx, t) {
    if (reveal < 0.3) { drawBaseGift(ctx, t); return; }
    var ga = (1 - prog) * A.smooth(0.3, 1, reveal);
    if (ga > 0.01) {
      var gorn = A.clamp(1 - prog * 2.6, 0, 1) * ga;
      ctx.globalAlpha = gorn;
      for (var i = 0; i < orns.length; i++) drawOrn(ctx, orns[i], t);

      ctx.globalCompositeOperation = 'lighter';
      for (i = 0; i < motes.length; i++) {
        var m = motes[i];
        var my = m.y + ((t * m.sp + m.ph) % 3.2);
        if (my > TOP_Y + 0.8) my = BASE_Y + 0.3;
        var aa = m.a + t * 0.06;
        A.proj(Math.cos(aa) * m.r + A.treeX, my, Math.sin(aa) * m.r * 0.6);
        var ms = A.projS();
        var mr = Math.max(1, m.size * ms * 1.6);
        ctx.globalAlpha = (0.18 + 0.22 * Math.sin(t * 1.4 + m.ph)) * ga;
        ctx.drawImage(A.sprite(m.c), A.projX() - mr, A.projY() - mr, mr * 2, mr * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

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
})();
