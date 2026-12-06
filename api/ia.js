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

async function callOpenRouter({ system, user, max }) {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'Content-Type': 'application/json',
      'X-Title': 'EscapeThor',
    },
    body: JSON.stringify({
      model: OR_MODEL,
      max_tokens: max * 2,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  });
  if (!r.ok) throw Object.assign(new Error('openrouter ' + r.status), { status: r.status === 429 ? 429 : 502 });
  const data = await r.json();
  const text = (data.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  if (!text) throw new Error('respuesta vacía');
  return text;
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
