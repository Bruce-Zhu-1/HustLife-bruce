import crypto from 'node:crypto';
import { Hono } from 'hono';
import {
  CreatePeerEvalSessionSchema,
  CreateTreeHoleCommentSchema,
  CreateTreeHolePostSchema,
  ReportTreeHoleSchema,
  SubmitPeerEvalSchema,
} from '@hustlife/shared';
import { getDb } from '../../infra/db/client.js';
import { eventBus } from '../../infra/eventBus.js';
import {
  authMiddleware,
  deriveAnonHash,
  derivePostAlias,
  requirePermission,
  type AppVariables,
} from '../../middleware/security.js';

export const communityRoutes = new Hono<{ Variables: AppVariables }>();

communityRoutes.use('*', authMiddleware);

/**
 * 喻园树洞：查询帖子与评论（对外严格脱敏，绝不返回真实 userId 或 anon_hash）
 */
communityRoutes.get('/treehole', (c) => {
  const user = c.get('user');
  const tag = c.req.query('tag');
  const sort = c.req.query('sort') ?? 'latest';
  const db = getDb();

  const myLikes = new Set(
    db.queryAll<{ post_id: number }>(`SELECT post_id FROM treehole_likes WHERE user_id = ?`, [user.sub]).map((r) => r.post_id)
  );
  const myAnon = deriveAnonHash(user.sub);

  const orderClause = sort === 'hot' ? '(likes * 2 + comment_count * 3) DESC, id DESC' : 'id DESC';
  const posts = db.queryAll<Record<string, unknown>>(
    tag && tag !== '全部'
      ? `SELECT * FROM treehole_posts WHERE status = 'PUBLISHED' AND tag = ? ORDER BY ${orderClause} LIMIT 50`
      : `SELECT * FROM treehole_posts WHERE status = 'PUBLISHED' ORDER BY ${orderClause} LIMIT 50`,
    tag && tag !== '全部' ? [tag] : []
  );

  const postIds = posts.map((p) => Number(p.id));
  const commentsByPost = new Map<number, Array<Record<string, unknown>>>();
  if (postIds.length > 0) {
    const allComments = db.queryAll<Record<string, unknown>>(
      `SELECT id, post_id, alias, reply_to_comment_id, content, created_at
       FROM treehole_comments
       WHERE post_id IN (${postIds.map(() => '?').join(',')})
       ORDER BY created_at ASC`,
      postIds
    );
    for (const cm of allComments) {
      const pid = Number(cm.post_id);
      const arr = commentsByPost.get(pid) ?? [];
      arr.push({
        id: cm.id,
        postId: pid,
        alias: cm.alias,
        replyToCommentId: cm.reply_to_comment_id,
        content: cm.content,
        createdAt: cm.created_at,
      });
      commentsByPost.set(pid, arr);
    }
  }

  return c.json({
    posts: posts.map((p) => ({
      id: Number(p.id),
      holeNumber: `#${p.id}`,
      authorDisplay: p.author_display,
      isAnonymous: Boolean(p.is_anonymous),
      isMine: p.anon_hash === myAnon,
      tag: p.tag,
      content: p.content,
      likes: Number(p.likes),
      commentCount: Number(p.comment_count),
      likedByMe: myLikes.has(Number(p.id)),
      createdAt: p.created_at,
      comments: commentsByPost.get(Number(p.id)) ?? [],
    })),
  });
});

communityRoutes.post('/treehole', requirePermission('treehole:post'), async (c) => {
  const user = c.get('user');
  const body = CreateTreeHolePostSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '发帖内容无效' }, 400);

  const db = getDb();
  const anonHash = deriveAnonHash(user.sub);
  const authorDisplay = body.data.isAnonymous ? '匿名洞主' : `${user.name}（实名）`;

  const res = db.run(
    `INSERT INTO treehole_posts (anon_hash, author_display, is_anonymous, tag, content) VALUES (?, ?, ?, ?, ?)`,
    [anonHash, authorDisplay, body.data.isAnonymous ? 1 : 0, body.data.tag, body.data.content]
  );

  return c.json({ ok: true, id: Number(res.lastInsertRowid), holeNumber: `#${res.lastInsertRowid}` }, 201);
});

communityRoutes.post('/treehole/:postId/comments', requirePermission('treehole:post'), async (c) => {
  const user = c.get('user');
  const postId = Number(c.req.param('postId'));
  const body = CreateTreeHoleCommentSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '评论不能为空' }, 400);

  const db = getDb();
  const post = db.queryOne<{ id: number; anon_hash: string }>(`SELECT id, anon_hash FROM treehole_posts WHERE id = ?`, [postId]);
  if (!post) return c.json({ error: '树洞帖子不存在' }, 404);

  const myAnon = deriveAnonHash(user.sub);
  const alias = derivePostAlias(postId, myAnon, post.anon_hash);
  const id = `cmt-${crypto.randomBytes(5).toString('hex')}`;

  db.transaction(() => {
    db.run(
      `INSERT INTO treehole_comments (id, post_id, anon_hash, alias, reply_to_comment_id, content) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, postId, myAnon, alias, body.data.replyToCommentId ?? null, body.data.content]
    );
    db.run(`UPDATE treehole_posts SET comment_count = comment_count + 1 WHERE id = ?`, [postId]);
  });

  return c.json({ ok: true, comment: { id, postId, alias, content: body.data.content, createdAt: new Date().toISOString() } }, 201);
});

communityRoutes.post('/treehole/:postId/like', (c) => {
  const user = c.get('user');
  const postId = Number(c.req.param('postId'));
  const db = getDb();

  const liked = db.queryOne(`SELECT 1 FROM treehole_likes WHERE post_id = ? AND user_id = ?`, [postId, user.sub]);
  if (liked) {
    db.run(`DELETE FROM treehole_likes WHERE post_id = ? AND user_id = ?`, [postId, user.sub]);
    db.run(`UPDATE treehole_posts SET likes = MAX(0, likes - 1) WHERE id = ?`, [postId]);
    return c.json({ ok: true, liked: false });
  } else {
    db.run(`INSERT INTO treehole_likes (post_id, user_id) VALUES (?, ?)`, [postId, user.sub]);
    db.run(`UPDATE treehole_posts SET likes = likes + 1 WHERE id = ?`, [postId]);
    return c.json({ ok: true, liked: true });
  }
});

communityRoutes.post('/treehole/:postId/report', async (c) => {
  const user = c.get('user');
  const postId = Number(c.req.param('postId'));
  const body = ReportTreeHoleSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: '请填写举报原因' }, 400);

  const db = getDb();
  const id = `rep-${crypto.randomBytes(5).toString('hex')}`;
  db.run(`INSERT INTO treehole_reports (id, post_id, reporter_id, reason) VALUES (?, ?, ?, ?)`, [
    id,
    postId,
    user.sub,
    body.data.reason,
  ]);
  db.run(`UPDATE treehole_posts SET report_count = report_count + 1 WHERE id = ?`, [postId]);
  const updated = db.queryOne<{ report_count: number }>(`SELECT report_count FROM treehole_posts WHERE id = ?`, [postId]);
  if (updated && updated.report_count >= 2) {
    db.run(`UPDATE treehole_posts SET status = 'PENDING_REVIEW' WHERE id = ?`, [postId]);
    eventBus.emit('TREEHOLE_FLAGGED', { postId, reportCount: updated.report_count });
  }
  return c.json({ ok: true, flaggedForReview: (updated?.report_count ?? 0) >= 2 });
});

/**
 * 辅导员 / 管理员内容风控队列（RBAC treehole:moderate）
 */
communityRoutes.get('/moderation', requirePermission('treehole:moderate'), (c) => {
  const db = getDb();
  const queue = db.queryAll(
    `SELECT p.id, p.tag, p.content, p.status, p.report_count, p.created_at
     FROM treehole_posts p
     WHERE p.report_count > 0 OR p.status != 'PUBLISHED'
     ORDER BY p.report_count DESC, p.id DESC`
  );
  return c.json({ queue });
});

communityRoutes.post('/moderation/:postId/resolve', requirePermission('treehole:moderate'), async (c) => {
  const postId = Number(c.req.param('postId'));
  const { action } = (await c.req.json().catch(() => ({}))) as { action?: 'restore' | 'hide' };
  const db = getDb();
  const nextStatus = action === 'hide' ? 'HIDDEN' : 'PUBLISHED';
  db.run(`UPDATE treehole_posts SET status = ?, report_count = CASE WHEN ? = 'PUBLISHED' THEN 0 ELSE report_count END WHERE id = ?`, [
    nextStatus,
    nextStatus,
    postId,
  ]);
  db.run(`UPDATE treehole_reports SET status = 'RESOLVED' WHERE post_id = ?`, [postId]);
  return c.json({ ok: true, status: nextStatus });
});

/**
 * 课程小组匿名互评模块（借鉴 NUS TEAMMATES）
 */
communityRoutes.get('/peereval', (c) => {
  const user = c.get('user');
  const db = getDb();
  const sessions = db.queryAll<Record<string, unknown>>(`SELECT * FROM peer_eval_sessions ORDER BY created_at DESC`);
  const mySubs = new Set(
    db.queryAll<{ session_id: string }>(`SELECT session_id FROM peer_eval_submissions WHERE evaluator_id = ?`, [user.sub]).map((r) => r.session_id)
  );
  const subCounts = db.queryAll<{ session_id: string; cnt: number }>(
    `SELECT session_id, COUNT(*) AS cnt FROM peer_eval_submissions GROUP BY session_id`
  );
  const cntMap = new Map(subCounts.map((r) => [r.session_id, r.cnt]));

  return c.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      courseName: s.course_name,
      teamName: s.team_name,
      members: JSON.parse(String(s.members_json || '[]')),
      dueAt: s.due_at,
      status: s.status,
      submittedByMe: mySubs.has(String(s.id)),
      submissionCount: cntMap.get(String(s.id)) ?? 0,
    })),
  });
});

communityRoutes.post('/peereval', requirePermission('peereval:create'), async (c) => {
  const user = c.get('user');
  const body = CreatePeerEvalSessionSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: body.error.issues[0]?.message ?? '互评参数无效' }, 400);

  const db = getDb();
  const id = `pe-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO peer_eval_sessions (id, creator_id, course_name, team_name, members_json, due_at) VALUES (?, ?, ?, ?, ?, ?)`,
    [id, user.sub, body.data.courseName, body.data.teamName, JSON.stringify(body.data.members), body.data.dueAt]
  );
  return c.json({ ok: true, id }, 201);
});

communityRoutes.post('/peereval/:id/submit', async (c) => {
  const user = c.get('user');
  const sessionId = c.req.param('id');
  const body = SubmitPeerEvalSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!body.success) return c.json({ error: '请填写完整的互评打分' }, 400);

  const db = getDb();
  const id = `pesub-${crypto.randomBytes(5).toString('hex')}`;
  db.run(
    `INSERT INTO peer_eval_submissions (id, session_id, evaluator_id, ratings_json) VALUES (?, ?, ?, ?)
     ON CONFLICT(session_id, evaluator_id) DO UPDATE SET ratings_json = excluded.ratings_json`,
    [id, sessionId, user.sub, JSON.stringify(body.data.ratings)]
  );
  return c.json({ ok: true }, 201);
});

communityRoutes.get('/peereval/:id/summary', (c) => {
  const sessionId = c.req.param('id');
  const db = getDb();
  const subs = db.queryAll<{ ratings_json: string }>(`SELECT ratings_json FROM peer_eval_submissions WHERE session_id = ?`, [sessionId]);

  const agg = new Map<string, { n: number; contribution: number; collaboration: number; codeQuality: number; feedbacks: string[] }>();
  for (const s of subs) {
    const arr = JSON.parse(s.ratings_json) as Array<{
      memberName: string;
      contribution: number;
      collaboration: number;
      codeQuality: number;
      feedback: string;
    }>;
    for (const r of arr) {
      const cur = agg.get(r.memberName) ?? { n: 0, contribution: 0, collaboration: 0, codeQuality: 0, feedbacks: [] };
      cur.n++;
      cur.contribution += r.contribution;
      cur.collaboration += r.collaboration;
      cur.codeQuality += r.codeQuality;
      if (r.feedback.trim()) cur.feedbacks.push(r.feedback.trim());
      agg.set(r.memberName, cur);
    }
  }

  const summary = Array.from(agg.entries()).map(([memberName, v]) => ({
    memberName,
    reviewCount: v.n,
    avgContribution: Number((v.contribution / v.n).toFixed(2)),
    avgCollaboration: Number((v.collaboration / v.n).toFixed(2)),
    avgCodeQuality: Number((v.codeQuality / v.n).toFixed(2)),
    overall: Number(((v.contribution + v.collaboration + v.codeQuality) / (v.n * 3)).toFixed(2)),
    anonymousFeedbacks: v.feedbacks,
  }));

  return c.json({ submissionCount: subs.length, summary });
});
