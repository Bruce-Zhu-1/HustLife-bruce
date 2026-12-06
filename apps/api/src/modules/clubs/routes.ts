import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  CLUB_APP_TRANSITIONS,
  CreateCampusEventSchema,
  CreateClubApplicationSchema,
  UpdateClubApplicationStatusSchema,
  assertValidTransition,
  hasPermission,
  type ClubAppStatus,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { eventBus } from '../../infra/eventBus.js';
import { authMiddleware, requirePermission, type AppVariables } from '../../middleware/security.js';

export const clubsRoutes = new Hono<{ Variables: AppVariables }>();

clubsRoutes.use('*', authMiddleware);

clubsRoutes.get('/', (c) => {
  const user = c.get('user');
  const db = getDb();
  const clubs = db.queryAll<Record<string, unknown>>(`SELECT * FROM clubs ORDER BY member_count DESC`);
  const myApps = db.queryAll<Record<string, unknown>>(`SELECT club_id, status, department FROM club_applications WHERE user_id = ?`, [user.sub]);
  const appMap = new Map(myApps.map((a) => [String(a.club_id), a]));

  return c.json({
    clubs: clubs.map((cl) => ({
      id: cl.id,
      name: cl.name,
      englishName: cl.english_name,
      category: cl.category,
      tagline: cl.tagline,
      description: cl.description,
      departments: JSON.parse(String(cl.departments_json || '[]')),
      memberCount: Number(cl.member_count),
      recruiting: Boolean(cl.recruiting),
      badgeColor: cl.badge_color,
      myApplication: appMap.get(String(cl.id)) ?? null,
    })),
  });
});

clubsRoutes.post('/:clubId/apply', async (c) => {
  const user = c.get('user');
  const clubId = c.req.param('clubId');
  const body = CreateClubApplicationSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '请完善招新报名表' }, 400);

  const db = getDb();
  const club = db.queryOne<{ id: string; name: string; lead_user_id: string }>(`SELECT id, name, lead_user_id FROM clubs WHERE id = ?`, [clubId]);
  if (!club) return c.json({ error: '社团不存在' }, 404);

  const userRow = db.queryOne<{ major: string }>(`SELECT major FROM users WHERE id = ?`, [user.sub]);
  const id = `app-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO club_applications (id, club_id, user_id, applicant_name, applicant_major, department, intro, portfolio_url, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')`,
    [id, clubId, user.sub, user.name, userRow?.major ?? '华中大学子', body.data.department, body.data.intro, body.data.portfolioUrl ?? null]
  );

  db.run(
    `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'clubs', '/clubs')`,
    [`notif-${crypto.randomBytes(5).toString('hex')}`, club.lead_user_id, `新招新申请：${club.name}`, `${user.name} 报名了「${body.data.department}」，请前往社团审批工作台处理。`]
  );
  return c.json({ ok: true, id, status: 'SUBMITTED' }, 201);
});

/**
 * 招新审批队列：普通学生看自己的申请；社团负责人/辅导员/管理员看全部待审与历史申请
 */
clubsRoutes.get('/applications', (c) => {
  const user = c.get('user');
  const db = getDb();
  const canReview = hasPermission(user.role, 'clubs:review_applications');

  const rows = db.queryAll(
    canReview
      ? `SELECT ca.*, cl.name AS club_name FROM club_applications ca JOIN clubs cl ON ca.club_id = cl.id ORDER BY ca.updated_at DESC`
      : `SELECT ca.*, cl.name AS club_name FROM club_applications ca JOIN clubs cl ON ca.club_id = cl.id WHERE ca.user_id = ? ORDER BY ca.updated_at DESC`,
    canReview ? [] : [user.sub]
  );
  return c.json({ canReview, applications: rows });
});

clubsRoutes.patch('/applications/:appId/status', async (c) => {
  const user = c.get('user');
  const appId = c.req.param('appId');
  const body = UpdateClubApplicationStatusSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: '无效的审批状态' }, 400);

  const db = getDb();
  const app = db.queryOne<{ id: string; user_id: string; club_id: string; status: ClubAppStatus }>(
    `SELECT id, user_id, club_id, status FROM club_applications WHERE id = ?`,
    [appId]
  );
  if (!app) return c.json({ error: '申请记录不存在' }, 404);

  if (body.data.status !== 'WITHDRAWN' && !hasPermission(user.role, 'clubs:review_applications')) {
    return c.json({ error: '仅社团负责人/辅导员/管理员可执行招新审批（可在顶栏一键切换角色体验）' }, 403);
  }
  if (body.data.status === 'WITHDRAWN' && app.user_id !== user.sub) {
    return c.json({ error: '仅申请人本人可撤回申请' }, 403);
  }

  try {
    assertValidTransition(CLUB_APP_TRANSITIONS, app.status, body.data.status, '社团招新申请');
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : '状态迁移不合法' }, 400);
  }

  db.run(`UPDATE club_applications SET status = ?, reviewer_note = ?, updated_at = datetime('now') WHERE id = ?`, [
    body.data.status,
    body.data.reviewerNote ?? null,
    appId,
  ]);
  if (body.data.status === 'APPROVED') {
    db.run(`UPDATE clubs SET member_count = member_count + 1 WHERE id = ?`, [app.club_id]);
  }
  db.run(
    `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'clubs', '/clubs')`,
    [`notif-${crypto.randomBytes(5).toString('hex')}`, app.user_id, '社团招新进度更新', `您的社团申请状态已更新为：${body.data.status}${body.data.reviewerNote ? `（评语：${body.data.reviewerNote}）` : ''}`]
  );
  eventBus.emit('CLUB_APPLICATION_UPDATED', { appId, status: body.data.status }, app.user_id);
  return c.json({ ok: true, status: body.data.status });
});

/**
 * 校园活动广场、防超卖报名与核销码签到（联动统一时间流）
 */
clubsRoutes.get('/events', (c) => {
  const user = c.get('user');
  const db = getDb();
  const events = db.queryAll<Record<string, unknown>>(`SELECT * FROM campus_events ORDER BY start_at ASC`);
  const myRegs = db.queryAll<Record<string, unknown>>(`SELECT event_id, ticket_code, checked_in FROM event_registrations WHERE user_id = ?`, [user.sub]);
  const regMap = new Map(myRegs.map((r) => [String(r.event_id), r]));

  return c.json({
    events: events.map((ev) => {
      const reg = regMap.get(String(ev.id));
      return {
        id: ev.id,
        clubId: ev.club_id,
        clubName: ev.club_name,
        title: ev.title,
        description: ev.description,
        location: ev.location,
        startAt: ev.start_at,
        endAt: ev.end_at,
        capacity: Number(ev.capacity),
        registeredCount: Number(ev.registered_count),
        category: ev.category,
        registered: Boolean(reg),
        ticketCode: reg?.ticket_code ?? null,
        checkedIn: Boolean(reg?.checked_in),
      };
    }),
  });
});

clubsRoutes.post('/events', requirePermission('clubs:create_event'), async (c) => {
  const body = CreateCampusEventSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '活动信息不完整' }, 400);

  const db = getDb();
  const club = db.queryOne<{ name: string }>(`SELECT name FROM clubs WHERE id = ?`, [body.data.clubId]);
  if (!club) return c.json({ error: '关联社团不存在' }, 404);

  const id = `ev-${crypto.randomBytes(5).toString('hex')}`;
  const secret = `HUST${crypto.randomInt(1000, 9999)}`;
  db.run(
    `INSERT INTO campus_events (id, club_id, club_name, title, description, location, start_at, end_at, capacity, category, check_in_secret)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, body.data.clubId, club.name, body.data.title, body.data.description, body.data.location, body.data.startAt, body.data.endAt, body.data.capacity, body.data.category, secret]
  );
  return c.json({ ok: true, id, checkInSecret: secret }, 201);
});

clubsRoutes.post('/events/:eventId/register', (c) => {
  const user = c.get('user');
  const eventId = c.req.param('eventId');
  const db = getDb();

  try {
    const ticket = db.transaction(() => {
      const ev = db.queryOne<{ id: string; title: string; capacity: number; registered_count: number }>(
        `SELECT id, title, capacity, registered_count FROM campus_events WHERE id = ?`,
        [eventId]
      );
      if (!ev) throw new Error('NOT_FOUND');
      const dup = db.queryOne<{ ticket_code: string }>(
        `SELECT ticket_code FROM event_registrations WHERE event_id = ? AND user_id = ?`,
        [eventId, user.sub]
      );
      if (dup) return dup.ticket_code;
      if (ev.registered_count >= ev.capacity) throw new Error('活动名额已满');

      const ticketCode = `HUST-EV-${crypto.randomInt(1000, 9999)}`;
      db.run(`INSERT INTO event_registrations (id, event_id, user_id, ticket_code) VALUES (?, ?, ?, ?)`, [
        `reg-${crypto.randomBytes(5).toString('hex')}`,
        eventId,
        user.sub,
        ticketCode,
      ]);
      db.run(`UPDATE campus_events SET registered_count = registered_count + 1 WHERE id = ?`, [eventId]);
      return ticketCode;
    });

    eventBus.emit('TIMELINE_CHANGED', { action: 'event_registered', eventId }, user.sub);
    return c.json({ ok: true, ticketCode: ticket }, 201);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '报名失败';
    if (msg === 'NOT_FOUND') return c.json({ error: '活动不存在' }, 404);
    return c.json({ error: msg }, 409);
  }
});

clubsRoutes.post('/events/:eventId/checkin', (c) => {
  const user = c.get('user');
  const eventId = c.req.param('eventId');
  const db = getDb();
  const res = db.run(`UPDATE event_registrations SET checked_in = 1 WHERE event_id = ? AND user_id = ?`, [eventId, user.sub]);
  if (res.changes === 0) return c.json({ error: '您尚未报名该活动' }, 404);
  return c.json({ ok: true, checkedIn: true });
});
