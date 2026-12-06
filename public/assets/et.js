// Utilidades compartidas de EscapeThor (módulo ES)
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fechaHoy = () => new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });

// Ruido de valor 2D con semilla (suficiente para terrenos y nubes)
export function makeNoise(seed = 1) {
  const p = new Uint8Array(512); let s = seed >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const base = [...Array(256).keys()].sort(() => r() - .5);
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const g = (h, x, y) => { const a = (h & 7) * Math.PI / 4; return Math.cos(a) * x + Math.sin(a) * y; };
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function n2(x, y) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y);
    const u = f(x), v = f(y), A = p[X] + Y, B = p[X + 1] + Y;
    const l1 = g(p[A], x, y) + u * (g(p[B], x - 1, y) - g(p[A], x, y));
    const l2 = g(p[A + 1], x, y - 1) + u * (g(p[B + 1], x - 1, y - 1) - g(p[A + 1], x, y - 1));
    return l1 + v * (l2 - l1);
  }
  n2.fbm = (x, y, o = 5) => { let a = 1, fr = 1, t = 0, n = 0; for (let i = 0; i < o; i++) { t += n2(x * fr, y * fr) * a; n += a; a *= .5; fr *= 2; } return t / n; };
  return n2;
}

// Pequeño motor de audio ambiental: drone + reverb por convolución sintética
export function makeAudio() {
  let ac = null, master = null, verb = null, muted = store.get('et-muted', false);
  const listeners = new Set();
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return ac; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = muted ? 0 : .9;
      const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
      verb = ac.createConvolver(); const len = ac.sampleRate * 3.5, buf = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4); }
      verb.buffer = buf; const vg = ac.createGain(); vg.gain.value = .55; verb.connect(vg); vg.connect(master);
      listeners.forEach((f) => f(ac));
    } catch (e) { ac = null; }
    return ac;
  }
  return {
    init, get ac() { return ac; }, get out() { return master; }, get verb() { return verb; }, get muted() { return muted; },
    onReady(f) { listeners.add(f); if (ac) f(ac); },
    setMuted(m) { muted = m; store.set('et-muted', m); if (master) master.gain.setTargetAtTime(m ? 0 : .9, ac.currentTime, .1); },
    tone(freq, { vol = .15, type = 'sine', dur = 2, attack = .02, wet = true, when = 0 } = {}) {
      if (!ac) return; const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0005, t + dur);
      o.connect(g); g.connect(master); if (wet) g.connect(verb); o.start(t); o.stop(t + dur + .1);
    },
  };
}

// Botón de sonido estándar
export function muteButton(audio, el) {
  const paint = () => { el.setAttribute('aria-pressed', String(!audio.muted)); el.setAttribute('aria-label', audio.muted ? 'Activar sonido' : 'Silenciar'); el.classList.toggle('off', audio.muted); };
  el.addEventListener('click', () => { audio.init(); audio.setMuted(!audio.muted); paint(); });
  paint();
}

// Llamada al puente de IA. Devuelve null si no hay IA configurada o falla.
let _iaStatus = null;
export async function iaStatus() {
  if (_iaStatus) return _iaStatus;
  try { const r = await fetch('/api/ia'); _iaStatus = r.ok ? await r.json() : { provider: null }; } catch (e) { _iaStatus = { provider: null }; }
  return _iaStatus;
}
export async function ia(body, { timeout = 45000 } = {}) {
  const st = await iaStatus(); if (!st.provider) return null;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch('/api/ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { error: d.error || 'IA no disponible' };
    return d;
  } catch (e) { return { error: 'La IA tardó demasiado' }; } finally { clearTimeout(to); }
}

/* Crea el renderer probando configuraciones más livianas si la primera falla
   (móviles con GPU limitada o con muchas pestañas abiertas). */
export function makeRenderer(THREE, canvas, opts = {}) {
  const tries = [{ antialias: true, ...opts }, { antialias: false, ...opts }, { antialias: false, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false }];
  let last;
  for (const o of tries) { try { return new THREE.WebGLRenderer({ canvas, ...o }); } catch (e) { last = e; } }
  throw last || new Error('Error creating WebGL context.');
}
