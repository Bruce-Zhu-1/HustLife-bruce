import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  LoginSchema,
  MockSsoSchema,
  RegisterSchema,
  ROLE_PERMISSIONS,
  type UserRole,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { DEFAULT_DASHBOARD_CARDS } from '../../infra/db/seed.js';
import {
  authMiddleware,
  hashPassword,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyToken,
  type AppVariables,
} from '../../middleware/security.js';
import { env } from '../../infra/env.js';

interface UserRow {
  id: string;
  student_id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  college: string;
  major: string;
  dorm_area: string;
  avatar_color: string;
}

function toPublicUser(u: UserRow) {
  return {
    id: u.id,
    studentId: u.student_id,
    name: u.name,
    email: u.email,
    role: u.role,
    college: u.college,
    major: u.major,
    dormArea: u.dorm_area,
    avatarColor: u.avatar_color,
    permissions: ROLE_PERMISSIONS[u.role] ?? [],
  };
}

function issueTokens(u: UserRow) {
  const db = getDb();
  const payload = { sub: u.id, studentId: u.student_id, name: u.name, role: u.role };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  db.run(`INSERT OR REPLACE INTO refresh_tokens (token, user_id, expires_at, revoked) VALUES (?, ?, ?, 0)`, [
    refreshToken,
    u.id,
    expiresAt,
  ]);
  return { accessToken, refreshToken };
}

export const authRoutes = new Hono<{ Variables: AppVariables }>();

authRoutes.post('/login', async (c) => {
  const body = LoginSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '参数无效' }, 400);

  const db = getDb();
  const user = db.queryOne<UserRow>(
    `SELECT * FROM users WHERE lower(student_id) = lower(?) OR lower(email) = lower(?)`,
    [body.data.studentId, body.data.studentId]
  );
  if (!user || !verifyPassword(body.data.password, user.password_hash)) {
    return c.json({ error: '学号/邮箱或密码错误（演示账号密码均为 hust1037）' }, 401);
  }
  const tokens = issueTokens(user);
  return c.json({ user: toPublicUser(user), ...tokens });
});

authRoutes.post('/register', async (c) => {
  const body = RegisterSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '注册参数错误' }, 400);

  const db = getDb();
  const dup = db.queryOne<{ id: string }>(
    `SELECT id FROM users WHERE lower(student_id) = lower(?) OR lower(email) = lower(?)`,
    [body.data.studentId, body.data.email]
  );
  if (dup) return c.json({ error: '该学号或邮箱已注册' }, 409);

  const id = `u-${crypto.randomBytes(6).toString('hex')}`;
  const pwdHash = hashPassword(body.data.password);
  const colors = ['#004C97', '#1E7E5A', '#D97706', '#7C3AED', '#0284C7'];
  const color = colors[Math.floor(Math.random() * colors.length)];

  db.transaction(() => {
    db.run(
      `INSERT INTO users (id, student_id, name, email, password_hash, role, college, major, dorm_area, avatar_color)
       VALUES (?, ?, ?, ?, ?, 'student', ?, ?, ?, ?)`,
      [id, body.data.studentId, body.data.name, body.data.email, pwdHash, body.data.college, body.data.major, body.data.dormArea, color]
    );
    db.run(`INSERT INTO user_dashboard_prefs (user_id, cards_json) VALUES (?, ?)`, [
      id,
      JSON.stringify(DEFAULT_DASHBOARD_CARDS),
    ]);
    db.run(`INSERT INTO campus_cards (user_id, card_no, balance) VALUES (?, ?, 100.0)`, [
      id,
      `1037${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    ]);
    db.run(
      `INSERT INTO dorm_utilities (user_id, dorm_building, room_no, electricity_kwh, water_ton, balance_yuan, daily_avg_kwh)
       VALUES (?, ?, '301', 50.0, 10.0, 30.0, 4.8)`,
      [id, `${body.data.dormArea}18栋`]
    );
    db.run(
      `INSERT INTO notifications (id, user_id, title, body, category, link) VALUES (?, ?, ?, ?, 'system', '/academic')`,
      [`notif-${crypto.randomBytes(5).toString('hex')}`, id, '欢迎加入 HustLife！', '华中大校园生活一站式工作台已就绪，去选课或探索校园地图吧。']
    );
  });

  const created = db.queryOne<UserRow>(`SELECT * FROM users WHERE id = ?`, [id])!;
  const tokens = issueTokens(created);
  return c.json({ user: toPublicUser(created), ...tokens }, 201);
});

/**
 * 华中大统一身份认证 Mock SSO（零外部账号本地一键体验 4 种角色）
 */
authRoutes.post('/mock-sso', async (c) => {
  const body = MockSsoSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: '无效的角色类型' }, 400);

  const db = getDb();
  const user = db.queryOne<UserRow>(`SELECT * FROM users WHERE role = ? ORDER BY created_at ASC LIMIT 1`, [body.data.role]);
  if (!user) return c.json({ error: '未找到对应演示角色账号，请先初始化种子数据' }, 404);

  const tokens = issueTokens(user);
  return c.json({ user: toPublicUser(user), ...tokens });
});

authRoutes.post('/refresh', async (c) => {
  const { refreshToken } = (await c.req.json().catch(() => ({}))) as { refreshToken?: string };
  if (!refreshToken) return c.json({ error: '缺少 refreshToken' }, 400);
  const payload = verifyToken(refreshToken, env.JWT_REFRESH_SECRET);
  if (!payload) return c.json({ error: 'Refresh Token 无效或已过期' }, 401);

  const db = getDb();
  const stored = db.queryOne<{ revoked: number }>(`SELECT revoked FROM refresh_tokens WHERE token = ?`, [refreshToken]);
  if (!stored || stored.revoked === 1) return c.json({ error: 'Token 已被吊销' }, 401);

  const user = db.queryOne<UserRow>(`SELECT * FROM users WHERE id = ?`, [payload.sub]);
  if (!user) return c.json({ error: '用户不存在' }, 404);

  db.run(`UPDATE refresh_tokens SET revoked = 1 WHERE token = ?`, [refreshToken]);
  const tokens = issueTokens(user);
  return c.json({ user: toPublicUser(user), ...tokens });
});

authRoutes.get('/me', authMiddleware, (c) => {
  const authUser = c.get('user');
  const db = getDb();
  const user = db.queryOne<UserRow>(`SELECT * FROM users WHERE id = ?`, [authUser.sub]);
  if (!user) return c.json({ error: '用户不存在' }, 404);
  const unread = db.queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND read = 0`, [user.id]);
  return c.json({ user: toPublicUser(user), unreadNotifications: unread?.cnt ?? 0 });
});

authRoutes.get('/users', authMiddleware, (c) => {
  const db = getDb();
  const list = db.queryAll(`SELECT id, name, role, avatar_color AS "avatarColor" FROM users ORDER BY role ASC, name ASC`);
  return c.json({ users: list });
});

authRoutes.get('/notifications', authMiddleware, (c) => {
  const authUser = c.get('user');
  const db = getDb();
  const items = db.queryAll(
    `SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30`,
    [authUser.sub]
  );
  return c.json({ notifications: items });
});

authRoutes.post('/notifications/:id/read', authMiddleware, (c) => {
  const authUser = c.get('user');
  const id = c.req.param('id');
  const db = getDb();
  if (id === 'all') {
    db.run(`UPDATE notifications SET read = 1 WHERE user_id = ?`, [authUser.sub]);
  } else {
    db.run(`UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?`, [id, authUser.sub]);
  }
  return c.json({ ok: true });
});
