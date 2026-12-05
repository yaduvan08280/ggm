/**
 * GGM CAMERA — take several photos in one go (same file in every app).
 * Master copy: portal_connector/GgmCamera.js. Never edit it inside one app only.
 *
 * Why: a phone's own camera hands back ONE picture per tap, so a second shot replaced the
 * first in most forms. On a phone, tapping a photo field now opens this camera screen
 * instead: tap the round button for every photo, then "Done" → all of them go into the
 * form at once (as if picked together from the gallery).
 *
 *   - If the browser lets the page use the camera, the live camera opens inside the app
 *     (shutter + "Done (3)" + switch camera + remove a shot).
 *   - Otherwise the phone camera opens once per photo and a sheet with "+ Take another"
 *     and "Done" collects them.
 *   - A field that takes ONE file (no `multiple`) gets all shots joined into one tall
 *     picture (e.g. a 3-page bill).
 *   - A photo field that also allows the gallery / files first asks: Take photos · Gallery.
 *
 * Which fields: <input type="file"> whose accept mentions image or is any file, and that
 * has `multiple` or `capture`. Opt out with data-ggmcam="off". Max shots: data-ggmmax="4"
 * (default 10; photos already in the field count). Desktops (mouse) are left alone.
 *
 * Server side this file only adds the page script: the page wrappers (Portal.js
 * portalInject_, GgmLogin.js ggmPage_) append portalCamTag_() when this file exists.
 */

function portalCamTag_() {
  return '<script>(' + portalCamKit_.toString() + ')();' + String.fromCharCode(60) + '/script>';
}

/** The page script. Runs in the browser, never on the server. */
function portalCamKit_() {
  if (window.GGMCam) return;
  var touch = false;
  try { touch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; } catch (e) {}
  var canSet = false;
  try { var t0 = new DataTransfer(); t0.items.add(new File(['x'], 'x.txt', { type: 'text/plain' })); canSet = t0.files.length === 1; } catch (e) {}
  var SVG = function (p) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; };
  var I_CAM = SVG('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>');
  var I_IMG = SVG('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>');
  var I_CLIP = SVG('<path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/>');
  var I_FLIP = SVG('<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/>');
  var I_X = SVG('<path d="M6 6l12 12M18 6 6 18"/>');
  var I_PLUS = SVG('<path d="M12 5v14M5 12h14"/>');
  var S = null;                      // the open session
  var MODE_KEY = 'ggm_cam_mode';     // 'native' once the live camera failed on this phone (kept 7 days)

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function nativeOnly() {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return true;
    var v = String(lsGet(MODE_KEY) || '').split('|');
    return v[0] === 'native' && Date.now() - Number(v[1] || 0) < 7 * 864e5;
  }

  /** Is this a photo field we take over? → { multi, direct, any } or null */
  function kindOf(el) {
    if (!el || el.tagName !== 'INPUT' || el.type !== 'file' || el.disabled) return null;
    if (String(el.getAttribute('data-ggmcam') || '').toLowerCase() === 'off') return null;
    var acc = String(el.getAttribute('accept') || '').toLowerCase().replace(/\s+/g, '');
    var any = !acc || acc === '*' || acc === '*/*';
    if (!any && acc.indexOf('image') < 0) return null;
    var direct = el.hasAttribute('capture');
    if (!el.multiple && !direct) return null;           // a single gallery pick stays as it was
    return { multi: !!el.multiple, direct: direct, any: any };
  }
  function maxOf(el, k) {
    var m = Number(el.getAttribute('data-ggmmax')) || 10;
    var have = k.multi && el.files ? el.files.length : 0;
    return Math.max(0, m - have);
  }

  /* ---------------------------------------------------------------- look */
  function css() {
    if (document.getElementById('ggmCamCss')) return;
    var s = document.createElement('style');
    s.id = 'ggmCamCss';
    s.textContent =
      '.gcm{position:fixed;inset:0;z-index:2147483000;background:#0b0b0a;color:#f4f0e5;font:500 14px/1.4 Inter,system-ui,sans-serif;display:flex;flex-direction:column;-webkit-user-select:none;user-select:none}' +
      '.gcm *{box-sizing:border-box}' +
      '.gcm button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.gcm-view{position:relative;flex:1;min-height:0;overflow:hidden;background:#000}' +
      '.gcm-view video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}' +
      '.gcm-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .25s}' +
      '.gcm-flash.on{opacity:.75;transition:none}' +
      '.gcm-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top)) 12px 10px;background:linear-gradient(rgba(0,0,0,.55),transparent)}' +
      '.gcm .gcm-ib{width:42px;height:42px;border-radius:50%;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;font-size:20px;line-height:1}' +
      '.gcm-ttl{flex:1;text-align:center;font-weight:700;font-size:14px;text-shadow:0 1px 3px rgba(0,0,0,.6)}' +
      '.gcm-msg{position:absolute;left:16px;right:16px;top:45%;text-align:center;color:#d8d3c6;font-size:14px}' +
      '.gcm-bot{background:#0b0b0a;padding:10px 12px calc(14px + env(safe-area-inset-bottom))}' +
      '.gcm-strip{display:flex;gap:8px;overflow-x:auto;min-height:64px;padding:2px 2px 8px;scrollbar-width:none}' +
      '.gcm-strip::-webkit-scrollbar{display:none}' +
      '.gcm-th{position:relative;flex:none;width:56px;height:56px;border-radius:10px;overflow:visible}' +
      '.gcm-th img{width:56px;height:56px;border-radius:10px;object-fit:cover;border:2px solid #f2c14e;display:block}' +
      '.gcm-th b{position:absolute;left:4px;bottom:3px;font-size:10px;font-weight:800;background:rgba(0,0,0,.6);border-radius:6px;padding:0 4px}' +
      '.gcm .gcm-th button{position:absolute;top:-7px;right:-7px;width:24px;height:24px;border-radius:50%;background:#cf4f33;color:#fff;font-size:15px;line-height:24px;text-align:center;font-weight:700}' +
      '.gcm-empty{color:#8f8a7d;font-size:12.5px;align-self:center;padding-left:4px}' +
      '.gcm-row{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px}' +
      '.gcm .gcm-shut{width:74px;height:74px;border-radius:50%;border:4px solid #f4f0e5;padding:4px;display:flex;align-items:center;justify-content:center}' +
      '.gcm .gcm-shut i{display:block;width:100%;height:100%;border-radius:50%;background:#f4f0e5;transition:transform .1s}' +
      '.gcm .gcm-shut:active i{transform:scale(.88)}' +
      '.gcm .gcm-shut:disabled{opacity:.35}' +
      '.gcm .gcm-done{justify-self:end;background:#f2c14e;color:#232220;font-weight:800;border-radius:24px;padding:12px 18px;min-height:46px}' +
      '.gcm .gcm-done:disabled{opacity:.35}' +
      '.gcm .gcm-cancel{justify-self:start;color:#cfc9bb;font-weight:650;padding:12px 6px}' +
      '.gcm-hint{text-align:center;color:#a9a597;font-size:12px;margin-top:8px}' +
      '.gcm-bar{position:absolute;left:12px;right:12px;bottom:12px;background:#232220;border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:10px;box-shadow:0 10px 30px rgba(0,0,0,.5)}' +
      '.gcm-bar div{display:flex;gap:8px;justify-content:flex-end}' +
      '.gcm .gcm-pill{border-radius:20px;padding:10px 16px;font-weight:700;background:#3a3834}' +
      '.gcm .gcm-pill.red{background:#cf4f33;color:#fff}' +
      /* phone-camera fallback + chooser: a sheet */
      '.gcm.sheet{background:rgba(11,11,10,.6);justify-content:flex-end}' +
      '.gcm-card{background:#1b1a17;border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px;max-height:92vh;overflow:auto}' +
      '.gcm-card h3{font-size:17px;font-weight:800;margin:0}' +
      '.gcm-card p{margin:0;color:#b4ae9f;font-size:13px}' +
      '.gcm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:10px}' +
      '.gcm-grid .gcm-th,.gcm-grid .gcm-th img{width:100%;height:auto;aspect-ratio:1}' +
      '.gcm .gcm-big{display:flex;align-items:center;justify-content:center;gap:10px;border-radius:16px;padding:16px;font-weight:800;font-size:15px;background:#f2c14e;color:#232220;min-height:54px}' +
      '.gcm .gcm-big.alt{background:#2e2c29;color:#f4f0e5}' +
      '.gcm .gcm-big.add{background:transparent;color:#f2c14e;border:2px dashed #f2c14e}' +
      '.gcm .gcm-big:disabled{opacity:.35}' +
      '.gcm .gcm-link{color:#cfc9bb;font-weight:650;padding:10px;text-align:center}';
    document.head.appendChild(s);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function root(cls) {
    css();
    close(true);
    var d = document.createElement('div');
    d.className = 'gcm' + (cls ? ' ' + cls : '');
    document.body.appendChild(d);
    return d;
  }
  function thumbs(list, removable) {
    return list.map(function (s, i) {
      return '<div class="gcm-th"><img src="' + s.url + '" alt=""><b>' + (i + 1) + '</b>' + (removable ? '<button data-gcm-rm="' + i + '" aria-label="Remove">&times;</button>' : '') + '</div>';
    }).join('');
  }

  /* ---------------------------------------------------------------- chooser (field also allows gallery / files) */
  function chooser(el, k) {
    var d = root('sheet');
    d.innerHTML = '<div class="gcm-card"><h3>Add photos</h3>' +
      '<button class="gcm-big" data-gcm="cam">' + I_CAM + ' Take photos</button>' +
      '<button class="gcm-big alt" data-gcm="pick">' + (k.any ? I_CLIP + ' Choose files' : I_IMG + ' Choose from gallery') + '</button>' +
      '<button class="gcm-link" data-gcm="x">Cancel</button></div>';
    d.addEventListener('click', function (e) {
      var b = e.target.closest('[data-gcm]');
      if (!b) { if (e.target === d) close(); return; }
      var a = b.getAttribute('data-gcm');
      if (a === 'x') close();
      else if (a === 'pick') { close(); el.__ggmPass = true; el.click(); }
      else if (a === 'cam') openCam(el, k);
    });
  }

  /* ---------------------------------------------------------------- camera */
  function openCam(el, k) {
    var max = maxOf(el, k);
    if (!max) { note('This field already has the most photos it takes.'); return; }
    S = { el: el, k: k, max: max, shots: [], stream: null, facing: 'environment', mode: nativeOnly() ? 'native' : 'live' };
    if (S.mode === 'native') { drawNative(); nativeShot(); return; }    // still inside the tap: the phone camera may open
    drawLive();
    startStream();
  }
  function startStream() {
    var s = S;
    if (!s) return;
    stopStream();
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: s.facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(function (st) {
        if (S !== s) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
        s.stream = st;
        var v = s.d.querySelector('video');
        v.srcObject = st;
        var p = v.play(); if (p && p.catch) p.catch(function () {});
        var m = s.d.querySelector('.gcm-msg'); if (m) m.hidden = true;
        s.d.querySelector('.gcm .gcm-shut').disabled = false;
      })
      .catch(function (err) {
        if (S !== s) return;
        // blocked or no camera here → the phone's own camera, one photo per tap, collected below
        if (!err || err.name !== 'AbortError') lsSet(MODE_KEY, 'native|' + Date.now());
        s.mode = 'native';
        drawNative(true);
      });
  }
  function stopStream() {
    if (S && S.stream) { S.stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); S.stream = null; }
  }
  function drawLive() {
    var d = root();
    S.d = d;
    d.innerHTML = '<div class="gcm-view"><video playsinline muted autoplay></video><div class="gcm-flash"></div>' +
      '<div class="gcm-msg">Opening the camera…<br><small>Allow camera access if the phone asks.</small></div>' +
      '<div class="gcm-top"><button class="gcm-ib" data-gcm="x" aria-label="Close">' + I_X + '</button><div class="gcm-ttl"></div><button class="gcm-ib" data-gcm="flip" aria-label="Switch camera">' + I_FLIP + '</button></div></div>' +
      '<div class="gcm-bot"><div class="gcm-strip"></div><div class="gcm-row"><button class="gcm-cancel" data-gcm="x">Cancel</button>' +
      '<button class="gcm-shut" data-gcm="shot" aria-label="Take photo" disabled><i></i></button><button class="gcm-done" data-gcm="done" disabled>Done</button></div>' +
      '<div class="gcm-hint"></div></div>';
    d.addEventListener('click', onLiveClick);
    paintLive();
  }
  function paintLive() {
    var s = S, d = s && s.d;
    if (!d || s.mode !== 'live') return;
    var n = s.shots.length;
    d.querySelector('.gcm-strip').innerHTML = n ? thumbs(s.shots, true) : '<span class="gcm-empty">Your photos appear here</span>';
    d.querySelector('.gcm-ttl').textContent = n ? n + ' photo' + (n > 1 ? 's' : '') + (s.max < 99 ? ' of ' + s.max : '') : 'Take photos';
    var done = d.querySelector('.gcm .gcm-done');
    done.disabled = !n; done.textContent = n ? 'Done (' + n + ')' : 'Done';
    d.querySelector('.gcm-hint').textContent = n >= s.max ? 'That is the most this field takes. Tap Done.'
      : (n ? 'Tap the round button again for the next photo (+), then Done.' : 'Tap the round button for each photo, then Done.') +
        (!s.k.multi && n ? ' All photos are joined into one picture.' : '');
    var st = d.querySelector('.gcm-strip'); st.scrollLeft = st.scrollWidth;
  }
  function onLiveClick(e) {
    var s = S; if (!s) return;
    var rm = e.target.closest('[data-gcm-rm]');
    if (rm) { drop(Number(rm.getAttribute('data-gcm-rm'))); paintLive(); return; }
    var b = e.target.closest('[data-gcm]'); if (!b) return;
    var a = b.getAttribute('data-gcm');
    if (a === 'shot') snap();
    else if (a === 'done') finish();
    else if (a === 'flip') { s.facing = s.facing === 'environment' ? 'user' : 'environment'; startStream(); }
    else if (a === 'x') askClose();
    else if (a === 'keep') { var bar = s.d.querySelector('.gcm-bar'); if (bar) bar.remove(); }
    else if (a === 'discard') close();
  }
  function askClose() {
    var s = S;
    if (!s.shots.length) { close(); return; }
    if (s.d.querySelector('.gcm-bar')) return;
    var bar = document.createElement('div');
    bar.className = 'gcm-bar';
    bar.innerHTML = 'Throw away ' + s.shots.length + ' photo' + (s.shots.length > 1 ? 's' : '') + '?<div><button class="gcm-pill" data-gcm="keep">Keep</button><button class="gcm-pill red" data-gcm="discard">Throw away</button></div>';
    (s.d.querySelector('.gcm-view') || s.d).appendChild(bar);
  }
  function snap() {
    var s = S, v = s.d.querySelector('video');
    if (s.shots.length >= s.max || !v.videoWidth) return;
    var w = v.videoWidth, h = v.videoHeight, sc = Math.min(1, 2000 / Math.max(w, h));
    var c = document.createElement('canvas');
    c.width = Math.round(w * sc); c.height = Math.round(h * sc);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    var fl = s.d.querySelector('.gcm-flash'); fl.classList.add('on'); setTimeout(function () { fl.classList.remove('on'); }, 60);
    try { navigator.vibrate && navigator.vibrate(30); } catch (e) {}
    c.toBlob(function (b) {
      if (!b || S !== s) return;
      add(new File([b], 'photo_' + stamp() + '_' + (s.shots.length + 1) + '.jpg', { type: 'image/jpeg', lastModified: Date.now() }));
      paintLive();
    }, 'image/jpeg', 0.88);
  }
  function stamp() { var d = new Date(); return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '_' + ('0' + d.getHours()).slice(-2) + ('0' + d.getMinutes()).slice(-2) + ('0' + d.getSeconds()).slice(-2); }
  function add(f) { S.shots.push({ f: f, url: URL.createObjectURL(f) }); }
  function drop(i) { var x = S.shots.splice(i, 1)[0]; if (x) try { URL.revokeObjectURL(x.url); } catch (e) {} }

  /* ---------------------------------------------------------------- phone camera, one photo per tap */
  function drawNative(fellBack) {
    var s = S;
    stopStream();
    var d = root('sheet');
    s.d = d;
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
    inp.setAttribute('data-ggmcam', 'off'); inp.style.display = 'none';
    inp.addEventListener('change', function () {
      if (S !== s) return;
      [].slice.call(inp.files || []).forEach(function (f) { if (s.shots.length < s.max && /^image\//.test(f.type || 'image/')) add(f); });
      inp.value = '';
      paintNative();
    });
    s.inp = inp;
    d.appendChild(inp);
    var card = document.createElement('div');
    card.className = 'gcm-card';
    d.appendChild(card);
    s.card = card;
    s.fellBack = !!fellBack;
    d.addEventListener('click', function (e) {
      if (S !== s) return;
      var rm = e.target.closest('[data-gcm-rm]');
      if (rm) { drop(Number(rm.getAttribute('data-gcm-rm'))); paintNative(); return; }
      var b = e.target.closest('[data-gcm]');
      if (!b) { if (e.target === d && !s.shots.length) close(); return; }
      var a = b.getAttribute('data-gcm');
      if (a === 'more') nativeShot();
      else if (a === 'done') finish();
      else if (a === 'x') { if (s.shots.length && !s.sure) { s.sure = true; paintNative(); } else close(); }
      else if (a === 'keep') { s.sure = false; paintNative(); }
    });
    paintNative();
  }
  function nativeShot() { if (S && S.inp && S.shots.length < S.max) S.inp.click(); }
  function paintNative() {
    var s = S, n = s.shots.length, card = s.card;
    card.innerHTML = '<h3>' + (n ? n + ' photo' + (n > 1 ? 's' : '') + ' taken' : 'Take photos') + '</h3>' +
      '<p>' + (n ? 'Tap “+ Take another photo” for the next one, then Done.' : 'The camera opens for each photo. They collect here, then tap Done.') +
      (!s.k.multi ? ' All photos are joined into one picture.' : '') + (s.max < 99 ? ' Up to ' + s.max + '.' : '') + '</p>' +
      (n ? '<div class="gcm-grid">' + thumbs(s.shots, true) + '</div>' : '') +
      '<button class="gcm-big add" data-gcm="more"' + (n >= s.max ? ' disabled' : '') + '>' + I_PLUS + ' ' + (n ? 'Take another photo' : 'Take photo') + '</button>' +
      '<button class="gcm-big" data-gcm="done"' + (n ? '' : ' disabled') + '>Done' + (n ? ' (' + n + ')' : '') + '</button>' +
      (s.sure ? '<p style="color:#f09a86">Throw away ' + n + ' photo' + (n > 1 ? 's' : '') + '?</p><div style="display:flex;gap:8px"><button class="gcm-big alt" style="flex:1" data-gcm="keep">Keep</button><button class="gcm-big alt" style="flex:1;background:#cf4f33" data-gcm="x">Throw away</button></div>'
        : '<button class="gcm-link" data-gcm="x">Cancel</button>');
  }

  /* ---------------------------------------------------------------- hand the photos to the form */
  function finish() {
    var s = S; if (!s || !s.shots.length) return;
    var files = s.shots.map(function (x) { return x.f; });
    var go = function (list) {
      var dt = new DataTransfer();
      if (s.k.multi && s.el.files) [].forEach.call(s.el.files, function (f) { dt.items.add(f); });   // photos already in the field stay
      list.forEach(function (f) { dt.items.add(f); });
      close();
      s.el.files = dt.files;
      s.el.dispatchEvent(new Event('input', { bubbles: true }));
      s.el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    if (!s.k.multi && files.length > 1) joinShots(files).then(function (f) { go([f]); }).catch(function () { go([files[0]]); });
    else go(s.k.multi ? files : [files[0]]);
  }
  /** One field, several shots → one tall picture (pages one under the other). */
  function joinShots(files) {
    return Promise.all(files.map(function (f) {
      return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res(i); }; i.onerror = rej; i.src = URL.createObjectURL(f); });
    })).then(function (imgs) {
      var W = 1400, hs = imgs.map(function (i) { return Math.round(i.naturalHeight * W / i.naturalWidth); }), H = hs.reduce(function (a, b) { return a + b; }, 0) + 12 * (imgs.length - 1);
      var sc = Math.min(1, 12000 / H), c = document.createElement('canvas');
      c.width = Math.round(W * sc); c.height = Math.round(H * sc);
      var x = c.getContext('2d'), y = 0;
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height);
      imgs.forEach(function (i, n) { var h = Math.round(hs[n] * sc); x.drawImage(i, 0, y, c.width, h); y += h + Math.round(12 * sc); });
      return new Promise(function (res, rej) {
        c.toBlob(function (b) { b ? res(new File([b], 'photos_' + stamp() + '.jpg', { type: 'image/jpeg', lastModified: Date.now() })) : rej(new Error('join')); }, 'image/jpeg', 0.85);
      });
    });
  }

  function close(keepSession) {
    var old = document.querySelectorAll('.gcm');
    [].forEach.call(old, function (n) { n.remove(); });
    if (keepSession) return;
    stopStream();
    if (S) S.shots.forEach(function (x) { setTimeout(function () { try { URL.revokeObjectURL(x.url); } catch (e) {} }, 4000); });
    S = null;
  }
  function note(msg) {
    var d = root('sheet');
    d.innerHTML = '<div class="gcm-card"><p style="color:#f4f0e5;font-size:14px">' + esc(msg) + '</p><button class="gcm-big alt" data-gcm="x">OK</button></div>';
    d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-gcm]')) close(); });
  }

  /* ---------------------------------------------------------------- take over taps on photo fields (phones only) */
  if (touch && canSet) {
    document.addEventListener('click', function (e) {
      var el = e.target;
      if (!el || el.tagName !== 'INPUT') return;
      if (el.__ggmPass) { el.__ggmPass = false; return; }      // "Choose from gallery": the normal picker
      var k = kindOf(el);
      if (!k) return;
      e.preventDefault();                                      // no phone picker; the page's own click code still runs
      if (k.direct) openCam(el, k); else chooser(el, k);
    }, true);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') stopStream();
      else if (S && S.mode === 'live' && !S.stream && S.d && document.body.contains(S.d)) startStream();
    });
  }

  window.GGMCam = { open: function (el) { var k = kindOf(el) || { multi: !!(el && el.multiple), direct: true, any: false }; openCam(el, k); }, kindOf: kindOf, close: close };
}
