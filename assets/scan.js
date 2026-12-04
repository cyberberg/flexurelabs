/* Flexure wrist scan v4 — worn device as the ruler, two photos (top + side), silhouette fit. Qualification build.
   No network calls: photos never leave the browser. */
(function () {
  'use strict';
  var VERSION = 'flexure-wrist-scan/v2.0.0-mockup';
  /* Footer shop/social links. Flip a value here to show or hide a link without other edits.
     Etsy is on; Instagram and email stay off until Justin asks. */
  var SOCIAL = { etsy: true, instagram: false, email: false };
  (function () {
    var r = document.documentElement;
    r.setAttribute('data-social-etsy', SOCIAL.etsy ? 'on' : 'off');
    r.setAttribute('data-social-instagram', SOCIAL.instagram ? 'on' : 'off');
    r.setAttribute('data-social-email', SOCIAL.email ? 'on' : 'off');
  })();

  var $ = function (id) { return document.getElementById(id); };
  var DPR = Math.min(window.devicePixelRatio || 1, 3);
  var GOLD = '#E0B06A', COPPER = '#C87D55';

  /* ---------- math ---------- */
  function ramanujan2(a, b) { var h = Math.pow((a - b) / (a + b), 2); return Math.PI * (a + b) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h))); }
  function ramanujan1(a, b) { return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); }
  function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  function fmt(v, d) { return isFinite(v) ? v.toFixed(d == null ? 1 : d) : '—'; }
  // Provisional sizes 1-10: 8 mm steps over 135-215 mm wrist circumference (clamped at the ends).
  var SIZE_LO = 135, SIZE_STEP = 8, SIZE_N = 10;
  function sizeFor(c) { return Math.max(1, Math.min(SIZE_N, Math.floor((c - SIZE_LO) / SIZE_STEP) + 1)); }
  function sizeCenters() { var o = []; for (var n = 1; n <= SIZE_N; n++) o.push(SIZE_LO + SIZE_STEP * (n - 0.5)); return o; }

  /* ---------- devices ---------- */
  // L = length along the arm for watches (12-6), W = width across the wrist, H = height. WHOOP pod: long edge assumed across the wrist (editable).
  var DEVICES = {
    whoop:  { name: 'WHOOP 5.0',       L: 34.7, W: 24,   H: 10.6, across: 'L', status: 'indep', tag: 'Independent measurement', src: 'Pod size from independent measurements; WHOOP does not publish dimensions (the5krunner.com).' },
    f91w:   { name: 'Casio F-91W',     L: 38.2, W: 35.2, H: 8.5,  across: 'W', status: 'maker', tag: 'Maker spec', src: 'casio.com, F-91W-1 case size 38.2 × 35.2 × 8.5 mm.' },
    ae1200: { name: 'Casio AE-1200',   L: 45,   W: 42.1, H: 12.5, across: 'W', status: 'maker', tag: 'Maker spec', src: 'casio.com, AE-1200WH-1AV case size 45 × 42.1 × 12.5 mm.' },
    a158w:  { name: 'Casio A158W',     L: 36.8, W: 33.2, H: 8.2,  across: 'W', status: 'dist',  tag: 'Casio-listed spec', src: 'Casio flagship store (Jebsen), A158WA-1 case size 36.8 × 33.2 × 8.2 mm.' },
    apple:  { name: 'Apple Watch',     L: 42,   W: 36,   H: 9.7,  across: 'W', status: 'maker', tag: 'Maker spec', src: 'Apple Support, Series 10: 42 mm = 42 × 36 × 9.7 mm; 46 mm = 46 × 39 × 9.7 mm. Other generations differ; edit if needed.' },
    other:  { name: '',                L: null, W: null, H: null, across: 'W', status: 'user',  tag: 'Your numbers', src: 'Used as typed.' }
  };
  var APPLE = { 42: { L: 42, W: 36, H: 9.7 }, 46: { L: 46, W: 39, H: 9.7 } };
  var dev = { id: 'whoop', apple: 42, name: 'WHOOP 5.0', L: 34.7, W: 24, H: 10.6, edited: false };
  var st = { max: 1, cur: 1, topEdge: 'L', sideEdge: 'along', result: null, sample2: false, sample3: false, touched2: false, touched3: false };

  /* ---------- Stage: canvas + draggable spans + loupe ---------- */
  function Stage(canvas, wrap, empty, defs, cb) {
    this.cv = canvas; this.wrap = wrap; this.empty = empty; this.ctx = canvas.getContext('2d'); this.defs = defs; this.cb = cb || {};
    this.img = null; this.iw = 0; this.ih = 0; this.k = 1; this.cssScale = 1; this.spans = {}; this.sel = null; this.drag = null; this.start = null;
    this._bind();
  }
  Stage.prototype.setImage = function (bmp, w, h) {
    this.img = bmp; this.iw = w; this.ih = h; this.sel = null;
    this.cv.hidden = false; this.empty.hidden = true; this.defaults(); this.layout(); this.draw(); this._emit();
  };
  Stage.prototype.clear = function () { this.img = null; this.cv.hidden = true; this.empty.hidden = false; this.spans = {}; this.sel = null; this._emit(); };
  Stage.prototype.defaults = function () {
    var w = this.iw, h = this.ih;
    this.spans.ref = { a: { x: .3 * w, y: .32 * h }, b: { x: .3 * w, y: .52 * h } };
    this.spans.meas = { a: { x: .62 * w, y: .24 * h }, b: { x: .62 * w, y: .78 * h } };
  };
  Stage.prototype.setSpans = function (o) { for (var k in o) this.spans[k] = { a: { x: o[k][0], y: o[k][1] }, b: { x: o[k][2], y: o[k][3] } }; this.draw(); this._emit(); };
  Stage.prototype.layout = function () {
    if (!this.img) return;
    var avail = this.wrap.clientWidth - 2, availH = this.wrap.clientHeight - 2;
    if (avail < 80 || availH < 80) return;
    var s = Math.min(avail / this.iw, availH / this.ih);
    this.cssScale = s;
    this.cv.style.width = Math.round(this.iw * s) + 'px'; this.cv.style.height = Math.round(this.ih * s) + 'px';
    this.cv.width = Math.round(this.iw * s * DPR); this.cv.height = Math.round(this.ih * s * DPR); this.k = this.cv.width / this.iw;
  };
  Stage.prototype._pt = function (e) { var r = this.cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * this.iw, y: (e.clientY - r.top) / r.height * this.ih }; };
  Stage.prototype._hit = function (p, touch) {
    var rad = (touch ? 32 : 16) / this.cssScale, best = null, bd = rad;
    this.defs.forEach(function (d) {
      var s = this.spans[d.key]; if (!s) return;
      ['a', 'b'].forEach(function (end) { var q = dist(p, s[end]); if (q <= bd) { bd = q; best = { key: d.key, end: end }; } });
    }, this);
    return best;
  };
  Stage.prototype._bind = function () {
    var self = this, cv = this.cv;
    cv.addEventListener('touchstart', function (e) { if (!self.img || e.touches.length !== 1) return; if (self._hit(self._pt(e.touches[0]), true)) e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', function (e) { if (self.drag) e.preventDefault(); }, { passive: false });
    cv.addEventListener('pointerdown', function (e) {
      if (!self.img) return;
      var p = self._pt(e), h = self._hit(p, e.pointerType !== 'mouse'); if (!h) return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId); cv.focus({ preventScroll: true });
      var pt = self.spans[h.key][h.end];
      self.drag = { key: h.key, end: h.end, touch: e.pointerType !== 'mouse' };
      self.start = { x: p.x, y: p.y, pt: { x: pt.x, y: pt.y } };   // touch: relative drag so the finger never covers the point
      self.sel = { key: h.key, end: h.end }; cv.classList.add('dragging'); self.draw(); self._emit(); if (self.cb.touched) self.cb.touched();
    });
    cv.addEventListener('pointermove', function (e) {
      if (!self.img) return; var p = self._pt(e);
      if (self.drag) {
        var d = self.drag, pt = self.spans[d.key][d.end];
        if (d.touch) { pt.x = self.start.pt.x + (p.x - self.start.x); pt.y = self.start.pt.y + (p.y - self.start.y); } else { pt.x = p.x; pt.y = p.y; }
        pt.x = Math.max(0, Math.min(self.iw, pt.x)); pt.y = Math.max(0, Math.min(self.ih, pt.y)); self.draw(); self._emit();
      } else cv.style.cursor = self._hit(p, false) ? 'grab' : 'default';
    });
    function up(e) { if (!self.drag) return; self.drag = null; cv.classList.remove('dragging'); try { cv.releasePointerCapture(e.pointerId); } catch (_) {} self.draw(); self._emit(); }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('keydown', function (e) {
      if (!self.sel) return; var s = e.shiftKey ? 10 : 1, dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -s; else if (e.key === 'ArrowRight') dx = s; else if (e.key === 'ArrowUp') dy = -s; else if (e.key === 'ArrowDown') dy = s; else return;
      e.preventDefault(); self.nudge(dx, dy);
    });
    window.addEventListener('resize', function () { if (self.img && !self.cv.hidden) { self.layout(); self.draw(); } });
  };
  Stage.prototype.nudge = function (dx, dy) {
    if (!this.sel) return; var pt = this.spans[this.sel.key][this.sel.end];
    pt.x = Math.max(0, Math.min(this.iw, pt.x + dx)); pt.y = Math.max(0, Math.min(this.ih, pt.y + dy)); this.draw(); this._emit();
    if (this.cb.touched) this.cb.touched();
  };
  Stage.prototype._emit = function () { if (this.cb.change) this.cb.change(this); };
  Stage.prototype.px = function (key) { var s = this.spans[key]; return s ? dist(s.a, s.b) : 0; };
  Stage.prototype.draw = function () {
    if (!this.img) return; var c = this.ctx, u = DPR, self = this;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(this.img, 0, 0, this.cv.width, this.cv.height);
    this.defs.forEach(function (d) { if (self.spans[d.key]) self._span(c, d, self.spans[d.key], self.k, u); });
    if (this.drag) this._loupe(c, this.k, u);
  };
  Stage.prototype._span = function (c, d, s, k, u) {
    var ax = s.a.x * k, ay = s.a.y * k, bx = s.b.x * k, by = s.b.y * k, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, self = this;
    c.save(); c.lineCap = 'round';
    c.shadowColor = d.color; c.shadowBlur = 8 * u;
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.lineWidth = 1.3 * u; c.strokeStyle = d.color; c.setLineDash([6 * u, 5 * u]); c.stroke(); c.setLineDash([]);
    [['a', ax, ay], ['b', bx, by]].forEach(function (e) {
      var x = e[1], y = e[2], sel = self.sel && self.sel.key === d.key && self.sel.end === e[0], r = (sel ? 11 : 9) * u, gap = 3 * u, tk = 16 * u;
      c.shadowBlur = 10 * u; c.lineWidth = 1.6 * u; c.strokeStyle = sel ? '#fff' : d.color;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(x - nx * tk, y - ny * tk); c.lineTo(x - nx * (r + gap), y - ny * (r + gap)); c.moveTo(x + nx * (r + gap), y + ny * (r + gap)); c.lineTo(x + nx * tk, y + ny * tk); c.stroke();
      var ux = dx / L, uy = dy / L, sgn = e[0] === 'a' ? -1 : 1;
      c.beginPath(); c.moveTo(x + sgn * ux * (r + gap), y + sgn * uy * (r + gap)); c.lineTo(x + sgn * ux * (r + gap + 7 * u), y + sgn * uy * (r + gap + 7 * u)); c.stroke();
      c.beginPath(); c.arc(x, y, 1.6 * u, 0, Math.PI * 2); c.fillStyle = d.color; c.fill();
    });
    c.restore();
    var txt = this.cb.label ? this.cb.label(d.key, dist(s.a, s.b)) : '';
    if (txt) {
      var sg = d.key === 'meas' ? -1 : 1, mx = (ax + bx) / 2 + sg * nx * 26 * u, my = (ay + by) / 2 + sg * ny * 26 * u + (d.key === 'meas' ? 26 * u : 0);
      c.font = '500 ' + (11 * u) + 'px ui-monospace,Menlo,Consolas,monospace'; var tw = c.measureText(txt).width + 14 * u;
      mx = Math.max(tw / 2 + 4 * u, Math.min(this.cv.width - tw / 2 - 4 * u, mx)); my = Math.max(14 * u, Math.min(this.cv.height - 14 * u, my));
      c.fillStyle = 'rgba(10,9,8,.82)'; c.fillRect(mx - tw / 2, my - 10 * u, tw, 20 * u); c.lineWidth = 1 * u; c.strokeStyle = d.color; c.globalAlpha = .6; c.strokeRect(mx - tw / 2, my - 10 * u, tw, 20 * u); c.globalAlpha = 1;
      c.fillStyle = d.color; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, mx, my + .5 * u);
    }
  };
  Stage.prototype._loupe = function (c, k, u) {
    var dr = this.drag, d = this.defs.filter(function (x) { return x.key === dr.key; })[0], s = this.spans[dr.key], pt = s[dr.end], other = s[dr.end === 'a' ? 'b' : 'a'];
    var R = 66 * u, Z = 5, px = pt.x * k, py = pt.y * k, cx = px, cy = py - 108 * u;
    if (cy - R < 4 * u) cy = py + 108 * u;
    cx = Math.max(R + 4 * u, Math.min(this.cv.width - R - 4 * u, cx)); cy = Math.max(R + 4 * u, Math.min(this.cv.height - R - 4 * u, cy));
    var srcR = R / (k * Z);
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.closePath(); c.clip(); c.fillStyle = '#0a0908'; c.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    c.imageSmoothingEnabled = Z * k < 1.5; c.drawImage(this.img, pt.x - srcR, pt.y - srcR, 2 * srcR, 2 * srcR, cx - R, cy - R, 2 * R, 2 * R);
    var vx = (other.x - pt.x), vy = (other.y - pt.y), vl = Math.hypot(vx, vy) || 1, nx = -vy / vl, ny = vx / vl;
    c.lineWidth = 1.1 * u; c.strokeStyle = d.color; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + vx / vl * R * 1.5, cy + vy / vl * R * 1.5); c.stroke();
    c.beginPath(); c.moveTo(cx - nx * R, cy - ny * R); c.lineTo(cx + nx * R, cy + ny * R); c.setLineDash([4 * u, 3 * u]); c.stroke(); c.setLineDash([]);
    c.lineWidth = 1 * u; c.strokeStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.moveTo(cx - 9 * u, cy); c.lineTo(cx + 9 * u, cy); c.moveTo(cx, cy - 9 * u); c.lineTo(cx, cy + 9 * u); c.stroke();
    c.restore();
    c.save(); c.shadowColor = d.color; c.shadowBlur = 14 * u; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.lineWidth = 2 * u; c.strokeStyle = d.color; c.stroke(); c.restore();
    c.font = '500 ' + (9 * u) + 'px ui-monospace,Menlo,monospace'; c.fillStyle = d.color; c.textAlign = 'center'; c.fillText('5×', cx, cy + R + 12 * u);
  };

  /* ---------- reference geometry ---------- */
  function dimMm(key) { var v = dev[key]; return v > 0 ? v : null; }
  function topRefMm() { return dimMm(st.topEdge); }
  function alongKey() { return st.topEdge === 'L' ? 'W' : 'L'; }
  function sideRefMm() { return st.sideEdge === 'H' ? dimMm('H') : dimMm(alongKey()); }
  var KEYNAME = { L: 'Length', W: 'Width', H: 'Height' };

  var stage2 = new Stage($('cv2'), $('vf2'), $('empty2'), [{ key: 'ref', color: GOLD }, { key: 'meas', color: COPPER }], {
    change: function () { hud2(); }, touched: function () { st.touched2 = true; $('hint2').hidden = true; },
    label: function (key, lp) {
      var ppm = ppm2(); if (key === 'ref') return 'DEVICE ' + (topRefMm() ? fmt(topRefMm(), 1) + ' mm' : Math.round(lp) + ' px');
      return ppm ? 'WIDTH ' + fmt(lp / ppm, 1) + ' mm' : '';
    }
  });
  var stage3 = new Stage($('cv3'), $('vf3'), $('empty3'), [{ key: 'ref', color: GOLD }, { key: 'meas', color: COPPER }], {
    change: function () { hud3(); }, touched: function () { st.touched3 = true; $('hint3').hidden = true; },
    label: function (key, lp) {
      var ppm = ppm3(); if (key === 'ref') return 'DEVICE ' + (sideRefMm() ? fmt(sideRefMm(), 1) + ' mm' : Math.round(lp) + ' px');
      return ppm ? 'THICKNESS ' + fmt(lp / ppm, 1) + ' mm' : '';
    }
  });
  function ppm2() { var m = topRefMm(); return m && stage2.img ? stage2.px('ref') / m : 0; }
  function ppm3() { var m = sideRefMm(); return m && stage3.img ? stage3.px('ref') / m : 0; }
  function scaleWord(px) { return px >= 160 ? 'Locked' : px >= 80 ? 'Fair' : 'Weak'; }
  function hud2() {
    var h = $('hud2'); if (!stage2.img) { h.hidden = true; $('bar2').hidden = true; $('btnTo3').disabled = true; return; }
    var p = ppm2(), px = stage2.px('ref'), w = p ? stage2.px('meas') / p : 0;
    h.hidden = false; h.classList.toggle('warn', !p || px < 80);
    h.innerHTML = p ? '<b>' + fmt(p, 2) + ' px/mm</b> · <span>Top Scale ' + scaleWord(px) + '</span> · <em>Width ' + fmt(w, 1) + ' mm</em>' : '<span>Enter the device size in step 01</span>';
    $('bar2').hidden = false; $('hint2').hidden = st.touched2 || st.sample2;
    $('sel2').textContent = stage2.sel ? (stage2.sel.key === 'ref' ? 'Device ' : 'Wrist ') + stage2.sel.end.toUpperCase() : 'Select a reticle';
    $('btnTo3').disabled = !(p && px >= 5 && stage2.px('meas') >= 5);
  }
  function hud3() {
    var h = $('hud3'); if (!stage3.img) { h.hidden = true; $('bar3').hidden = true; $('btnGen').disabled = true; return; }
    var p = ppm3(), px = stage3.px('ref'), t = p ? stage3.px('meas') / p : 0;
    h.hidden = false; h.classList.toggle('warn', !p || px < 80);
    h.innerHTML = p ? '<b>' + fmt(p, 2) + ' px/mm</b> · <span>Side Scale ' + scaleWord(px) + '</span> · <em>Thickness ' + fmt(t, 1) + ' mm</em> · <span>Ellipse Ready</span>' : '<span>Pick the device edge you can see</span>';
    $('bar3').hidden = false; $('hint3').hidden = st.touched3 || st.sample3;
    $('sel3').textContent = stage3.sel ? (stage3.sel.key === 'ref' ? 'Device ' : 'Wrist ') + stage3.sel.end.toUpperCase() : 'Select a reticle';
    $('btnGen').disabled = !(p && px >= 5 && stage3.px('meas') >= 5);
  }

  /* ---------- device step ---------- */
  function setStatus() {
    var d = DEVICES[dev.id], tag = $('specTag');
    tag.textContent = dev.edited && dev.id !== 'other' ? 'Edited by you' : d.tag; tag.className = 'tag' + (d.status === 'maker' && !dev.edited ? ' maker' : '');
    $('specSrc').textContent = dev.edited && dev.id !== 'other' ? 'Values changed from the listed spec.' : d.src;
    $('otherHint').hidden = dev.id !== 'other'; $('otherNameWrap').hidden = dev.id !== 'other'; $('appleSizes').hidden = dev.id !== 'apple';
  }
  function pickDevice(id) {
    var d = DEVICES[id]; dev.id = id; dev.edited = false;
    var v = id === 'apple' ? APPLE[dev.apple] : d;
    dev.L = v.L; dev.W = v.W; dev.H = v.H; dev.name = id === 'apple' ? 'Apple Watch ' + dev.apple + ' mm' : d.name;
    $('dL').value = dev.L == null ? '' : dev.L; $('dW').value = dev.W == null ? '' : dev.W; $('dH').value = dev.H == null ? '' : dev.H;
    if (id === 'other') { dev.name = $('devName').value.trim(); }
    st.topEdge = d.across; st.sideEdge = 'along';
    Array.prototype.forEach.call(document.querySelectorAll('#devPills .pill'), function (b) { var on = b.dataset.dev === id; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    setStatus(); $('err1').textContent = '';
  }
  Array.prototype.forEach.call(document.querySelectorAll('#devPills .pill'), function (b) { b.addEventListener('click', function () { pickDevice(b.dataset.dev); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#appleSizes .pill'), function (b) {
    b.addEventListener('click', function () {
      dev.apple = +b.dataset.apple; Array.prototype.forEach.call(document.querySelectorAll('#appleSizes .pill'), function (x) { x.classList.toggle('on', x === b); });
      pickDevice('apple');
    });
  });
  ['dL', 'dW', 'dH'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      var key = id.slice(1), v = parseFloat($(id).value); dev[key] = v > 0 ? v : null;
      if (dev.id !== 'other') dev.edited = true; setStatus();
    });
  });
  $('devName').addEventListener('input', function () { dev.name = $('devName').value.trim(); });

  function buildEdgePicks() {
    var h2 = '<span class="mono">Mark the device\'s</span>';
    ['L', 'W'].forEach(function (k) {
      var on = st.topEdge === k, v = dimMm(k);
      h2 += '<button type="button" class="pill' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-e="' + k + '"' + (v ? '' : ' disabled') + '>' + KEYNAME[k] + ' ' + (v ? fmt(v, 1) + ' mm' : '—') + '</button>';
    });
    $('edgePick2').innerHTML = h2;
    var ak = alongKey(), h3 = '<span class="mono">Visible device edge</span>';
    h3 += '<button type="button" class="pill' + (st.sideEdge === 'along' ? ' on' : '') + '" role="radio" aria-checked="' + (st.sideEdge === 'along') + '" data-s="along"' + (dimMm(ak) ? '' : ' disabled') + '>' + KEYNAME[ak] + ' ' + (dimMm(ak) ? fmt(dimMm(ak), 1) + ' mm' : '—') + '</button>';
    if (dimMm('H')) h3 += '<button type="button" class="pill' + (st.sideEdge === 'H' ? ' on' : '') + '" role="radio" aria-checked="' + (st.sideEdge === 'H') + '" data-s="H">Height ' + fmt(dimMm('H'), 1) + ' mm</button>';
    $('edgePick3').innerHTML = h3;
  }
  $('edgePick2').addEventListener('click', function (e) { var b = e.target.closest('button[data-e]'); if (!b || b.disabled) return; st.topEdge = b.dataset.e; if (st.sideEdge === 'along') { /* follows */ } buildEdgePicks(); hud2(); stage2.draw(); });
  $('edgePick3').addEventListener('click', function (e) { var b = e.target.closest('button[data-s]'); if (!b || b.disabled) return; st.sideEdge = b.dataset.s; buildEdgePicks(); hud3(); stage3.draw(); });

  function validateDevice() {
    if (dev.id === 'other' && !dev.name) return 'Type the name of the device you are wearing.';
    if (!(dev.L >= 5 && dev.L <= 120) || !(dev.W >= 5 && dev.W <= 120)) return 'Enter the device length and width in mm (5–120).';
    if (dev.H != null && !(dev.H >= 0 && dev.H <= 40)) return 'Height must be 0–40 mm (or leave it empty).';
    return '';
  }
  $('btnStart').addEventListener('click', function () {
    var e = validateDevice(); $('err1').textContent = e; if (e) return;
    if (dev.id === 'other' && !dev.name) dev.name = 'Custom device';
    buildEdgePicks(); go(2);
  });

  /* ---------- images ---------- */
  var SAMPLE = {
    top:  { ref: [700.5, 462, 700, 739.5], meas: [900, 352.8, 900, 848.5] },
    side: { ref: [604.5, 470, 796, 470.5], meas: [900, 532.5, 900, 868.5] }
  };
  function loadBitmap(src) {
    function viaImg(s) { return new Promise(function (res, rej) { var url = typeof s === 'string' ? s : URL.createObjectURL(s), im = new Image(); im.onload = function () { res({ bmp: im, w: im.naturalWidth, h: im.naturalHeight }); }; im.onerror = function () { rej(new Error('Could not read that image (try JPEG or PNG).')); }; im.src = url; }); }
    if (typeof src !== 'string' && window.createImageBitmap) return createImageBitmap(src, { imageOrientation: 'from-image' }).then(function (b) { return { bmp: b, w: b.width, h: b.height }; }).catch(function () { return viaImg(src); });
    return viaImg(src);
  }
  function useImage(stage, which, src, sample) {
    var errEl = $('err' + which); errEl.textContent = '';
    return loadBitmap(src).then(function (r) {
      var bmp = r.bmp, w = r.w, h = r.h, MAXD = 6000;
      if (Math.max(w, h) > MAXD) { var f = MAXD / Math.max(w, h), c = document.createElement('canvas'); c.width = Math.round(w * f); c.height = Math.round(h * f); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp = c; w = c.width; h = c.height; }
      st['sample' + which] = !!sample; st['touched' + which] = false;
      stage.setImage(bmp, w, h);
      if (sample) {
        if (dev.id !== 'whoop') { pickDevice('whoop'); }
        st.topEdge = 'L'; st.sideEdge = 'along'; buildEdgePicks();
        stage.setSpans(which === 2 ? SAMPLE.top : SAMPLE.side);
      }
      $('synth' + which).hidden = !sample;
      stage.layout(); stage.draw(); (which === 2 ? hud2 : hud3)();
    }).catch(function (e) { errEl.textContent = e.message || 'Could not load that image.'; });
  }
  [2, 3].forEach(function (n) {
    var stage = n === 2 ? stage2 : stage3;
    $('up' + n).addEventListener('change', function (e) { var f = e.target.files[0]; if (f) useImage(stage, n, f); e.target.value = ''; });
    $('cap' + n).addEventListener('change', function (e) { var f = e.target.files[0]; if (f) useImage(stage, n, f); e.target.value = ''; });
    $('sample' + n).addEventListener('click', function () { useImage(stage, n, n === 2 ? 'assets/img/sample-top.png' : 'assets/img/sample-side.png', true); });
    var vf = $('vf' + n);
    vf.addEventListener('dragover', function (e) { e.preventDefault(); });
    vf.addEventListener('drop', function (e) { e.preventDefault(); var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f && /^image\//.test(f.type)) useImage(stage, n, f); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-reset]'), function (b) {
    b.addEventListener('click', function () { var n = +b.dataset.reset; (n === 2 ? stage2 : stage3).clear(); st['sample' + n] = false; $('synth' + n).hidden = true; (n === 2 ? hud2 : hud3)(); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.nudge button'), function (b) {
    b.addEventListener('click', function () { var d = b.dataset.d.split(',').map(Number); (b.dataset.n === '2' ? stage2 : stage3).nudge(d[0], d[1]); });
  });

  /* ---------- webcam ---------- */
  var camStream = null, camTarget = 2;
  function stopCam() { if (camStream) camStream.getTracks().forEach(function (t) { t.stop(); }); camStream = null; $('camModal').hidden = true; $('cam').srcObject = null; }
  Array.prototype.forEach.call(document.querySelectorAll('[data-cam]'), function (b) {
    b.addEventListener('click', function () {
      camTarget = +b.dataset.cam; var errEl = $('err' + camTarget); errEl.textContent = '';
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { errEl.textContent = 'Camera access needs https or localhost. Use Take photo or Upload.'; return; }
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
        .then(function (s) { camStream = s; $('cam').srcObject = s; $('camModal').hidden = false; return $('cam').play(); })
        .catch(function (e) { stopCam(); errEl.textContent = 'Could not open the camera (' + (e && e.name || 'error') + '). Use Take photo or Upload.'; });
    });
  });
  $('camCancel').addEventListener('click', stopCam);
  $('camSnap').addEventListener('click', function () {
    var v = $('cam'); if (!v.videoWidth) return; var c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); stopCam();
    var stage = camTarget === 2 ? stage2 : stage3; st['sample' + camTarget] = false; st['touched' + camTarget] = false; $('synth' + camTarget).hidden = true;
    stage.setImage(c, c.width, c.height); stage.layout(); stage.draw(); (camTarget === 2 ? hud2 : hud3)();
  });

  /* ---------- navigation ---------- */
  function showLayer(n) {
    $('layerDevice').hidden = n !== 1;
    $('vf2').hidden = n !== 2;
    $('vf3').hidden = n !== 3;
    $('fitFig').hidden = n !== 4;
  }
  function go(n) {
    st.cur = n; if (n > st.max) st.max = n;
    for (var i = 1; i <= 4; i++) $('st' + i).hidden = i !== n;
    Array.prototype.forEach.call(document.querySelectorAll('#stepper button'), function (b) {
      var i = +b.dataset.go; b.classList.toggle('on', i === n); b.classList.toggle('done', i < n || (i > n && i <= st.max)); b.disabled = i > st.max || i === n;
      if (i === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('app').dataset.stage = n;
    showLayer(n);
    if (n === 2) { void $('vf2').offsetWidth; buildEdgePicks(); stage2.layout(); stage2.draw(); hud2(); }
    if (n === 3) { void $('vf3').offsetWidth; buildEdgePicks(); stage3.layout(); stage3.draw(); hud3(); }
    if ($('pane')) $('pane').scrollTop = 0;
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-go]'), function (b) { b.addEventListener('click', function () { if (!b.disabled) go(+b.dataset.go); }); });
  $('btnTo3').addEventListener('click', function () { go(3); });

  /* ---------- scan computation ---------- */
  function grade(refPx, ppm, longEdge) {
    var g = 0, why = [];
    if (refPx < 80) { g = 2; why.push('device span only ' + Math.round(refPx) + ' px'); } else if (refPx < 160) { g = 1; why.push('device span ' + Math.round(refPx) + ' px'); }
    if (ppm < 3 && g < 1) { g = 1; why.push('only ' + fmt(ppm, 1) + ' px/mm'); }
    if (longEdge < 1000 && g < 1) { g = 1; why.push('low-resolution photo'); }
    return { g: g, why: why };
  }
  function generate() {
    var m2 = topRefMm(), m3 = sideRefMm(), errEl = $('err3'); errEl.textContent = '';
    if (!stage2.img || !stage3.img || !m2 || !m3) { errEl.textContent = 'Both photos and the device size are needed.'; return; }
    var pT = stage2.px('ref') / m2, pS = stage3.px('ref') / m3;
    var width = stage2.px('meas') / pT, thick = stage3.px('meas') / pS;
    var a = width / 2, b = thick / 2, C = ramanujan2(a, b), ratio = thick / width;
    // heuristic 1σ terms: endpoint placement (1 px/end with loupe), scale, 1.5% parallax floor (device is on the wrist plane)
    var EPS = 1.0, sPar = 0.015;
    var relA = Math.hypot(Math.SQRT2 * EPS / stage2.px('ref'), Math.SQRT2 * EPS / stage2.px('meas'), sPar);
    var relB = Math.hypot(Math.SQRT2 * EPS / stage3.px('ref'), Math.SQRT2 * EPS / stage3.px('meas'), sPar), e = 1e-3;
    var wa = (ramanujan2(a * (1 + e), b) - C) / (C * e), wb = (ramanujan2(a, b * (1 + e)) - C) / (C * e);
    var rel = Math.hypot(wa * relA, wb * relB), unc = 2 * rel * C;
    var gT = grade(stage2.px('ref'), pT, Math.max(stage2.iw, stage2.ih)), gS = grade(stage3.px('ref'), pS, Math.max(stage3.iw, stage3.ih));
    var ratioOdd = ratio < 0.45 || ratio > 1.05, worst = Math.max(gT.g, gS.g, ratioOdd ? 1 : 0), gname = ['good', 'fair', 'poor'][worst];
    var size = sizeFor(C), sLo = sizeFor(C - unc), sHi = sizeFor(C + unc);
    var res = {
      schema: VERSION, timestamp: new Date().toISOString(),
      device: { preset: dev.id, name: dev.name, length_mm: dev.L, width_mm: dev.W, height_mm: dev.H, spec_status: dev.edited ? 'edited' : DEVICES[dev.id].status },
      top: { device_edge: st.topEdge === 'L' ? 'length' : 'width', ref_mm: m2, ref_px: +stage2.px('ref').toFixed(2), px_per_mm: +pT.toFixed(4), wrist_width_px: +stage2.px('meas').toFixed(2), wrist_width_mm: +width.toFixed(2), sample_image: st.sample2, image: { w: stage2.iw, h: stage2.ih },
        endpoints_px: { ref: [stage2.spans.ref.a, stage2.spans.ref.b].map(pt), wrist: [stage2.spans.meas.a, stage2.spans.meas.b].map(pt) } },
      side: { device_edge: st.sideEdge === 'H' ? 'height' : (alongKey() === 'L' ? 'length' : 'width'), ref_mm: m3, ref_px: +stage3.px('ref').toFixed(2), px_per_mm: +pS.toFixed(4), thickness_px: +stage3.px('meas').toFixed(2), thickness_mm: +thick.toFixed(2), sample_image: st.sample3, image: { w: stage3.iw, h: stage3.ih },
        endpoints_px: { ref: [stage3.spans.ref.a, stage3.spans.ref.b].map(pt), thickness: [stage3.spans.meas.a, stage3.spans.meas.b].map(pt) } },
      aspect_ratio: +ratio.toFixed(3), ellipse_formula: 'ramanujan-II',
      circumference_mm: +C.toFixed(1), circumference_in: +(C / 25.4).toFixed(2),
      uncertainty_mm_95: +unc.toFixed(1), uncertainty_note: 'heuristic 2σ (placement, scale, 1.5% parallax floor); not yet validated',
      size: size, size_range_in_uncertainty: sLo === sHi ? null : [sLo, sHi], size_chart: 'provisional-v1: sizes 1-10, 8 mm steps over 135-215 mm wrist circumference (placeholder)',
      fit: 'snug', target_band_mm: +(C * 0.97).toFixed(1),
      calibration_quality: gname, quality_notes: gT.why.map(function (x) { return 'top: ' + x; }).concat(gS.why.map(function (x) { return 'side: ' + x; })).concat(ratioOdd ? ['unusual thickness/width ratio ' + fmt(ratio, 2)] : []),
      ground_truth_circumference_mm: null, error_mm: null, error_pct: null
    };
    st.result = res; st.gT = gT; st.gS = gS; st.ratioOdd = ratioOdd; st.unc = unc; st.sLo = sLo; st.sHi = sHi;
    render(res);
    go(4);
  }
  function pt(p) { return [+p.x.toFixed(1), +p.y.toFixed(1)]; }
  $('btnGen').addEventListener('click', generate);

  function render(r) {
    var C = r.circumference_mm, w = r.top.wrist_width_mm, t = r.side.thickness_mm;
    $('sizeNum').textContent = r.size;
    $('measLine').innerHTML = fmt(C, 0) + ' mm · ' + fmt(r.circumference_in, 2) + ' in · ±' + fmt(r.uncertainty_mm_95, 0) + ' mm<br>' + fmt(w, 1) + ' × ' + fmt(t, 1) + ' mm ellipse';
    setFit(r.fit);
    var q = r.calibration_quality, qtxt = q === 'good' ? 'Both photos have strong scale.' : q === 'fair' ? 'Scale is usable but not ideal: ' + r.quality_notes.join(', ') + '.' : 'Scale is weak: ' + r.quality_notes.join(', ') + '. Retake closer.';
    $('plain').textContent = 'Using your ' + (r.device.name || 'device') + ' as the ruler. ' + qtxt;
    // scale bar
    var pos = Math.max(0, Math.min(1, (C - SIZE_LO) / (SIZE_STEP * SIZE_N))) * 100, lo = Math.max(0, (C - st.unc - SIZE_LO) / (SIZE_STEP * SIZE_N)) * 100, hi = Math.min(1, (C + st.unc - SIZE_LO) / (SIZE_STEP * SIZE_N)) * 100;
    var cells = ''; for (var n = 1; n <= SIZE_N; n++) cells += '<div class="cell' + (n === r.size ? ' on' : '') + '" data-size="' + n + '">' + n + '</div>';
    $('scale').innerHTML = '<div class="pin" style="left:' + pos + '%"><span>' + fmt(C, 0) + ' mm</span></div><div class="track">' + cells + '</div><div class="unc" style="left:' + lo + '%;width:' + Math.max(0.5, hi - lo) + '%"></div><div class="ends"><span>135 mm</span><span>Provisional sizes · 8 mm steps</span><span>215 mm</span></div>';
    $('gt').value = ''; $('toast').textContent = ''; updateJson();
    drawFit(r);
  }
  function attr(id, a, v) { var el = $(id); if (el) el.setAttribute(a, v); }
  function drawFit(r) {
    var w = r.top.wrist_width_mm, t = r.side.thickness_mm, C = r.circumference_mm;
    if ($('silA')) $('silA').textContent = 'a  ' + fmt(w, 1) + ' mm';
    if ($('silB')) $('silB').textContent = 'b  ' + fmt(t, 1) + ' mm';
    var cx = 200, cy = 140, maxR = 112;
    var rx, ry;
    if (w >= t) { rx = maxR; ry = Math.max(18, maxR * (t / Math.max(w, 1e-6))); }
    else { ry = maxR; rx = Math.max(18, maxR * (w / Math.max(t, 1e-6))); }
    attr('ell', 'cx', cx); attr('ell', 'cy', cy); attr('ell', 'rx', rx.toFixed(2)); attr('ell', 'ry', ry.toFixed(2));
    attr('ellAxisX', 'x1', cx - rx); attr('ellAxisX', 'y1', cy); attr('ellAxisX', 'x2', cx + rx); attr('ellAxisX', 'y2', cy);
    attr('ellAxisY', 'x1', cx); attr('ellAxisY', 'y1', cy - ry); attr('ellAxisY', 'x2', cx); attr('ellAxisY', 'y2', cy + ry);
    var yDim = cy + ry + 22, xDim = cx + rx + 24;
    attr('dimA0', 'x1', cx - rx); attr('dimA0', 'y1', cy + ry); attr('dimA0', 'x2', cx - rx); attr('dimA0', 'y2', yDim);
    attr('dimA1', 'x1', cx + rx); attr('dimA1', 'y1', cy + ry); attr('dimA1', 'x2', cx + rx); attr('dimA1', 'y2', yDim);
    attr('dimALine', 'x1', cx - rx); attr('dimALine', 'y1', yDim); attr('dimALine', 'x2', cx + rx); attr('dimALine', 'y2', yDim);
    attr('dimAt0', 'x1', cx - rx); attr('dimAt0', 'y1', yDim - 6); attr('dimAt0', 'x2', cx - rx); attr('dimAt0', 'y2', yDim + 6);
    attr('dimAt1', 'x1', cx + rx); attr('dimAt1', 'y1', yDim - 6); attr('dimAt1', 'x2', cx + rx); attr('dimAt1', 'y2', yDim + 6);
    var labA = $('labA'); if (labA) { labA.setAttribute('x', cx); labA.setAttribute('y', yDim + 18); labA.textContent = 'Width a  ' + fmt(w, 1) + ' mm'; }
    attr('dimB0', 'x1', cx + rx); attr('dimB0', 'y1', cy - ry); attr('dimB0', 'x2', xDim); attr('dimB0', 'y2', cy - ry);
    attr('dimB1', 'x1', cx + rx); attr('dimB1', 'y1', cy + ry); attr('dimB1', 'x2', xDim); attr('dimB1', 'y2', cy + ry);
    attr('dimBLine', 'x1', xDim); attr('dimBLine', 'y1', cy - ry); attr('dimBLine', 'x2', xDim); attr('dimBLine', 'y2', cy + ry);
    attr('dimBt0', 'x1', xDim - 6); attr('dimBt0', 'y1', cy - ry); attr('dimBt0', 'x2', xDim + 6); attr('dimBt0', 'y2', cy - ry);
    attr('dimBt1', 'x1', xDim - 6); attr('dimBt1', 'y1', cy + ry); attr('dimBt1', 'x2', xDim + 6); attr('dimBt1', 'y2', cy + ry);
    var labB = $('labB'), labB1 = $('labB1'), labB2 = $('labB2'), lx = xDim + 10;
    if (labB) { labB.setAttribute('x', lx); labB.setAttribute('y', cy - 6); }
    if (labB1) { labB1.setAttribute('x', lx); labB1.textContent = 'Thickness b'; }
    if (labB2) { labB2.setAttribute('x', lx); labB2.textContent = fmt(t, 1) + ' mm'; }
    var labC = $('labC'), chip = $('labCbg'), txt = 'C  ' + fmt(C, 1) + ' mm';
    if (labC) { labC.setAttribute('x', cx); labC.setAttribute('y', cy + 5); labC.textContent = txt; }
    if (chip) {
      var tw = Math.max(72, txt.length * 7.2 + 20);
      chip.setAttribute('x', cx - tw / 2); chip.setAttribute('y', cy - 12);
      chip.setAttribute('width', tw); chip.setAttribute('height', 24);
    }
    var ticks = $('ellTicks');
    if (ticks) {
      var ns = 'http://www.w3.org/2000/svg', html = '';
      for (var i = 0; i < 12; i++) {
        var ang = i * Math.PI / 6, x0 = cx + rx * Math.cos(ang), y0 = cy + ry * Math.sin(ang);
        var nx = ry * Math.cos(ang), ny = rx * Math.sin(ang), nl = Math.hypot(nx, ny) || 1;
        nx /= nl; ny /= nl; var len = i % 3 === 0 ? 9 : 5;
        html += '<line x1="' + x0.toFixed(2) + '" y1="' + y0.toFixed(2) + '" x2="' + (x0 + nx * len).toFixed(2) + '" y2="' + (y0 + ny * len).toFixed(2) + '"/>';
      }
      ticks.innerHTML = html;
    }
    var title = $('ellTitle'); if (title) title.textContent = 'Elliptical wrist cross-section, ' + fmt(w, 1) + ' × ' + fmt(t, 1) + ' mm, circumference ' + fmt(C, 1) + ' mm';
  }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function setFit(f) {
    if (!st.result) return; st.result.fit = f; st.result.target_band_mm = +(st.result.circumference_mm * (f === 'snug' ? 0.97 : 1)).toFixed(1);
    Array.prototype.forEach.call(document.querySelectorAll('#fitSeg button'), function (b) { var on = b.dataset.fit === f; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    $('targetLine').textContent = (f === 'snug' ? 'Snug' : 'Standard') + ' band target ' + fmt(st.result.target_band_mm, 0) + ' mm · ' + fmt(st.result.target_band_mm / 25.4, 2) + ' in';
    updateJson();
  }
  Array.prototype.forEach.call(document.querySelectorAll('#fitSeg button'), function (b) { b.addEventListener('click', function () { setFit(b.dataset.fit); }); });

  function updateJson() {
    if (!st.result) return; var r = st.result, g = parseFloat($('gt').value);
    if (g > 0) { r.ground_truth_circumference_mm = g; r.error_mm = +(r.circumference_mm - g).toFixed(1); r.error_pct = +((r.circumference_mm - g) / g * 100).toFixed(2); $('gtOut').textContent = 'Error ' + (r.error_mm > 0 ? '+' : '') + r.error_mm + ' mm (' + (r.error_pct > 0 ? '+' : '') + r.error_pct + '%) vs tape'; }
    else { r.ground_truth_circumference_mm = null; r.error_mm = null; r.error_pct = null; $('gtOut').textContent = 'Enter a tape reading to see the error.'; }
    $('jsonOut').textContent = JSON.stringify(r, null, 2);
  }
  $('gt').addEventListener('input', updateJson);
  $('btnCopy').addEventListener('click', function () {
    updateJson(); var txt = $('jsonOut').textContent;
    function ok() { $('toast').textContent = 'Copied'; }
    function fallback() { var ta = document.createElement('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { $('toast').textContent = 'Select the JSON and copy it manually'; } document.body.removeChild(ta); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(ok, fallback); else fallback();
  });

  $('btnNew').addEventListener('click', function () {
    stopCam(); stage2.clear(); stage3.clear(); st.result = null; st.max = 1; st.sample2 = st.sample3 = false; st.touched2 = st.touched3 = false;
    $('synth2').hidden = $('synth3').hidden = true; $('drawer').open = false; hud2(); hud3(); go(1);
  });
  pickDevice('whoop'); buildEdgePicks(); hud2(); hud3();
  window.FlexureScan = { ramanujan1: ramanujan1, ramanujan2: ramanujan2, sizeFor: sizeFor, stage2: stage2, stage3: stage3, drawFit: drawFit, state: st, dev: dev, go: go, VERSION: VERSION };
})();
