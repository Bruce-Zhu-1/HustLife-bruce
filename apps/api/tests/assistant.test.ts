import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assistantRoutes } from '../src/modules/assistant/routes.js';
import { billedUpperBound, LIMIT, reserve, used } from '../src/modules/assistant/budget.js';
import { getDb, resetDbForTest } from '../src/infra/db/client.js';
import { seedDatabase } from '../src/infra/db/seed.js';

const ask = (text: string) => assistantRoutes.request('/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ page: '生活', messages: [{ role: 'user', content: text }] }),
});

describe('校园助手的资料边界与累计预算', () => {
  beforeEach(() => { resetDbForTest(); vi.stubEnv('DEEPSEEK_API_KEY', 'offline-test-placeholder'); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('只转发对话、模块名与公开栏目，返回回答后结算额度', async () => {
    const db = getDb();
    seedDatabase(db);
    db.run("UPDATE canteens SET name = '食堂公开样例' WHERE id = (SELECT id FROM canteens LIMIT 1)");
    db.run("UPDATE users SET name = '私密姓名样例', email = 'private@example.invalid' WHERE id = 'u-student'");
    const provider = vi.fn(async (_url: string, request: RequestInit) => {
      expect(used(db)).toBeGreaterThan(0);
      expect(String(request.body)).toContain('食堂公开样例');
      expect(String(request.body)).not.toMatch(/私密姓名样例|private@example/);
      return Response.json({ choices: [{ message: { content: '请打开生活页。' } }], usage: { prompt_tokens: 100, completion_tokens: 10 } });
    });
    vi.stubGlobal('fetch', provider);
    const response = await ask('怎么查看校车？');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reply: '请打开生活页。' });
    expect([140000, 280000]).toContain(used(db));
  });

  it('两个同时请求只能占用一份剩余额度；超额时不会访问上游', async () => {
    const db = getDb();
    const one = reserve(db, 100);
    db.run('UPDATE assistant_budget SET used_nano = ?', [LIMIT - one]);
    expect(reserve(db, 100)).toBe(one);
    expect(reserve(db, 100)).toBe(0);
    const provider = vi.fn();
    vi.stubGlobal('fetch', provider);
    expect((await ask('还有额度吗？')).status).toBe(402);
    expect(provider).not.toHaveBeenCalled();
    expect(used(db)).toBe(LIMIT);
  });

  it('上游明确拒绝时返还预留，连接结果未知时保留预留', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 })).mockRejectedValueOnce(new Error('timeout')));
    expect((await ask('怎么预约？')).status).toBe(502);
    expect(used(getDb())).toBe(0);
    expect((await ask('怎么预约？')).status).toBe(502);
    expect(used(getDb())).toBeGreaterThan(0);
  });

  it('区分缓存及分时价格；无有效 usage 不返还预留', () => {
    const peak = Date.parse('2026-12-07T02:00:00Z');
    const off = Date.parse('2026-12-06T02:00:00Z');
    const counts = { prompt_tokens: 100, prompt_cache_hit_tokens: 40, completion_tokens: 10 };
    expect(billedUpperBound(counts, peak, peak)).toBe(201600);
    expect(billedUpperBound(counts, off, off)).toBe(100800);
    expect(billedUpperBound({}, off, off)).toBeUndefined();
  });
});
