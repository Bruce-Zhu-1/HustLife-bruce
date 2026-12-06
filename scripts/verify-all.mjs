import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;

async function waitForHealth(retries = 30) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return r.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('HustLife API 未能在预期时间内就绪');
}

async function main() {
  console.log('🚀 启动 HustLife 真实后端进程进行端到端 HTTP + WebSocket 验收...');
  const proc = spawn('node', ['apps/api/dist/index.js'], {
    env: { ...process.env, PORT: String(PORT), SQLITE_PATH: './data/verify-e2e.db' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    const health = await waitForHealth();
    console.log('✅ /health 正常:', health.service, '| DB:', health.database.driver);

    // 1. Mock SSO 登录
    const loginRes = await fetch(`${BASE}/api/auth/mock-sso`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'student' }),
    });
    const { accessToken, user } = await loginRes.json();
    console.log('✅ Mock SSO 登录成功:', user.name, user.studentId, user.college);

    // 2. 验证 Dashboard + 9大域核心 GET 端点
    const endpoints = [
      '/api/dashboard',
      '/api/academic/timetable',
      '/api/academic/catalog',
      '/api/academic/grades',
      '/api/booking/rooms',
      '/api/life/canteens',
      '/api/life/shuttles',
      '/api/map/graph',
      '/api/map/route?from=east-9&to=yunyuan-canteen&strategy=accessible',
      '/api/community/treehole',
      '/api/community/peereval',
      '/api/market/items?q=%E5%BE%AE%E7%A7%AF%E5%88%86',
      '/api/clubs',
      '/api/clubs/events',
      '/metrics',
    ];
    for (const ep of endpoints) {
      const r = await fetch(`${BASE}${ep}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!r.ok) throw new Error(`端点失败 ${ep}: HTTP ${r.status}`);
    }
    console.log(`✅ 全部 ${endpoints.length} 个核心业务与观测端点返回 200 OK`);

    // 3. 验证真实 WebSocket 连接与实时私信推送
    const wsReceived = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket 推送超时')), 5000);
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?token=${encodeURIComponent(accessToken)}`);
      ws.on('message', (buf) => {
        const msg = JSON.parse(buf.toString());
        if (msg.type === 'CONNECTED') {
          fetch(`${BASE}/api/market/chat/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({
              receiverId: 'u-clublead',
              contextType: 'market',
              contextId: 'mk-1',
              content: '端到端 WebSocket 实时推送验收消息！',
            }),
          }).catch(reject);
        } else if (msg.type === 'CHAT_MESSAGE') {
          clearTimeout(timer);
          ws.close();
          resolve(msg.data);
        }
      });
      ws.on('error', reject);
    });
    console.log('✅ WebSocket 实时私信通道推送成功:', wsReceived.content);
    console.log('🎉 HustLife 全链路端到端验收全部通过！');
  } finally {
    proc.kill('SIGINT');
  }
}

main().catch((err) => {
  console.error('❌ 验收失败:', err);
  process.exit(1);
});
