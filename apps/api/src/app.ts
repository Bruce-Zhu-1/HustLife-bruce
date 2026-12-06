import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from './infra/env.js';
import { getDb } from './infra/db/client.js';
import { seedDatabase } from './infra/db/seed.js';
import { eventBus } from './infra/eventBus.js';
import { realtimeHub } from './infra/realtime/wsHub.js';
import { storageAdapter } from './infra/storage/index.js';
import { metricsMiddleware, metricsStore, rateLimit } from './middleware/security.js';
import { authRoutes } from './modules/auth/routes.js';
import { dashboardRoutes } from './modules/dashboard/routes.js';
import { academicRoutes } from './modules/academic/routes.js';
import { bookingRoutes } from './modules/booking/routes.js';
import { lifeRoutes } from './modules/life/routes.js';
import { mapRoutes } from './modules/map/routes.js';
import { communityRoutes } from './modules/community/routes.js';
import { marketRoutes } from './modules/market/routes.js';
import { clubsRoutes } from './modules/clubs/routes.js';
import { assistantRoutes } from './modules/assistant/routes.js';

const OPENAPI_SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'HustLife (华中大·校脉) Campus Super-Platform API',
    version: '1.0.0',
    description: '华中科技大学校园生活服务接口。',
  },
  servers: [{ url: `http://localhost:${env.PORT}`, description: 'Local Development Server' }],
  tags: [
    { name: 'auth', description: '统一身份中台、Mock SSO 与 RBAC 鉴权' },
    { name: 'dashboard', description: '动态卡片式校园首页工作台' },
    { name: 'academic', description: '排课冲突/跨区奔袭预警、评课、时间流、GPA、.ics导出与适配器导入' },
    { name: 'booking', description: '自习室与研讨室事务防超卖预约与签到状态机' },
    { name: 'life', description: '华科食堂菜单/拥挤度、空教室、校园卡、宿舍电费、校内小白、洗衣房' },
    { name: 'map', description: '华中大校园路网图、Levenshtein容错搜索与Dijkstra最短路径导航' },
    { name: 'community', description: '喻园匿名树洞（实名隔离）与课程小组匿名互评' },
    { name: 'market', description: '二手市场（BM25语义检索）、失物招领、跑腿大厅与WebSocket私聊' },
    { name: 'clubs', description: '明星社团招新审批工作流与校园活动核销签到' },
  ],
  paths: {
    '/health': { get: { summary: '系统健康与数据库连通性检查', responses: { '200': { description: 'OK' } } } },
    '/metrics': { get: { summary: '系统吞吐、平均时延与在线 WS 连接可观测性指标', responses: { '200': { description: 'OK' } } } },
    '/api/auth/mock-sso': { post: { tags: ['auth'], summary: '一键模拟华科统一身份登录（4角色）', responses: { '200': { description: 'JWT + User' } } } },
    '/api/dashboard': { get: { tags: ['dashboard'], summary: '聚合卡片式工作台数据', responses: { '200': { description: 'Cards Payload' } } } },
    '/api/academic/timetable': { get: { tags: ['academic'], summary: '个人周课表 + 时间冲突 + 东九↔西十二跨区奔袭预警', responses: { '200': { description: 'Timetable' } } } },
    '/api/academic/timeline.ics': { get: { tags: ['academic'], summary: '导出标准 RFC 5545 .ics 校园日程文件', responses: { '200': { description: 'text/calendar' } } } },
    '/api/booking/rooms': { get: { tags: ['booking'], summary: '查询研讨室实时占用矩阵', responses: { '200': { description: 'Rooms' } } } },
    '/api/booking': { post: { tags: ['booking'], summary: '事务锁防超卖创建预约', responses: { '201': { description: 'Created' }, '409': { description: 'Conflict' } } } },
    '/api/map/route': { get: { tags: ['map'], summary: 'Dijkstra 最短路径规划（支持避开绝望坡/梧桐林荫）', responses: { '200': { description: 'Route' } } } },
    '/api/community/treehole': { get: { tags: ['community'], summary: '喻园匿名树洞（实名隔离）', responses: { '200': { description: 'Posts' } } } },
    '/api/market/items': { get: { tags: ['market'], summary: '校园二手市场（BM25 + 同义词语义搜索）', responses: { '200': { description: 'Items' } } } },
    '/api/clubs/applications': { get: { tags: ['clubs'], summary: '社团招新申请与 RBAC 审批流', responses: { '200': { description: 'Applications' } } } },
  },
};

export function createApp(options?: { skipSeed?: boolean }) {
  if (!options?.skipSeed) {
    seedDatabase(getDb(), false);
  }

  const app = new Hono();

  app.use('*', metricsMiddleware);
  app.use(
    '*',
    cors({
      origin: (origin) => {
        if (!origin) return '*';
        if (env.CORS_ORIGIN.includes('*') || env.CORS_ORIGIN.includes(origin) || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
          return origin;
        }
        return env.CORS_ORIGIN[0] ?? '*';
      },
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: true,
    })
  );
  app.use('/api/*', rateLimit(400, 60_000));

  // 健康检查与可观测性指标
  app.get('/health', (c) => {
    const dbHealth = getDb().healthCheck();
    return c.json({
      service: 'HustLife API (华中大·校脉)',
      status: dbHealth.ok ? 'healthy' : 'degraded',
      motto: '明德厚学，求是创新',
      uptimeSec: Math.floor((Date.now() - metricsStore.startedAt) / 1000),
      database: dbHealth,
      storageDriver: storageAdapter.driver,
      wsOnlineCount: realtimeHub.getOnlineCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/metrics', (c) => {
    return c.json({
      uptimeSec: Math.floor((Date.now() - metricsStore.startedAt) / 1000),
      totalRequests: metricsStore.totalRequests,
      errorRequests: metricsStore.errorRequests,
      avgLatencyMs: metricsStore.avgLatencyMs,
      wsOnlineCount: realtimeHub.getOnlineCount(),
      topRoutes: Array.from(metricsStore.routeHits.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([route, hits]) => ({ route, hits })),
      recentDomainEvents: eventBus.recentEvents(10),
    });
  });

  // OpenAPI 3.0 规范与内置离线可用 API 文档页
  app.get('/openapi.json', (c) => c.json(OPENAPI_SPEC));
  app.get('/docs', (c) => {
    return c.html(`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>HustLife API Docs</title>
<style>body{font-family:system-ui,sans-serif;max-width:920px;margin:32px auto;padding:0 20px;background:#0b1220;color:#e5eefc}
code,pre{background:#131e33;padding:2px 6px;border-radius:6px;color:#7dd3fc}
.card{background:#111b2e;border:1px solid #243451;border-radius:12px;padding:16px;margin:12px 0}
a{color:#38bdf8}</style></head><body>
<h1>🌲 HustLife (华中大·校脉) · OpenAPI 3.0 接口契约</h1>
<p>原始 OpenAPI JSON：<a href="/openapi.json">/openapi.json</a> · 健康检查：<a href="/health">/health</a> · 监控指标：<a href="/metrics">/metrics</a></p>
${OPENAPI_SPEC.tags.map((t) => `<div class="card"><strong>/api/${t.name}</strong> — ${t.description}</div>`).join('')}
</body></html>`);
  });

  // 本地静态文件托管（开发模式）
  app.get('/uploads/:key', (c) => {
    const key = path.basename(c.req.param('key'));
    const full = path.join(env.LOCAL_UPLOAD_DIR, key);
    if (!fs.existsSync(full)) return c.json({ error: '文件不存在' }, 404);
    return c.body(fs.readFileSync(full));
  });

  // 挂载 9 大业务域模块
  app.route('/api/auth', authRoutes);
  app.route('/api/dashboard', dashboardRoutes);
  app.route('/api/academic', academicRoutes);
  app.route('/api/booking', bookingRoutes);
  app.route('/api/life', lifeRoutes);
  app.route('/api/map', mapRoutes);
  app.route('/api/community', communityRoutes);
  app.route('/api/market', marketRoutes);
  app.route('/api/clubs', clubsRoutes);
  app.route('/api/assistant', assistantRoutes);

  app.onError((err, c) => {
    console.error('[HustLife API Error]', err);
    return c.json({ error: err.message || '服务器内部错误' }, 500);
  });

  return app;
}
