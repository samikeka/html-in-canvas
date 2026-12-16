/* hic-core.js — shared engine for the HTML-in-Canvas games.
 *
 * Renders real, interactive HTML elements ("sprites") inside a <canvas> using the
 * HTML-in-Canvas API (content="drawable", drawElementImage, paint event,
 * updateElementGeometry). Where the API is missing, the very same sprites are
 * positioned as normal DOM with CSS transforms and SVG filters, so every game is
 * fully playable in any modern browser.
 *
 * Notes learned while testing Chrome 158:
 *  - drawElementImage(el, dx, dy) without a size draws at snapshot (device) pixels,
 *    so we always pass the CSS width/height as the destination size.
 *  - Source rects are in the element's CSS pixels.
 *  - Automatic geometry is misaligned when canvas pixels != CSS pixels (DPR 2), so we
 *    pass preserveElementGeometry:true and call updateElementGeometry ourselves with a
 *    CSS-pixel DOMMatrix. That keeps clicks, typing and focus exactly on the drawing.
 */
(() => {
  'use strict';
  const qs = new URLSearchParams(location.search);
  const CP = typeof HTMLCanvasElement !== 'undefined' ? HTMLCanvasElement.prototype : {};
  const C2 = typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D.prototype : {};
  const api2D = ('content' in CP || 'layoutsubtree' in CP) && 'drawElementImage' in C2 &&
    'requestPaint' in CP && 'updateElementGeometry' in CP;
  const GL2 = typeof WebGL2RenderingContext !== 'undefined' ? WebGL2RenderingContext.prototype : {};
  const apiGL = api2D && ('texElementSubImage2D' in GL2 || 'texElementImage2D' in GL2);
  const forced = qs.has('fallback');

  const HIC = {
    api2D, apiGL,
    native: api2D && !forced,
    nativeGL: apiGL && !forced && !qs.has('no-webgl'),
    lang: 'en', // English-only build
    muted: localStorage.getItem('hic-muted') === '1',
    pointer: { x: -9999, y: -9999, down: false, moved: 0, vx: 0, vy: 0 },
  };
  window.HIC = HIC;

  /* ---------------- small math helpers ---------------- */
  HIC.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  HIC.lerp = (a, b, t) => a + (b - a) * t;
  HIC.rand = (a, b) => a + Math.random() * (b - a);
  HIC.pick = arr => arr[(Math.random() * arr.length) | 0];
  HIC.shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  HIC.ease = { outBack: t => { const c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }, outCubic: t => 1 - Math.pow(1 - t, 3), inOut: t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2 };
  // critically-damped-ish spring step; returns [value, velocity]
  HIC.spring = (x, v, target, k, d, dt) => { const a = -k * (x - target) - d * v; v += a * dt; x += v * dt; return [x, v]; };

  /* ---------------- i18n ---------------- */
  HIC.t = obj => (obj == null ? '' : typeof obj === 'string' ? obj : (obj[HIC.lang] ?? obj.sq ?? ''));
  HIC.setLang = l => { HIC.lang = l; localStorage.setItem('hic-lang', l); document.documentElement.lang = l; document.dispatchEvent(new CustomEvent('hic-lang')); };
  document.documentElement.lang = HIC.lang;

  /* ---------------- pointer tracking ---------------- */
  let lastPT = performance.now();
  addEventListener('pointermove', e => {
    const now = performance.now(), dt = Math.max(1, now - lastPT) / 1000; lastPT = now;
    HIC.pointer.vx = (e.clientX - HIC.pointer.x) / dt; HIC.pointer.vy = (e.clientY - HIC.pointer.y) / dt;
    HIC.pointer.x = e.clientX; HIC.pointer.y = e.clientY; HIC.pointer.moved++; HIC.pointer.type = e.pointerType;
  }, { passive: true, capture: true });
  addEventListener('pointerdown', e => { HIC.pointer.down = true; HIC.pointer.type = e.pointerType; HIC.pointer.x = e.clientX; HIC.pointer.y = e.clientY; HIC.audio(); }, { capture: true });
  addEventListener('pointerup', () => { HIC.pointer.down = false; }, { capture: true });
  addEventListener('keydown', () => HIC.audio(), { capture: true, once: true });

  /* ---------------- audio (tiny WebAudio synth, no assets) ---------------- */
  let AC = null, master = null;
  HIC.audio = () => {
    if (AC) { if (AC.state === 'suspended') AC.resume(); return AC; }
    try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = .35; master.connect(AC.destination); } catch (e) { AC = null; }
    return AC;
  };
  function tone(type, f0, f1, dur, vol = .5, delay = 0) {
    const t = AC.currentTime + delay, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + .02);
  }
  function noise(dur, vol, filterType, f0, f1, delay = 0) {
    const t = AC.currentTime + delay, len = Math.ceil(AC.sampleRate * dur), buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = buf; f.type = filterType; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); f.Q.value = 1.2;
    g.gain.value = vol; s.connect(f).connect(g).connect(master); s.start(t);
  }
  HIC.sfx = name => {
    if (HIC.muted || !HIC.audio()) return;
    try {
      switch (name) {
        case 'click': tone('square', 660, 880, .06, .25); break;
        case 'tick': tone('sine', 1800, 1500, .03, .15); break;
        case 'type': tone('triangle', HIC.rand(900, 1400), 700, .035, .12); break;
        case 'pop': tone('sine', 300, 900, .12, .45); break;
        case 'boing': tone('sine', 180, 520, .25, .4); tone('sine', 520, 260, .2, .25, .12); break;
        case 'whoosh': noise(.35, .5, 'bandpass', 300, 2400); break;
        case 'fail': tone('sawtooth', 320, 70, .45, .3); tone('square', 160, 50, .5, .15, .05); break;
        case 'good': tone('triangle', 660, 660, .09, .35); tone('triangle', 990, 990, .14, .35, .08); break;
        case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => tone('triangle', f, f, .22, .35, i * .09)); break;
        case 'glass': noise(.5, .9, 'highpass', 2500, 6000); for (let i = 0; i < 7; i++) tone('sine', HIC.rand(2500, 5200), HIC.rand(2000, 4000), HIC.rand(.08, .3), .12, HIC.rand(0, .25)); break;
        case 'buzz': tone('sawtooth', 110, 105, .25, .25); break;
        case 'warn': tone('square', 440, 440, .08, .2); tone('square', 440, 440, .08, .2, .14); break;
      }
    } catch (e) { /* audio is best-effort */ }
  };
  HIC.setMuted = m => { HIC.muted = m; localStorage.setItem('hic-muted', m ? '1' : '0'); };

  /* ---------------- particles ---------------- */
  class Particles {
    constructor() { this.list = []; }
    emit(x, y, o = {}) {
      const n = o.n ?? 30, colors = o.colors ?? ['#ff3d6e', '#ffd23f', '#3dd6ff', '#7cff6b', '#b06bff'];
      for (let i = 0; i < n; i++) {
        const a = o.angle != null ? o.angle + HIC.rand(-(o.spread ?? Math.PI), (o.spread ?? Math.PI)) : HIC.rand(0, Math.PI * 2);
        const sp = HIC.rand(.3, 1) * (o.speed ?? 500);
        this.list.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0, max: HIC.rand(.6, 1) * (o.life ?? 1.4), size: HIC.rand(.6, 1.2) * (o.size ?? 7), color: HIC.pick(colors), rot: HIC.rand(0, 6.28), vr: HIC.rand(-12, 12), g: o.gravity ?? 900, shape: o.shape ?? 'confetti', drag: o.drag ?? 1.2 });
      }
    }
    update(dt) {
      for (const p of this.list) { p.life += dt; p.vx -= p.vx * p.drag * dt; p.vy += p.g * dt - p.vy * p.drag * dt * .3; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
      this.list = this.list.filter(p => p.life < p.max);
    }
    draw(ctx) {
      for (const p of this.list) {
        const k = 1 - p.life / p.max; ctx.globalAlpha = Math.min(1, k * 2); ctx.fillStyle = p.color;
        if (p.shape === 'confetti') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.rot * 1.7)); ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore(); }
        else if (p.shape === 'spark') { ctx.strokeStyle = p.color; ctx.lineWidth = p.size / 3; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * .03, p.y - p.vy * .03); ctx.stroke(); }
        else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size * k * .6 + .5, 0, 6.283); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    }
  }
  HIC.Particles = Particles;

  /* ---------------- sprites ---------------- */
  let spriteId = 0;
  class Sprite {
    constructor(stage, el, p = {}) {
      this.stage = stage; this.el = el; this.id = ++spriteId;
      Object.assign(this, { x: 0, y: 0, rot: 0, sx: 1, sy: 1, skew: 0, alpha: 1, z: 0, visible: true, interactive: true, shadow: null, radius: 14, ink: 0, wave: null, melt: null, glitch: 0, shards: null }, p);
      this.vx = 0; this.vy = 0; this.vr = 0;
    }
    get w() { return this.el.offsetWidth; }
    get h() { return this.el.offsetHeight; }
    /** CSS-pixel matrix: element border-box (0,0)-(w,h) -> stage coordinates. */
    matrix(base = this.stage.base) {
      return base.translate(this.x, this.y).rotate(this.rot * 57.29578).skewX(this.skew * 57.29578).scale(this.sx, this.sy).translate(-this.w / 2, -this.h / 2);
    }
    /** map a stage point into the element's local (0..w, 0..h) space */
    toLocal(px, py) { const m = this.matrix(new DOMMatrix()).inverse(); const p = m.transformPoint(new DOMPoint(px, py)); return [p.x, p.y]; }
    contains(px, py, pad = 0) { const [lx, ly] = this.toLocal(px, py); return lx >= -pad && ly >= -pad && lx <= this.w + pad && ly <= this.h + pad; }
    shatter(ix, iy, o = {}) {
      // ix,iy: impact point in stage coordinates (defaults to center)
      const w = this.w, h = this.h, cols = o.cols ?? 5, rows = o.rows ?? 4;
      const [lx, ly] = ix == null ? [w / 2, h / 2] : this.toLocal(ix, iy);
      const P = [];
      for (let r = 0; r <= rows; r++) { P.push([]); for (let c = 0; c <= cols; c++) {
        const edgeX = c === 0 || c === cols, edgeY = r === 0 || r === rows;
        P[r].push([c / cols * w + (edgeX ? 0 : HIC.rand(-.35, .35) * w / cols), r / rows * h + (edgeY ? 0 : HIC.rand(-.35, .35) * h / rows)]);
      } }
      const shards = [], power = o.power ?? 520;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const a = P[r][c], b = P[r][c + 1], d = P[r + 1][c], e = P[r + 1][c + 1];
        const tris = Math.random() < .5 ? [[a, b, e], [a, e, d]] : [[a, b, d], [b, e, d]];
        for (const pts of tris) {
          const cx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, cy = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
          const dx = cx - lx, dy = cy - ly, dist = Math.hypot(dx, dy) + 20, f = power * (60 / dist + .35) * HIC.rand(.6, 1.2);
          shards.push({ pts, cx, cy, ox: 0, oy: 0, vx: dx / dist * f + HIC.rand(-60, 60), vy: dy / dist * f - HIC.rand(80, 260), rot: 0, vr: HIC.rand(-7, 7), alpha: 1 });
        }
      }
      this.shards = shards; this.shardBase = this.matrix(new DOMMatrix()); this.shardT = 0; this.shardGravity = o.gravity ?? 1400;
      this.shardFade = o.fade ?? 1.6;
      this.stage._onShatter(this);
    }
    restore() { this.shards = null; this.stage._onRestore(this); }
  }
  HIC.Sprite = Sprite;

  /* ---------------- stage ---------------- */
  class Stage {
    /**
     * root: positioned container that fills the play area.
     * hooks: update(dt, t), bg(ctx, w, h, t), fg(ctx, w, h, t)
     */
    constructor(root, hooks = {}) {
      this.root = root; this.hooks = hooks; this.sprites = []; this.t = 0; this.frames = 0;
      this.shake = 0; this.base = new DOMMatrix(); this.particles = new Particles(); this.native = HIC.native;
      this.dpr = Math.min(2, window.devicePixelRatio || 1); this.paused = false;
      root.classList.add('hic-root');
      this._measure();
      this.native ? this._initNative() : this._initFallback();
      new ResizeObserver(() => this._resize()).observe(root);
    }
    _measure() { this.w = this.root.clientWidth; this.h = this.root.clientHeight; }
    _sizeCanvas(c) { c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr); }
    _resize() {
      this._measure(); this.dpr = Math.min(2, window.devicePixelRatio || 1);
      if (this.canvas) this._sizeCanvas(this.canvas);
      if (this.bgCanvas) { this._sizeCanvas(this.bgCanvas); this._sizeCanvas(this.fgCanvas); }
      this.hooks.resize?.(this.w, this.h);
    }
    _initNative() {
      const c = this.canvas = document.createElement('canvas');
      c.className = 'hic-canvas'; c.setAttribute('content', 'drawable'); c.setAttribute('layoutsubtree', '');
      this.root.appendChild(c); this._sizeCanvas(c);
      this.ctx = c.getContext('2d');
      this.layer = c;
      let last = performance.now();
      c.onpaint = () => {
        const now = performance.now(), dt = Math.min(.05, (now - last) / 1000); last = now;
        try { this._step(dt); this._renderNative(); }
        catch (err) { console.warn('[HIC] native render failed, switching to fallback', err); this._switchToFallback(); return; }
        c.requestPaint();
      };
      c.requestPaint();
      // Watchdog: API present but paint never fires (flag half-enabled, old build...) → fallback.
      const arm = () => setTimeout(() => { if (this.native && this.frames === 0 && !document.hidden) this._switchToFallback(); }, 1500);
      document.hidden ? document.addEventListener('visibilitychange', arm, { once: true }) : arm();
    }
    _initFallback() {
      this.native = false; this.root.classList.add('hic-fallback');
      const mk = cls => { const c = document.createElement('canvas'); c.className = cls; this.root.appendChild(c); this._sizeCanvas(c); return c; };
      this.bgCanvas = mk('hic-bg');
      this.layer = document.createElement('div'); this.layer.className = 'hic-layer'; this.root.appendChild(this.layer);
      this.fgCanvas = mk('hic-fg');
      this.bgCtx = this.bgCanvas.getContext('2d'); this.fgCtx = this.fgCanvas.getContext('2d');
      this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      this.svg.setAttribute('class', 'hic-svgdefs'); this.svg.setAttribute('aria-hidden', 'true');
      this.root.appendChild(this.svg);
      let last = performance.now();
      const loop = now => { const dt = Math.min(.05, (now - last) / 1000); last = now; this._step(dt); this._renderFallback(); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
    _switchToFallback() {
      if (!this.native) return;
      const c = this.canvas; c.onpaint = null; this.native = false; HIC.native = false;
      const els = this.sprites.map(s => s.el);
      this.canvas = null; this.ctx = null;
      this._initFallback();
      els.forEach(el => this.layer.appendChild(el));
      c.remove();
      document.dispatchEvent(new CustomEvent('hic-mode'));
    }
    add(el, props = {}) {
      el.classList.add('hic-sprite'); el.setAttribute('drawable', '');
      (this.native ? this.canvas : this.layer).appendChild(el);
      const s = new Sprite(this, el, props); this.sprites.push(s); return s;
    }
    remove(s) {
      this.sprites = this.sprites.filter(x => x !== s);
      if (this.native) { try { this.canvas.clearElementGeometry(s.el); } catch (e) {} }
      s._clones?.forEach(c => c.remove()); s.el.remove();
    }
    clear() { [...this.sprites].forEach(s => this.remove(s)); }
    _step(dt) {
      if (this.paused) dt = 0;
      this.t += dt; this.frames++;
      this.hooks.update?.(dt, this.t);
      this.particles.update(dt);
      for (const s of this.sprites) if (s.shards) {
        s.shardT += dt;
        for (const sh of s.shards) { sh.vy += s.shardGravity * dt; sh.vx *= 1 - .4 * dt; sh.ox += sh.vx * dt; sh.oy += sh.vy * dt; sh.rot += sh.vr * dt; sh.alpha = HIC.clamp(1 - (s.shardT - s.shardFade * .5) / (s.shardFade * .5), 0, 1); }
      }
      this.shake = Math.max(0, this.shake - dt * 30);
      const a = this.shake, t = this.t;
      this.base = new DOMMatrix().translate(Math.sin(t * 91) * a, Math.cos(t * 73) * a);
    }
    _sorted() { return [...this.sprites].sort((a, b) => a.z - b.z); }

    /* ---------- native renderer: everything is drawn into one 2D canvas ---------- */
    _renderNative() {
      const ctx = this.ctx, c = this.canvas, d = this.dpr, W = this.w, H = this.h, base = this.base;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      this.hooks.bg?.(ctx, W, H, this.t);
      const D = new DOMMatrix().scale(d);
      for (const s of this._sorted()) {
        const el = s.el, w = s.w, h = s.h;
        if (!s.visible || s.alpha <= 0.001 || !w || !h) { this._clearGeom(s); continue; }
        const M = s.shards ? s.shardBase : s.matrix(base);
        ctx.save(); ctx.globalAlpha = s.alpha;
        if (s.shards) { this._drawShardsNative(s, D, base); ctx.restore(); this._clearGeom(s); continue; }
        ctx.setTransform(D.multiply(M));
        if (s.shadow) { ctx.save(); ctx.shadowColor = s.shadow.color || 'rgba(0,0,0,.35)'; ctx.shadowBlur = (s.shadow.blur ?? 30) * d; ctx.shadowOffsetY = (s.shadow.y ?? 12) * d; ctx.fillStyle = s.shadow.fill || '#000'; ctx.beginPath(); ctx.roundRect(4, 4, w - 8, h - 8, s.radius); ctx.fill(); ctx.restore(); }
        const o = { preserveElementGeometry: true };
        if (s.wave && s.wave.amp > .05) {
          const { amp, freq = .045, speed = 6, step = 3 } = s.wave;
          for (let y = 0; y < h; y += step) { const sh = Math.min(step, h - y), off = amp * Math.sin(y * freq + this.t * speed) * (s.wave.taper ? (y / h) : 1); ctx.drawElementImage(el, 0, y, w, sh, off, y, w, sh + .6, o); }
        } else if (s.melt && s.melt.amt > .01) {
          const amt = s.melt.amt, step = 4, seed = s.melt.seed || (s.melt.seed = Math.random() * 100);
          for (let x = 0; x < w; x += step) {
            const sw = Math.min(step, w - x), n = (Math.sin(x * .05 + seed) + Math.sin(x * .017 + seed * 2.1) * .8 + Math.sin(x * .11 + this.t * 1.3) * .12 + 2) / 4;
            const drip = amt * h * 1.4 * n * n; ctx.drawElementImage(el, x, 0, sw, h, x, drip * .35, sw + .6, h + drip, o);
          }
        } else if (s.glitch > .02) {
          const g = s.glitch; let y = 0;
          while (y < h) { const bh = HIC.rand(4, 26), sh = Math.min(bh, h - y), off = Math.random() < g ? HIC.rand(-40, 40) * g : 0; ctx.drawElementImage(el, 0, y, w, sh, off, y, w, sh, o); y += bh; }
          if (Math.random() < g * .6) { ctx.globalAlpha *= .35; ctx.globalCompositeOperation = 'lighter'; ctx.drawElementImage(el, HIC.rand(-8, 8) * g, 0, w, h, o); ctx.globalCompositeOperation = 'source-over'; }
        } else if (s.ink) {
          // include ink overflow (outer box-shadows, glows) by drawing an outset source rect
          const k = s.ink; ctx.drawElementImage(el, -k, -k, w + 2 * k, h + 2 * k, -k, -k, w + 2 * k, h + 2 * k, o);
        } else {
          ctx.drawElementImage(el, 0, 0, w, h, o);
        }
        ctx.restore();
        if (s.interactive) { try { c.updateElementGeometry(el, { canvasTransform: M }); s._geom = true; } catch (e) {} }
        else this._clearGeom(s);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      this.particles.draw(ctx);
      this.hooks.fg?.(ctx, W, H, this.t);
    }
    _clearGeom(s) { if (s._geom) { try { this.canvas.clearElementGeometry(s.el); } catch (e) {} s._geom = false; } }
    _drawShardsNative(s, D, base) {
      const ctx = this.ctx, el = s.el, w = s.w, h = s.h;
      for (const sh of s.shards) {
        if (sh.alpha <= 0) continue;
        const M = base.multiply(s.shardBase).translate(sh.cx + sh.ox, sh.cy + sh.oy).rotate(sh.rot * 57.3).translate(-sh.cx, -sh.cy);
        ctx.setTransform(D.multiply(M)); ctx.globalAlpha = sh.alpha * s.alpha;
        ctx.save(); ctx.beginPath(); ctx.moveTo(...sh.pts[0]); ctx.lineTo(...sh.pts[1]); ctx.lineTo(...sh.pts[2]); ctx.closePath(); ctx.clip();
        ctx.drawElementImage(el, 0, 0, w, h, { preserveElementGeometry: true });
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(...sh.pts[0]); ctx.lineTo(...sh.pts[1]); ctx.lineTo(...sh.pts[2]); ctx.closePath(); ctx.stroke();
      }
    }

    /* ---------- fallback renderer: same sprites as positioned DOM ---------- */
    _renderFallback() {
      const W = this.w, H = this.h, d = this.dpr;
      for (const [c, hook] of [[this.bgCtx, 'bg'], [this.fgCtx, 'fg']]) {
        c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, c.canvas.width, c.canvas.height); c.setTransform(d, 0, 0, d, 0, 0);
        if (hook === 'fg') this.particles.draw(c);
        this.hooks[hook]?.(c, W, H, this.t);
      }
      for (const s of this.sprites) {
        const st = s.el.style;
        const hidden = !s.visible || s.alpha <= .001 || !!s.shards;
        st.visibility = hidden ? 'hidden' : 'visible';
        st.opacity = s.alpha; st.zIndex = 10 + Math.round(s.z);
        st.pointerEvents = s.interactive && !hidden ? '' : 'none';
        st.transform = s.matrix(this.base).toString();
        st.boxShadow = s.shadow ? `0 ${s.shadow.y ?? 12}px ${s.shadow.blur ?? 30}px ${s.shadow.color || 'rgba(0,0,0,.35)'}` : '';
        // effects via SVG filters
        let filter = '';
        if (s.wave && s.wave.amp > .05) filter = this._svgFilter(s, 'wave', s.wave.amp);
        else if (s.melt && s.melt.amt > .01) { filter = this._svgFilter(s, 'melt', s.melt.amt * 40); st.transform = s.matrix(this.base).translate(0, s.melt.amt * s.h * .2).scale(1, 1 + s.melt.amt * .7).toString(); }
        else if (s.glitch > .02) { const g = s.glitch * 6; filter = `drop-shadow(${g}px 0 0 rgba(255,0,80,.75)) drop-shadow(${-g}px 0 0 rgba(0,220,255,.75))`; st.transform = s.matrix(this.base).translate(Math.random() < s.glitch ? HIC.rand(-14, 14) * s.glitch : 0, 0).toString(); }
        st.filter = filter;
        if (s.shards) this._renderShardClones(s); else if (s._clones) { s._clones.forEach(c => c.remove()); s._clones = null; }
      }
    }
    _svgFilter(s, kind, amount) {
      const id = `hic-f-${s.id}-${kind}`;
      let f = this.svg.querySelector('#' + id);
      if (!f) {
        f = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
        f.id = id; f.setAttribute('x', '-20%'); f.setAttribute('y', '-20%'); f.setAttribute('width', '140%'); f.setAttribute('height', kind === 'melt' ? '200%' : '140%');
        f.innerHTML = `<feTurbulence type="${kind === 'melt' ? 'fractalNoise' : 'turbulence'}" baseFrequency="${kind === 'melt' ? '0.04 0.004' : '0.001 0.05'}" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/>`;
        this.svg.appendChild(f);
      }
      const disp = f.lastElementChild, turb = f.firstElementChild;
      disp.setAttribute('scale', (amount * (kind === 'wave' ? 2.2 : 1)).toFixed(1));
      if (kind === 'wave') turb.setAttribute('baseFrequency', `0.001 ${(0.03 + 0.02 * Math.sin(this.t * 3)).toFixed(4)}`);
      return `url(#${id})`;
    }
    _onShatter(s) {
      s.el.inert = true;
      if (this.native) return;
      s._clones?.forEach(c => c.remove());
      const srcFields = s.el.querySelectorAll('input,textarea,select');
      s._clones = s.shards.map(sh => {
        const c = s.el.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
        c.inert = true; c.classList.add('hic-shard');
        c.querySelectorAll('input,textarea,select').forEach((n, i) => { const src = srcFields[i]; if (!src) return; if ('checked' in src) n.checked = src.checked; n.value = src.value; });
        c.style.clipPath = `polygon(${sh.pts.map(p => `${p[0]}px ${p[1]}px`).join(',')})`;
        c.style.width = s.w + 'px'; c.style.height = s.h + 'px';
        this.layer.appendChild(c); return c;
      });
    }
    _renderShardClones(s) {
      if (!s._clones) return;
      s.shards.forEach((sh, i) => {
        const c = s._clones[i]; if (!c) return;
        c.style.transform = this.base.multiply(s.shardBase).translate(sh.cx + sh.ox, sh.cy + sh.oy).rotate(sh.rot * 57.3).translate(-sh.cx, -sh.cy).toString();
        c.style.opacity = sh.alpha * s.alpha; c.style.zIndex = 10 + Math.round(s.z);
      });
    }
    _onRestore(s) { s.el.inert = false; s._clones?.forEach(c => c.remove()); s._clones = null; }
  }
  HIC.Stage = Stage;

  /* ---------------- UI helpers ---------------- */
  HIC.toast = (msg, ms = 2200) => {
    let t = document.querySelector('.hic-toast');
    if (!t) { t = document.createElement('div'); t.className = 'hic-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms);
  };
  HIC.share = async (text) => {
    const url = location.href.split('?')[0];
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text + ' ' + url); HIC.toast(HIC.t({ sq: 'U kopjua! Ngjite ku të duash 📋', en: 'Copied! Paste it anywhere 📋' })); }
    catch (e) { prompt(HIC.t({ sq: 'Kopjoje:', en: 'Copy this:' }), text + ' ' + url); }
  };
  /** Top bar: mode badge, language toggle, mute toggle. */
  HIC.topbar = (title) => {
    const bar = document.createElement('div'); bar.className = 'hic-topbar';
    bar.innerHTML = `<a class="hic-home" href="index.html" aria-label="Home">◂</a><span class="hic-title"></span><span class="hic-mode" tabindex="0"></span><span class="hic-sp"></span><button class="hic-mute" type="button" aria-label="Sound on/off"></button>`;
    document.body.appendChild(bar);
    const render = () => {
      bar.querySelector('.hic-title').textContent = HIC.t(title);
      const m = bar.querySelector('.hic-mode');
      m.classList.toggle('on', HIC.native);
      m.textContent = HIC.native ? 'HTML-in-Canvas ✓' : HIC.t({ sq: 'Modaliteti CSS', en: 'CSS mode' });
      m.title = HIC.native ? HIC.t({ sq: 'Formularët vizatohen brenda <canvas> me HTML-in-Canvas API, por mbeten të vërtetë: mund të shkruash, klikosh dhe përdorësh Tab.', en: 'The forms are drawn inside <canvas> with the HTML-in-Canvas API and stay real: you can type, click and Tab.' })
        : HIC.t({ sq: 'Ky shfletues nuk e ka HTML-in-Canvas API, prandaj efektet bëhen me CSS. Për versionin e plotë: Chrome me chrome://flags/#canvas-draw-element', en: 'This browser lacks the HTML-in-Canvas API, so effects use CSS. For the full version: Chrome with chrome://flags/#canvas-draw-element' });
      bar.querySelector('.hic-mute').textContent = HIC.muted ? '🔇' : '🔊';
    };
    bar.querySelector('.hic-mute').onclick = () => { HIC.setMuted(!HIC.muted); render(); };
    bar.querySelector('.hic-mode').onclick = () => HIC.toast(bar.querySelector('.hic-mode').title, 5000);
    document.addEventListener('hic-lang', render); document.addEventListener('hic-mode', render);
    render(); return bar;
  };
  /** Write all [data-sq]/[data-en] texts and placeholders for the current language. */
  HIC.applyLang = (root = document) => {
    const all = sel => [...(root.matches?.(sel) ? [root] : []), ...root.querySelectorAll(sel)];
    all('[data-sq]').forEach(n => { n.textContent = n.dataset[HIC.lang] ?? n.dataset.sq; });
    all('[data-ph-sq]').forEach(n => { n.placeholder = HIC.lang === 'en' ? n.dataset.phEn : n.dataset.phSq; });
    all('[data-al-sq]').forEach(n => { n.setAttribute('aria-label', HIC.lang === 'en' ? n.dataset.alEn : n.dataset.alSq); });
  };
  HIC.fmtTime = s => { const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r.toFixed(1).padStart(4, '0')}`; };
  HIC.best = (key, value, lowerIsBetter) => {
    const k = 'hic-best-' + key, old = parseFloat(localStorage.getItem(k));
    if (value == null) return isNaN(old) ? null : old;
    const better = isNaN(old) || (lowerIsBetter ? value < old : value > old);
    if (better) localStorage.setItem(k, value);
    return better;
  };
})();
