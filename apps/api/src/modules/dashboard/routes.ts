import { Hono } from 'hono';
import {
  UpdateDashboardPrefsSchema,
  detectCrossCampusRushWarnings,
  findShortestCampusPath,
  type CampusMapEdge,
  type CampusMapNode,
  type ScheduleSlot,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { DEFAULT_DASHBOARD_CARDS } from '../../infra/db/seed.js';
import { authMiddleware, type AppVariables } from '../../middleware/security.js';

export const dashboardRoutes = new Hono<{ Variables: AppVariables }>();

dashboardRoutes.use('*', authMiddleware);

/**
 * 动态卡片式工作台聚合接口（借鉴 UCSD/campus-mobile Card Registry & DanXi）
 * 每张卡片独立容错组装，单卡异常不影响整体首页渲染
 */
dashboardRoutes.get('/', (c) => {
  const user = c.get('user');
  const db = getDb();

  const prefRow = db.queryOne<{ cards_json: string }>(`SELECT cards_json FROM user_dashboard_prefs WHERE user_id = ?`, [user.sub]);
  const cardPrefs = prefRow ? JSON.parse(prefRow.cards_json) : DEFAULT_DASHBOARD_CARDS;

  const safeCard = <T>(fn: () => T, fallback: T): { ok: boolean; data: T } => {
    try {
      return { ok: true, data: fn() };
    } catch {
      return { ok: false, data: fallback };
    }
  };

  // 1. 课表 + 跨区奔袭预警
  const scheduleCard = safeCard(() => {
    const rawSlots = db.queryAll<Record<string, unknown>>(
      `SELECT cs.id, cs.course_id, c.code AS course_code, c.name AS course_name, cs.teacher,
              cs.day_of_week, cs.start_slot, cs.end_slot, cs.week_mask, cs.weeks_text,
              cs.building_id, cs.building_name, cs.room_code, c.credits, cs.color
       FROM user_enrollments ue
       JOIN course_sections cs ON ue.section_id = cs.id
       JOIN courses c ON cs.course_id = c.id
       WHERE ue.user_id = ?
       ORDER BY cs.day_of_week ASC, cs.start_slot ASC`,
      [user.sub]
    );
    const slots: ScheduleSlot[] = rawSlots.map((r) => ({
      id: String(r.id),
      courseId: String(r.course_id),
      courseCode: String(r.course_code),
      courseName: String(r.course_name),
      teacher: String(r.teacher),
      dayOfWeek: Number(r.day_of_week),
      startSlot: Number(r.start_slot),
      endSlot: Number(r.end_slot),
      weekMask: Number(r.week_mask),
      weeksText: String(r.weeks_text),
      buildingId: String(r.building_id),
      buildingName: String(r.building_name),
      roomCode: String(r.room_code),
      credits: Number(r.credits),
      color: String(r.color),
    }));

    const nodes = db.queryAll<Record<string, unknown>>(`SELECT * FROM map_nodes`).map((n): CampusMapNode => ({
      id: String(n.id),
      name: String(n.name),
      shortName: String(n.short_name),
      aliases: JSON.parse(String(n.aliases_json || '[]')),
      category: n.category as CampusMapNode['category'],
      zone: n.zone as CampusMapNode['zone'],
      x: Number(n.x),
      y: Number(n.y),
      description: String(n.description),
      openHours: String(n.open_hours),
      tags: JSON.parse(String(n.tags_json || '[]')),
    }));
    const edges = db.queryAll<Record<string, unknown>>(`SELECT * FROM map_edges`).map((e): CampusMapEdge => ({
      id: String(e.id),
      fromId: String(e.from_id),
      toId: String(e.to_id),
      distanceMeters: Number(e.distance_meters),
      sheltered: Boolean(e.sheltered),
      steepSlope: Boolean(e.steep_slope),
      roadName: String(e.road_name),
    }));

    const warnings = detectCrossCampusRushWarnings(slots, (a, b) => {
      const route = findShortestCampusPath(nodes, edges, a, b, 'fastest');
      return route ? route.totalDistanceMeters : null;
    });

    const jsDay = new Date().getDay();
    const todayDow = jsDay === 0 ? 7 : jsDay;
    const todaySlots = slots.filter((s) => s.dayOfWeek === todayDow);
    return {
      todayDow,
      todaySlots: todaySlots.length > 0 ? todaySlots : slots.filter((s) => s.dayOfWeek === 1),
      showingFallbackMonday: todaySlots.length === 0,
      totalWeeklySlots: slots.length,
      rushWarnings: warnings,
    };
  }, { todayDow: 1, todaySlots: [], showingFallbackMonday: false, totalWeeklySlots: 0, rushWarnings: [] });

  // 2. DDL 倒计时
  const deadlinesCard = safeCard(() => {
    return db.queryAll(
      `SELECT * FROM academic_deadlines WHERE user_id = ? AND completed = 0 ORDER BY due_at ASC LIMIT 4`,
      [user.sub]
    );
  }, []);

  // 3. 食堂实时拥挤度
  const canteensCard = safeCard(() => {
    return db.queryAll<Record<string, unknown>>(`SELECT * FROM canteens ORDER BY crowd_level DESC`).map((ct) => ({
      id: ct.id,
      name: ct.name,
      zone: ct.zone,
      crowdLevel: Number(ct.crowd_level),
      status: ct.status,
      rating: Number(ct.rating),
      signatureDishes: JSON.parse(String(ct.signature_dishes_json || '[]')),
    }));
  }, []);

  // 4. 校内小白校车
  const shuttleCard = safeCard(() => {
    const minsNow = new Date().getMinutes();
    return db.queryAll<Record<string, unknown>>(`SELECT * FROM shuttle_routes`).map((s) => {
      const interval = Number(s.interval_minutes);
      const nextInMin = interval - (minsNow % interval);
      return {
        id: s.id,
        name: s.name,
        stops: JSON.parse(String(s.stops_json || '[]')),
        nextInMin,
        intervalMinutes: interval,
        activeStatus: s.active_status,
      };
    });
  }, []);

  // 5. 校园卡与宿舍电费
  const campusCard = safeCard(() => {
    const card = db.queryOne(`SELECT * FROM campus_cards WHERE user_id = ?`, [user.sub]);
    const dorm = db.queryOne(`SELECT * FROM dorm_utilities WHERE user_id = ?`, [user.sub]);
    return { card, dorm };
  }, { card: undefined, dorm: undefined });

  // 6. 自习室预约
  const studyBookingCard = safeCard(() => {
    return db.queryAll(
      `SELECT rb.*, sr.name AS room_name, sr.building_name
       FROM room_bookings rb
       JOIN study_rooms sr ON rb.room_id = sr.id
       WHERE rb.user_id = ? AND rb.status IN ('CONFIRMED', 'CHECKED_IN')
       ORDER BY rb.booking_date ASC, rb.start_slot ASC LIMIT 3`,
      [user.sub]
    );
  }, []);

  // 7. 树洞热帖
  const treeholeHotCard = safeCard(() => {
    return db.queryAll(
      `SELECT id, tag, content, likes, comment_count, author_display, created_at
       FROM treehole_posts WHERE status = 'PUBLISHED'
       ORDER BY (likes * 2 + comment_count * 3) DESC LIMIT 4`
    );
  }, []);

  // 8. 二手精选
  const marketPicksCard = safeCard(() => {
    return db.queryAll(
      `SELECT id, title, price, original_price, category, campus_zone, condition, seller_name
       FROM market_items WHERE status = 'AVAILABLE'
       ORDER BY views DESC LIMIT 4`
    );
  }, []);

  return c.json({
    cardPrefs,
    cards: {
      today_schedule: scheduleCard,
      deadlines: deadlinesCard,
      canteens: canteensCard,
      shuttle: shuttleCard,
      campus_card: campusCard,
      study_booking: studyBookingCard,
      treehole_hot: treeholeHotCard,
      market_picks: marketPicksCard,
    },
  });
});

dashboardRoutes.put('/prefs', async (c) => {
  const user = c.get('user');
  const body = UpdateDashboardPrefsSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '配置格式错误' }, 400);

  const db = getDb();
  db.run(
    `INSERT INTO user_dashboard_prefs (user_id, cards_json, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET cards_json = excluded.cards_json, updated_at = datetime('now')`,
    [user.sub, JSON.stringify(body.data.cards)]
  );
  return c.json({ ok: true, cardPrefs: body.data.cards });
});
