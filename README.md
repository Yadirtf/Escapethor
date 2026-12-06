# EscapeThor

Un mazo de siete cartas. La página principal presenta cada experiencia como una carta que se reparte sobre una galaxia 3D; cada carta abre su propio mundo.

| Carta | Ruta | Base |
|---|---|---|
| I · La constelación | `/constelacion/` | Tu cielo personal (original) |
| II · Lluvia de meteoros | `/constelacion/#juego` | Mini juego (original) |
| III · El dron del alma | `/dron/` | Distanciamiento de uno mismo, Ethan Kross |
| IV · Zoom al asombro | `/asombro/` | Asombro, Dacher Keltner |
| V · Ciudad mental | `/ciudad/` | Defusión cognitiva, ACT |
| VI · Misiones de luz | `/misiones/` | Activación conductual |
| VII · Tu yo de 2031 | `/futuro/` | Continuidad con el yo futuro, Hal Hershfield |

Frontend estático en `public/` (three.js y GSAP van incluidos en `public/vendor/`, sin build), API serverless en `api/`, datos en MongoDB Atlas (capa gratuita M0). Todo lo personal de las cartas nuevas se guarda en el navegador (localStorage).

## Estructura

```
public/index.html              La landing: el mazo de cartas
public/constelacion/           La constelación y el juego originales
public/dron/ asombro/ ciudad/ misiones/ futuro/   Las cinco experiencias nuevas
public/assets/                 Estilos y utilidades compartidas, textura de la Tierra de noche
public/vendor/                 three.js r170 y GSAP (copias locales)
api/stars.js                   GET / POST / DELETE de estrellas por dispositivo
api/score.js                   Récord del juego por dispositivo
api/ia.js                      Puente de IA (Claude u OpenRouter), las claves nunca llegan al navegador
lib/db.js                      Conexión reutilizable a MongoDB
```

Cada dispositivo tiene un id anónimo (UUID en localStorage). Si la API falla, la app sigue funcionando con localStorage.

## 1. MongoDB Atlas (gratis)

1. Entra a cloud.mongodb.com y crea un cluster **M0 (Free)**.
2. **Database Access** → crea un usuario con contraseña (solo letras y números para evitar problemas en la URI).
3. **Network Access** → agrega `0.0.0.0/0` (Vercel usa IPs dinámicas).
4. **Connect → Drivers** → copia la cadena `mongodb+srv://...` y reemplaza `<password>`.

## 2. Vercel

1. Sube esta carpeta a un repo de GitHub.
2. En vercel.com → **Add New → Project** → importa el repo. Framework: **Other**. No toques build ni output.
3. En **Environment Variables** agrega:
   - `MONGODB_URI` = tu cadena de Atlas
   - `MONGODB_DB` = `escapethor` (opcional)
   - Para la IA (opcional, ver abajo): `ANTHROPIC_API_KEY` y/o `OPENROUTER_API_KEY`
4. **Deploy**.

## IA para "Tu yo de 2031" y "El dron del alma"

`api/ia.js` elige el proveedor así: si hay `ANTHROPIC_API_KEY` usa Claude (`CLAUDE_MODEL`, por defecto `claude-opus-5-5`, con el respaldo automático del servidor ante rechazos activado); si no, usa OpenRouter con `OPENROUTER_API_KEY` (`OPENROUTER_MODEL`, por defecto `openrouter/free`, que elige al azar un modelo gratuito). Si un modelo devuelve la respuesta vacía o falla, se reintenta hasta tres veces con `OPENROUTER_FALLBACKS` (por defecto, otra vez `openrouter/free`), y el log de Vercel registra el modelo, el motivo de corte y el error de cada intento. Puedes forzar uno con `AI_PROVIDER=claude|openrouter`.

- La clave de Claude se crea en console.anthropic.com → API Keys. La de OpenRouter en openrouter.ai → Keys.
- OpenRouter gratis sí funciona, pero los modelos gratuitos tienen límites de uso más bajos, a veces no están disponibles y escriben con menos matiz en español. Para cartas que recuerden bien y suenen humanas, Claude da mejor resultado. Si quieres un modelo gratuito fijo, usa su id con `:free`.
- Sin ninguna clave todo sigue funcionando: las cartas salen de plantillas con tus respuestas y el dron reescribe en tercera persona con reglas locales.
- Hay un límite simple de 24 pedidos cada 10 minutos por IP.

También puedes integrar Atlas desde el Marketplace de Vercel, que crea la variable automáticamente; en ese caso revisa que se llame `MONGODB_URI`.

## Probar en local

```bash
npm i
npm i -g vercel
cp .env.example .env.local   # pon tu URI
vercel dev
```

## API

| Método | Ruta | Cuerpo / query |
|---|---|---|
| GET | `/api/stars?device=UUID` | — |
| POST | `/api/stars` | `{ device, t, x, y, h, d }` |
| DELETE | `/api/stars?device=UUID&id=ID` | — |
| GET | `/api/score?device=UUID` | — |
| POST | `/api/score` | `{ device, score }` |
