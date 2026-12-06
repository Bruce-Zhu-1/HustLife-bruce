import { createApp } from './app.js';

/**
 * Vercel Serverless / Edge Functions 生产部署入口
 * 后期上线 Vercel 时，只需将请求重写至本入口并配置 Supabase DATABASE_URL 环境变量即可
 */
const app = createApp();

export const config = {
  runtime: 'nodejs',
};

export default function handler(req: Request) {
  return app.fetch(req);
}
