import crypto from 'node:crypto';
import { getDb } from '../db/client.js';
import { eventBus } from '../eventBus.js';

/**
 * 后台轻量定时调度器（替代重型 Celery，本地零外部队列依赖）
 * 1. 自动释放超期未签到的自习室/研讨室预约（状态机 CONFIRMED -> AUTO_RELEASED）
 * 2. 动态微调各食堂实时拥挤度，模拟校园真实人流波动
 */
export function releaseExpiredBookings(): number {
  const db = getDb();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const currentHour = now.getHours();

  const candidates = db.queryAll<{
    id: string;
    user_id: string;
    room_id: string;
    booking_date: string;
    start_slot: number;
  }>(
    `SELECT id, user_id, room_id, booking_date, start_slot
     FROM room_bookings
     WHERE status = 'CONFIRMED'
       AND (booking_date < ? OR (booking_date = ? AND start_slot < ?))`,
    [today, today, currentHour]
  );

  for (const b of candidates) {
    db.run(`UPDATE room_bookings SET status = 'AUTO_RELEASED' WHERE id = ?`, [b.id]);
    const notifId = `notif-${crypto.randomBytes(6).toString('hex')}`;
    db.run(
      `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'booking', '/booking')`,
      [notifId, b.user_id, '研讨室预约超时自动释放', `您的预约（${b.booking_date} ${b.start_slot}:00）因超时未签到已自动释放给其他华科同学。`]
    );
    eventBus.emit('BOOKING_AUTO_RELEASED', { bookingId: b.id, roomId: b.room_id }, b.user_id);
  }
  return candidates.length;
}

export function startBackgroundScheduler(): () => void {
  const timer = setInterval(() => {
    try {
      releaseExpiredBookings();
      // 模拟食堂人流在合理区间轻微波动
      const db = getDb();
      const canteens = db.queryAll<{ id: string; crowd_level: number }>(`SELECT id, crowd_level FROM canteens`);
      for (const c of canteens) {
        const delta = Math.floor(Math.random() * 7) - 3;
        const next = Math.min(96, Math.max(15, c.crowd_level + delta));
        db.run(`UPDATE canteens SET crowd_level = ? WHERE id = ?`, [next, c.id]);
      }
    } catch (err) {
      console.error('[Scheduler] tick error:', err);
    }
  }, 60_000);

  return () => clearInterval(timer);
}
