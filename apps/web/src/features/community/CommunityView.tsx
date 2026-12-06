import React, { useEffect, useState, useCallback } from 'react';
import { ClipboardCheck, Flag, Heart, Lock, MessageSquare, Send, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';

const TAGS = ['全部', '喻园日常', '学习科研', '美食测评', '求助打听', '情感树洞', '吐槽建议', '组队招募'];

export const CommunityView: React.FC = () => {
  const { user, notify } = useAuth();
  const [subTab, setSubTab] = useState<'treehole' | 'peereval' | 'moderation'>('treehole');
  const [posts, setPosts] = useState<any[]>([]);
  const [tag, setTag] = useState('全部');
  const [sort, setSort] = useState<'latest' | 'hot'>('latest');
  const [postForm, setPostForm] = useState({ content: '', tag: '喻园日常', isAnonymous: true });
  const [commentInputs, setCommentInputs] = useState<Record<number, string>>({});
  const [expandedPost, setExpandedPost] = useState<number | null>(103701);

  // 风控队列
  const [modQueue, setModQueue] = useState<any[]>([]);

  // 课程小组互评（TEAMMATES-style）
  const [sessions, setSessions] = useState<any[]>([]);
  const [activeSession, setActiveSession] = useState<any>(null);
  const [evalRatings, setEvalRatings] = useState<any[]>([]);
  const [evalSummary, setEvalSummary] = useState<any>(null);

  const canModerate = user?.permissions.includes('treehole:moderate');

  const loadTreeHole = useCallback(async () => {
    const res = await api.get<{ posts: any[] }>(
      `/api/community/treehole?tag=${encodeURIComponent(tag)}&sort=${sort}`
    );
    setPosts(res.posts);
  }, [tag, sort]);

  const loadPeerEval = useCallback(async () => {
    const res = await api.get<{ sessions: any[] }>('/api/community/peereval');
    setSessions(res.sessions);
    if (res.sessions.length > 0 && !activeSession) {
      selectSession(res.sessions[0]);
    }
  }, [activeSession]);

  const selectSession = async (s: any) => {
    setActiveSession(s);
    setEvalRatings(
      s.members.map((m: string) => ({
        memberName: m,
        contribution: 5,
        collaboration: 5,
        codeQuality: 5,
        feedback: '',
      }))
    );
    const sum = await api.get(`/api/community/peereval/${s.id}/summary`);
    setEvalSummary(sum);
  };

  const loadModeration = useCallback(async () => {
    if (!canModerate) return;
    const res = await api.get<{ queue: any[] }>('/api/community/moderation');
    setModQueue(res.queue);
  }, [canModerate]);

  useEffect(() => {
    loadTreeHole();
  }, [loadTreeHole]);

  useEffect(() => {
    if (subTab === 'peereval') loadPeerEval();
    if (subTab === 'moderation') loadModeration();
  }, [subTab, loadPeerEval, loadModeration]);

  const publishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<any>('/api/community/treehole', postForm);
      setPostForm({ ...postForm, content: '' });
      notify(`发帖成功！洞号 ${res.holeNumber}（服务端已完成匿名身份隔离）`, 'success');
      await loadTreeHole();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发帖失败', 'error');
    }
  };

  const sendComment = async (postId: number) => {
    const content = (commentInputs[postId] ?? '').trim();
    if (!content) return;
    try {
      const res = await api.post<any>(`/api/community/treehole/${postId}/comments`, { content });
      setCommentInputs({ ...commentInputs, [postId]: '' });
      notify(`评论成功，您在本贴的匿名代号为：${res.comment.alias}`, 'success');
      await loadTreeHole();
    } catch (err) {
      notify(err instanceof Error ? err.message : '评论失败', 'error');
    }
  };

  const reportPost = async (postId: number) => {
    try {
      const res = await api.post<any>(`/api/community/treehole/${postId}/report`, { reason: '疑似不友善或广告灌水内容' });
      notify(res.flaggedForReview ? '已触发风控阈值，该帖已转入辅导员审核队列' : '举报已记录，感谢维护喻园社区氛围', 'info');
      await loadTreeHole();
    } catch (err) {
      notify(err instanceof Error ? err.message : '举报失败', 'error');
    }
  };

  const submitPeerEval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    try {
      await api.post(`/api/community/peereval/${activeSession.id}/submit`, { ratings: evalRatings });
      notify('匿名课程小组互评已提交！', 'success');
      await selectSession(activeSession);
      await loadPeerEval();
    } catch (err) {
      notify(err instanceof Error ? err.message : '提交失败', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="hust-tabs">
        <button
          onClick={() => setSubTab('treehole')}
          data-active={subTab === 'treehole'}
          className="hust-tab"
        >
          <Lock className="h-4 w-4" /> 树洞
        </button>
        <button
          onClick={() => setSubTab('peereval')}
          data-active={subTab === 'peereval'}
          className="hust-tab"
        >
          <ClipboardCheck className="h-4 w-4" /> 小组互评
        </button>
        {canModerate && (
          <button
            onClick={() => setSubTab('moderation')}
            data-active={subTab === 'moderation'}
            className="hust-tab"
          >
            <ShieldAlert className="h-4 w-4" /> 审核队列
          </button>
        )}
      </div>

      {/* 1. 喻园匿名树洞 */}
      {subTab === 'treehole' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            {/* 标签与排序 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {TAGS.map((t) => (
                  <button
                    key={t}
                    onClick={() => setTag(t)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                      tag === t ? 'hust-active' : 'bg-[var(--surface-card)] border border-[var(--border-color)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5 text-xs">
                <button onClick={() => setSort('latest')} className={`px-2.5 py-1 rounded-lg cursor-pointer ${sort === 'latest' ? 'hust-active' : 'bg-[var(--surface-subtle)]'}`}>最新</button>
                <button onClick={() => setSort('hot')} className={`px-2.5 py-1 rounded-lg cursor-pointer ${sort === 'hot' ? 'hust-active' : 'bg-[var(--surface-subtle)]'}`}>热榜</button>
              </div>
            </div>

            {posts.map((p) => (
              <div key={p.id} className="hust-card p-6 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-[var(--hust-blue)]">{p.holeNumber}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--hust-forest)]/12 text-[var(--hust-forest)] font-semibold">{p.tag}</span>
                    <span className="text-[var(--text-muted)]">{p.authorDisplay}</span>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)]">{String(p.createdAt).slice(0, 16)}</span>
                </div>

                <p className="text-sm leading-relaxed whitespace-pre-wrap">{p.content}</p>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-color)]/70 text-xs">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={async () => {
                        await api.post(`/api/community/treehole/${p.id}/like`);
                        await loadTreeHole();
                      }}
                      className={`flex items-center gap-1 cursor-pointer ${p.likedByMe ? 'text-rose-500 font-bold' : 'text-[var(--text-muted)] hover:text-rose-500'}`}
                    >
                      <Heart className={`h-4 w-4 ${p.likedByMe ? 'fill-rose-500' : ''}`} /> {p.likes}
                    </button>
                    <button
                      onClick={() => setExpandedPost(expandedPost === p.id ? null : p.id)}
                      className="flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--hust-blue)] cursor-pointer"
                    >
                      <MessageSquare className="h-4 w-4" /> 评论 ({p.commentCount})
                    </button>
                  </div>
                  <button onClick={() => reportPost(p.id)} className="text-[var(--text-muted)] hover:text-amber-600 flex items-center gap-1 cursor-pointer">
                    <Flag className="h-3.5 w-3.5" /> 举报
                  </button>
                </div>

                {expandedPost === p.id && (
                  <div className="pt-2 space-y-2.5 bg-[var(--surface-subtle)]/70 rounded-xl p-3">
                    {p.comments.map((cm: any) => (
                      <div key={cm.id} className="text-xs space-y-0.5 border-b border-[var(--border-color)]/50 pb-2 last:border-0 last:pb-0">
                        <span className="font-mono font-bold text-[var(--hust-blue)] mr-2">[{cm.alias}]</span>
                        <span>{cm.content}</span>
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <input
                        className="hust-input flex-1 text-xs"
                        placeholder="输入评论（服务端自动分配贴内匿名代号，跨贴不可关联）..."
                        value={commentInputs[p.id] ?? ''}
                        onChange={(e) => setCommentInputs({ ...commentInputs, [p.id]: e.target.value })}
                      />
                      <button onClick={() => sendComment(p.id)} className="hust-btn-primary px-3 py-1.5 text-xs flex items-center gap-1 cursor-pointer">
                        <Send className="h-3.5 w-3.5" /> 回复
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 右侧发帖卡片 */}
          <div className="lg:col-span-4 space-y-4">
            <form onSubmit={publishPost} className="hust-card p-6 space-y-3 sticky top-20">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Sparkles className="h-4 w-4 text-amber-500" /> 发布喻园新树洞
              </div>
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                选择匿名发布后，帖子中不会显示你的姓名和学号。
              </p>
              <select className="hust-input w-full text-xs" value={postForm.tag} onChange={(e) => setPostForm({ ...postForm, tag: e.target.value })}>
                {TAGS.filter((t) => t !== '全部').map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <textarea
                rows={4}
                className="hust-input w-full text-sm"
                placeholder="分享百景园美食、绝望坡吐槽、课程体验或组队招募..."
                value={postForm.content}
                onChange={(e) => setPostForm({ ...postForm, content: e.target.value })}
                required
              />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={postForm.isAnonymous} onChange={(e) => setPostForm({ ...postForm, isAnonymous: e.target.checked })} />
                开启匿名盲化隔离发帖（默认推荐）
              </label>
              <button type="submit" className="hust-btn-primary w-full py-2.5 text-sm cursor-pointer">发布到喻园树洞</button>
            </form>
          </div>
        </div>
      )}

      {/* 2. 课程小组匿名互评（TEAMMATES-style） */}
      {subTab === 'peereval' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-3">
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => selectSession(s)}
                className={`hust-card p-4 cursor-pointer transition ${activeSession?.id === s.id ? 'ring-2 ring-[var(--hust-blue)]' : ''}`}
              >
                <div className="text-xs font-bold text-[var(--hust-blue)]">{s.courseName}</div>
                <div className="font-bold text-sm mt-0.5">{s.teamName}</div>
                <div className="text-xs text-[var(--text-muted)] mt-1">
                  成员：{s.members.join('、')} · 已交 {s.submissionCount} 份
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {activeSession && (
              <>
                <form onSubmit={submitPeerEval} className="hust-card p-6 space-y-3">
                  <h3 className="serif text-[22px] leading-snug">{activeSession.courseName} · {activeSession.teamName} 匿名互评表</h3>
                  <div className="space-y-3">
                    {evalRatings.map((r, idx) => (
                      <div key={r.memberName} className="rounded-xl bg-[var(--surface-subtle)] p-3.5 space-y-2 text-xs">
                        <div className="font-bold text-sm">{r.memberName}</div>
                        <div className="grid grid-cols-3 gap-2">
                          <label>贡献度(1-5)<input type="number" min={1} max={5} className="hust-input w-full mt-1" value={r.contribution} onChange={(e) => { const c = [...evalRatings]; c[idx].contribution = Number(e.target.value); setEvalRatings(c); }} /></label>
                          <label>团队协作(1-5)<input type="number" min={1} max={5} className="hust-input w-full mt-1" value={r.collaboration} onChange={(e) => { const c = [...evalRatings]; c[idx].collaboration = Number(e.target.value); setEvalRatings(c); }} /></label>
                          <label>工程质量(1-5)<input type="number" min={1} max={5} className="hust-input w-full mt-1" value={r.codeQuality} onChange={(e) => { const c = [...evalRatings]; c[idx].codeQuality = Number(e.target.value); setEvalRatings(c); }} /></label>
                        </div>
                        <input
                          className="hust-input w-full"
                          placeholder="匿名建设性评语（选填）..."
                          value={r.feedback}
                          onChange={(e) => { const c = [...evalRatings]; c[idx].feedback = e.target.value; setEvalRatings(c); }}
                        />
                      </div>
                    ))}
                  </div>
                  <button type="submit" className="hust-btn-primary px-6 py-2.5 text-sm cursor-pointer">提交匿名互评</button>
                </form>

                {evalSummary && evalSummary.summary?.length > 0 && (
                  <div className="hust-card p-6 space-y-3">
                    <h4 className="font-bold text-sm">聚合匿名互评报告（共 {evalSummary.submissionCount} 份提交）</h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {evalSummary.summary.map((s: any) => (
                        <div key={s.memberName} className="rounded-xl border border-[var(--border-color)] p-3 text-xs space-y-1">
                          <div className="flex justify-between font-bold text-sm">
                            <span>{s.memberName}</span>
                            <span className="text-emerald-600">均分 {s.overall} / 5</span>
                          </div>
                          <div className="text-[var(--text-muted)]">
                            贡献 {s.avgContribution} · 协作 {s.avgCollaboration} · 质量 {s.avgCodeQuality}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. 风控队列 */}
      {subTab === 'moderation' && canModerate && (
        <div className="hust-card p-6 space-y-3">
          <h3 className="font-medium text-[15px]">社区举报与风控审核队列（仅辅导员/管理员可见）</h3>
          {modQueue.length === 0 ? (
            <div className="text-xs text-[var(--text-muted)] py-6 text-center">当前喻园社区风平浪静，暂无待审核举报。</div>
          ) : (
            modQueue.map((item) => (
              <div key={item.id} className="rounded-xl bg-[var(--surface-subtle)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="font-bold">#{item.id} · [{item.status}] · 被举报 {item.report_count} 次</div>
                  <p>{item.content}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={async () => { await api.post(`/api/community/moderation/${item.id}/resolve`, { action: 'restore' }); await loadModeration(); notify('已恢复显示', 'success'); }}
                    className="px-3 py-1.5 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition font-medium cursor-pointer"
                  >
                    恢复正常
                  </button>
                  <button
                    onClick={async () => { await api.post(`/api/community/moderation/${item.id}/resolve`, { action: 'hide' }); await loadModeration(); notify('已折叠隐藏', 'info'); }}
                    className="px-3 py-1.5 rounded-full bg-red-600/10 text-red-700 dark:text-red-300 hover:bg-red-600/[0.16] transition font-medium cursor-pointer"
                  >
                    折叠隐藏
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
