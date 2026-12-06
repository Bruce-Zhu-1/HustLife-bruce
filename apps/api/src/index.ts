import type { Server } from 'node:http';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { env } from './infra/env.js';
import { realtimeHub } from './infra/realtime/wsHub.js';
import { startBackgroundScheduler } from './infra/scheduler/index.js';

const app = createApp();

const server = serve(
  {
    fetch: app.fetch,
    port: env.PORT,
    hostname: env.HOST,
  },
  (info) => {
    console.log(`🌲 HustLife API (华中大·校脉) 运行于 http://localhost:${info.port}`);
    console.log(`📖 OpenAPI 文档: http://localhost:${info.port}/docs  |  WebSocket: ws://localhost:${info.port}/ws`);
  }
);

realtimeHub.attach(server as Server);
const stopScheduler = startBackgroundScheduler();

process.on('SIGINT', () => {
  stopScheduler();
  process.exit(0);
});
