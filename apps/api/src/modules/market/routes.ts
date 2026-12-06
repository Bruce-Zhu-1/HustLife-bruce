import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  CreateErrandSchema,
  CreateLostFoundSchema,
  CreateMarketItemSchema,
  ERRAND_TRANSITIONS,
  MARKET_ITEM_TRANSITIONS,
  SendChatMessageSchema,
  assertValidTransition,
  semanticSearch,
  type ErrandStatus,
  type MarketItemStatus,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { eventBus } from '../../infra/eventBus.js';
import { authMiddleware, type AppVariables } from '../../middleware/security.js';

export const marketRoutes = new Hono<{ Variables: AppVariables }>();

marketRoutes.use('*', authMiddleware);

/**
 * 校园二手市场（集成零外部 Key BM25 + 华科同义词语义检索，借鉴 Cornell Resell）
 */
marketRoutes.get('/items', (c) => {
  const q = (c.req.query('q') ?? '').trim();
  const category = c.req.query('category');
  const db = getDb();

  const rows = db.queryAll<Record<string, unknown>>(
    category && category !== '全部'
      ? `SELECT * FROM market_items WHERE category = ? ORDER BY created_at DESC`
      : `SELECT * FROM market_items ORDER BY created_at DESC`,
    category && category !== '全部' ? [category] : []
  );

  const mapped = rows.map((r) => ({
    id: String(r.id),
    sellerId: String(r.seller_id),
    sellerName: String(r.seller_name),
    title: String(r.title),
    description: String(r.description),
    price: Number(r.price),
    originalPrice: r.original_price ? Number(r.original_price) : null,
    category: String(r.category),
    campusZone: String(r.campus_zone),
    condition: String(r.condition),
    status: String(r.status) as MarketItemStatus,
    views: Number(r.views),
    buyerId: r.buyer_id ? String(r.buyer_id) : null,
    createdAt: String(r.created_at),
  }));

  if (!q) {
    return c.json({ items: mapped.map((item) => ({ ...item, searchScore: null, matchedBy: [] })) });
  }

  const ranked = semanticSearch(
    mapped.map((item) => ({
      item,
      title: item.title,
      body: item.description,
      tags: [item.category, item.campusZone, item.condition],
    })),
    q
  );

  return c.json({
    items: ranked.map((r) => ({
      ...r.item,
      searchScore: r.score,
      matchedBy: r.matchedBy,
    })),
  });
});

marketRoutes.post('/items', async (c) => {
  const user = c.get('user');
  const body = CreateMarketItemSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '商品信息不完整' }, 400);

  const db = getDb();
  const id = `mk-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO market_items (id, seller_id, seller_name, title, description, price, original_price, category, campus_zone, condition)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      user.sub,
      user.name,
      body.data.title,
      body.data.description,
      body.data.price,
      body.data.originalPrice ?? null,
      body.data.category,
      body.data.campusZone,
      body.data.condition,
    ]
  );
  return c.json({ ok: true, id }, 201);
});

marketRoutes.patch('/items/:id/status', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const { status } = (await c.req.json().catch(() => ({}))) as { status?: MarketItemStatus };
  if (!status) return c.json({ error: '缺少目标状态' }, 400);

  const db = getDb();
  const item = db.queryOne<{ id: string; seller_id: string; status: MarketItemStatus; title: string }>(
    `SELECT id, seller_id, status, title FROM market_items WHERE id = ?`,
    [id]
  );
  if (!item) return c.json({ error: '商品不存在' }, 404);

  try {
    assertValidTransition(MARKET_ITEM_TRANSITIONS, item.status, status, '二手商品');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '状态不可变更' }, 400);
  }

  const buyerId = status === 'RESERVED' || status === 'SOLD' ? user.sub : null;
  db.run(`UPDATE market_items SET status = ?, buyer_id = COALESCE(?, buyer_id) WHERE id = ?`, [status, buyerId, id]);

  if (status === 'RESERVED' && item.seller_id !== user.sub) {
    db.run(
      `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'market', '/market')`,
      [`notif-${crypto.randomBytes(5).toString('hex')}`, item.seller_id, '二手商品已被拍下预订', `${user.name} 预订了您的《${item.title}》，请通过实时私信约定校内面交地点。`]
    );
    eventBus.emit('NOTIFICATION_CREATED', { title: '二手商品已被预订', itemId: id }, item.seller_id);
  }
  return c.json({ ok: true, status });
});

/**
 * 失物招领（带自动寻物/招领线索相关性匹配）
 */
marketRoutes.get('/lost-found', (c) => {
  const db = getDb();
  const posts = db.queryAll<Record<string, unknown>>(`SELECT * FROM lost_found_posts ORDER BY created_at DESC`);
  return c.json({ posts });
});

marketRoutes.post('/lost-found', async (c) => {
  const user = c.get('user');
  const body = CreateLostFoundSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '参数有误' }, 400);

  const db = getDb();
  const id = `lf-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO lost_found_posts (id, user_id, author_name, type, title, description, location, contact_hint, item_category)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.sub, user.name, body.data.type, body.data.title, body.data.description, body.data.location, body.data.contactHint, body.data.itemCategory]
  );

  // 智能匹配对立类型线索
  const oppositeType = body.data.type === 'lost' ? 'found' : 'lost';
  const candidates = db.queryAll<Record<string, unknown>>(
    `SELECT * FROM lost_found_posts WHERE type = ? AND status = 'OPEN'`,
    [oppositeType]
  );
  const matches = semanticSearch(
    candidates.map((row) => ({
      item: row,
      title: String(row.title),
      body: `${row.description} ${row.location}`,
      tags: [String(row.item_category)],
    })),
    `${body.data.title} ${body.data.itemCategory} ${body.data.location}`
  ).slice(0, 3);

  return c.json({ ok: true, id, smartMatches: matches.map((m) => m.item) }, 201);
});

marketRoutes.patch('/lost-found/:id/resolve', (c) => {
  const id = c.req.param('id');
  const db = getDb();
  db.run(`UPDATE lost_found_posts SET status = 'RESOLVED' WHERE id = ?`, [id]);
  return c.json({ ok: true });
});

/**
 * 校园跑腿代取任务大厅（状态机 OPEN -> ACCEPTED -> IN_DELIVERY -> COMPLETED）
 */
marketRoutes.get('/errands', (c) => {
  const db = getDb();
  const tasks = db.queryAll(`SELECT * FROM errand_tasks ORDER BY created_at DESC`);
  return c.json({ tasks });
});

marketRoutes.post('/errands', async (c) => {
  const user = c.get('user');
  const body = CreateErrandSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '任务参数有误' }, 400);

  const db = getDb();
  const id = `er-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO errand_tasks (id, requester_id, requester_name, title, description, pickup_location, dropoff_location, reward, deadline_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.sub, user.name, body.data.title, body.data.description, body.data.pickupLocation, body.data.dropoffLocation, body.data.reward, body.data.deadlineAt]
  );
  return c.json({ ok: true, id }, 201);
});

marketRoutes.patch('/errands/:id/status', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const { status } = (await c.req.json().catch(() => ({}))) as { status?: ErrandStatus };
  if (!status) return c.json({ error: '缺少目标状态' }, 400);

  const db = getDb();
  const task = db.queryOne<{ id: string; requester_id: string; status: ErrandStatus; title: string }>(
    `SELECT id, requester_id, status, title FROM errand_tasks WHERE id = ?`,
    [id]
  );
  if (!task) return c.json({ error: '跑腿任务不存在' }, 404);

  try {
    assertValidTransition(ERRAND_TRANSITIONS, task.status, status, '校园跑腿任务');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '状态不可变更' }, 400);
  }

  if (status === 'ACCEPTED') {
    db.run(`UPDATE errand_tasks SET status = 'ACCEPTED', runner_id = ?, runner_name = ? WHERE id = ?`, [user.sub, user.name, id]);
    db.run(
      `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'market', '/market')`,
      [`notif-${crypto.randomBytes(5).toString('hex')}`, task.requester_id, '校园跑腿已有人接单', `${user.name} 接取了您的任务「${task.title}」`]
    );
    eventBus.emit('NOTIFICATION_CREATED', { title: '校园跑腿已被接单', taskId: id }, task.requester_id);
  } else {
    db.run(`UPDATE errand_tasks SET status = ? WHERE id = ?`, [status, id]);
  }
  return c.json({ ok: true, status });
});

/**
 * 一对一实时私信（持久化 + EventBus -> WebSocket 即时送达）
 */
marketRoutes.get('/chat/conversations', (c) => {
  const user = c.get('user');
  const db = getDb();
  const msgs = db.queryAll<Record<string, unknown>>(
    `SELECT * FROM chat_messages WHERE sender_id = ? OR receiver_id = ? ORDER BY created_at DESC`,
    [user.sub, user.sub]
  );
  const peers = new Map<string, { peerId: string; peerName: string; lastMessage: string; lastTime: string; contextType: string }>();
  const usersMap = new Map(
    db.queryAll<{ id: string; name: string }>(`SELECT id, name FROM users`).map((u) => [u.id, u.name])
  );

  for (const m of msgs) {
    const peerId = m.sender_id === user.sub ? String(m.receiver_id) : String(m.sender_id);
    if (!peers.has(peerId)) {
      peers.set(peerId, {
        peerId,
        peerName: usersMap.get(peerId) ?? '华科同学',
        lastMessage: String(m.content),
        lastTime: String(m.created_at),
        contextType: String(m.context_type),
      });
    }
  }
  return c.json({ conversations: Array.from(peers.values()) });
});

marketRoutes.get('/chat/messages', (c) => {
  const user = c.get('user');
  const peerId = c.req.query('peerId');
  if (!peerId) return c.json({ messages: [] });
  const db = getDb();
  const messages = db.queryAll(
    `SELECT * FROM chat_messages
     WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
     ORDER BY created_at ASC LIMIT 100`,
    [user.sub, peerId, peerId, user.sub]
  );
  return c.json({ messages });
});

marketRoutes.post('/chat/messages', async (c) => {
  const user = c.get('user');
  const body = SendChatMessageSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '消息内容不能为空' }, 400);

  const db = getDb();
  const id = `msg-${crypto.randomBytes(5).toString('hex')}`;
  const createdAt = new Date().toISOString();
  db.run(
    `INSERT INTO chat_messages (id, sender_id, sender_name, receiver_id, context_type, context_id, content, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.sub, user.name, body.data.receiverId, body.data.contextType, body.data.contextId ?? null, body.data.content, createdAt]
  );

  const packet = {
    id,
    sender_id: user.sub,
    sender_name: user.name,
    receiver_id: body.data.receiverId,
    context_type: body.data.contextType,
    context_id: body.data.contextId ?? null,
    content: body.data.content,
    created_at: createdAt,
    senderId: user.sub,
    receiverId: body.data.receiverId,
  };
  eventBus.emit('CHAT_MESSAGE_SENT', packet, body.data.receiverId);
  return c.json({ ok: true, message: packet }, 201);
});
