import { describe, it, expect, beforeAll } from 'vitest';
import {
  BOOKING_TRANSITIONS,
  assertValidTransition,
  calculateGPA,
  detectScheduleConflicts,
  fuzzyScore,
  generateIcsCalendar,
  rangeToWeekMask,
  semanticSearch,
} from '@hustlife/shared';
import { resetDbForTest } from '../src/infra/db/client.js';
import { seedDatabase } from '../src/infra/db/seed.js';
import { createApp } from '../src/app.js';

describe('HustLife Shared Domain Algorithms', () => {
  it('位掩码排课冲突检测：单双周不冲突，重叠周精准检出', () => {
    const base = {
      courseId: 'c1',
      courseCode: 'CS1',
      teacher: 'T',
      dayOfWeek: 1,
      startSlot: 1,
      endSlot: 2,
      weeksText: '',
      buildingId: 'east-9',
      buildingName: '东九',
      roomCode: 'D101',
      credits: 2,
      color: '#004C97',
    };
    const oddSlot = { ...base, id: 's1', courseName: '单周课', weekMask: rangeToWeekMask(1, 16, 'odd') };
    const evenSlot = { ...base, id: 's2', courseName: '双周课', weekMask: rangeToWeekMask(1, 16, 'even') };
    const allSlot = { ...base, id: 's3', courseName: '全周课', weekMask: rangeToWeekMask(1, 16, 'all') };

    expect(detectScheduleConflicts([oddSlot, evenSlot])).toHaveLength(0);
    expect(detectScheduleConflicts([oddSlot, allSlot])).toHaveLength(1);
  });

  it('华科 4.0 加权 GPA 与 RFC 5545 .ics 导出', () => {
    const res = calculateGPA([
      { courseName: '软件工程', credits: 3, score: 92, semester: '2026春' },
      { courseName: '操作系统', credits: 4, score: 86, semester: '2026春' },
    ]);
    expect(res.totalCredits).toBe(7);
    expect(res.gpa).toBeGreaterThan(3.8);

    const ics = generateIcsCalendar([
      { uid: 'test-1', summary: '东九软工答辩', location: '东九 D302', startIso: '2026-12-03T08:00:00Z', endIso: '2026-12-03T10:00:00Z' },
    ]);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:东九软工答辩');
  });

  it('拼写容错模糊搜索 + BM25 华科同义词语义搜索', () => {
    expect(fuzzyScore('x12', ['西十二教学楼', 'x12', '西12'])).toBe(100);
    const results = semanticSearch(
      [
        { item: { id: '1' }, title: '同济第七版高等数学上下册', body: '历年真题笔记' },
        { item: { id: '2' }, title: '罗技机械键盘', body: '红轴静音' },
      ],
      '微积分课本'
    );
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].item.id).toBe('1');
  });

  it('显式状态机守卫拒绝非法跃迁', () => {
    expect(() => assertValidTransition(BOOKING_TRANSITIONS, 'CONFIRMED', 'CHECKED_IN', '预约')).not.toThrow();
    expect(() => assertValidTransition(BOOKING_TRANSITIONS, 'CANCELLED', 'CHECKED_IN', '预约')).toThrow(/非法状态迁移/);
  });
});

describe('HustLife API 全 9 大业务域集成测试', () => {
  let app: ReturnType<typeof createApp>;
  let studentToken = '';
  let clubLeadToken = '';
  let advisorToken = '';

  beforeAll(async () => {
    const db = resetDbForTest(':memory:');
    seedDatabase(db, true);
    app = createApp({ skipSeed: true });

    const loginRole = async (role: string) => {
      const res = await app.request('/api/auth/mock-sso', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const json = (await res.json()) as { accessToken: string };
      return json.accessToken;
    };

    studentToken = await loginRole('student');
    clubLeadToken = await loginRole('club_lead');
    advisorToken = await loginRole('advisor');
  });

  it('健康检查与 OpenAPI 3.0 契约端点正常响应', async () => {
    const h = await app.request('/health');
    expect(h.status).toBe(200);
    const body = (await h.json()) as any;
    expect(body.status).toBe('healthy');
    expect(body.motto).toContain('明德厚学');

    const oa = await app.request('/openapi.json');
    expect(oa.status).toBe(200);
  });

  it('学业域：检测华科东九↔西十二跨区奔袭高危预警 & .ics 导出', async () => {
    const res = await app.request('/api/academic/timetable', {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.slots.length).toBeGreaterThanOrEqual(8);
    expect(data.rushWarnings.length).toBeGreaterThanOrEqual(1);
    expect(data.rushWarnings[0].message).toContain('东九教学楼');
    expect(data.rushWarnings[0].message).toContain('西十二教学楼');

    const icsRes = await app.request('/api/academic/timeline.ics', {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(icsRes.status).toBe(200);
    expect(await icsRes.text()).toContain('BEGIN:VCALENDAR');
  });

  it('地图域：Dijkstra 导航「无障碍模式」自动绕开绝望坡', async () => {
    const fastRes = await app.request('/api/map/route?from=east-12&to=yunyuan-canteen&strategy=fastest');
    const accRes = await app.request('/api/map/route?from=east-12&to=yunyuan-canteen&strategy=accessible');
    const fast = ((await fastRes.json()) as any).route;
    const acc = ((await accRes.json()) as any).route;

    expect(fast.pathNodes.some((n: any) => n.id === 'juewangpo')).toBe(true);
    expect(acc.pathNodes.some((n: any) => n.id === 'juewangpo')).toBe(false);
  });

  it('预约域：事务防并发超卖（重复预订返回 409）+ 核销码签到状态机', async () => {
    const payload = {
      roomId: 'rm-main-402',
      bookingDate: '2026-12-10',
      startSlot: 10,
      endSlot: 12,
      purpose: '集成测试研讨',
      attendeesCount: 3,
    };
    const r1 = await app.request('/api/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify(payload),
    });
    expect(r1.status).toBe(201);
    const created = ((await r1.json()) as any).booking;

    // 重叠时段冲突拦截
    const r2 = await app.request('/api/booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clubLeadToken}` },
      body: JSON.stringify({ ...payload, startSlot: 11, endSlot: 13 }),
    });
    expect(r2.status).toBe(409);

    // 核销码签到
    const r3 = await app.request(`/api/booking/${created.id}/checkin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({ checkInCode: created.checkInCode }),
    });
    expect(r3.status).toBe(200);
  });

  it('树洞域：匿名脱敏不泄露 userId + RBAC 风控守卫校验', async () => {
    const postRes = await app.request('/api/community/treehole', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({ content: '测试喻园树洞匿名发帖隔离', tag: '喻园日常', isAnonymous: true }),
    });
    expect(postRes.status).toBe(201);

    const listRes = await app.request('/api/community/treehole', {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const listData = (await listRes.json()) as any;
    expect(listData.posts[0].userId).toBeUndefined();
    expect(listData.posts[0].anon_hash).toBeUndefined();

    // 普通学生访问风控队列应被 RBAC 拦截 (403)
    const modStudent = await app.request('/api/community/moderation', {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    expect(modStudent.status).toBe(403);

    // 辅导员访问风控队列应放行 (200)
    const modAdvisor = await app.request('/api/community/moderation', {
      headers: { Authorization: `Bearer ${advisorToken}` },
    });
    expect(modAdvisor.status).toBe(200);
  });

  it('二手与社团域：语义检索命中同义词 + RBAC 社团审批流', async () => {
    const mkRes = await app.request('/api/market/items?q=' + encodeURIComponent('单车'), {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const mkData = (await mkRes.json()) as any;
    expect(mkData.items.some((i: any) => i.title.includes('山地车'))).toBe(true);

    // 投递社团申请
    const applyRes = await app.request('/api/clubs/club-bingyan/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
      body: JSON.stringify({ department: '前端研发', intro: '热爱开源架构与华中大校园应用设计！' }),
    });
    expect(applyRes.status).toBe(201);
    const { id: appId } = (await applyRes.json()) as any;

    // 社团负责人审批通过
    const approveRes = await app.request(`/api/clubs/applications/${appId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clubLeadToken}` },
      body: JSON.stringify({ status: 'APPROVED', reviewerNote: '欢迎加入冰岩作坊！' }),
    });
    expect(approveRes.status).toBe(200);
  });
});
