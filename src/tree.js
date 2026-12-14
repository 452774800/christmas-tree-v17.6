/* ==========================================================================
   tree.js — 模块 A：分层立体粒子圣诞树 + 漫天星辰散开/聚合（WebGL 点精灵）
   · 每颗粒子保存「树体位置 p0」与「星辰目标 (u,v,depth)」，双向连续插值
   · 全部动画在顶点着色器内完成：一次 drawArrays 绘制上万粒子
   · 分层枝叶：TIERS 层，层内向上收、层间外扩、枝梢下垂
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var TAU = A.TAU;
  var TREE = window.TREE = {};

  var H_TREE = 11.8;
  var R_TREE = 4.25;
  var BASE_Y = -6.05;
  var TOP_Y = BASE_Y + H_TREE;

  var N = 0;
  var data = null;              // 交错顶点数据
  var STRIDE = 17;
  var box = null, u = {}, gl = null, progGL = null;
  var needResize = true;

  var prog = 0, target = 0, reveal = 0, bright = 1;
  var MODE = 'TREE';
  var onSettle = null, settled = false;
  var TIERS = A.mobile ? 9 : 11;
  var MAXDELAY = 0.5, SPAN = 1 - MAXDELAY;
  var drawn = 0;

  var motes = [];

  /* ---------------- 构树 ---------------- */
  function build() {
    N = A.mobile ? 6200 : 11000;
    data = new Float32Array(N * STRIDE);

    var pal = A.TREE_PAL;
    var i, o;
    for (i = 0; i < N; i++) {
      o = i * STRIDE;

      var h = 1 - Math.sqrt(Math.random());
      var tier = Math.min(TIERS - 1, Math.floor(h * TIERS));
      var q = h * TIERS - tier;
      var tierBase = tier / TIERS;
      var tierR = R_TREE * Math.pow(1 - tierBase, 0.92);
      var taper = 1 - q * 0.5;
      var isEdge = Math.random() < 0.46;
      var rf = isEdge ? 0.78 + Math.random() * 0.22
        : Math.pow(Math.random(), 0.62) * 0.92;
      var radius = tierR * taper * rf;
      var ang = Math.random() * TAU;

      var x = Math.cos(ang) * radius;
      var z = Math.sin(ang) * radius * 0.9 + A.rnd(-0.16, 0.16);
      var y = BASE_Y + tierBase * H_TREE + q * (H_TREE / TIERS) * 0.94;
      y -= Math.pow(rf, 2.4) * 0.30 * (1 - q * 0.35);

      x += A.rnd(-0.09, 0.09);
      y += A.rnd(-0.07, 0.07);
      z += A.rnd(-0.08, 0.08);

      var size = isEdge ? A.rnd(0.034, 0.078) : A.rnd(0.02, 0.044);
      var alpha = isEdge ? A.rnd(0.34, 0.8) : A.rnd(0.08, 0.22);
      /* 边缘偏珍珠白/淡粉，内部偏玫瑰粉与淡紫，形成纵深 */
      var ci = isEdge
        ? [0, 0, 1, 2, 3][(Math.random() * 5) | 0]
        : [2, 3, 4, 5, 5, 6][(Math.random() * 6) | 0];
      var isFlow = 0;

      /* 光流螺旋 */
      if (Math.random() < 0.16) {
        isFlow = 1;
        var a2 = h * TAU * 2.4 + (Math.random() < 0.5 ? 0 : Math.PI);
        var rr = tierR * taper * (0.86 + Math.random() * 0.14);
        x = Math.cos(a2) * rr;
        z = Math.sin(a2) * rr * 0.9;
        size = A.rnd(0.04, 0.07);
        alpha = A.rnd(0.38, 0.66);
        ci = 3 + ((Math.random() * 4) | 0);
        if (ci > pal.length - 1) ci = pal.length - 1;
      }

      /* 散开目标 */
      var uu, vv;
      if (h > 0.64) { uu = A.rnd(-1.02, 1.02); vv = -A.rnd(0.02, 1.02); }
      else if (h > 0.3) { uu = (Math.random() < 0.5 ? -1 : 1) * A.rnd(0.1, 1.02); vv = A.rnd(-0.95, 0.95); }
      else { uu = A.rnd(-1.02, 1.02); vv = A.rnd(0.02, 1.02); }
      if (Math.random() < 0.3) { uu = A.rnd(-1.02, 1.02); vv = A.rnd(-1.02, 1.02); }

      /* 扩散弧线方向 */
      var bx, by;
      if (h > 0.64) { bx = A.rnd(-1.4, 1.4); by = A.rnd(0.6, 2.6); }
      else if (h > 0.3) { bx = (Math.random() < 0.5 ? -1 : 1) * A.rnd(1.2, 2.8); by = A.rnd(-0.8, 0.8); }
      else { bx = A.rnd(-1.4, 1.4); by = -A.rnd(0.6, 2.2); }

      /* 枝梢亮点：少量更大更白的高光，强化轮廓 */
      if (isEdge && Math.random() < 0.07) {
        size = A.rnd(0.085, 0.135);
        alpha = A.rnd(0.78, 1.0);
        ci = Math.random() < 0.75 ? 0 : 7;
      }

      var c = A.rgb(pal[ci].c);

      data[o] = x; data[o + 1] = y; data[o + 2] = z;
      data[o + 3] = uu; data[o + 4] = vv; data[o + 5] = A.rnd(13, 40);
      data[o + 6] = c[0]; data[o + 7] = c[1]; data[o + 8] = c[2];
      data[o + 9] = bx; data[o + 10] = by;
      data[o + 11] = size;
      data[o + 12] = alpha;
      data[o + 13] = Math.random();
      data[o + 14] = 0.44 * (1 - h) + Math.random() * 0.14;
      data[o + 15] = isFlow;
      data[o + 16] = h;
    }

    /* 漂浮微粒 */
    var n = A.mobile ? 40 : 70;
    motes = [];
    for (i = 0; i < n; i++) motes.push({
      a: Math.random() * TAU,
      r: A.rnd(0.5, 3.4),
      y: A.rnd(BASE_Y + 0.2, TOP_Y - 0.6),
      sp: A.rnd(0.22, 0.6),
      size: A.rnd(0.028, 0.07),
      ph: Math.random() * TAU,
      c: ['#FFF0FA', '#F6C9E9', '#FFB6D9'][i % 3]
    });
  }

  /* ---------------- WebGL ---------------- */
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
    '  float ee = 1.0 - e;',
    '  vec3 p = aP0;',
    '  if (aF > 0.5) {',
    '    float ra = (1.0 - uProg) * 0.55 * ee;',
    '    float ca = cos(ra), sa = sin(ra);',
    '    p.xz = vec2(p.x*ca - p.z*sa, p.x*sa + p.z*ca);',
    '    p.y += sin(uTime*0.9 + aPh*6.2831) * 0.03;',
    '  }',
    '  float s1 = uFocal / aT.z;',
    '  vec3 g = vec3((aT.x * uWH.x * 0.5) / s1, (-aT.y * uWH.y * 0.5) / s1, uCamZ - aT.z);',
    '  g.xy += aB * sin(3.14159 * lt);',
    '  vec3 pos = mix(p, g, e);',
    '  float rv = smoothstep(0.0, 0.06, uReveal - aH);',
    '  float cyw = cos(uYaw), syw = sin(uYaw);',
    '  vec3 qq = vec3(pos.x*cyw + pos.z*syw, pos.y, -pos.x*syw + pos.z*cyw);',
    '  float cp = cos(uPitch), sp = sin(uPitch);',
    '  vec3 r = vec3(qq.x, qq.y*cp - qq.z*sp, qq.y*sp + qq.z*cp);',
    '  float d = uCamZ - r.z;',
    '  if (d < 4.0) d = 4.0;',
    '  float s = uFocal / d;',
    '  vec2 sc = vec2(uCenter.x + r.x * s, uCenter.y - r.y * s);',
    '  gl_Position = vec4(sc.x / uWH.x * 2.0 - 1.0, 1.0 - sc.y / uWH.y * 2.0, 0.0, 1.0);',
    '  float tw = 0.76 + 0.24 * sin(uTime * 1.7 + aPh * 39.0);',
    '  float fl = 1.0;',
    '  if (aF > 0.5 && uProg < 0.5) {',
    '    float wv = sin((aH * 3.2 - uTime * 0.62) * 6.2831 + aPh * 2.2);',
    '    fl = 0.85 + 1.7 * pow(max(0.0, wv), 8.0);',
    '  }',
    '  float starA = 1.0 + e * (0.5 * (22.0 / d) - 0.05);',
    '  float al = aA * rv * tw * fl * uBright * starA;',
    '  al *= mix(1.0, 0.72 + 0.42 * pow(max(0.0, sin(uTime * 2.3 + aPh * 17.0)), 2.0), e);',
    '  al *= clamp(1.18 - d * 0.013, 0.62, 1.06);',
    '  vA = clamp(al, 0.0, 1.0) * uAlphaMul * 0.72;',
    '  float ps = aS * s * 5.0 * uPR;',
    '  gl_PointSize = clamp(ps, 1.0 * uPR, 72.0 * uPR);',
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
    '  float a = pow(f, 2.4);',
    '  float core = pow(f, 9.0);',
    '  vec3 col = vC * (0.9 + 0.4 * core) + vec3(0.10 * core);',
    '  float alpha = a * vA;',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('[tree] shader error', gl.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  }

  var ATTR = ['aP0', 'aT', 'aC', 'aB', 'aS', 'aA', 'aPh', 'aD', 'aF', 'aH'];
  var UNIF = ['uProg', 'uSpan', 'uTime', 'uBright', 'uReveal', 'uFocal', 'uCamZ',
    'uYaw', 'uPitch', 'uPR', 'uLtOff', 'uAlphaMul', 'uCenter', 'uWH'];

  function initGL() {
    gl = A.gl;
    if (!gl) { console.warn('[tree] WebGL 不可用'); return; }

    var vs = compile(gl.VERTEX_SHADER, VS);
    var fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;

    progGL = gl.createProgram();
    gl.attachShader(progGL, vs);
    gl.attachShader(progGL, fs);
    gl.linkProgram(progGL);
    if (!gl.getProgramParameter(progGL, gl.LINK_STATUS)) {
      console.error('[tree] link error', gl.getProgramInfoLog(progGL));
      progGL = null;
      return;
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
    gl.blendFunc(gl.ONE, gl.ONE);       // 预乘 alpha 的加色叠加
    gl.clearColor(0, 0, 0, 0);
  }

  build();
  initGL();

  /* ---------------- 状态 ---------------- */
  TREE.setMode = function (m) {
    MODE = (m === 'SCATTER') ? 'SCATTER' : 'TREE';
    target = MODE === 'SCATTER' ? 1 : 0;
    settled = false;
  };
  TREE.getMode = function () { return MODE; };
  TREE.getProg = function () { return prog; };
  TREE.setBrightness = function (v) { bright = A.clamp(v, 0, 2.4); };
  TREE.replay = function () {
    reveal = 0; prog = 0; target = 0; MODE = 'TREE';
    if (onSettle) onSettle('replay');
  };
  TREE.onSettle = function (fn) { onSettle = fn; };
  TREE.count = function () { return N; };
  TREE.getReveal = function () { return reveal; };
  TREE.BASE_Y = BASE_Y;
  TREE.TOP_Y = TOP_Y;

  /* ---------------- 主绘制（WebGL） ---------------- */
  TREE.draw = function (t, dt) {
    if (reveal < 1) reveal = Math.min(1, reveal + dt * 0.42);
    var spd = 0.62;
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

    /* 拖尾：用略早的进度再画一遍 */
    if (prog > 0.015 && prog < 0.992) {
      gl.uniform1f(u.uLtOff, 0.045);
      gl.uniform1f(u.uAlphaMul, 0.3);
      gl.drawArrays(gl.POINTS, 0, N);
    }
    drawn = N;
  };

  /* ---------------- 树体光环 / 地面反光（top 层，加法） ---------------- */
  TREE.drawGlow = function (ctx, t) {
    if (reveal < 0.15 || prog > 0.95) return;
    var ga = (1 - prog) * reveal;
    ctx.globalCompositeOperation = 'lighter';

    var aura = A.softGlow('#FFBEDC');
    for (var k = 0; k < 4; k++) {
      A.proj(0, BASE_Y + 1.2 + k * 2.5, 0);
      var gs = A.projS();
      var gr = (3.2 - k * 0.62) * gs * 1.6;
      ctx.globalAlpha = 0.26 * ga;
      ctx.drawImage(aura, A.projX() - gr, A.projY() - gr * 0.9, gr * 2, gr * 1.8);
    }

    if (reveal > 0.4) {
      A.proj(0, BASE_Y - 0.1, 0);
      var bx = A.projX(), by = A.projY(), bs = A.projS();
      var rx = 4.2 * bs;
      ctx.globalAlpha = 0.3 * ga * Math.min(1, (reveal - 0.4) / 0.6);
      ctx.drawImage(A.softGlow('#FF9ED2'), bx - rx, by - rx * 0.3, rx * 2, rx * 0.6);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  /* ---------------- 树顶星与漂浮微粒（top 层，礼物之后） ---------------- */
  TREE.drawSparkle = function (ctx, t) {
    if (reveal < 0.6) return;
    ctx.globalCompositeOperation = 'lighter';

    /* 漂浮微粒 */
    if (prog < 0.75) {
      var ma = (1 - prog / 0.75) * A.smooth(0.6, 0.9, reveal);
      for (var i = 0; i < motes.length; i++) {
        var m = motes[i];
        var my = m.y + ((t * m.sp + m.ph) % 3.4);
        if (my > TOP_Y) my = BASE_Y + 0.2;
        var aa = m.a + t * 0.05;
        A.proj(Math.cos(aa) * m.r, my, Math.sin(aa) * m.r);
        var ms = A.projS();
        var mr = m.size * ms * 3.4;
        ctx.globalAlpha = (0.26 + 0.26 * Math.sin(t * 1.4 + m.ph)) * ma;
        ctx.drawImage(A.sprite(m.c), A.projX() - mr, A.projY() - mr, mr * 2, mr * 2);
      }
    }

    /* 树顶星 */
    if (prog < 0.9) {
      var ta = (1 - prog / 0.9) * A.smooth(0.72, 0.95, reveal);
      var pulse = 0.82 + 0.18 * Math.sin(t * 1.6);
      A.proj(0, TOP_Y + 0.42, 0);
      var sx = A.projX(), sy = A.projY(), ss = A.projS();
      var fr = 1.05 * ss * pulse;
      ctx.globalAlpha = 0.9 * ta;
      ctx.drawImage(A.flare('#FFF6C8'), sx - fr, sy - fr, fr * 2, fr * 2);
      var cr = 0.26 * ss;
      ctx.globalAlpha = ta;
      ctx.drawImage(A.sprite('#FFF0FA'), sx - cr, sy - cr, cr * 2, cr * 2);
      ctx.globalAlpha = 0.4 * ta * pulse;
      ctx.strokeStyle = 'rgba(255,240,200,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx - fr * 0.9, sy); ctx.lineTo(sx + fr * 0.9, sy);
      ctx.moveTo(sx, sy - fr * 0.9); ctx.lineTo(sx, sy + fr * 0.9);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  };

  TREE.drawnGetter = function () { return drawn; };
})();
