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

  function say(msg, ms) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(say._t);
    say._t = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2600);
  }

  function drawPreview() {
    var g = el.cam.getContext('2d');
    (function loop() {
      if (!previewOn) return;
      if (el.video.readyState >= 2) {
        g.drawImage(el.video, 0, 0, el.cam.width, el.cam.height);
        /* 镜像由 CSS 处理；叠一层柔光提升可读性 */
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = 'rgba(255,143,197,0.05)';
        g.fillRect(0, 0, el.cam.width, el.cam.height);
        g.globalCompositeOperation = 'source-over';
      }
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
    var wrist = lm[0], thumb = lm[4], index = lm[8], middle = lm[12];
    var palmX = 1 - (wrist.x + middle.x) / 2;
    var palmY = (wrist.y + middle.y) / 2;
    if (window.__PARALLAX__) window.__PARALLAX__(palmX, palmY);

    var pinch = Math.hypot(thumb.x - index.x, thumb.y - index.y);
    var open = (Math.hypot(lm[8].x - wrist.x, lm[8].y - wrist.y) +
      Math.hypot(lm[12].x - wrist.x, lm[12].y - wrist.y) +
      Math.hypot(lm[16].x - wrist.x, lm[16].y - wrist.y) +
      Math.hypot(lm[20].x - wrist.x, lm[20].y - wrist.y)) / 4;

    if (pinch < 0.075 && now > pinchCool) {
      pinchCool = now + 2200;
      window.__TREE__.replay();
      say('✧ 重播动画');
      return;
    }

    var want = open > 0.44 ? 1 : (open < 0.30 ? -1 : 0);
    if (want === 0) { stableCount = 0; return; }
    if (want === stableMode) {
      if (++stableCount === 2) {
        if (want === 1 && window.__TREE__.getMode() !== 'SCATTER') {
          window.__TREE__.setMode('SCATTER');
          say('张开手掌 · 星河散开');
        } else if (want === -1 && window.__TREE__.getMode() !== 'TREE') {
          window.__TREE__.setMode('TREE');
          say('握拳 · 星辰聚合');
        }
      }
    } else {
      stableMode = want;
      stableCount = 0;
    }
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
})();
