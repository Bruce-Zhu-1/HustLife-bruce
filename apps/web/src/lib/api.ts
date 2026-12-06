import { HustLifeClient } from '@hustlife/shared';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';

export const WS_BASE =
  (import.meta.env.VITE_WS_URL as string | undefined) ||
  `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;

export const api = new HustLifeClient(API_BASE);

/**
 * 离线优先辅助：GET 成功时写入 localStorage 缓存，断网时降级读本地快照（借鉴 DanXi / learnX）
 */
export async function cachedGet<T>(path: string, cacheKey?: string): Promise<{ data: T; fromCache: boolean }> {
  const key = `hustlife_cache:${cacheKey ?? path}`;
  try {
    const data = await api.get<T>(path);
    try {
      localStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() }));
    } catch {
      // storage quota ignore
    }
    return { data, fromCache: false };
  } catch (err) {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as { data: T };
      return { data: parsed.data, fromCache: true };
    }
    throw err;
  }
}
