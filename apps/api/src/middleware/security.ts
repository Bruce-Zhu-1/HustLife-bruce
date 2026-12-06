import crypto from 'node:crypto';
import { getDb } from '../infra/db/client.js';
import type { Context, Next } from 'hono';
import { hasPermission, type Permission, type UserRole } from '@hustlife/shared';
import { env } from '../infra/env.js';

export interface AuthTokenPayload {
  sub: string;
  studentId: string;
  name: string;
  role: UserRole;
  exp: number;
}

/**
 * 基于 Node 原生 crypto.scrypt 的加盐密码哈希（零额外原生依赖）
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
}

/**
 * 标准 HS256 JWT 签发与校验（零第三方依赖，Node 24 与 Vercel Edge 通用）
 */
function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

export function signToken(payload: Omit<AuthTokenPayload, 'exp'>, expiresInSec: number, secret: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + expiresInSec }));
  const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string, secret: string): AuthTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AuthTokenPayload;
    if (decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function signAccessToken(payload: Omit<AuthTokenPayload, 'exp'>): string {
  return signToken(payload, 60 * 60 * 12, env.JWT_SECRET); // 12h
}

export function signRefreshToken(payload: Omit<AuthTokenPayload, 'exp'>): string {
  return signToken(payload, 60 * 60 * 24 * 7, env.JWT_REFRESH_SECRET); // 7d
}

export function verifyAccessToken(token: string): AuthTokenPayload | null {
  const payload = verifyToken(token, env.JWT_SECRET);
  if (!payload) return null;
  const profile = getDb().queryOne<{ name: string }>('SELECT name FROM users WHERE id = ?', [payload.sub]);
  return profile ? { ...payload, name: profile.name } : null;
}

/**
 * 树洞匿名身份解耦密码学派生（借鉴 OpenTreeHole/auth_next）
 * 实名 userId 通过独立密钥单向派生 anonHash；贴内再结合 postId 派生稳定代号（跨贴不可追踪）
 */
export function deriveAnonHash(userId: string): string {
  return crypto.createHmac('sha256', env.ANON_PEPPER).update(`hustlife:anon:${userId}`).digest('hex').slice(0, 24);
}

const ANON_NAMES = ['华华', '小小', '科科'];

export function derivePostAlias(postId: number, anonHash: string, postOwnerAnonHash: string): string {
  if (anonHash === postOwnerAnonHash) return '洞主';
  const digest = crypto.createHmac('sha256', env.ANON_PEPPER).update(`post:${postId}:${anonHash}`).digest();
  const idx = digest.readUInt16BE(0) % ANON_NAMES.length;
  const suffix = (digest.readUInt32BE(2) % 9000) + 1000;
  return `${ANON_NAMES[idx]}#${suffix}`;
}

export type AppVariables = {
  user: AuthTokenPayload;
};

/**
 * Hono JWT 认证守卫中间件
 */
export async function authMiddleware(c: Context<{ Variables: AppVariables }>, next: Next) {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) {
    return c.json({ error: '请先登录华中大统一身份账号（或使用一键角色体验）' }, 401);
  }
  const token = header.slice(7).trim();
  const payload = verifyAccessToken(token);
  if (!payload) {
    return c.json({ error: '登录凭证已失效或无效，请重新登录' }, 401);
  }
  c.set('user', payload);
  await next();
}

export function requirePermission(permission: Permission) {
  return async (c: Context<{ Variables: AppVariables }>, next: Next) => {
    const user = c.get('user');
    if (!user || !hasPermission(user.role, permission)) {
      return c.json({ error: `权限不足：当前角色 [${user?.role ?? 'unknown'}] 缺少 [${permission}] 权限` }, 403);
    }
    await next();
  };
}

/**
 * 内存滑动窗口速率限制器（防恶意刷帖/爆破）
 */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests = 240, windowMs = 60_000) {
  return async (c: Context, next: Next) => {
    const ip = c.req.header('x-forwarded-for') ?? 'local';
    const now = Date.now();
    const bucket = rateBuckets.get(ip);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    } else {
      bucket.count++;
      if (bucket.count > maxRequests) {
        return c.json({ error: '请求过于频繁，请稍后再试' }, 429);
      }
    }
    await next();
  };
}

/**
 * 可观测性指标采集（借鉴 SJTU-jCourse / Prometheus 思路）
 */
export const metricsStore = {
  startedAt: Date.now(),
  totalRequests: 0,
  errorRequests: 0,
  routeHits: new Map<string, number>(),
  avgLatencyMs: 0,
};

export async function metricsMiddleware(c: Context, next: Next) {
  const start = performance.now();
  await next();
  const elapsed = performance.now() - start;
  metricsStore.totalRequests++;
  if (c.res.status >= 400) metricsStore.errorRequests++;
  const key = `${c.req.method} ${c.req.path.replace(/\/[a-zA-Z0-9_-]{8,}/g, '/:id')}`;
  metricsStore.routeHits.set(key, (metricsStore.routeHits.get(key) ?? 0) + 1);
  metricsStore.avgLatencyMs = Number(
    ((metricsStore.avgLatencyMs * (metricsStore.totalRequests - 1) + elapsed) / metricsStore.totalRequests).toFixed(2)
  );
}
