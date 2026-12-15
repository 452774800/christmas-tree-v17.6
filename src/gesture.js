/* ==========================================================================
   gesture.js — MediaPipe 手势操控（本地依赖优先，失败自动降级 / 自愈）
   握拳 → 聚合 · 张掌 → 散开 · 双指并拢 → 打开礼盒照片
   手掌右挥 → 下一个礼物（左挥上一个）· 捏合 → 重播
   v27 修复：隐藏 video 停止解码、detect 异常被静默吞掉、重复 rAF 链、
   开场期间意图被丢弃、判定阈值过严、预览双重镜像、GPU delegate 不稳。
   v28 参照视频姿势：新增双指并拢与挥手切换，握拳仍为聚合手势。
   ========================================================================== */
(function () {
  'use strict';

  var GESTURE = window.GESTURE = {};
  var state = 'off';
  var stream = null, landmarker = null, lvt = -1, lastDetect = 0;
  var pinchCool = 0, previewOn = false;
  var el = {};
  var stableMode = 0, stableCount = 0;
  var lastSeen = 0;
  var lastTs = 0, detectErrors = 0, lastError = '', rebuilding = false, enableAt = 0;
  var visionMod = null, fileset = null, modelPath = null, delegation = 'CPU';
  var pendingMode = null, pendingLabel = '';
  var diag = { camera: false, model: '', frames: 0, hands: 0, errors: 0 };
  var lastKind = '';
  var swipeHist = [], swipeCool = 0, swipeSuppressUntil = 0, lastSwipe = 0, twoCool = 0;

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
      /* canvas 在 CSS 里已整体 scaleX(-1)，这里不能再镜像一次，否则骨骼与画面反向 */
      if (el.video.readyState >= 2 && el.video.videoWidth) {
        g.drawImage(el.video, 0, 0, W, H);
      }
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
          (previewKind === 'fist' ? '#FFD67C' :
            (previewKind === 'two' ? '#9FD8FF' : '#FF9FC8'));
        for (var j = 0; j < previewLM.length; j++) {
          g.beginPath();
          g.arc(previewLM[j].x * W, previewLM[j].y * H, j % 4 === 0 ? 3.2 : 2, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
      g.save();
      g.fillStyle = 'rgba(18,10,28,0.66)';
      g.fillRect(0, H - 22, W, 22);
      g.font = '12px system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#FFFFFF';
      var label;
      if (state === 'loading') label = '模型加载中…';
      else if (state !== 'live') label = '手势未开启';
      else if (performance.now() - lastSeen > 900) label = '未检测到手 · 把手放进画面';
      else label = previewKind === 'open' ? '张开手掌 → 散开' :
        (previewKind === 'fist' ? '握拳 → 聚合' :
          (previewKind === 'two' ? '双指并拢 → 开照片' :
            (previewKind === 'pinch' ? '捏合 → 重播' : '调整手势…')));
      var head = state === 'live' ? '● ' : (state === 'loading' ? '… ' : '○ ');
      g.fillText(head + label + '  (' + previewOpen.toFixed(2) + ')', W / 2, H - 11);
      g.restore();
      requestAnimationFrame(loop);
    })();
  }

  function disable(quiet) {
    state = 'off';
    previewOn = false;
    if (el.preview) {
      el.preview.classList.remove('show', 'gesture-live', 'gesture-err');
    }
    if (el.btn) el.btn.classList.remove('gesture-on');
    if (stream) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { } });
      stream = null;
    }
    try { el.video.srcObject = null; } catch (e) { }
    diag.camera = false;
    pendingMode = null;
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
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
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

  function saveRefs(mod, fs, model, del) {
    visionMod = mod; fileset = fs; modelPath = model; delegation = del;
    diag.model = model + ' / ' + del;
  }

  function createLandmarker(mod) {
    var bi = 0;
    function tryBase() {
      if (bi >= WASM_BASES.length) return Promise.reject(new Error('wasm unavailable'));
      var base = WASM_BASES[bi++];
      return mod.FilesetResolver.forVisionTasks(base).then(function (fs) {
        var mi = 0;
        function tryModel() {
          if (mi >= MODEL_URLS.length) return Promise.reject(new Error('model unavailable'));
          var model = MODEL_URLS[mi++];
          var make = function (del) {
            return mod.HandLandmarker.createFromOptions(fs, {
              baseOptions: { modelAssetPath: model, delegate: del },
              runningMode: 'VIDEO',
              numHands: 1
            });
          };
          /* CPU 优先：GPU delegate 在部分驱动/无头环境能创建成功但 detect 会持续抛错 */
          return make('CPU').then(function (lm) { saveRefs(mod, fs, model, 'CPU'); return lm; })
            .catch(function () {
              return make('GPU').then(function (lm) { saveRefs(mod, fs, model, 'GPU'); return lm; })
                .catch(tryModel);
            });
        }
        return tryModel();
      }).catch(tryBase);
    }
    return tryBase();
  }

  /* detect 连续失败时重建（CPU），并把 rAF 链重新拉起来 */
  function rebuild() {
    if (rebuilding || !visionMod || !fileset || !modelPath) return;
    rebuilding = true;
    var old = landmarker;
    landmarker = null;
    try { if (old && old.close) old.close(); } catch (e) { }
    visionMod.HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
      runningMode: 'VIDEO', numHands: 1
    }).then(function (lm) {
      landmarker = lm; delegation = 'CPU';
      detectErrors = 0; lastTs = 0; lvt = -1; rebuilding = false;
      diag.model = modelPath + ' / CPU (rebuilt)';
      if (state === 'live') { say('手势识别已自动恢复', 3000); loop(); }
    }).catch(function (e) {
      rebuilding = false;
      lastError = String((e && e.message) || e);
      console.warn('[gesture] rebuild failed', e);
      say('手势识别恢复失败，可继续用按钮 / 键盘控制', 4600);
      if (el.preview) el.preview.classList.add('gesture-err');
    });
  }

  function enable() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      say('当前环境不支持摄像头（需 HTTPS 或 localhost）', 4200);
      return;
    }
    state = 'loading';
    enableAt = performance.now();
    detectErrors = 0; lastTs = 0; lvt = -1;
    pendingMode = null;
    say('正在启动摄像头…', 9000);

    navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
      audio: false
    }).then(function (s) {
      stream = s;
      diag.camera = true;
      el.video.srcObject = s;
      return el.video.play().catch(function () { });
    }).then(function () {
      previewOn = true;
      el.preview.classList.add('show');
      el.preview.classList.remove('gesture-err');
      drawPreview();
      say('摄像头已开启，正在加载手势模型…', 9000);
      return loadVision();
    }).then(function (mod) {
      return createLandmarker(mod);
    }).then(function (lm) {
      landmarker = lm;
      if (state !== 'loading') return;
      state = 'live';
      el.btn.classList.add('gesture-on');
      el.preview.classList.add('gesture-live');
      say('手势已开启：握拳聚合 · 张掌散开 · 双指并拢开照片 · 右挥切礼物', 4600);
      loop();
    }).catch(function (e) {
      console.warn('[gesture] init failed', e);
      lastError = String((e && e.message) || e);
      var n = (e && e.name) || '';
      if (n === 'NotAllowedError' || n === 'SecurityError') say('摄像头权限被拒绝，请在地址栏图标里允许后重试', 4600);
      else if (n === 'NotFoundError' || n === 'DevicesNotFoundError') say('未找到摄像头，可继续用按钮 / 键盘控制', 4200);
      else say('手势模型加载失败（' + lastError.slice(0, 40) + '），已降级为按钮 / 键盘控制', 5000);
      disable(true);
      state = 'error';
      if (el.preview) el.preview.classList.add('gesture-err');
    });
  }

  function loop() {
    if (loop._running) return;
    loop._running = true;
    requestAnimationFrame(tick);
  }

  /* 分析手部关键点 → {ext 平均伸展, extended 伸指数, pinch 捏合距,
     twoGap 食中指间距, want 意图}
     用「手掌尺寸」归一化，手离镜头远近不影响判定；带轻微滞回防止抖动。
     v28 参照视频的手势姿势：握拳聚合、双指并拢开照片、张掌散开。 */
  function analyze(lm) {
    var wrist = lm[0], thumb = lm[4];
    var palm = Math.max(0.02, Math.hypot(lm[9].x - wrist.x, lm[9].y - wrist.y));
    var tips = [8, 12, 16, 20], ext = 0, extended = 0, ds = [];
    for (var ti = 0; ti < tips.length; ti++) {
      var d = Math.hypot(lm[tips[ti]].x - wrist.x, lm[tips[ti]].y - wrist.y) / palm;
      ds.push(d); ext += d;
      if (d > 1.45) extended++;
    }
    ext /= 4;
    var pinch = Math.hypot(thumb.x - lm[8].x, thumb.y - lm[8].y) / palm;
    /* 双指并拢：食指(8)与中指(12)同时伸直且指尖靠拢，无名指/小指收起，
       拇指不贴食指（与捏合区分），也不会把四指张开的张掌误判进来 */
    var twoGap = Math.hypot(lm[8].x - lm[12].x, lm[8].y - lm[12].y) / palm;
    var twoUp = ds[0] > 1.58 && ds[1] > 1.58;
    var othersBent = ds[2] < 1.52 && ds[3] < 1.52;
    var hyst = (lastKind === 'open' || lastKind === 'fist') ? 0.09 : 0;
    /* 优先级：握拳 > 双指并拢 > 捏合 > 张掌 */
    var want = 0, kind = '';
    /* 握拳必须四指都收起：只用平均伸展度会把「双指伸直 + 两指弯曲」误吞成握拳 */
    var allBent = ds[0] < 1.45 && ds[1] < 1.45 && ds[2] < 1.45 && ds[3] < 1.45;
    if (allBent && ext < 1.45 + hyst) { want = -1; kind = 'fist'; }
    else if (twoUp && othersBent && twoGap < 0.50 && pinch > 0.62) { want = 3; kind = 'two'; }
    else if (pinch < 0.46 && extended >= 2 && ext > 1.32) { want = 2; kind = 'pinch'; }
    else if (ext > 1.58 - hyst && extended >= 2) { want = 1; kind = 'open'; }
    lastKind = kind;
    return { ext: ext, extended: extended, pinch: pinch, twoGap: twoGap, want: want, kind: kind };
  }

  /* 手掌平移 → 切换礼物：保留最近 650ms 轨迹，要求水平位移明显且远大于垂直位移。
     前置摄像头原始帧没有镜像，而预览小窗用了 scaleX(-1)，
     所以「屏幕上向右」对应原始帧 x 减小，这里统一换算成屏幕方向。 */
  function trackSwipe(lm, now) {
    var cx = (lm[0].x + lm[9].x) / 2;
    var cy = (lm[0].y + lm[9].y) / 2;
    swipeHist.push({ x: cx, y: cy, t: now });
    while (swipeHist.length && now - swipeHist[0].t > 650) swipeHist.shift();
    if (swipeHist.length < 4) return 0;
    var a = swipeHist[0], b = swipeHist[swipeHist.length - 1];
    if (b.t - a.t < 120) return 0;
    var dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dx) < 0.14 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
    if (now - swipeCool < 950) return 0;
    swipeCool = now;
    swipeSuppressUntil = now + 600;
    swipeHist.length = 0;
    lastSwipe = -dx > 0 ? 1 : -1;   // 1 = 屏幕向右（下一个），-1 = 向左（上一个）
    return lastSwipe;
  }

  function isIntro() {
    return !!(window.__TREE__ && window.__TREE__.isIntro && window.__TREE__.isIntro());
  }

  function commit(m, label) {
    /* 开场动画期间主场景会拒绝切换：先记下意图，开场结束后自动兑现 */
    if (isIntro()) { pendingMode = m; pendingLabel = label; return; }
    if (window.PHOTOS && window.PHOTOS.isOpen && window.PHOTOS.isOpen()) return;
    var cur = window.__TREE__ ? window.__TREE__.getMode() : '';
    if (m === 'SCATTER' && cur !== 'SCATTER') { window.__TREE__.setMode('SCATTER'); say(label); }
    else if (m === 'TREE' && cur !== 'TREE') { window.__TREE__.setMode('TREE'); say(label); }
  }

  function applyWant(want, kind, now) {
    /* 挥手切换礼物后的短时间内不再判定手型，避免移动中张掌误触发散开 */
    if (now < swipeSuppressUntil) { stableCount = 0; return; }
    if (want === 2) {
      if (now <= pinchCool) return;
      pinchCool = now + 2600;
      if (window.__TREE__) window.__TREE__.replay();
      say('✧ 重播动画');
      return;
    }
    if (want === 0) { stableCount = 0; return; }
    if (want === stableMode) {
      if (++stableCount === 2) {
        if (want === 1) commit('SCATTER', '张开手掌 · 星河散开');
        else if (want === -1) commit('TREE', '握拳 · 星辰聚合');
        else if (want === 3 && now > twoCool) {
          twoCool = now + 2600;
          if (window.GIFTS && window.GIFTS.gestureOpen) {
            var r = window.GIFTS.gestureOpen();
            say('双指并拢 · 打开第 ' + (r.index + 1) + ' 个礼物的照片' +
              (r.pending ? '（散开中…）' : ''), 2600);
          }
        }
      }
    } else { stableMode = want; stableCount = 1; }
  }

  function tick() {
    /* 非 live 直接结束 rAF 链，避免重复开启时叠出两条链（同一时间戳会被 MediaPipe 拒绝） */
    if (state !== 'live' || !landmarker || rebuilding) { loop._running = false; return; }
    requestAnimationFrame(tick);

    if (pendingMode && !isIntro()) {
      var m = pendingMode, lb = pendingLabel;
      pendingMode = null;
      commit(m, lb);
    }

    if (el.video.readyState < 2 || !el.video.videoWidth) return;
    var now = performance.now();
    if (now - lastDetect < 50) return;
    if (el.video.currentTime === lvt) return;
    lastDetect = now;
    lvt = el.video.currentTime;

    /* 时间戳必须严格单调递增，且用整数毫秒 */
    var ts = Math.max(lastTs + 1, Math.round(now));
    lastTs = ts;

    var res;
    try {
      res = landmarker.detectForVideo(el.video, ts);
      detectErrors = 0;
    } catch (e) {
      /* 以前这里静默 return，模型其实一直在报错 → 手势永远不生效 */
      detectErrors++;
      diag.errors++;
      lastError = String((e && e.message) || e);
      if (detectErrors === 1 || detectErrors === 3) console.warn('[gesture] detectForVideo failed', e);
      if (detectErrors >= 3) rebuild();
      return;
    }
    diag.frames++;
    if (!res || !res.landmarks || !res.landmarks.length) {
      if (state === 'live' && now - enableAt > 9000 && diag.frames < 3) {
        say('摄像头画面未就绪，可关掉重开手势', 3600);
      }
      return;
    }
    diag.hands++;

    var lm = res.landmarks[0];
    previewLM = lm;
    lastSeen = now;
    var middle = lm[12];
    if (window.__PARALLAX__) window.__PARALLAX__(1 - (lm[0].x + middle.x) / 2, (lm[0].y + middle.y) / 2);

    /* 手掌向右挥 → 下一个礼物，向左挥 → 上一个；命中后短暂抑制手型意图 */
    var sw = trackSwipe(lm, now);
    if (sw && window.GIFTS && window.GIFTS.gestureMove) {
      var gm = window.GIFTS.gestureMove(sw);
      say((sw > 0 ? '向右' : '向左') + ' · 第 ' + (gm.index + 1) + ' / 20 个礼物', 2200);
    }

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
  GESTURE.diag = function () {
    return {
      state: state, camera: diag.camera,
      videoReady: !!(el.video && el.video.readyState >= 2 && el.video.videoWidth),
      videoW: el.video ? el.video.videoWidth : 0,
      model: diag.model, delegation: delegation,
      frames: diag.frames, hands: diag.hands, errors: diag.errors,
      detectErrors: detectErrors, lastError: lastError,
      loopRunning: !!loop._running, rebuilding: rebuilding,
      pendingMode: pendingMode,
      lastSwipe: lastSwipe, swipeHist: swipeHist.length,
      cursor: window.GIFTS && window.GIFTS.gestureCursor ? window.GIFTS.gestureCursor() : -1
    };
  };
  /* 调试：合成关键点验证识别判定与场景切换 */
  GESTURE.analyze = analyze;
  GESTURE.feed = function (lm, times) {
    var r = analyze(lm);
    previewLM = lm; previewOpen = r.ext; previewKind = r.kind;
    lastSeen = performance.now();
    for (var i = 0; i < (times || 2); i++) applyWant(r.want, r.kind, performance.now() + i);
    return {
      ext: r.ext, extended: r.extended, pinch: r.pinch, twoGap: r.twoGap,
      kind: r.kind, want: r.want,
      mode: window.__TREE__ ? window.__TREE__.getMode() : ''
    };
  };
  /* 调试：合成一段手掌位移，走与真实帧相同的挥手判定 */
  GESTURE.feedSwipe = function (screenDir) {
    var now = performance.now();
    swipeCool = 0; swipeHist.length = 0;
    var rawDir = -screenDir;           // 屏幕右 = 原始帧 x 减小
    for (var i = 0; i < 5; i++) {
      swipeHist.push({ x: 0.5 + rawDir * 0.05 * i, y: 0.5, t: now - 400 + i * 100 });
    }
    var fake = { 0: { x: 0.5 + rawDir * 0.2, y: 0.5 }, 9: { x: 0.5 + rawDir * 0.2, y: 0.5 } };
    var d = trackSwipe(fake, now);
    if (d && window.GIFTS && window.GIFTS.gestureMove) {
      var r = window.GIFTS.gestureMove(d);
      return { dir: d, index: r.index, slot: r.slot };
    }
    return { dir: d };
  };
})();
