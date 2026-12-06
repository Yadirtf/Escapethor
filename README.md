# EscapeThor ✦

Constelación personal + sintetizador táctil + mini juego "Lluvia de meteoros".
Frontend estático en `public/`, API serverless en `api/`, datos en MongoDB Atlas (capa gratuita M0).

## Estructura

```
public/index.html   La app completa (canvas, audio, juego)
api/stars.js        GET / POST / DELETE de estrellas por dispositivo
api/score.js        Récord del juego por dispositivo
lib/db.js           Conexión reutilizable a MongoDB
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
4. **Deploy**.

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
