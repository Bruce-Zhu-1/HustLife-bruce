import type { DbAdapter } from './client.js';
import { deriveAnonHash, derivePostAlias } from '../../middleware/security.js';

const names = [
  ['u-student', '华华'],
  ['u-clublead', '小小'],
  ['u-admin', '科科'],
] as const;

// These columns store the author's name at the time the record is created.
const authorFields = [
  ['market_items', 'seller_id', 'seller_name'],
  ['lost_found_posts', 'user_id', 'author_name'],
  ['errand_tasks', 'requester_id', 'requester_name'],
  ['errand_tasks', 'runner_id', 'runner_name'],
  ['chat_messages', 'sender_id', 'sender_name'],
  ['club_applications', 'user_id', 'applicant_name'],
  ['course_reviews', 'user_id', 'author_display'],
] as const;

export function migrateCampusNames(db: DbAdapter) {
  db.transaction(() => {
    const renamed = new Map<string, string>();
    for (const [id, name] of names) {
      const previous = db.queryOne<{ name: string }>('SELECT name FROM users WHERE id = ?', [id])?.name;
      if (!previous || previous === name) continue;
      renamed.set(previous, name);
      db.run('UPDATE users SET name = ? WHERE id = ?', [name, id]);
      for (const [table, owner, column] of authorFields) {
        db.run(`UPDATE ${table} SET ${column} = ? WHERE ${owner} = ? AND ${column} = ?`, [name, id, previous]);
      }
      db.run('UPDATE treehole_posts SET author_display = ? WHERE anon_hash = ? AND is_anonymous = 0 AND author_display = ?',
        [name + '（实名）', deriveAnonHash(id), previous + '（实名）']);
      db.run("UPDATE lost_found_posts SET contact_hint = ? WHERE user_id = ? AND contact_hint = ?",
        ['站内私信联系' + name, id, '站内私信联系' + previous]);
      for (const action of [' 预订了您的《', ' 接取了您的任务「', ' 报名了「']) {
        db.run("UPDATE notifications SET body = ? || substr(body, length(?) + 1) WHERE category IN ('market', 'clubs') AND instr(body, ?) = 1",
          [name, previous, previous + action]);
      }
    }
    db.run("UPDATE users SET major = '计算机科学与技术' WHERE id = 'u-student' AND major = '演示班级'");
    db.run("UPDATE club_applications SET applicant_major = '计算机科学与技术' WHERE user_id = 'u-student' AND applicant_major = '演示班级'");

    if (renamed.size) {
      const sessionId = 'pe-se-01';
      const session = db.queryOne<{ members_json: string }>('SELECT members_json FROM peer_eval_sessions WHERE id = ?', [sessionId]);
      if (session) {
        const members: string[] = JSON.parse(session.members_json);
        db.run('UPDATE peer_eval_sessions SET members_json = ? WHERE id = ?',
          [JSON.stringify(members.map(member => renamed.get(member) ?? member)), sessionId]);
        for (const row of db.queryAll<{ id: string; ratings_json: string }>('SELECT id, ratings_json FROM peer_eval_submissions WHERE session_id = ?', [sessionId])) {
          const ratings: Array<{ memberName: string }> = JSON.parse(row.ratings_json);
          for (const rating of ratings) rating.memberName = renamed.get(rating.memberName) ?? rating.memberName;
          db.run('UPDATE peer_eval_submissions SET ratings_json = ? WHERE id = ?', [JSON.stringify(ratings), row.id]);
        }
      }
    }

    const comments = db.queryAll<{ id: string; post_id: number; anon_hash: string; owner: string }>(
      `SELECT c.id, c.post_id, c.anon_hash, p.anon_hash AS owner FROM treehole_comments c
       JOIN treehole_posts p ON p.id = c.post_id WHERE c.alias <> '洞主'
       AND c.alias NOT GLOB '华华#[0-9][0-9][0-9][0-9]' AND c.alias NOT GLOB '小小#[0-9][0-9][0-9][0-9]' AND c.alias NOT GLOB '科科#[0-9][0-9][0-9][0-9]'`);
    for (const c of comments) {
      db.run('UPDATE treehole_comments SET alias = ? WHERE id = ?', [derivePostAlias(c.post_id, c.anon_hash, c.owner), c.id]);
    }
  });
}
