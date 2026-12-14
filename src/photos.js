/* ==========================================================================
   photos.js — 模块 E：照片上传 / 礼物盒绑定 / 升起展示 / IndexedDB 持久化
   ========================================================================== */
(function () {
  'use strict';

  var A = window.APP;
  var PHOTOS = window.PHOTOS = {};

  var DB_NAME = 'xmas-pink-db';
  var STORE = 'slots';
  var MAX_BYTES = 12 * 1024 * 1024;
  var MAX_SIDE = 1600;

  var db = null;
  var store = {};       // slot -> {blob, name, w, h, ts, url}
  var pendingSlot = null;
  var openBox = null;
  var busy = false;

  var el = {};

  /* ---------------- IndexedDB ---------------- */
  function openDB() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('浏览器不支持本地存储')); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function (e) {
        var d = e.target.result;
        if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'slot' });
      };
      req.onsuccess = function () { db = req.result; res(db); };
      req.onerror = function () { rej(req.error); };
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
      var r = tx('readwrite').put(rec);
      r.onsuccess = function () { res(); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function dbDel(slot) {
    return new Promise(function (res, rej) {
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
  function process(file) {
    return new Promise(function (res, rej) {
      if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) { rej(new Error('仅支持 JPG / PNG / WEBP')); return; }
      if (file.size > MAX_BYTES) { rej(new Error('图片超过 12MB，请先压缩')); return; }

      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        var sc = Math.min(1, MAX_SIDE / Math.max(w, h));
        var cw = Math.round(w * sc), ch = Math.round(h * sc);
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var g = cv.getContext('2d');
        g.fillStyle = '#1a1026';
        g.fillRect(0, 0, cw, ch);
        g.drawImage(img, 0, 0, cw, ch);
        URL.revokeObjectURL(url);
        var type = /png/i.test(file.type) ? 'image/png' : 'image/jpeg';
        cv.toBlob(function (blob) {
          if (!blob) { rej(new Error('图片处理失败')); return; }
          res({ blob: blob, w: cw, h: ch, name: file.name || '照片' });
        }, type, 0.9);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        rej(new Error('无法读取这张图片'));
      };
      img.src = url;
    });
  }

  /* ---------------- 槽位 ---------------- */
  function setRecord(slot, rec) {
    if (store[slot] && store[slot].url) URL.revokeObjectURL(store[slot].url);
    rec.slot = slot;
    rec.url = URL.createObjectURL(rec.blob);
    store[slot] = rec;
  }

  PHOTOS.has = function (slot) { return !!store[slot]; };
  PHOTOS.get = function (slot) { return store[slot] || null; };
  PHOTOS.count = function () { return Object.keys(store).length; };

  function upload(slot, file) {
    if (busy) return;
    busy = true;
    toast('正在处理照片…', 6000);
    process(file).then(function (r) {
      var rec = { slot: slot, blob: r.blob, name: r.name, w: r.w, h: r.h, ts: Date.now() };
      return dbPut(rec).then(function () {
        setRecord(slot, rec);
        renderManage();
        toast('已放入第 ' + slot.slice(1) + ' 个礼物盒');
      });
    }).catch(function (e) {
      toast(e.message || '上传失败，请重试', 3200);
    }).then(function () { busy = false; });
  }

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
    for (var i = 1; i <= 6; i++) {
      var slot = 'g' + i;
      var r = store[slot];
      html += '<div class="mg-item' + (r ? ' has' : '') + '">';
      if (r) html += '<img class="mg-thumb" src="' + r.url + '" alt="" />';
      else html += '<div class="mg-thumb empty">✦</div>';
      html += '<div class="mg-meta">';
      html += '<div class="mg-name">礼物 ' + i + '　' + (r ? escapeHtml(r.name) : '默认惊喜') + '</div>';
      html += '<div class="mg-tag">' + (r ? '已绑定照片' : '等待放入回忆') + '</div>';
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
    var bh = Math.max(30, box.bh * 0.9);
    var dx = box.sx - (target.left + target.width / 2);
    var dy = (box.sy - box.bh * 0.55) - (target.top + target.height / 2);
    var sc = Math.max(0.06, Math.min(0.5, bw / target.width));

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
      var sc = Math.max(0.06, Math.min(0.5, bw / target.width));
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
      if (f && pendingSlot) upload(pendingSlot, f);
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
      for (var i = 1; i <= 6; i++) { if (!store['g' + i]) { free = 'g' + i; break; } }
      pendingSlot = free || 'g1';
      el.file.click();
    };
    var spBtn = document.getElementById('surprise-upload');
    if (spBtn) spBtn.onclick = function () { PHOTOS.openManage(); };
    var mgBtn = document.getElementById('btn-manage');
    if (mgBtn) mgBtn.onclick = function () { PHOTOS.openManage(); };

    /* 读取已保存的照片 */
    openDB().then(dbGetAll).then(function (rows) {
      rows.forEach(function (r) {
        if (r && r.blob) setRecord(r.slot, r);
      });
      renderManage();
      if (rows.length) toast('已恢复 ' + rows.length + ' 张照片');
    }).catch(function (e) {
      console.warn('[photos] 本地存储不可用', e);
      renderManage();
    });
  };
})();
