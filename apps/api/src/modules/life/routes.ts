import crypto from 'node:crypto';
import { Hono } from 'hono';
import { getDb } from '../../infra/db/client.js';
import { authMiddleware, type AppVariables } from '../../middleware/security.js';

export const lifeRoutes = new Hono<{ Variables: AppVariables }>();

lifeRoutes.use('*', authMiddleware);

/**
 * 华中大食堂与结构化周菜谱快照（借鉴 TUM-Dev/eat-api + Cornell Eatery + DanXi）
 */
lifeRoutes.get('/canteens', (c) => {
  const db = getDb();
  const canteens = db.queryAll<Record<string, unknown>>(`SELECT * FROM canteens ORDER BY rating DESC`);
  const menus = db.queryAll<Record<string, unknown>>(`SELECT * FROM canteen_menus ORDER BY likes DESC`);

  const list = canteens.map((ct) => ({
    id: ct.id,
    name: ct.name,
    zone: ct.zone,
    buildingId: ct.building_id,
    crowdLevel: Number(ct.crowd_level),
    status: ct.status,
    openHours: ct.open_hours,
    rating: Number(ct.rating),
    signatureDishes: JSON.parse(String(ct.signature_dishes_json || '[]')),
    menus: menus
      .filter((m) => m.canteen_id === ct.id)
      .map((m) => ({
        id: m.id,
        stallName: m.stall_name,
        dishName: m.dish_name,
        price: Number(m.price),
        mealPeriod: m.meal_period,
        tags: JSON.parse(String(m.tags_json || '[]')),
        likes: Number(m.likes),
      })),
  }));

  return c.json({ canteens: list });
});

lifeRoutes.post('/menus/:id/like', (c) => {
  const id = c.req.param('id');
  const db = getDb();
  db.run(`UPDATE canteen_menus SET likes = likes + 1 WHERE id = ?`, [id]);
  return c.json({ ok: true });
});

/**
 * 空教室速查（支持按楼宇与节次过滤）
 */
lifeRoutes.get('/classrooms', (c) => {
  const buildingId = c.req.query('buildingId');
  const slot = c.req.query('slot') ? Number(c.req.query('slot')) : null;
  const db = getDb();
  const rows = db.queryAll<Record<string, unknown>>(`SELECT * FROM empty_classrooms ORDER BY building_name, room_code`);

  const classrooms = rows
    .map((r) => ({
      id: r.id,
      buildingId: String(r.building_id),
      buildingName: String(r.building_name),
      roomCode: String(r.room_code),
      seats: Number(r.seats),
      hasAc: Boolean(r.has_ac),
      hasOutlets: Boolean(r.has_outlets),
      freeSlots: JSON.parse(String(r.free_slots_json || '[]')) as number[],
    }))
    .filter((r) => (!buildingId || r.buildingId === buildingId) && (!slot || r.freeSlots.includes(slot)));

  return c.json({ classrooms });
});

/**
 * 校园卡余额、账单与模拟充值
 */
lifeRoutes.get('/card', (c) => {
  const user = c.get('user');
  const db = getDb();
  const card = db.queryOne(`SELECT * FROM campus_cards WHERE user_id = ?`, [user.sub]);
  const transactions = db.queryAll(
    `SELECT * FROM card_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    [user.sub]
  );
  return c.json({ card, transactions });
});

lifeRoutes.post('/card/topup', async (c) => {
  const user = c.get('user');
  const { amount } = (await c.req.json().catch(() => ({}))) as { amount?: number };
  const val = Number(amount);
  if (!Number.isFinite(val) || val < 10 || val > 500) {
    return c.json({ error: '单次充值金额须在 10~500 元之间' }, 400);
  }
  const db = getDb();
  const updated = db.transaction(() => {
    const card = db.queryOne<{ balance: number }>(`SELECT balance FROM campus_cards WHERE user_id = ?`, [user.sub]);
    const nextBalance = Number(((card?.balance ?? 0) + val).toFixed(2));
    db.run(`UPDATE campus_cards SET balance = ? WHERE user_id = ?`, [nextBalance, user.sub]);
    db.run(
      `INSERT INTO card_transactions (id, user_id, merchant, category, amount, balance_after) VALUES (?, ?, 'HustLife 在线充值', '账户充值', ?, ?)`,
      [`tx-${crypto.randomBytes(5).toString('hex')}`, user.sub, val, nextBalance]
    );
    return nextBalance;
  });
  return c.json({ ok: true, balance: updated });
});

/**
 * 宿舍水电费余量与缴费
 */
lifeRoutes.get('/dorm', (c) => {
  const user = c.get('user');
  const db = getDb();
  const dorm = db.queryOne<Record<string, unknown>>(`SELECT * FROM dorm_utilities WHERE user_id = ?`, [user.sub]);
  const estimatedDays = dorm ? Math.max(1, Math.floor(Number(dorm.electricity_kwh) / Math.max(0.5, Number(dorm.daily_avg_kwh)))) : 7;
  return c.json({ dorm, estimatedDays });
});

lifeRoutes.post('/dorm/recharge', async (c) => {
  const user = c.get('user');
  const { amount } = (await c.req.json().catch(() => ({}))) as { amount?: number };
  const val = Number(amount);
  if (!Number.isFinite(val) || val < 10 || val > 300) {
    return c.json({ error: '购电金额须在 10~300 元之间' }, 400);
  }
  const db = getDb();
  const kwhAdded = Number((val / 0.58).toFixed(1));
  db.run(
    `UPDATE dorm_utilities SET electricity_kwh = ROUND(electricity_kwh + ?, 1), balance_yuan = ROUND(balance_yuan + ?, 2), updated_at = datetime('now') WHERE user_id = ?`,
    [kwhAdded, val, user.sub]
  );
  const dorm = db.queryOne(`SELECT * FROM dorm_utilities WHERE user_id = ?`, [user.sub]);
  return c.json({ ok: true, kwhAdded, dorm });
});

/**
 * 华科校内小白 / 校车时刻表与实时发车倒计时
 */
lifeRoutes.get('/shuttles', (c) => {
  const db = getDb();
  const minsNow = new Date().getMinutes();
  const shuttles = db.queryAll<Record<string, unknown>>(`SELECT * FROM shuttle_routes`).map((s) => {
    const interval = Number(s.interval_minutes);
    const nextInMin = interval - (minsNow % interval);
    return {
      id: s.id,
      name: s.name,
      stops: JSON.parse(String(s.stops_json || '[]')),
      firstBus: s.first_bus,
      lastBus: s.last_bus,
      intervalMinutes: interval,
      nextInMin,
      fare: s.fare,
      activeStatus: s.active_status,
    };
  });
  return c.json({ shuttles });
});

lifeRoutes.get('/laundry', (c) => {
  const db = getDb();
  const machines = db.queryAll(`SELECT * FROM laundry_machines ORDER BY dorm_area, building, machine_no`);
  return c.json({ machines });
});
