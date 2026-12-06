import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  CreateDeadlineSchema,
  CreateReviewSchema,
  ImportScheduleSchema,
  SCHEDULE_IMPORTERS,
  calculateGPA,
  detectCrossCampusRushWarnings,
  detectScheduleConflicts,
  findShortestCampusPath,
  generateIcsCalendar,
  type CampusMapEdge,
  type CampusMapNode,
  type ScheduleSlot,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { eventBus } from '../../infra/eventBus.js';
import { authMiddleware, type AppVariables } from '../../middleware/security.js';

export const academicRoutes = new Hono<{ Variables: AppVariables }>();

academicRoutes.use('*', authMiddleware);

function loadCampusGraph() {
  const db = getDb();
  const nodes: CampusMapNode[] = db.queryAll<Record<string, unknown>>(`SELECT * FROM map_nodes`).map((n) => ({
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
  const edges: CampusMapEdge[] = db.queryAll<Record<string, unknown>>(`SELECT * FROM map_edges`).map((e) => ({
    id: String(e.id),
    fromId: String(e.from_id),
    toId: String(e.to_id),
    distanceMeters: Number(e.distance_meters),
    sheltered: Boolean(e.sheltered),
    steepSlope: Boolean(e.steep_slope),
    roadName: String(e.road_name),
  }));
  return { nodes, edges };
}

function getUserScheduleSlots(userId: string): ScheduleSlot[] {
  const db = getDb();
  const rows = db.queryAll<Record<string, unknown>>(
    `SELECT cs.id, cs.course_id, c.code AS course_code, c.name AS course_name, cs.teacher,
            cs.day_of_week, cs.start_slot, cs.end_slot, cs.week_mask, cs.weeks_text,
            cs.building_id, cs.building_name, cs.room_code, c.credits, cs.color
     FROM user_enrollments ue
     JOIN course_sections cs ON ue.section_id = cs.id
     JOIN courses c ON cs.course_id = c.id
     WHERE ue.user_id = ?
     ORDER BY cs.day_of_week ASC, cs.start_slot ASC`,
    [userId]
  );
  return rows.map((r) => ({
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
}

academicRoutes.get('/catalog', (c) => {
  const user = c.get('user');
  const q = (c.req.query('q') ?? '').trim().toLowerCase();
  const db = getDb();

  const enrolledSet = new Set(
    db.queryAll<{ section_id: string }>(`SELECT section_id FROM user_enrollments WHERE user_id = ?`, [user.sub]).map((r) => r.section_id)
  );

  const courses = db.queryAll<Record<string, unknown>>(`SELECT * FROM courses ORDER BY code ASC`);
  const sections = db.queryAll<Record<string, unknown>>(`SELECT * FROM course_sections ORDER BY day_of_week, start_slot`);
  const reviewStats = db.queryAll<Record<string, unknown>>(
    `SELECT course_id, COUNT(*) AS review_count,
            ROUND(AVG(rating), 2) AS avg_rating,
            ROUND(AVG(workload), 2) AS avg_workload,
            ROUND(AVG(grading), 2) AS avg_grading
     FROM course_reviews GROUP BY course_id`
  );
  const statMap = new Map(reviewStats.map((s) => [String(s.course_id), s]));

  const list = courses
    .filter((course) => {
      if (!q) return true;
      return `${course.code} ${course.name} ${course.college} ${course.category}`.toLowerCase().includes(q);
    })
    .map((course) => {
      const stat = statMap.get(String(course.id));
      const cSections = sections
        .filter((s) => s.course_id === course.id)
        .map((s) => ({
          id: s.id,
          teacher: s.teacher,
          dayOfWeek: Number(s.day_of_week),
          startSlot: Number(s.start_slot),
          endSlot: Number(s.end_slot),
          weekMask: Number(s.week_mask),
          weeksText: s.weeks_text,
          buildingId: s.building_id,
          buildingName: s.building_name,
          roomCode: s.room_code,
          capacity: Number(s.capacity),
          enrolledCount: Number(s.enrolled_count),
          color: s.color,
          enrolled: enrolledSet.has(String(s.id)),
        }));
      return {
        id: course.id,
        code: course.code,
        name: course.name,
        college: course.college,
        credits: Number(course.credits),
        category: course.category,
        description: course.description,
        reviewCount: Number(stat?.review_count ?? 0),
        avgRating: Number(stat?.avg_rating ?? 4.5),
        avgWorkload: Number(stat?.avg_workload ?? 3.5),
        avgGrading: Number(stat?.avg_grading ?? 4.3),
        sections: cSections,
      };
    });

  return c.json({ courses: list });
});

academicRoutes.get('/timetable', (c) => {
  const user = c.get('user');
  const slots = getUserScheduleSlots(user.sub);
  const conflicts = detectScheduleConflicts(slots);
  const { nodes, edges } = loadCampusGraph();

  const rushWarnings = detectCrossCampusRushWarnings(slots, (a, b) => {
    const route = findShortestCampusPath(nodes, edges, a, b, 'fastest');
    return route ? route.totalDistanceMeters : null;
  });

  const uniqueCourseCredits = new Map<string, number>();
  for (const s of slots) uniqueCourseCredits.set(s.courseId, s.credits);
  const totalCredits = Array.from(uniqueCourseCredits.values()).reduce((acc, v) => acc + v, 0);

  return c.json({
    slots,
    conflicts,
    rushWarnings,
    totalCredits,
  });
});

academicRoutes.post('/enroll/:sectionId', (c) => {
  const user = c.get('user');
  const sectionId = c.req.param('sectionId');
  const db = getDb();

  const sec = db.queryOne<{ id: string; course_id: string }>(`SELECT id, course_id FROM course_sections WHERE id = ?`, [sectionId]);
  if (!sec) return c.json({ error: '教学班不存在' }, 404);

  db.run(`INSERT OR IGNORE INTO user_enrollments (id, user_id, section_id) VALUES (?, ?, ?)`, [
    `enr-${crypto.randomBytes(5).toString('hex')}`,
    user.sub,
    sectionId,
  ]);
  db.run(`UPDATE course_sections SET enrolled_count = enrolled_count + 1 WHERE id = ?`, [sectionId]);

  const slots = getUserScheduleSlots(user.sub);
  const conflicts = detectScheduleConflicts(slots);
  const { nodes, edges } = loadCampusGraph();
  const rushWarnings = detectCrossCampusRushWarnings(slots, (a, b) => {
    const route = findShortestCampusPath(nodes, edges, a, b, 'fastest');
    return route ? route.totalDistanceMeters : null;
  });

  eventBus.emit('TIMELINE_CHANGED', { action: 'enroll', sectionId }, user.sub);
  return c.json({ ok: true, conflicts, rushWarnings });
});

academicRoutes.delete('/enroll/:sectionId', (c) => {
  const user = c.get('user');
  const sectionId = c.req.param('sectionId');
  const db = getDb();
  const res = db.run(`DELETE FROM user_enrollments WHERE user_id = ? AND section_id = ?`, [user.sub, sectionId]);
  if (res.changes > 0) {
    db.run(`UPDATE course_sections SET enrolled_count = MAX(0, enrolled_count - 1) WHERE id = ?`, [sectionId]);
    eventBus.emit('TIMELINE_CHANGED', { action: 'drop', sectionId }, user.sub);
  }
  return c.json({ ok: true });
});

/**
 * 可插拔教务课表适配器导入（Adapter/Strategy Pattern，支持 JSON / ICS / 华科文本）
 */
academicRoutes.post('/import', async (c) => {
  const user = c.get('user');
  const body = ImportScheduleSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '导入格式错误' }, 400);

  const adapter = SCHEDULE_IMPORTERS[body.data.format];
  let entries;
  try {
    entries = adapter.parse(body.data.payload);
  } catch (err) {
    return c.json({ error: `解析失败：${err instanceof Error ? err.message : '格式无效'}` }, 400);
  }

  const db = getDb();
  const nodes = db.queryAll<{ id: string; name: string }>(`SELECT id, name FROM map_nodes`);
  const findBuildingId = (bName: string) => {
    const hit = nodes.find((n) => n.name.includes(bName) || bName.includes(n.name.slice(0, 2)));
    return hit ? { id: hit.id, name: hit.name } : { id: 'east-9', name: '东九教学楼' };
  };

  const importedIds: string[] = [];
  db.transaction(() => {
    for (const item of entries) {
      const courseId = `c-imp-${crypto.randomBytes(4).toString('hex')}`;
      const sectionId = `sec-imp-${crypto.randomBytes(4).toString('hex')}`;
      const b = findBuildingId(item.buildingName);
      db.run(
        `INSERT INTO courses (id, code, name, college, credits, category, description) VALUES (?, ?, ?, '导入课程', 2.0, '外部导入', '通过 HustLife 课表适配器导入')`,
        [courseId, `${item.courseCode}-${crypto.randomBytes(2).toString('hex')}`, item.courseName]
      );
      db.run(
        `INSERT INTO course_sections (id, course_id, teacher, day_of_week, start_slot, end_slot, week_mask, weeks_text, building_id, building_name, room_code, color)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '#0D9488')`,
        [sectionId, courseId, item.teacher, item.dayOfWeek, item.startSlot, item.endSlot, item.weekMask, item.weeksText, b.id, b.name, item.roomCode]
      );
      db.run(`INSERT INTO user_enrollments (id, user_id, section_id) VALUES (?, ?, ?)`, [
        `enr-${crypto.randomBytes(5).toString('hex')}`,
        user.sub,
        sectionId,
      ]);
      importedIds.push(sectionId);
    }
  });

  return c.json({ ok: true, importedCount: importedIds.length, sectionIds: importedIds }, 201);
});

// 选课社区评课
academicRoutes.get('/courses/:courseId/reviews', (c) => {
  const courseId = c.req.param('courseId');
  const db = getDb();
  const reviews = db.queryAll(
    `SELECT * FROM course_reviews WHERE course_id = ? ORDER BY likes DESC, created_at DESC`,
    [courseId]
  );
  return c.json({ reviews });
});

academicRoutes.post('/reviews', async (c) => {
  const user = c.get('user');
  const body = CreateReviewSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '评课内容不完整' }, 400);

  const db = getDb();
  const id = `rev-${crypto.randomBytes(5).toString('hex')}`;
  const authorDisplay = body.data.anonymous ? '匿名华科人' : user.name;
  db.run(
    `INSERT INTO course_reviews (id, course_id, user_id, author_display, rating, workload, grading, semester, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, body.data.courseId, user.sub, authorDisplay, body.data.rating, body.data.workload, body.data.grading, body.data.semester, body.data.comment]
  );
  return c.json({ ok: true, id }, 201);
});

academicRoutes.post('/reviews/:id/like', (c) => {
  const id = c.req.param('id');
  const db = getDb();
  db.run(`UPDATE course_reviews SET likes = likes + 1 WHERE id = ?`, [id]);
  return c.json({ ok: true });
});

// 统一时间流引擎（Facade：聚合 DDL + 自习室预约 + 社团活动）
function buildUnifiedTimeline(userId: string) {
  const db = getDb();
  const items: Array<{
    id: string;
    source: 'deadline' | 'booking' | 'event';
    title: string;
    startAt: string;
    endAt: string;
    location: string;
    priority: string;
    completed: boolean;
    meta?: Record<string, unknown>;
  }> = [];

  const ddls = db.queryAll<Record<string, unknown>>(`SELECT * FROM academic_deadlines WHERE user_id = ?`, [userId]);
  for (const d of ddls) {
    const due = String(d.due_at);
    items.push({
      id: String(d.id),
      source: 'deadline',
      title: String(d.title),
      startAt: due,
      endAt: due,
      location: String(d.location || '线上提交'),
      priority: String(d.priority),
      completed: Boolean(d.completed),
      meta: { category: d.category, courseCode: d.course_code },
    });
  }

  const bookings = db.queryAll<Record<string, unknown>>(
    `SELECT rb.*, sr.name AS room_name, sr.building_name
     FROM room_bookings rb JOIN study_rooms sr ON rb.room_id = sr.id
     WHERE rb.user_id = ? AND rb.status IN ('CONFIRMED', 'CHECKED_IN')`,
    [userId]
  );
  for (const b of bookings) {
    const pad = (h: number) => `${String(h).padStart(2, '0')}:00:00`;
    items.push({
      id: String(b.id),
      source: 'booking',
      title: `研讨室预约：${b.room_name}（${b.purpose}）`,
      startAt: `${b.booking_date}T${pad(Number(b.start_slot))}`,
      endAt: `${b.booking_date}T${pad(Number(b.end_slot))}`,
      location: `${b.building_name} ${b.room_name}`,
      priority: 'medium',
      completed: b.status === 'CHECKED_IN',
      meta: { checkInCode: b.check_in_code, status: b.status },
    });
  }

  const events = db.queryAll<Record<string, unknown>>(
    `SELECT ce.*, er.ticket_code, er.checked_in
     FROM event_registrations er JOIN campus_events ce ON er.event_id = ce.id
     WHERE er.user_id = ?`,
    [userId]
  );
  for (const ev of events) {
    items.push({
      id: String(ev.id),
      source: 'event',
      title: `校园活动：${ev.title}`,
      startAt: String(ev.start_at),
      endAt: String(ev.end_at),
      location: String(ev.location),
      priority: 'medium',
      completed: Boolean(ev.checked_in),
      meta: { clubName: ev.club_name, ticketCode: ev.ticket_code },
    });
  }

  return items.sort((a, b) => a.startAt.localeCompare(b.startAt));
}

academicRoutes.get('/timeline', (c) => {
  const user = c.get('user');
  return c.json({ items: buildUnifiedTimeline(user.sub) });
});

academicRoutes.get('/timeline.ics', (c) => {
  const user = c.get('user');
  const items = buildUnifiedTimeline(user.sub);
  const ics = generateIcsCalendar(
    items.map((it) => ({
      uid: it.id,
      summary: it.title,
      location: it.location,
      startIso: it.startAt,
      endIso: it.endAt,
      category: it.source.toUpperCase(),
      description: `来自 HustLife（华中大·校脉）统一时间流`,
    }))
  );
  return c.text(ics, 200, {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Content-Disposition': 'attachment; filename="hustlife-schedule.ics"',
  });
});

academicRoutes.post('/deadlines', async (c) => {
  const user = c.get('user');
  const body = CreateDeadlineSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? 'DDL 参数有误' }, 400);

  const db = getDb();
  const id = `ddl-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO academic_deadlines (id, user_id, title, course_code, category, due_at, location, priority)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.sub, body.data.title, body.data.courseCode ?? null, body.data.category, body.data.dueAt, body.data.location ?? null, body.data.priority]
  );
  eventBus.emit('TIMELINE_CHANGED', { action: 'deadline_created', id }, user.sub);
  return c.json({ ok: true, id }, 201);
});

academicRoutes.patch('/deadlines/:id/toggle', (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const db = getDb();
  db.run(`UPDATE academic_deadlines SET completed = CASE WHEN completed = 1 THEN 0 ELSE 1 END WHERE id = ? AND user_id = ?`, [id, user.sub]);
  return c.json({ ok: true });
});

academicRoutes.delete('/deadlines/:id', (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  const db = getDb();
  db.run(`DELETE FROM academic_deadlines WHERE id = ? AND user_id = ?`, [id, user.sub]);
  return c.json({ ok: true });
});

academicRoutes.get('/grades', (c) => {
  const user = c.get('user');
  const db = getDb();
  const rows = db.queryAll<Record<string, unknown>>(`SELECT * FROM grade_records WHERE user_id = ? ORDER BY semester DESC, score DESC`, [user.sub]);
  const grades = rows.map((r) => ({
    id: String(r.id),
    courseCode: String(r.course_code),
    courseName: String(r.course_name),
    credits: Number(r.credits),
    score: Number(r.score),
    semester: String(r.semester),
  }));
  const summary = calculateGPA(grades);
  return c.json({ grades, summary });
});
