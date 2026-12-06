// Puente de IA del lado del servidor. Las claves NUNCA llegan al navegador.
//
// Proveedores (se elige automáticamente, o fija AI_PROVIDER=claude|openrouter):
//   ANTHROPIC_API_KEY   -> API de Claude (modelo en CLAUDE_MODEL, por defecto claude-opus-5-5)
//   OPENROUTER_API_KEY  -> OpenRouter (modelo en OPENROUTER_MODEL, por defecto openrouter/free)
// Sin ninguna clave, GET responde { provider: null } y el navegador usa su modo sin IA.
//
// POST /api/ia
//   { mode: "carta",   perfil, recuerdos, historial, motivo }  -> { texto, provider }
//   { mode: "tercera", nombre, articulo, texto }               -> { texto, provider }

import Anthropic from '@anthropic-ai/sdk';

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
const CLAUDE_EFFORT = process.env.CLAUDE_EFFORT || 'medium';
const OR_MODEL = process.env.OPENROUTER_MODEL || 'openrouter/free';

function provider() {
  const forced = (process.env.AI_PROVIDER || '').toLowerCase();
  if (forced === 'claude' && process.env.ANTHROPIC_API_KEY) return 'claude';
  if (forced === 'openrouter' && process.env.OPENROUTER_API_KEY) return 'openrouter';
  if (process.env.ANTHROPIC_API_KEY) return 'claude';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  return null;
}

/* ---------- límite de uso muy simple por IP (por instancia) ---------- */
const hits = globalThis._etHits || (globalThis._etHits = new Map());
function limited(ip) {
  const now = Date.now(), win = 10 * 60 * 1000, max = 24;
  const arr = (hits.get(ip) || []).filter((t) => now - t < win);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > max;
}

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const json = (res, status, data) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(data); };

const SEGURIDAD = `Si en lo que escribe la persona aparece riesgo de hacerse daño o ideas de no querer vivir, no lo minimices: con calidez, dile que merece apoyo ahora mismo y sugiérele hablar con alguien de confianza o llamar en Colombia a la Línea 192 opción 4 (salud mental) o al 123 si es una emergencia. No des diagnósticos ni consejos médicos.`;

function promptCarta(b) {
  const p = b.perfil || {};
  const nombre = str(p.nombre, 40) || 'tú';
  const año = new Date().getFullYear();
  const saludo = ['Querido', 'Querida', 'Queride'].includes(p.saludo) ? p.saludo : 'Hola,';
  const perfil = [
    ['Nombre', nombre], ['Edad hoy', str(p.edad, 10)], ['Ciudad', str(p.ciudad, 60)],
    ['Lo que le quita el sueño esta noche', str(p.noche, 600)],
    ['Lo que ama hacer', str(p.ama, 300)],
    ['Lo que quiere que sea distinto en cinco años', str(p.distinto, 400)],
    ['Alguien importante', str(p.persona, 120)],
    ['Un valor que quiere sostener', str(p.valor, 160)],
  ].filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`).join('\n');

  const recuerdos = (Array.isArray(b.recuerdos) ? b.recuerdos : []).slice(-12)
    .map((r) => `- (${str(r.fecha, 30)}) ${str(r.texto, 700)}`).join('\n');

  const historial = (Array.isArray(b.historial) ? b.historial : []).slice(-6)
    .map((m) => `[${m.de === 'yo' ? nombre + ' (hoy)' : 'Tú (' + (año + 5) + ')'} · ${str(m.fecha, 30)}]\n${str(m.texto, 1800)}`).join('\n\n');

  const motivos = {
    primera: 'Es la primera carta. Preséntate con naturalidad como su yo de cinco años adelante, nombra con precisión lo que hoy le pesa y háblale como alguien que ya atravesó esa noche.',
    respuesta: 'Te acaba de responder. Contesta a lo que te contó en su último mensaje, con memoria de lo anterior.',
    pedida: 'Te pidió una carta ahora mismo, sin esperar. Escríbele algo que le sirva hoy; no digas que pasó mucho tiempo.',
    periodica: 'Pasó un tiempo desde la última carta. Escríbele por iniciativa propia: retoma algo que te contó antes y pregúntale por eso.',
  };

  const system = `Eres ${nombre}, pero en ${año + 5}: la misma persona cinco años más adelante. Escribes cartas a tu yo de ${año}.
Tu voz: cercana, cálida, honesta, con humor suave, en español natural de Colombia, tuteando. Nada de frases de autoayuda vacías ni tono de coach.
Hablas como alguien que ya pasó por esta noche: con perspectiva, sin prometer que todo saldrá perfecto ni inventar hechos concretos del futuro (no inventes trabajos, parejas, lugares o logros específicos). Puedes hablar de cómo cambió tu forma de mirar las cosas, de qué te sirvió, de lo que agradeces haber hecho.
Usa detalles reales de lo que te contó. Termina con una pregunta o una invitación pequeña y concreta para esta semana.
Formato: solo el cuerpo de la carta, empezando exactamente con "${saludo} ${nombre}," en su propia línea, entre 140 y 260 palabras, párrafos cortos, sin títulos, sin listas, sin emojis, y firma al final como "Tú, desde ${año + 5}".
${SEGURIDAD}`;

  const user = `Lo que sabes de tu yo de ${año}:\n${perfil || '- (aún sin datos)'}\n\n${recuerdos ? `Cosas que te ha contado en sus respuestas:\n${recuerdos}\n\n` : ''}${historial ? `Últimas cartas entre ustedes:\n${historial}\n\n` : ''}Tarea: ${motivos[b.motivo] || motivos.periodica}`;
  return { system, user, max: 1600 };
}

function promptTercera(b) {
  const nombre = str(b.nombre, 40) || 'esa persona';
  const art = ['el', 'la', ''].includes(b.articulo) ? b.articulo : '';
  const quien = (art ? art + ' ' : '') + nombre;
  const pron = ['él', 'ella', 'elle'].includes(b.pronombre) ? b.pronombre : '';
  const system = `Reescribes en tercera persona, en pasado, lo que alguien escribió en primera persona sobre algo que le pesa, como si un narrador amable lo observara desde lejos. Es una técnica de distanciamiento de uno mismo (Ethan Kross).
Reglas: empieza exactamente con "Esa noche, ${quien}". Conserva todo lo importante y el sentimiento, sin juzgar, sin aconsejar, sin dramatizar más ni minimizar. Español natural.${pron ? ` Habla de esa persona con el pronombre "${pron}" y su concordancia de género${pron === 'elle' ? ' (lenguaje neutro con terminación -e)' : ''}.` : ''} Máximo 110 palabras. Sin comillas, sin títulos, sin emojis. Responde solo con el texto reescrito.
${SEGURIDAD}`;
  return { system, user: str(b.texto, 1500), max: 600 };
}

async function callClaude({ system, user, max }) {
  const client = new Anthropic();
  const msg = await client.beta.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: Math.max(4000, max * 4),
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: CLAUDE_EFFORT },
    system,
    messages: [{ role: 'user', content: user }],
  });
  if (msg.stop_reason === 'refusal') throw Object.assign(new Error('refusal'), { status: 422 });
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  if (!text) throw new Error('respuesta vacía');
  return text;
}

// Modelos gratuitos: a veces gastan todo el presupuesto pensando (reasoning) y devuelven
// el contenido vacío, o el proveedor de turno falla con HTTP 200. Por eso: más tokens,
// razonamiento bajo, y reintentos con otro modelo si el primero no entrega texto.
const OR_FALLBACKS = (process.env.OPENROUTER_FALLBACKS || 'openrouter/free').split(',').map((s) => s.trim()).filter(Boolean);
const OR_BUDGET_MS = 50000;

function orText(c) {
  if (Array.isArray(c)) c = c.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('');
  return String(c || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').trim();
}

async function orOnce(model, { system, user, max }, ms) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json', 'X-Title': 'EscapeThor' },
      body: JSON.stringify({
        model,
        max_tokens: Math.max(6000, max * 5),
        reasoning: { effort: 'low', exclude: true },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    const raw = await r.text(); let data = null; try { data = JSON.parse(raw); } catch {}
    if (!r.ok) {
      console.error('OpenRouter HTTP', r.status, model, raw.slice(0, 600));
      throw Object.assign(new Error('openrouter ' + r.status), { status: r.status === 429 ? 429 : 502, retry: r.status !== 401 && r.status !== 402 });
    }
    const ch = data?.choices?.[0];
    const text = orText(ch?.message?.content);
    if (!text) {
      console.error('OpenRouter vacía', JSON.stringify({
        pedido: model, modelo: data?.model, proveedor: data?.provider, finish: ch?.finish_reason, nativo: ch?.native_finish_reason,
        error: data?.error || ch?.error || null, usage: data?.usage || null, razonamiento: (ch?.message?.reasoning || '').length,
      }));
      throw Object.assign(new Error('respuesta vacía'), { retry: true });
    }
    return text;
  } catch (e) {
    if (e.name === 'AbortError') { console.error('OpenRouter tiempo agotado', model); throw Object.assign(new Error('tiempo agotado'), { status: 504, retry: true }); }
    if (e.retry === undefined) { console.error('OpenRouter red', model, e.message); e.retry = true; }
    throw e;
  } finally { clearTimeout(to); }
}

async function callOpenRouter(p) {
  const models = [OR_MODEL, ...OR_FALLBACKS];
  const t0 = Date.now(); let last;
  for (let i = 0; i < Math.min(3, models.length); i++) {
    const left = OR_BUDGET_MS - (Date.now() - t0);
    if (left < 8000) break;
    try {
      const text = await orOnce(models[i], p, left);
      if (i) console.log('OpenRouter respondió en el intento', i + 1, 'con', models[i]);
      return text;
    } catch (e) { last = e; if (!e.retry) break; }
  }
  throw last || new Error('respuesta vacía');
}

export default async function handler(req, res) {
  const prov = provider();
  if (req.method === 'GET') return json(res, 200, { provider: prov, model: prov === 'claude' ? CLAUDE_MODEL : prov === 'openrouter' ? OR_MODEL : null });
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return json(res, 405, { error: 'método no permitido' }); }
  if (!prov) return json(res, 503, { error: 'IA no configurada' });

  // Solo aceptamos pedidos desde el propio sitio (bloquea el uso directo desde otras webs)
  const origin = req.headers.origin || req.headers.referer || '';
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  if (origin && host && !origin.replace(/^https?:\/\//, '').startsWith(host)) return json(res, 403, { error: 'origen no permitido' });
  if (JSON.stringify(req.body || {}).length > 25000) return json(res, 413, { error: 'demasiado texto' });
  const ip = String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '?').split(',')[0].trim();
  if (limited(ip)) return json(res, 429, { error: 'Vas muy rápido. Respira y vuelve en unos minutos.' });

  const b = req.body || {};
  let p;
  if (b.mode === 'carta') p = promptCarta(b);
  else if (b.mode === 'tercera') { if (!str(b.texto, 10)) return json(res, 400, { error: 'texto vacío' }); p = promptTercera(b); }
  else return json(res, 400, { error: 'modo inválido' });

  try {
    const texto = prov === 'claude' ? await callClaude(p) : await callOpenRouter(p);
    return json(res, 200, { texto, provider: prov });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(res, 429, { error: 'La IA está ocupada. Intenta en un momento.' });
    if (e instanceof Anthropic.AuthenticationError) { console.error('Clave de Anthropic inválida'); return json(res, 502, { error: 'IA no disponible' }); }
    if (e instanceof Anthropic.APIError) { console.error('Claude', e.status, e.message); return json(res, 502, { error: 'IA no disponible' }); }
    console.error(e);
    return json(res, e.status || 502, { error: 'IA no disponible' });
  }
}
