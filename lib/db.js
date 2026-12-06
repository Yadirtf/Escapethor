import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || 'escapethor';

// Reutiliza la conexión entre invocaciones (importante en serverless + capa gratuita M0)
let cached = globalThis._escapethorMongo;
if (!cached) cached = globalThis._escapethorMongo = { client: null, promise: null, indexed: false };

export async function getDb() {
  if (!uri) throw new Error('Falta la variable de entorno MONGODB_URI');
  if (!cached.promise) {
    cached.promise = new MongoClient(uri, { maxPoolSize: 5 }).connect();
  }
  cached.client = await cached.promise;
  const db = cached.client.db(dbName);
  if (!cached.indexed) {
    await Promise.all([
      db.collection('stars').createIndex({ device: 1, createdAt: 1 }),
      db.collection('scores').createIndex({ device: 1 }, { unique: true }),
    ]);
    cached.indexed = true;
  }
  return db;
}

export const isDevice = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v);

export function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(data);
}
