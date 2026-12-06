import { getDb, isDevice, send } from '../lib/db.js';

export default async function handler(req, res) {
  try {
    const db = await getDb();
    const scores = db.collection('scores');

    if (req.method === 'GET') {
      const { device } = req.query;
      if (!isDevice(device)) return send(res, 400, { error: 'device inválido' });
      const doc = await scores.findOne({ device });
      return send(res, 200, { best: doc?.best || 0 });
    }

    if (req.method === 'POST') {
      const { device, score } = req.body || {};
      const s = Math.floor(Number(score));
      if (!isDevice(device) || !Number.isFinite(s) || s < 0 || s > 1e7) {
        return send(res, 400, { error: 'datos inválidos' });
      }
      await scores.updateOne(
        { device },
        { $max: { best: s }, $set: { updatedAt: new Date() } },
        { upsert: true }
      );
      return send(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'método no permitido' });
  } catch (e) {
    if (!process.env.MONGODB_URI) return send(res, 503, { offline: true });
    console.error(e);
    return send(res, 500, { error: 'error del servidor' });
  }
}
