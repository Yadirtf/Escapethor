import { ObjectId } from 'mongodb';
import { getDb, isDevice, send } from '../lib/db.js';

const num01 = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

export default async function handler(req, res) {
  try {
    const db = await getDb();
    const stars = db.collection('stars');

    if (req.method === 'GET') {
      const { device } = req.query;
      if (!isDevice(device)) return send(res, 400, { error: 'device inválido' });
      const list = await stars
        .find({ device }, { projection: { device: 0 } })
        .sort({ createdAt: 1 })
        .limit(500)
        .toArray();
      return send(res, 200, list);
    }

    if (req.method === 'POST') {
      const { device, t, x, y, h, d } = req.body || {};
      const text = typeof t === 'string' ? t.trim().slice(0, 140) : '';
      if (!isDevice(device) || !text || !num01(x) || !num01(y)) {
        return send(res, 400, { error: 'datos inválidos' });
      }
      const count = await stars.countDocuments({ device });
      if (count >= 500) return send(res, 429, { error: 'tu cielo ya está lleno (500 estrellas)' });
      const doc = {
        device,
        t: text,
        x,
        y,
        h: Number.isFinite(h) ? Math.round(h) % 360 : 255,
        d: typeof d === 'string' ? d.slice(0, 40) : '',
        createdAt: new Date(),
      };
      const r = await stars.insertOne(doc);
      return send(res, 201, { id: r.insertedId.toString() });
    }

    if (req.method === 'DELETE') {
      const { device, id } = req.query;
      if (!isDevice(device) || !ObjectId.isValid(id)) return send(res, 400, { error: 'datos inválidos' });
      await stars.deleteOne({ _id: new ObjectId(id), device });
      return send(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return send(res, 405, { error: 'método no permitido' });
  } catch (e) {
    if (!process.env.MONGODB_URI) return send(res, 503, { offline: true });
    console.error(e);
    return send(res, 500, { error: 'error del servidor' });
  }
}
