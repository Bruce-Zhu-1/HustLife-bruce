import React, { useEffect, useState, useCallback } from 'react';
import { CalendarCheck, CheckCircle2, ClipboardList, Sparkles, Ticket, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';
import { tint, tone } from '../../lib/tone';

export const ClubsView: React.FC = () => {
  const { notify } = useAuth();
  const [subTab, setSubTab] = useState<'clubs' | 'applications' | 'events'>('clubs');
  const [clubs, setClubs] = useState<any[]>([]);
  const [appsData, setAppsData] = useState<{ canReview: boolean; applications: any[] }>({ canReview: false, applications: [] });
  const [events, setEvents] = useState<any[]>([]);
  const [applyTarget, setApplyTarget] = useState<any>(null);
  const [applyForm, setApplyForm] = useState({ department: '', intro: '', portfolioUrl: '' });

  const load = useCallback(async () => {
    const [cl, ap, ev] = await Promise.all([
      api.get<{ clubs: any[] }>('/api/clubs'),
      api.get<{ canReview: boolean; applications: any[] }>('/api/clubs/applications'),
      api.get<{ events: any[] }>('/api/clubs/events'),
    ]);
    setClubs(cl.clubs);
    setAppsData(ap);
    setEvents(ev.events);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submitApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget) return;
    try {
      await api.post(`/api/clubs/${applyTarget.id}/apply`, applyForm);
      notify(`已向「${applyTarget.name}」投递招新申请！`, 'success');
      setApplyTarget(null);
      setApplyForm({ department: '', intro: '', portfolioUrl: '' });
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '投递失败', 'error');
    }
  };

  const reviewApp = async (appId: string, status: string, reviewerNote?: string) => {
    try {
      await api.patch(`/api/clubs/applications/${appId}/status`, { status, reviewerNote });
      notify(`审批状态机已流转至 [${status}]`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '审批失败', 'error');
    }
  };

  const registerEvent = async (eventId: string) => {
    try {
      const res = await api.post<{ ticketCode: string }>(`/api/clubs/events/${eventId}/register`);
      notify(`活动报名成功！电子票核销码：${res.ticketCode}（已同步至个人时间流）`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '报名失败', 'error');
    }
  };

  const checkInEvent = async (eventId: string) => {
    await api.post(`/api/clubs/events/${eventId}/checkin`);
    notify('活动核销签到成功！', 'success');
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="hust-tabs">
        {[
          { id: 'clubs', label: '社团', icon: Users },
          { id: 'applications', label: `招新审批 · ${appsData.applications.length}`, icon: ClipboardList },
          { id: 'events', label: '活动', icon: CalendarCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as typeof subTab)}
              data-active={subTab === t.id}
              className="hust-tab"
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. 社团广场 */}
      {subTab === 'clubs' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {clubs.map((cl) => (
            <div key={cl.id} className="hust-card p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full" style={{ backgroundColor: tint(cl.badgeColor, 0.12), color: tone(cl.badgeColor) }}>
                      {cl.category}
                    </span>
                    <h3 className="serif text-[22px] leading-snug mt-1.5">{cl.name}</h3>
                    {cl.englishName && <div className="text-[11px] font-mono text-[var(--text-muted)]">{cl.englishName}</div>}
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">{cl.memberCount} 人</span>
                </div>
                <p className="text-xs font-semibold text-[var(--hust-blue)]">{cl.tagline}</p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{cl.description}</p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {cl.departments.map((d: string) => (
                    <span key={d} className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)]">{d}</span>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between">
                {cl.myApplication ? (
                  <span className="text-xs font-bold text-emerald-600">
                    已投递 ({cl.myApplication.department}) · {cl.myApplication.status}
                  </span>
                ) : (
                  <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5" /> 秋招火热进行中
                  </span>
                )}
                <button
                  onClick={() => {
                    setApplyTarget(cl);
                    setApplyForm({ department: cl.departments[0] ?? '技术组', intro: '', portfolioUrl: '' });
                  }}
                  className="hust-btn-primary px-3.5 py-1.5 text-xs cursor-pointer"
                >
                  投递招新
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 2. 招新审批工作流（Penn Clubs RBAC 状态机） */}
      {subTab === 'applications' && (
        <div className="hust-card p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-medium text-[15px]">社团招新审批状态机（SUBMITTED → INTERVIEWING → APPROVED / REJECTED）</h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {appsData.canReview
                  ? '您当前拥有审批权限（社团负责人/辅导员/管理员），可直接推进面试或录用状态。'
                  : '普通学生视角：可查看本人申请进度或撤回；可在顶栏将 RBAC 角色切为「社团负责人」体验审批工作台！'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {appsData.applications.map((a) => (
              <div key={a.id} className="rounded-xl bg-[var(--surface-subtle)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{a.club_name} · {a.department}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--hust-blue)]/15 text-[var(--hust-blue)] font-bold">{a.status}</span>
                  </div>
                  <div>申请人：<strong>{a.applicant_name}</strong>（{a.applicant_major}）</div>
                  <p className="text-[var(--text-muted)]">{a.intro}</p>
                  {a.reviewer_note && <div className="text-emerald-600">审批评语：{a.reviewer_note}</div>}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {appsData.canReview && a.status === 'SUBMITTED' && (
                    <button onClick={() => reviewApp(a.id, 'INTERVIEWING', '简历很亮眼，欢迎周六来启明学院面试！')} className="px-3 py-1.5 rounded-full bg-sky-600/10 text-sky-700 dark:text-sky-300 hover:bg-sky-600/[0.16] transition font-medium cursor-pointer">
                      邀请面试
                    </button>
                  )}
                  {appsData.canReview && (a.status === 'SUBMITTED' || a.status === 'INTERVIEWING') && (
                    <>
                      <button onClick={() => reviewApp(a.id, 'APPROVED', '欢迎正式加入团队！')} className="px-3 py-1.5 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition font-medium cursor-pointer">
                        录用通过
                      </button>
                      <button onClick={() => reviewApp(a.id, 'REJECTED', '感谢投递，期待下次继续交流')} className="px-3 py-1.5 rounded-full bg-red-600/10 text-red-700 dark:text-red-300 hover:bg-red-600/[0.16] transition font-medium cursor-pointer">
                        婉拒
                      </button>
                    </>
                  )}
                  {!appsData.canReview && (a.status === 'SUBMITTED' || a.status === 'INTERVIEWING') && (
                    <button onClick={() => reviewApp(a.id, 'WITHDRAWN')} className="px-3 py-1.5 rounded-lg bg-slate-500/20 text-slate-600 dark:text-slate-300 font-semibold cursor-pointer">
                      撤回申请
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. 校园活动广场 */}
      {subTab === 'events' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {events.map((ev) => (
            <div key={ev.id} className="hust-card p-6 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-[var(--hust-forest)]/15 text-[var(--hust-forest)] font-bold">{ev.category}</span>
                  <span className="text-[var(--text-muted)]">{ev.registeredCount}/{ev.capacity} 人</span>
                </div>
                <h3 className="serif text-[22px] leading-snug leading-snug">{ev.title}</h3>
                <div className="text-xs text-[var(--hust-blue)] font-semibold">主办：{ev.clubName}</div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{ev.description}</p>
                <div className="text-xs text-[var(--text-muted)]">
                  时间：{String(ev.startAt).replace('T', ' ').slice(0, 16)}<br />
                  地点：{ev.location}
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                {ev.registered ? (
                  <>
                    <span className="text-xs font-mono font-bold text-emerald-600 flex items-center gap-1">
                      <Ticket className="h-3.5 w-3.5" /> {ev.ticketCode}
                    </span>
                    {ev.checkedIn ? (
                      <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="h-4 w-4" /> 已核销签到
                      </span>
                    ) : (
                      <button onClick={() => checkInEvent(ev.id)} className="px-3 py-1.5 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition text-xs font-medium cursor-pointer">
                        现场签到核销
                      </button>
                    )}
                  </>
                ) : (
                  <button onClick={() => registerEvent(ev.id)} className="hust-btn-primary w-full py-2 text-xs cursor-pointer">
                    立即报名并领取电子票
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 投递招新弹窗 */}
      {applyTarget && (
        <div className="fixed inset-0 z-50 hust-scrim flex items-center justify-center p-4">
          <form onSubmit={submitApply} className="hust-card w-full max-w-md p-6 space-y-3.5">
            <h3 className="serif text-[22px] leading-snug">投递招新：{applyTarget.name}</h3>
            <label className="block text-xs">
              意向组别
              <select className="hust-input w-full mt-1" value={applyForm.department} onChange={(e) => setApplyForm({ ...applyForm, department: e.target.value })}>
                {applyTarget.departments.map((d: string) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
            <label className="block text-xs">
              个人简介与技术栈 / 兴趣方向（至少10字）
              <textarea rows={4} className="hust-input w-full mt-1" value={applyForm.intro} onChange={(e) => setApplyForm({ ...applyForm, intro: e.target.value })} required />
            </label>
            <label className="block text-xs">
              GitHub / 作品集链接（选填）
              <input className="hust-input w-full mt-1" placeholder="https://github.com/..." value={applyForm.portfolioUrl} onChange={(e) => setApplyForm({ ...applyForm, portfolioUrl: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setApplyTarget(null)} className="px-4 py-2 rounded-xl text-xs bg-[var(--surface-subtle)] cursor-pointer">取消</button>
              <button type="submit" className="hust-btn-primary px-4 py-2 text-xs cursor-pointer">确认提交申请</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
