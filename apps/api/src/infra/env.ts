import path from 'node:path';
import { readLocalSecrets } from './localSecrets.js';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '../..');

const keyNames = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'ANON_PEPPER'] as const;
const missingSecrets = keyNames.some((key) => !process.env[key]);
if (missingSecrets && process.env.NODE_ENV === 'production') {
  throw new Error('Production requires JWT_SECRET, JWT_REFRESH_SECRET and ANON_PEPPER.');
}
const localSecrets = missingSecrets ? readLocalSecrets(path.join(apiRoot, 'data'), keyNames) : undefined;

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: Number(process.env.PORT ?? 3001),
  HOST: process.env.HOST ?? '0.0.0.0',
  JWT_SECRET: process.env.JWT_SECRET || localSecrets?.JWT_SECRET || '',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || localSecrets?.JWT_REFRESH_SECRET || '',
  ANON_PEPPER: process.env.ANON_PEPPER || localSecrets?.ANON_PEPPER || '',
  CORS_ORIGIN: (process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((s) => s.trim()),
  DB_DRIVER: (process.env.DB_DRIVER ?? 'sqlite') as 'sqlite' | 'postgres',
  SQLITE_PATH: process.env.SQLITE_PATH
    ? path.resolve(apiRoot, process.env.SQLITE_PATH)
    : path.resolve(apiRoot, 'data/hustlife.db'),
  DATABASE_URL: process.env.DATABASE_URL ?? '',
  STORAGE_DRIVER: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 'supabase',
  LOCAL_UPLOAD_DIR: process.env.LOCAL_UPLOAD_DIR
    ? path.resolve(apiRoot, process.env.LOCAL_UPLOAD_DIR)
    : process.env.VERCEL ? '/tmp/hustlife-uploads' : path.resolve(apiRoot, 'data/uploads'),
  SUPABASE_URL: process.env.SUPABASE_URL ?? '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET ?? 'hustlife-media',
};
