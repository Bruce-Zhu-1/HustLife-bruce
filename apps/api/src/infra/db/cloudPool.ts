import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { Pool } from 'pg';
import { createSupabasePool } from './client.js';

export const cloudPool = createSupabasePool();

function budgetPool() {
  if (cloudPool || process.env.NODE_ENV === 'test') return cloudPool;
  try {
    const cfg = parseEnv(readFileSync(new URL('../../../.env.budget.local', import.meta.url), 'utf8'));
    if (!cfg.BUDGET_DATABASE_URL || !cfg.SUPABASE_CA_BASE64) throw new Error('Incomplete shared budget configuration');
    return new Pool({ connectionString: cfg.BUDGET_DATABASE_URL, max: 2, connectionTimeoutMillis: 8000,
      ssl: { ca: Buffer.from(cfg.SUPABASE_CA_BASE64, 'base64').toString() } });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export const sharedBudgetPool = budgetPool();
