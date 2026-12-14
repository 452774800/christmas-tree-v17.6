/* ==========================================================================
   photos.js — 模块 E：照片上传 / 礼物盒绑定 / 升起展示 / IndexedDB 持久化
   · 宽容解码：createImageBitmap(带方向) → Image → 明确的原因提示
   · 存储降级：IndexedDB 不可用时退回内存（刷新丢），不阻断使用
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var PHOTOS = window.PHOTOS = {};

  var DB_NAME = 'xmas-pink-db';
  var STORE = 'slots';
  var MAX_BYTES = 40 * 1024 * 1024;   // 40MB 以内都先尝试解码再压缩
  var MAX_SIDE = 1600;
  var OK_EXT = /\.(jpe?g|png|webp|bmp|gif|avif|heic|heif)$/i;
  var SLOTS = (window.GIFTS && window.GIFTS.count) ? window.GIFTS.count() : 20;

  var db = null;
  var dbOK = false;
  var store = {};       // slot -> {blob, name, w, h, ts, url}
  var pendingSlot = null;
  var openBox = null;
  var busy = false;

  var el = {};

  /* ---------------- IndexedDB ---------------- */
  function openDB() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('浏览器不支持本地存储')); return; }
      var req;
      try { req = indexedDB.open(DB_NAME, 1); }
      catch (e) { rej(e); return; }
      req.onupgradeneeded = function (e) {
        var d = e.target.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'slot' });
      };
      req.onsuccess = function () { db = req.result; dbOK = true; res(db); };
      req.onerror = function () { rej(req.error || new Error('本地存储不可用')); };
      req.onblocked = function () { rej(new Error('本地存储被占用')); };
    });
  }

  function tx(mode) { return db.transaction(STORE, mode).objectStore(STORE); }

  function dbGetAll() {
    return new Promise(function (res, rej) {
      var r = tx('readonly').getAll();
      r.onsuccess = function () { res(r.result || []); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function dbPut(rec) {
    return new Promise(function (res, rej) {
      if (!dbOK) { res(); return; }
      var r = tx('readwrite').put(rec);
      r.onsuccess = function () { res(); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function dbDel(slot) {
    return new Promise(function (res, rej) {
      if (!dbOK) { res(); return; }
      var r = tx('readwrite').delete(slot);
      r.onsuccess = function () { res(); };
      r.onerror = function () { rej(r.error); };
    });
  }

  /* ---------------- 提示 ---------------- */
  var toastTimer = 0;
  function toast(msg, ms) {
    var t = el.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 2400);
  }
  PHOTOS.toast = toast;

  /* ---------------- 图片处理 ---------------- */
  function extOf(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || '');
    return m ? m[1].toLowerCase() : '';
  }

  function decode(file) {
    /* 1) createImageBitmap：能正确处理 EXIF 旋转 */
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () {
        return createImageBitmap(file).catch(function () { return null; });
      }).then(function (bmp) {
        if (bmp) return {
          src: bmp, w: bmp.width, h: bmp.height,
          done: function () { try { bmp.close(); } catch (e) {} }
        };
        return decodeImg(file);
      });
    }
    return decodeImg(file);
  }

  function decodeImg(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        res({ src: img, w: img.naturalWidth, h: img.naturalHeight, done: function () { URL.revokeObjectURL(url); } });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        rej(new Error('decode'));
      };
      img.src = url;
    });
  }

  function process(file) {
    return new Promise(function (res, rej) {
      var type = (file.type || '').toLowerCase();
      var ext = extOf(file.name);
      var looksImage = type.indexOf('image/') === 0 || OK_EXT.test('.' + ext) || (!type && !ext);
      if (!looksImage) { rej(new Error('请选择图片文件（JPG / PNG / WEBP）')); return; }
      if (file.size > MAX_BYTES) { rej(new Error('图片超过 40MB，请压缩后再上传')); return; }

      decode(file).then(function (r) {
        if (!r.w || !r.h) { r.done(); throw new Error('decode'); }
        var w = r.w, h = r.h;
        var sc = Math.min(1, MAX_SIDE / Math.max(w, h));
        var cw = Math.max(1, Math.round(w * sc)), ch = Math.max(1, Math.round(h * sc));
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var g = cv.getContext('2d');
        g.fillStyle = '#1a1026';
        g.fillRect(0, 0, cw, ch);
        g.drawImage(r.src, 0, 0, cw, ch);
        r.done();
        var usePng = /png/i.test(type) && cw * ch < 1400 * 1400;
        var outType = usePng ? 'image/png' : 'image/jpeg';
        cv.toBlob(function (blob) {
          if (!blob) { rej(new Error('图片处理失败，请换一张试试')); return; }
          res({ blob: blob, w: cw, h: ch, name: file.name || '照片' });
        }, outType, 0.9);
      }).catch(function () {
        if (/heic|heif/i.test(type) || /heic|heif/i.test(ext)) {
          rej(new Error('HEIC 照片浏览器无法解码：请在 iPhone「设置 → 相机 → 格式」选“兼容性最佳”，或先截图再上传'));
        } else {

          rej(new Error('无法读取这张图片，可能已损坏或格式不受支持'));
        }
      });
    });
  }

  /* ---------------- 槽位 ---------------- */
  function setRecord(slot, rec) {
    if (store[slot] && store[slot].url) URL.revokeObjectURL(store[slot].url);
    rec.slot = slot;
    if (rec.blob && !rec.url) rec.url = URL.createObjectURL(rec.blob);
    store[slot] = rec;
  }

  PHOTOS.has = function (slot) { return !!store[slot]; };
  PHOTOS.get = function (slot) { return store[slot] || null; };
  PHOTOS.count = function () { return Object.keys(store).length; };

  function upload(slot, file) {
    if (busy) return;
    if (!slot) {
      var free = null;
      for (var i = 1; i <= SLOTS; i++) { if (!store['g' + i]) { free = 'g' + i; break; } }
      slot = free || 'g1';
    }
    busy = true;
    toast('正在处理照片…', 8000);
    process(file).then(function (r) {
      var rec = { slot: slot, blob: r.blob, name: r.name, w: r.w, h: r.h, ts: Date.now() };
      return dbPut(rec).catch(function () { return null; }).then(function () {
        setRecord(slot, rec);
        renderManage();
        toast(dbOK ? ('已放入第 ' + slot.slice(1) + ' 个礼物盒') : ('已放入第 ' + slot.slice(1) + ' 个礼物盒（本地存储不可用，刷新后不保留）'), 3200);
      });
    }).catch(function (e) {
      toast((e && e.message) || '上传失败，请重试', 4200);
    }).then(function () { busy = false; });
  }
  PHOTOS.upload = upload;

  function remove(slot) {
    dbDel(slot).then(function () {
      if (store[slot] && store[slot].url) URL.revokeObjectURL(store[slot].url);
      delete store[slot];
      renderManage();
      toast('已删除该礼物盒中的照片');
    }).catch(function () { toast('删除失败'); });
  }

  /* ---------------- 管理面板 ---------------- */
  function renderManage() {
    var list = el.mgList;
    if (!list) return;
    var html = '';
    for (var i = 1; i <= SLOTS; i++) {
      var slot = 'g' + i;
      var r = store[slot];
      html += '<div class="mg-item' + (r ? ' has' : '') + '">';
      if (r) html += '<img class="mg-thumb" src="' + r.url + '" alt="" />';
      else html += '<div class="mg-thumb empty">' + (i < 10 ? '0' + i : i) + '</div>';
      html += '<div class="mg-meta">';
      html += '<div class="mg-name">' + (i < 10 ? '0' + i : i) + '　' + (r ? escapeHtml(r.name) : '等待回忆') + '</div>';
      html += '<div class="mg-tag">' + (r ? '已绑定照片' : '默认惊喜') + '</div>';
      html += '<div class="mg-acts">';
      html += '<button class="mg-btn" data-act="up" data-slot="' + slot + '">' + (r ? '替换' : '上传') + '</button>';
      if (r) html += '<button class="mg-btn danger" data-act="del" data-slot="' + slot + '">删除</button>';
      html += '</div></div></div>';
    }
    list.innerHTML = html;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  PHOTOS.openManage = function () {
    renderManage();
    el.mg.classList.add('open');
  };
  PHOTOS.closeManage = function () { el.mg.classList.remove('open'); };

  /* ---------------- 展示 ---------------- */
  function setContent(slot) {
    var r = store[slot];
    el.view.classList.remove('zoom');
    if (r) {
      el.frame.style.display = '';
      el.surprise.style.display = 'none';
      el.img.src = r.url;
      var nm = r.name.replace(/\.[a-z0-9]+$/i, '');
      el.cap.textContent = nm.length > 26 ? nm.slice(0, 26) + '…' : nm;
    } else {
      el.frame.style.display = 'none';
      el.surprise.style.display = '';
      el.cap.textContent = '圣诞快乐 · 岁岁平安';
    }
  }

  PHOTOS.peek = function () { /* 预留：预载 */ };

  /* 从礼物盒中升起 */
  PHOTOS.rise = function (box) {
    openBox = box;
    setContent(box.slot);
    el.view.classList.add('open');
    el.card.style.transform = 'none';

    var target = el.card.getBoundingClientRect();
    var bw = Math.max(40, box.hw * 1.5);
    var dx = box.sx - (target.left + target.width / 2);
    var dy = (box.sy - box.bh * 0.55) - (target.top + target.height / 2);
    var sc = Math.max(0.06, Math.min(0.5, bw / Math.max(1, target.width)));

    if (el.card.animate) {
      el.card.animate([
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sc + ')', opacity: 0.15, filter: 'blur(12px) brightness(1.5)' },
        { transform: 'none', opacity: 1, filter: 'blur(0px) brightness(1)' }
      ], { duration: 980, easing: 'cubic-bezier(.16,.86,.24,1)', fill: 'both' });
    }
  };

  PHOTOS.hide = function (backToBox) {
    if (!el.view.classList.contains('open')) return;
    var box = openBox;
    var finish = function () {
      el.view.classList.remove('open', 'zoom');
      el.img.removeAttribute('src');
      el.card.style.transform = '';
      openBox = null;
      if (window.GIFTS) window.GIFTS.closeCurrent();
    };

    if (backToBox && box && el.card.animate) {
      var target = el.card.getBoundingClientRect();
      var bw = Math.max(40, box.hw * 1.5);
      var sc = Math.max(0.06, Math.min(0.5, bw / Math.max(1, target.width)));
      var dx = box.sx - (target.left + target.width / 2);
      var dy = (box.sy - box.bh * 0.55) - (target.top + target.height / 2);
      el.view.classList.remove('open');
      var anim = el.card.animate([
        { transform: 'none', opacity: 1, filter: 'blur(0px)' },
        { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sc + ')', opacity: 0, filter: 'blur(10px)' }
      ], { duration: 460, easing: 'cubic-bezier(.5,0,.9,.4)', fill: 'both' });
      anim.onfinish = finish;
      setTimeout(finish, 700);
    } else {
      finish();
    }
  };

  PHOTOS.isOpen = function () { return el.view && el.view.classList.contains('open'); };

  /* ---------------- 初始化 ---------------- */
  PHOTOS.init = function () {
    el.view = document.getElementById('photo-view');
    el.card = document.getElementById('photo-card');
    el.frame = document.getElementById('photo-frame');
    el.img = document.getElementById('photo-img');
    el.cap = document.getElementById('photo-cap');
    el.surprise = document.getElementById('surprise');
    el.mg = document.getElementById('mg');
    el.mgList = document.getElementById('mg-list');
    el.toast = document.getElementById('toast');
    el.file = document.getElementById('file-input');

    document.getElementById('photo-close').onclick = function () { PHOTOS.hide(true); };
    el.view.addEventListener('click', function (e) {
      if (e.target === el.view) PHOTOS.hide(true);
    });
    el.img.onclick = function () { el.view.classList.toggle('zoom'); };
    document.getElementById('mg-x').onclick = function () { PHOTOS.closeManage(); };
    el.mg.addEventListener('click', function (e) { if (e.target === el.mg) PHOTOS.closeManage(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (PHOTOS.isOpen()) PHOTOS.hide(true);
        else if (el.mg.classList.contains('open')) PHOTOS.closeManage();
      }
    });

    el.file.addEventListener('change', function () {
      var f = this.files && this.files[0];
      this.value = '';
      if (f) upload(pendingSlot, f);
    });

    /* 管理面板事件委托 */
    el.mgList.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!btn) return;
      var slot = btn.getAttribute('data-slot');
      if (btn.getAttribute('data-act') === 'up') {
        pendingSlot = slot;
        el.file.click();
      } else if (btn.getAttribute('data-act') === 'del') {
        remove(slot);
      }
    });

    /* 从管理面板触发的上传按钮 */
    var upBtn = document.getElementById('btn-upload');
    if (upBtn) upBtn.onclick = function () {
      var free = null;
      for (var i = 1; i <= SLOTS; i++) { if (!store['g' + i]) { free = 'g' + i; break; } }
      pendingSlot = free || 'g1';
      el.file.click();
    };
    var spBtn = document.getElementById('surprise-upload');
    if (spBtn) spBtn.onclick = function () {
      pendingSlot = openBox ? openBox.slot : null;
      el.file.click();
    };
    var mgBtn = document.getElementById('btn-manage');
    if (mgBtn) mgBtn.onclick = function () { PHOTOS.openManage(); };

    /* 拖拽上传 */
    ['dragover', 'dragenter'].forEach(function (t) {
      window.addEventListener(t, function (e) { e.preventDefault(); });
    });
    window.addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      upload(null, f);
    });

    /* 读取已保存的照片 */
    openDB().then(dbGetAll).then(function (rows) {
      rows.forEach(function (r) {
        if (r && r.blob) setRecord(r.slot, r);
      });
      renderManage();
      if (rows.length) toast('已恢复 ' + rows.length + ' 张照片');
    }).catch(function (e) {
      console.warn('[photos] 本地存储不可用，改用内存保存', e);
      renderManage();
    });
  };
})();
