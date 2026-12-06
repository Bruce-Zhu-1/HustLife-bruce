import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { env } from '../env.js';
import { SQLITE_DDL } from './schema.js';

/**
 * 数据库统一访问接口（Adapter 模式）
 * 本地开发零配置直连 Node 24 内置 SQLite；
 * 生产部署 Supabase 时设置 DB_DRIVER=postgres & DATABASE_URL，即通过 pg.Pool 直连云端 PostgreSQL。
 */
export interface DbAdapter {
  readonly driver: 'sqlite' | 'postgres';
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): T[];
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): T | undefined;
  run(sql: string, params?: unknown[]): { changes: number; lastInsertRowid: number | bigint };
  transaction<T>(fn: () => T): T;
  healthCheck(): { ok: boolean; driver: string; latencyMs: number };
}

export class SqliteDbAdapter implements DbAdapter {
  readonly driver = 'sqlite' as const;
  private db: DatabaseSync;
  dirty = false;

  close() { this.db.close(); }

  constructor(filePath: string) {
    if (filePath !== ':memory:') {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec(SQLITE_DDL);
  }

  queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T[] {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...(params as (string | number | null | Uint8Array)[]));
    return rows.map((r) => ({ ...r })) as T[];
  }

  queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): T | undefined {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...(params as (string | number | null | Uint8Array)[]));
    return row ? ({ ...row } as T) : undefined;
  }

  run(sql: string, params: unknown[] = []) {
    const stmt = this.db.prepare(sql);
    const result = stmt.run(...(params as (string | number | null | Uint8Array)[]));
    if (result.changes) this.dirty = true;
    return {
      changes: Number(result.changes),
      lastInsertRowid: result.lastInsertRowid,
    };
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  healthCheck() {
    const start = performance.now();
    this.db.prepare('SELECT 1').get();
    return { ok: true, driver: 'sqlite (node:sqlite)', latencyMs: Number((performance.now() - start).toFixed(2)) };
  }
}

/**
 * Supabase PostgreSQL 连接池（用于生产上线切换检查与直接异步查询扩展）
 */
export function createSupabasePool(): Pool | null {
  if (env.DB_DRIVER !== 'postgres' || !env.DATABASE_URL) return null;
  return new Pool({
    connectionString: env.DATABASE_URL,
    ssl: { ca: Buffer.from(process.env.SUPABASE_CA_BASE64 ?? '', 'base64').toString() || undefined },
    max: 3,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 10000,
  });
}

let singletonDb: DbAdapter | null = null;
export const requestDb = new AsyncLocalStorage<DbAdapter>();

export function getDb(customSqlitePath?: string): DbAdapter {
  if (customSqlitePath) {
    return new SqliteDbAdapter(customSqlitePath);
  }
  const scoped = requestDb.getStore();
  if (scoped) return scoped;
  if (env.DB_DRIVER === 'postgres') throw new Error('Cloud data requires a request context');
  if (!singletonDb) {
    singletonDb = new SqliteDbAdapter(env.SQLITE_PATH);
  }
  return singletonDb;
}

export function resetDbForTest(sqlitePath = ':memory:'): DbAdapter {
  singletonDb = new SqliteDbAdapter(sqlitePath);
  return singletonDb;
}
