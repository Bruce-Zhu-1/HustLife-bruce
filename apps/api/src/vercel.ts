import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createApp } from './app.js';
import { cloudPool } from './infra/db/cloudPool.js';
import { requestDb, SqliteDbAdapter } from './infra/db/client.js';
import { seedDatabase } from './infra/db/seed.js';
import { env } from './infra/env.js';
import { verifyToken } from './middleware/security.js';
import { releaseExpiredBookings } from './infra/scheduler/index.js';

const app = createApp({ skipSeed: true });
const demoIds = new Set(['u-student', 'u-clublead', 'u-advisor', 'u-admin']);
const demoLogins = new Set(['u000000001', 'u000000002', 'advisor01', 'admin01',
  'student@example.invalid', 'club@example.invalid', 'advisor@example.invalid', 'admin@example.invalid']);

async function workspace(req: Request, path: string) {
  if (path === '/api/auth/register') return 'members';
  if (path === '/api/auth/login' || path === '/api/auth/refresh') {
    const body = await req.clone().json().catch(() => ({}));
    if (path.endsWith('/login')) return demoLogins.has(String(body?.studentId).toLowerCase()) ? 'demo' : 'members';
    const payload = typeof body?.refreshToken === 'string' && verifyToken(body.refreshToken, env.JWT_REFRESH_SECRET);
    return payload && !demoIds.has(payload.sub) ? 'members' : 'demo';
  }
  if (path === '/api/auth/mock-sso' || path.startsWith('/api/assistant/')) return 'demo';
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  const user = token && verifyToken(token, env.JWT_SECRET);
  return user && !demoIds.has(user.sub) ? 'members' : 'demo';
}

// Supabase stores a compressed database image per workspace. A row lock serializes
// changes across Vercel instances. Only committed requests replace the image.
export default async function handle(req: Request): Promise<Response> {
  if (!cloudPool) return Response.json({ error: 'Cloud database unavailable' }, { status: 503 });
  const path = new URL(req.url).pathname;
  if (path === '/health') {
    await cloudPool.query('SELECT 1 FROM hustlife.workspace LIMIT 1');
    return Response.json({ status: 'healthy', database: 'Supabase PostgreSQL', region: process.env.VERCEL_REGION });
  }
  // Operational traces can contain identifiers and are kept on the server.
  if (path === '/metrics') return new Response(null, { status: 404 });
  const key = await workspace(req, path);
  const conn = await cloudPool.connect();
  let released = false;
  const dir = await mkdtemp(join(tmpdir(), 'hustlife-'));
  const file = join(dir, 'campus.db');
  let db: SqliteDbAdapter | undefined;
  try {
    await conn.query('BEGIN');
    await conn.query("SET LOCAL lock_timeout = '12s'");
    const { rows } = await conn.query('SELECT image FROM hustlife.workspace WHERE id = $1 FOR UPDATE', [key]);
    if (rows.length !== 1) throw new Error('Missing cloud workspace');
    const snapshot = rows[0].image;
    if (snapshot) await writeFile(file, gunzipSync(snapshot));
    db = new SqliteDbAdapter(file);
    if (!snapshot) {
      seedDatabase(db);
      // Built-in identities in the members workspace are seed-data authors only.
      if (key === 'members') db.run("UPDATE users SET password_hash = 'login-disabled' WHERE id IN ('u-student','u-clublead','u-advisor','u-admin')");
    }
    const save = async () => {
      const changed = db!.dirty;
      db!.close(); db = undefined;
      if (changed) await conn.query('UPDATE hustlife.workspace SET image=$1, updated_at=now() WHERE id=$2', [gzipSync(await readFile(file)), key]);
    };
    // Assistant transactions reserve their spending separately before contacting
    // the provider. Avoid holding the workspace lock for the duration of inference.
    if (path.startsWith('/api/assistant/') && snapshot) {
      await conn.query('COMMIT'); conn.release(); released = true;
      return await requestDb.run(db, () => app.fetch(req));
    }
    const response = await requestDb.run(db, async () => {
      if (path.startsWith('/api/booking') || path === '/api/dashboard') releaseExpiredBookings();
      return await app.fetch(req);
    });
    if (response.status >= 500) await conn.query('ROLLBACK');
    else { await save(); await conn.query('COMMIT'); }
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (err) {
    if (!released) await conn.query('ROLLBACK').catch(() => undefined);
    console.error('Cloud request failed', (err as { code?: string }).code ?? 'request');
    return Response.json({ error: '校园服务暂时繁忙，请稍后重试。' }, { status: 503 });
  } finally {
    db?.close();
    if (!released) conn.release();
    await rm(dir, { recursive: true, force: true });
  }
}
