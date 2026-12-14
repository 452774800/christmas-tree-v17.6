/* ==========================================================================
   gesture.js — MediaPipe 手势操控（按需加载，失败自动降级）
   张掌 → 散开星辰 · 握拳 → 聚合成树 · 捏合 → 重播
   ========================================================================== */
(function () {
  'use strict';

  var GESTURE = window.GESTURE = {};
  var state = 'off';
  var stream = null, landmarker = null, lvt = -1, lastDetect = 0;
  var pinchCool = 0, previewOn = false;
  var el = {};
  var stableMode = 0, stableCount = 0;
  var lastSeen = 0;   // 最近一次识别到手的时间，用于预览状态显示

  function say(msg, ms) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(say._t);
    say._t = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2600);
  }

  var previewLM = null, previewKind = '', previewOpen = 0;
  var LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

  function drawPreview() {
    var g = el.cam.getContext('2d');
    (function loop() {
      if (!previewOn) return;
      var W = el.cam.width, H = el.cam.height;
      g.clearRect(0, 0, W, H);
      if (el.video.readyState >= 2) {
        g.save();
        /* 镜像：与 CSS 上的镜像一致，让骨骼点对准手 */
        g.translate(W, 0); g.scale(-1, 1);
        g.drawImage(el.video, 0, 0, W, H);
        g.restore();
      }
      /* 手部骨骼 + 识别状态：让手势操控可见 */
      if (previewLM && performance.now() - lastSeen < 900) {
        g.save();
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.lineWidth = 1.6;
        g.beginPath();
        for (var i = 0; i < LINKS.length; i++) {
          var a = previewLM[LINKS[i][0]], b = previewLM[LINKS[i][1]];
          g.moveTo(a.x * W, a.y * H); g.lineTo(b.x * W, b.y * H);
        }
        g.stroke();
        g.fillStyle = previewKind === 'open' ? '#7CFFB2' :
          (previewKind === 'fist' ? '#FFD67C' : '#FF9FC8');
        for (var j = 0; j < previewLM.length; j++) {
          g.beginPath();
          g.arc(previewLM[j].x * W, previewLM[j].y * H, j % 4 === 0 ? 3.2 : 2, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
      /* 状态条 */
      g.save();
      g.fillStyle = 'rgba(18,10,28,0.62)';
      g.fillRect(0, H - 22, W, 22);
      g.font = '12px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#FFFFFF';
      var label = (performance.now() - lastSeen > 900) ? '未检测到手 · 把手放进画面' :
        (previewKind === 'open' ? '张开手掌 → 散开' :
          (previewKind === 'fist' ? '握拳 → 聚合' :
            (previewKind === 'pinch' ? '捏合 → 重播' : '调整手势…')));
      g.fillText(label + '  (' + previewOpen.toFixed(2) + ')', W / 2, H - 11);
      g.restore();
      requestAnimationFrame(loop);
    })();
  }

  function disable(quiet) {
    state = 'off';
    previewOn = false;
    if (el.preview) el.preview.classList.remove('show');
    if (el.btn) el.btn.classList.remove('gesture-on');
    if (stream) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
      stream = null;
    }
    try { el.video.srcObject = null; } catch (e) { }
    if (!quiet) say('手势控制已关闭');
  }

  /* 本地打包优先，境外 CDN 仅作回退：国内网络下也能启用手势 */
  var ESM_URLS = [
    './vendor/mediapipe/tasks-vision.esm.js',
    'https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.3/+esm',
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/+esm',
    'https://fastly.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/+esm'
  ];
  var WASM_BASES = [
    './vendor/mediapipe/wasm',
    'https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.3/wasm',
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm'
  ];
  var MODEL_URLS = [
    './vendor/mediapipe/hand_landmarker.task',
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    'https://cdn.jsdmirror.com/npm/@mediapipe/tasks-vision@0.10.3/wasm/hand_landmarker.task'
  ];

  function loadVision() {
    var i = 0;
    function next() {
      if (i >= ESM_URLS.length) return Promise.reject(new Error('vision esm unavailable'));
      var url = ESM_URLS[i++];
      return import(url).catch(next);
    }
    return next();
  }

  function createLandmarker(mod) {
    var bi = 0;
    function tryBase() {
      if (bi >= WASM_BASES.length) return Promise.reject(new Error('wasm unavailable'));
      var base = WASM_BASES[bi++];
      return mod.FilesetResolver.forVisionTasks(base).then(function (fileset) {
        var mi = 0;
        function tryModel() {
          if (mi >= MODEL_URLS.length) return Promise.reject(new Error('model unavailable'));
          var model = MODEL_URLS[mi++];
          var make = function (delegate) {
            return mod.HandLandmarker.createFromOptions(fileset, {
              baseOptions: { modelAssetPath: model, delegate: delegate },
              runningMode: 'VIDEO',
              numHands: 1
            });
          };
          return make('GPU').catch(function () { return make('CPU'); })
            .catch(tryModel);
        }
        return tryModel();
      }).catch(tryBase);
    }
    return tryBase();
  }

  function enable() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say('当前环境不支持摄像头（需 HTTPS 或 localhost）', 4200);
      return;
    }
    state = 'loading';
    say('正在启动摄像头与手势模型…', 9000);

    navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      audio: false
    }).then(function (s) {
      stream = s;
      el.video.srcObject = s;
      return el.video.play().catch(function () { });
    }).then(function () {
      previewOn = true;
      el.preview.classList.add('show');
      drawPreview();
      return loadVision();
    }).then(function (mod) {
      return createLandmarker(mod);
    }).then(function (lm) {
      landmarker = lm;
      if (state !== 'loading') return;
      state = 'live';
      el.btn.classList.add('gesture-on');
      say('手势已开启：张掌散开 · 握拳聚合 · 捏合重播', 4200);
      loop();
    }).catch(function (e) {
      console.warn('[gesture] init failed', e);
      var n = (e && e.name) || '';
      if (n === 'NotAllowedError' || n === 'SecurityError') say('摄像头权限被拒绝，可在地址栏图标里允许', 4600);
      else if (n === 'NotFoundError' || n === 'DevicesNotFoundError') say('未找到摄像头，可继续用按钮/键盘控制', 4200);
      else say('手势模型加载失败（网络问题），已降级为按钮/键盘控制', 5000);
      disable(true);
      state = 'error';
    });
  }

  function loop() {
    if (loop._running) return;
    loop._running = true;
    requestAnimationFrame(tick);
  }
  /* 分析手部关键点 → {ext平均伸展, extended伸指数, pinch捏合距, want意图}
     抽取成纯函数，便于用合成关键点测试阈值。 */
  function analyze(lm) {
    var wrist = lm[0], thumb = lm[4];
    var palm = Math.max(0.02, Math.hypot(lm[9].x - wrist.x, lm[9].y - wrist.y));
    var tips = [8, 12, 16, 20], ext = 0, extended = 0;
    for (var ti = 0; ti < tips.length; ti++) {
      var d = Math.hypot(lm[tips[ti]].x - wrist.x, lm[tips[ti]].y - wrist.y) / palm;
      ext += d;
      if (d > 1.55) extended++;
    }
    ext /= 4;
    var pinch = Math.hypot(thumb.x - lm[8].x, thumb.y - lm[8].y) / palm;
    /* 优先级：握拳 > 捏合 > 张掌。
       捏合时食指贴上拇指会拉低平均值，若不先判会被当成张掌；
       握拳时拇指食指也靠近，但 extended 很低，先判握拳即可区分。 */
    var want = 0, kind = '';
    if (ext < 1.30 && extended <= 1) { want = -1; kind = 'fist'; }
    else if (pinch < 0.40 && extended >= 2) { want = 2; kind = 'pinch'; }
    else if (ext > 1.72 && extended >= 3) { want = 1; kind = 'open'; }
    return { ext: ext, extended: extended, pinch: pinch, want: want, kind: kind };
  }

  function applyWant(want, kind, now) {
    if (want === 2) {
      if (now <= pinchCool) return;
      pinchCool = now + 2600;
      window.__TREE__.replay();
      say('✧ 重播动画');
      return;
    }
    if (want === 0) { stableCount = 0; return; }
    if (want === stableMode) {
      if (++stableCount === 2) {
        if (want === 1 && window.__TREE__.getMode() !== 'SCATTER') {
          window.__TREE__.setMode('SCATTER'); say('张开手掌 · 星河散开');
        } else if (want === -1 && window.__TREE__.getMode() !== 'TREE') {
          window.__TREE__.setMode('TREE'); say('握拳 · 星辰聚合');
        }
      }
    } else { stableMode = want; stableCount = 1; }
  }

  function tick() {
    requestAnimationFrame(tick);
    if (state !== 'live' || !landmarker) { loop._running = false; return; }
    if (el.video.readyState < 2) return;
    var now = performance.now();
    if (now - lastDetect < 55) return;
    lastDetect = now;
    if (el.video.currentTime === lvt) return;
    lvt = el.video.currentTime;

    var res;
    try { res = landmarker.detectForVideo(el.video, now); } catch (e) { return; }
    if (!res || !res.landmarks || !res.landmarks.length) return;

    var lm = res.landmarks[0];
    previewLM = lm;
    lastSeen = now;
    var middle = lm[12];
    if (window.__PARALLAX__) window.__PARALLAX__(1 - (lm[0].x + middle.x) / 2, (lm[0].y + middle.y) / 2);

    var r = analyze(lm);
    previewOpen = r.ext;
    previewKind = r.kind || (r.ext > 1.5 ? 'open?' : (r.ext < 1.45 ? 'fist?' : ''));
    applyWant(r.want, r.kind, now);
  }

  GESTURE.init = function () {
    el.btn = document.getElementById('v176-gesture');
    el.toast = document.getElementById('gesture-toast');
    el.preview = document.getElementById('gesture-preview');
    el.cam = document.getElementById('gesture-cam');
    el.video = document.getElementById('gesture-video');
    if (!el.btn || !el.video) return;

    el.btn.onclick = function () {
      if (state === 'live' || state === 'loading') disable();
      else enable();
    };
    window.addEventListener('pagehide', function () { disable(true); });
  };

  GESTURE.enable = enable;
  GESTURE.disable = disable;
  GESTURE.getState = function () { return state; };
  /* 调试：合成关键点验证识别判定（open / fist / pinch） */
  GESTURE.analyze = analyze;
  GESTURE.feed = function (lm, times) {
    var r = analyze(lm);
    previewLM = lm; previewOpen = r.ext; previewKind = r.kind;
    lastSeen = performance.now();
    for (var i = 0; i < (times || 2); i++) applyWant(r.want, r.kind, performance.now());
    return r;
  };
})();
