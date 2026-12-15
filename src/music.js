/* ==========================================================================
   music.js — 背景音乐（仿酷狗播放键）+ 自定义歌曲替换
   默认曲 Jingle Bells（MP3，随仓库打包，离线可播）；上传的歌曲只存本机浏览器。
   ========================================================================== */
(function () {
  'use strict';

  var MUSIC = window.MUSIC = window.__MUSIC__ = {};
  var DEFAULT_URL = './assets/jingle-bells.mp3';
  var DEFAULT_NAME = 'Jingle Bells';
  var WANT_KEY = 'xmas-music-want-v1';
  var VOL_KEY = 'xmas-music-vol-v1';
  var LOOP_KEY = 'xmas-music-loop-v1';
  var DB_NAME = 'xmas-music-db', STORE = 'track', KEY = 'current';

  /* 上传支持多种格式，mp3 为默认 / 首选 */
  var EXTS = ['mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac',
    'webm', 'mp4', 'wma', 'aiff', 'aif', 'caf', 'mid', 'midi'];
  var ACCEPT = '.mp3,audio/mpeg,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.webm,.mp4,.wma,.aiff,.aif,audio/*';

  var audio = null, el = {}, customUrl = null, customName = '';
  var dragging = false, wantPlay = false, resumed = false;
  var volume = 0.65, loop = true;

  function $(id) { return document.getElementById(id); }
  function toast(msg, ms) {
    if (window.PHOTOS && window.PHOTOS.toast) window.PHOTOS.toast(msg, ms);
    else {
      var n = $('toast');
      if (n) { n.textContent = msg; n.classList.add('show'); setTimeout(function () { n.classList.remove('show'); }, ms || 3000); }
    }
  }
  function fmt(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), r = Math.floor(s % 60);
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function extOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }
  function supported(file) {
    var e = extOf(file.name);
    if (e && EXTS.indexOf(e) >= 0) return true;
    return /^audio\//i.test(file.type || '');
  }

  /* ---------------- 本机 IndexedDB：让自定义歌曲刷新后仍在 ---------------- */
  function idb(cb) {
    try {
      if (!window.indexedDB) return cb(null);
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      r.onsuccess = function () { cb(r.result); };
      r.onerror = function () { cb(null); };
    } catch (e) { cb(null); }
  }
  function saveTrack(file) {
    idb(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put({ blob: file, name: file.name, type: file.type }, KEY);
      } catch (e) { }
    });
  }
  function loadTrack(cb) {
    idb(function (db) {
      if (!db) return cb(null);
      try {
        var rq = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
        rq.onsuccess = function () { cb(rq.result || null); };
        rq.onerror = function () { cb(null); };
      } catch (e) { cb(null); }
    });
  }
  function clearTrack(cb) {
    idb(function (db) {
      if (db) {
        try { db.transaction(STORE, 'readwrite').objectStore(STORE)['delete'](KEY); } catch (e) { }
      }
      if (cb) cb();
    });
  }

  /* ---------------- 播放控制 ---------------- */
  /* 只有用户主动 play/pause 才写播放意愿；初始化时的 syncPlayBtn 不能覆盖，
     否则刷新后「继续播放」的标记会被立刻清成 0 */
  function markWant(v) {
    wantPlay = !!v;
    try { localStorage.setItem(WANT_KEY, v ? '1' : '0'); } catch (e) { }
  }
  function syncPlayBtn() {
    if (!el.player || !el.play) return;
    var playing = !!(audio && !audio.paused && !audio.ended);
    el.player.classList.toggle('playing', playing);
    el.play.setAttribute('aria-label', playing ? '暂停音乐' : '播放音乐');
    el.play.title = playing ? '暂停音乐 (P)' : '播放音乐 (P)';
  }
  function updateProgress() {
    if (!el.progress || !audio) return;
    var d = audio.duration;
    if (!dragging) {
      el.progress.value = (isFinite(d) && d > 0) ? Math.round(audio.currentTime / d * 1000) : 0;
    }
    if (el.time) el.time.textContent = fmt(audio.currentTime) + ' / ' + (isFinite(d) ? fmt(d) : '0:00');
    var pct = (+el.progress.value || 0) / 10;
    el.progress.style.setProperty('--mp', pct.toFixed(2) + '%');
  }
  function play() {
    if (!audio) return Promise.resolve(false);
    markWant(true);
    var p = audio.play();
    if (p && p.then) {
      return p.then(function () { syncPlayBtn(); return true; })
        .catch(function () {
          toast('浏览器阻止了自动播放，请再点一次播放键', 3200);
          syncPlayBtn(); return false;
        });
    }
    syncPlayBtn(); return Promise.resolve(true);
  }
  function pause() {
    if (audio) audio.pause();
    markWant(false);
    syncPlayBtn();
  }
  function toggle() { return (audio && !audio.paused) ? (pause(), false) : play(); }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, +v || 0));
    if (audio) audio.volume = volume;
    try { localStorage.setItem(VOL_KEY, String(volume)); } catch (e) { }
    if (el.vol) el.vol.value = Math.round(volume * 100);
    if (el.vol2) el.vol2.value = Math.round(volume * 100);
  }
  function setLoop(v) {
    loop = !!v;
    if (audio) audio.loop = loop;
    try { localStorage.setItem(LOOP_KEY, loop ? '1' : '0'); } catch (e) { }
    if (el.loop) el.loop.classList.toggle('on', loop);
    if (el.loopChk) el.loopChk.checked = loop;
  }
  function seek(v) {
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, +v) / 1000 * audio.duration);
    updateProgress();
  }

  /* ---------------- 切换音源 ---------------- */
  function setName(name) {
    if (el.title) el.title.textContent = name || DEFAULT_NAME;
    if (el.name) el.name.textContent = name || DEFAULT_NAME;
    if (el.player) el.player.title = name || DEFAULT_NAME;
  }
  function applySrc(url, name, keepPlaying) {
    if (!audio) return;
    var was = keepPlaying !== undefined ? keepPlaying : (!audio.paused);
    audio.pause();
    if (customUrl && customUrl !== url) { try { URL.revokeObjectURL(customUrl); } catch (e) { } }
    customUrl = url && url.indexOf('blob:') === 0 ? url : null;
    customName = name || DEFAULT_NAME;
    audio.src = url;
    audio.load();
    setName(customName);
    updateProgress();
    if (was) play(); else syncPlayBtn();
  }
  function useDefault(quiet) {
    clearTrack(function () {
      applySrc(DEFAULT_URL, DEFAULT_NAME, false);
      if (!quiet) toast('已恢复默认曲 · Jingle Bells', 2600);
    });
  }
  function useFile(file) {
    if (!file) return false;
    if (!supported(file)) {
      toast('不支持的音频格式，请选 mp3 / wav / ogg / m4a / aac / flac 等', 4200);
      return false;
    }
    if (file.size > 60 * 1024 * 1024) {
      toast('歌曲太大（上限 60MB），请换一个小一点的文件', 3800);
      return false;
    }
    var name = (file.name || '自定义歌曲').replace(/\.[a-z0-9]+$/i, '');
    var url = URL.createObjectURL(file);
    applySrc(url, name, true);
    saveTrack(file);
    toast('已换成「' + name + '」· ' + (extOf(file.name).toUpperCase() || '音频') + '，保存在本机', 3400);
    return true;
  }

  /* ---------------- 对外 API ---------------- */
  MUSIC.play = play;
  MUSIC.pause = pause;
  MUSIC.toggle = toggle;
  MUSIC.seek = seek;
  MUSIC.setVolume = setVolume;
  MUSIC.setLoop = setLoop;
  MUSIC.useDefault = useDefault;
  MUSIC.useFile = useFile;
  MUSIC.getName = function () { return customName || DEFAULT_NAME; };
  MUSIC.diag = function () {
    return {
      src: audio ? audio.src : '', name: customName || DEFAULT_NAME,
      paused: audio ? audio.paused : true,
      currentTime: audio ? +audio.currentTime.toFixed(2) : 0,
      duration: audio && isFinite(audio.duration) ? +audio.duration.toFixed(2) : 0,
      volume: volume, loop: loop, wantPlay: wantPlay,
      custom: !!customUrl, readyState: audio ? audio.readyState : 0
    };
  };

  /* ---------------- 初始化 ---------------- */
  MUSIC.init = function () {
    el.player = $('music-player');
    el.play = $('music-play');
    el.title = $('music-title');
    el.time = $('music-time');
    el.progress = $('music-progress');
    el.loop = $('music-loop');
    el.change = $('music-change');
    el.name = $('music-name');
    el.vol = $('music-volume');
    el.vol2 = $('music-volume2');
    el.loopChk = $('music-loop-chk');
    el.input = $('music-input');
    if (!el.play) return;

    audio = new Audio();
    audio.preload = 'metadata';
    audio.src = DEFAULT_URL;
    audio.volume = volume;
    audio.loop = loop;
    setName(DEFAULT_NAME);

    try {
      var v = parseFloat(localStorage.getItem(VOL_KEY));
      if (isFinite(v)) volume = Math.max(0, Math.min(1, v));
      loop = localStorage.getItem(LOOP_KEY) !== '0';
      wantPlay = localStorage.getItem(WANT_KEY) === '1';
    } catch (e) { }
    setVolume(volume); setLoop(loop);
    audio.volume = volume; audio.loop = loop;

    audio.addEventListener('loadedmetadata', updateProgress);
    audio.addEventListener('durationchange', updateProgress);
    audio.addEventListener('timeupdate', updateProgress);
    audio.addEventListener('play', syncPlayBtn);
    audio.addEventListener('pause', syncPlayBtn);
    audio.addEventListener('ended', function () { syncPlayBtn(); });
    audio.addEventListener('error', function () {
      toast('音频加载失败，可在设置里重新上传歌曲', 3600);
    });

    el.play.onclick = function () { toggle(); };
    if (el.change) el.change.onclick = function () { el.input.click(); };
    if (el.loop) el.loop.onclick = function () { setLoop(!loop); toast(loop ? '已开启循环播放' : '已关闭循环播放', 1800); };
    if (el.loopChk) el.loopChk.onchange = function () { setLoop(this.checked); };
    if (el.vol) el.vol.oninput = function () { setVolume(this.value / 100); };
    if (el.vol2) el.vol2.oninput = function () { setVolume(this.value / 100); };

    if (el.progress) {
      el.progress.addEventListener('pointerdown', function () { dragging = true; });
      el.progress.addEventListener('input', function () { seek(this.value); });
      var end = function () { dragging = false; updateProgress(); };
      el.progress.addEventListener('pointerup', end);
      el.progress.addEventListener('change', end);
      el.progress.addEventListener('pointercancel', end);
    }
    if (el.input) el.input.onchange = function () {
      if (this.files && this.files[0]) useFile(this.files[0]);
      this.value = '';
    };
    var up = $('btn-music-upload');
    if (up) up.onclick = function () { el.input.click(); };
    var rs = $('btn-music-reset');
    if (rs) rs.onclick = function () { useDefault(); };

    /* 刷新后恢复自定义歌曲（不自动播，等首次交互再续播，符合浏览器自动播放策略） */
    loadTrack(function (rec) {
      if (rec && rec.blob) applySrc(URL.createObjectURL(rec.blob), (rec.name || '自定义歌曲').replace(/\.[a-z0-9]+$/i, ''), false);
    });

    var resume = function () {
      if (resumed) return;
      resumed = true;
      if (wantPlay) play();
      document.removeEventListener('pointerdown', resume);
      document.removeEventListener('keydown', resume);
    };
    document.addEventListener('pointerdown', resume);
    document.addEventListener('keydown', resume);

    syncPlayBtn();
    updateProgress();
  };
})();
