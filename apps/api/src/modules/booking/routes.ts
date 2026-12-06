import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  BOOKING_TRANSITIONS,
  CheckInBookingSchema,
  CreateBookingSchema,
  assertValidTransition,
  type BookingStatus,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { eventBus } from '../../infra/eventBus.js';
import { releaseExpiredBookings } from '../../infra/scheduler/index.js';
import { authMiddleware, type AppVariables } from '../../middleware/security.js';

export const bookingRoutes = new Hono<{ Variables: AppVariables }>();

bookingRoutes.use('*', authMiddleware);

/**
 * 查询所有自习室/研讨室及指定日期的 08:00~22:00 实时时间槽占用矩阵
 */
bookingRoutes.get('/rooms', (c) => {
  const date = c.req.query('date') ?? new Date().toISOString().slice(0, 10);
  const db = getDb();
  const rooms = db.queryAll<Record<string, unknown>>(`SELECT * FROM study_rooms ORDER BY building_name, name`);
  const bookings = db.queryAll<Record<string, unknown>>(
    `SELECT room_id, start_slot, end_slot, status, user_id
     FROM room_bookings
     WHERE booking_date = ? AND status IN ('CONFIRMED', 'CHECKED_IN')`,
    [date]
  );

  const list = rooms.map((r) => {
    const rBookings = bookings.filter((b) => b.room_id === r.id);
    const occupiedHours: number[] = [];
    for (const b of rBookings) {
      for (let h = Number(b.start_slot); h < Number(b.end_slot); h++) occupiedHours.push(h);
    }
    return {
      id: r.id,
      name: r.name,
      buildingId: r.building_id,
      buildingName: r.building_name,
      floor: r.floor,
      capacity: Number(r.capacity),
      equipment: JSON.parse(String(r.equipment_json || '[]')),
      roomType: r.room_type,
      occupiedHours: Array.from(new Set(occupiedHours)).sort((a, b) => a - b),
    };
  });

  return c.json({ date, rooms: list });
});

bookingRoutes.get('/mine', (c) => {
  const user = c.get('user');
  const db = getDb();
  const rows = db.queryAll(
    `SELECT rb.*, sr.name AS room_name, sr.building_name, sr.floor
     FROM room_bookings rb
     JOIN study_rooms sr ON rb.room_id = sr.id
     WHERE rb.user_id = ?
     ORDER BY rb.booking_date DESC, rb.start_slot DESC`,
    [user.sub]
  );
  return c.json({ bookings: rows });
});

/**
 * 事务级防超卖预约（BEGIN IMMEDIATE 锁保障同一时段不会并发重订）
 */
bookingRoutes.post('/', async (c) => {
  const user = c.get('user');
  const body = CreateBookingSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '预约参数有误' }, 400);

  const db = getDb();
  const { roomId, bookingDate, startSlot, endSlot, purpose, attendeesCount } = body.data;

  try {
    const created = db.transaction(() => {
      const room = db.queryOne<{ id: string; name: string; capacity: number }>(
        `SELECT id, name, capacity FROM study_rooms WHERE id = ?`,
        [roomId]
      );
      if (!room) throw new Error('ROOM_NOT_FOUND');
      if (attendeesCount > room.capacity) {
        throw new Error(`人数超出上限（该房间最多容纳 ${room.capacity} 人）`);
      }

      // 区间重叠判定：[startSlot, endSlot) 与现有预约 [s, e) 重叠条件：s < endSlot AND e > startSlot
      const conflict = db.queryOne<{ id: string; start_slot: number; end_slot: number }>(
        `SELECT id, start_slot, end_slot FROM room_bookings
         WHERE room_id = ? AND booking_date = ? AND status IN ('CONFIRMED', 'CHECKED_IN')
           AND start_slot < ? AND end_slot > ?
         LIMIT 1`,
        [roomId, bookingDate, endSlot, startSlot]
      );
      if (conflict) {
        throw new Error(`该时段已被预约（冲突时段 ${conflict.start_slot}:00-${conflict.end_slot}:00），请选择其他空闲时间槽`);
      }

      const id = `bk-${crypto.randomBytes(5).toString('hex')}`;
      const checkInCode = `HUST${crypto.randomInt(1000, 9999)}`;
      db.run(
        `INSERT INTO room_bookings (id, room_id, user_id, booking_date, start_slot, end_slot, purpose, attendees_count, status, check_in_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)`,
        [id, roomId, user.sub, bookingDate, startSlot, endSlot, purpose, attendeesCount, checkInCode]
      );

      db.run(
        `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'booking', '/booking')`,
        [
          `notif-${crypto.randomBytes(5).toString('hex')}`,
          user.sub,
          `预约成功：${room.name}`,
          `时间：${bookingDate} ${startSlot}:00-${endSlot}:00，核销签到码：${checkInCode}（已同步至统一时间流）`,
        ]
      );

      return { id, checkInCode, roomName: room.name };
    });

    eventBus.emit('TIMELINE_CHANGED', { action: 'booking_created', bookingId: created.id }, user.sub);
    eventBus.emit('NOTIFICATION_CREATED', { title: `预约成功：${created.roomName}` }, user.sub);
    return c.json({ ok: true, booking: created }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '预约失败';
    if (msg === 'ROOM_NOT_FOUND') return c.json({ error: '研讨室不存在' }, 404);
    return c.json({ error: msg }, 409);
  }
});

bookingRoutes.post('/:id/checkin', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const body = CheckInBookingSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: '请输入有效签到码' }, 400);

  const db = getDb();
  const booking = db.queryOne<{ id: string; user_id: string; status: BookingStatus; check_in_code: string }>(
    `SELECT id, user_id, status, check_in_code FROM room_bookings WHERE id = ?`,
    [id]
  );
  if (!booking || booking.user_id !== user.sub) return c.json({ error: '未找到该预约记录' }, 404);
  if (booking.check_in_code.toUpperCase() !== body.data.checkInCode.trim().toUpperCase()) {
    return c.json({ error: '核销签到码不正确' }, 400);
  }

  try {
    assertValidTransition(BOOKING_TRANSITIONS, booking.status, 'CHECKED_IN', '研讨室预约');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '状态不可变更' }, 400);
  }

  db.run(`UPDATE room_bookings SET status = 'CHECKED_IN' WHERE id = ?`, [id]);
  return c.json({ ok: true, status: 'CHECKED_IN' });
});

bookingRoutes.post('/:id/cancel', (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const db = getDb();
  const booking = db.queryOne<{ id: string; user_id: string; status: BookingStatus }>(
    `SELECT id, user_id, status FROM room_bookings WHERE id = ?`,
    [id]
  );
  if (!booking || booking.user_id !== user.sub) return c.json({ error: '未找到该预约记录' }, 404);

  try {
    assertValidTransition(BOOKING_TRANSITIONS, booking.status, 'CANCELLED', '研讨室预约');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '状态不可变更' }, 400);
  }

  db.run(`UPDATE room_bookings SET status = 'CANCELLED' WHERE id = ?`, [id]);
  eventBus.emit('TIMELINE_CHANGED', { action: 'booking_cancelled', bookingId: id }, user.sub);
  return c.json({ ok: true, status: 'CANCELLED' });
});

bookingRoutes.post('/sweep-expired', (c) => {
  const released = releaseExpiredBookings();
  return c.json({ ok: true, releasedCount: released });
});
