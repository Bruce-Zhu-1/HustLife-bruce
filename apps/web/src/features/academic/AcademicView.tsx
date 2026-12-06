import React, { useEffect, useState, useCallback } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  Plus,
  Search,
  Star,
  ThumbsUp,
  Upload,
} from 'lucide-react';
import { DAY_NAMES } from '@hustlife/shared';
import { api, API_BASE } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';
import { tint, tone } from '../../lib/tone';

export const AcademicView: React.FC = () => {
  const { token, notify } = useAuth();
  const [subTab, setSubTab] = useState<'timetable' | 'catalog' | 'timeline' | 'gpa'>('timetable');
  const [timetable, setTimetable] = useState<any>(null);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [timeline, setTimeline] = useState<any[]>([]);
  const [gpaData, setGpaData] = useState<any>(null);

  // 选课评课弹窗状态
  const [reviewCourse, setReviewCourse] = useState<any>(null);
  const [reviews, setReviews] = useState<any[]>([]);
  const [reviewForm, setReviewForm] = useState({ rating: 5, workload: 3, grading: 5, comment: '', anonymous: true });

  // 课表适配器导入状态
  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'hust_text' | 'json' | 'ics'>('hust_text');
  const [importPayload, setImportPayload] = useState('编译原理 | 孙教授 | 周四 | 1-2 | 1-16周 | 东九教学楼 | B203\n人工智能导论 | 林教授 | 周五 | 5-6 | 1-12周 | 东十二教学楼 | 108');

  // 新建 DDL 状态
  const [ddlForm, setDdlForm] = useState({ title: '', courseCode: 'CS301', category: 'assignment', dueAt: '2026-12-06T23:59', location: '在线平台', priority: 'high' });

  const loadAll = useCallback(async () => {
    try {
      const [tt, cat, tl, gp] = await Promise.all([
        api.get('/api/academic/timetable'),
        api.get<{ courses: any[] }>(`/api/academic/catalog?q=${encodeURIComponent(searchQ)}`),
        api.get<{ items: any[] }>('/api/academic/timeline'),
        api.get('/api/academic/grades'),
      ]);
      setTimetable(tt);
      setCatalog(cat.courses);
      setTimeline(tl.items);
      setGpaData(gp);
    } catch (err) {
      notify(err instanceof Error ? err.message : '加载学业数据失败', 'error');
    }
  }, [searchQ, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleEnroll = async (sectionId: string, enrolled: boolean) => {
    try {
      if (enrolled) {
        await api.delete(`/api/academic/enroll/${sectionId}`);
        notify('已退选该教学班', 'info');
      } else {
        const res = await api.post<any>(`/api/academic/enroll/${sectionId}`);
        if (res.conflicts?.length > 0) {
          notify(`已加入课表，但检测到 ${res.conflicts.length} 处时间冲突！`, 'error');
        } else if (res.rushWarnings?.length > 0) {
          notify(`已加入课表，请注意跨区奔袭提醒！`, 'info');
        } else {
          notify('选课成功，已同步更新课表', 'success');
        }
      }
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const openReviews = async (course: any) => {
    setReviewCourse(course);
    const res = await api.get<{ reviews: any[] }>(`/api/academic/courses/${course.id}/reviews`);
    setReviews(res.reviews);
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewCourse) return;
    try {
      await api.post('/api/academic/reviews', { courseId: reviewCourse.id, ...reviewForm });
      notify('评课发布成功！', 'success');
      setReviewForm({ rating: 5, workload: 3, grading: 5, comment: '', anonymous: true });
      await openReviews(reviewCourse);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发布失败', 'error');
    }
  };

  const handleImport = async () => {
    try {
      const res = await api.post<any>('/api/academic/import', { format: importFormat, payload: importPayload });
      notify(`适配器导入成功：新增 ${res.importedCount} 门课程`, 'success');
      setImportOpen(false);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '导入失败', 'error');
    }
  };

  const downloadIcs = async () => {
    const res = await fetch(`${API_BASE}/api/academic/timeline.ics`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hustlife-schedule.ics';
    a.click();
    URL.revokeObjectURL(url);
    notify('已导出 RFC 5545 标准 .ics 日历文件，可直接导入手机日历！', 'success');
  };

  const createDdl = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/academic/deadlines', ddlForm);
      setDdlForm({ ...ddlForm, title: '' });
      notify('已添加到统一时间流', 'success');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : '添加失败', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* 顶部子模块切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hust-tabs">
          {[
            { id: 'timetable', label: '周课表', icon: Calendar },
            { id: 'catalog', label: '选课与评课', icon: BookOpen },
            { id: 'timeline', label: '时间流', icon: CheckCircle2 },
            { id: 'gpa', label: '成绩', icon: Award },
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

        <div className="flex gap-2">
          <button onClick={() => setImportOpen(true)} className="hust-btn-ghost px-3.5 py-2 text-xs cursor-pointer">
            <Upload className="h-3.5 w-3.5" /> 课表适配器导入
          </button>
          <button onClick={downloadIcs} className="hust-btn-primary px-3.5 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Download className="h-3.5 w-3.5" /> 导出 .ics 日历
          </button>
        </div>
      </div>

      {/* 1. 可视化周课表 */}
      {subTab === 'timetable' && timetable && (
        <div className="space-y-4">
          {/* 冲突与华科跨区预警 */}
          {timetable.conflicts.length > 0 && (
            <div className="rounded-2xl bg-red-600/[0.06] border border-red-600/20 p-4 space-y-1">
              <div className="text-sm font-bold text-red-600 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> 位掩码引擎检测到 {timetable.conflicts.length} 处课程时间冲突
              </div>
              {timetable.conflicts.map((c: any, idx: number) => (
                <div key={idx} className="text-xs">{c.message}</div>
              ))}
            </div>
          )}

          {timetable.rushWarnings.length > 0 && (
            <div className="rounded-2xl bg-amber-600/[0.06] border border-amber-600/20 p-4 space-y-1">
              <div className="text-sm font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" /> 华中大跨区奔袭智能预警（图论导航联动）
              </div>
              {timetable.rushWarnings.map((w: any, idx: number) => (
                <div key={idx} className="text-xs">{w.message}</div>
              ))}
            </div>
          )}

          <div className="hust-card p-4 overflow-x-auto">
            <div className="flex items-center justify-between mb-3">
              <div className="text-sm font-bold">2026 秋季学期课表 · 已修学分 {timetable.totalCredits} 分</div>
              <div className="text-xs text-[var(--text-muted)]">点击课程卡片右上角可退课</div>
            </div>
            <div className="min-w-[740px] grid grid-cols-6 gap-2">
              <div className="eyebrow text-center py-2">节次</div>
              {[1, 2, 3, 4, 5].map((d) => (
                <div key={d} className="eyebrow text-center py-2">
                  周{DAY_NAMES[d]}
                </div>
              ))}

              {[1, 3, 5, 7, 9].map((slotStart) => (
                <React.Fragment key={slotStart}>
                  <div className="p-2 flex flex-col items-center justify-center text-xs font-mono text-[var(--text-muted)]">
                    <span className="font-bold text-[var(--text-main)]">{slotStart}-{slotStart + 1}</span>
                    <span className="text-[10px]">
                      {slotStart === 1 ? '08:00' : slotStart === 3 ? '10:10' : slotStart === 5 ? '14:00' : slotStart === 7 ? '16:10' : '19:00'}
                    </span>
                  </div>
                  {[1, 2, 3, 4, 5].map((day) => {
                    const matched = timetable.slots.filter((s: any) => s.dayOfWeek === day && s.startSlot >= slotStart && s.startSlot <= slotStart + 1);
                    return (
                      <div key={`${day}-${slotStart}`} className="min-h-[92px] rounded-xl bg-[var(--surface-subtle)]/50 p-1.5 space-y-1.5">
                        {matched.map((s: any) => (
                          <div
                            key={s.id}
                            className="rounded-xl p-2.5 pl-3 text-xs relative group border-l-[3px]"
                            style={{ backgroundColor: tint(s.color, 0.1), borderLeftColor: tone(s.color) }}
                          >
                            <button
                              onClick={() => toggleEnroll(s.id, true)}
                              className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition text-[10px] text-[var(--text-muted)] hover:text-red-600 bg-[var(--surface-card)] px-1.5 py-0.5 rounded-md cursor-pointer"
                            >
                              退课
                            </button>
                            <div className="font-medium text-[13px] leading-snug" style={{ color: tone(s.color) }}>{s.courseName}</div>
                            <div className="text-[11px] text-[var(--text-main)]/75 mt-1">{s.buildingName} {s.roomCode}</div>
                            <div className="text-[10.5px] text-[var(--text-muted)]">{s.teacher} · {s.weeksText}</div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. 选课与评课社区（借鉴 Yale CourseTable & SJTU-jCourse） */}
      {subTab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 absolute left-3.5 top-3 text-[var(--text-muted)]" />
              <input
                className="hust-input w-full pl-10"
                placeholder="搜索华科课程名称、编号或学院（如 软件工程 / CS302 / 喻家山）..."
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
              />
            </div>

            {catalog.map((course) => (
              <div key={course.id} className="hust-card p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--hust-blue)]/12 text-[var(--hust-blue)] font-bold">
                        {course.code}
                      </span>
                      <h3 className="serif text-[22px] leading-snug">{course.name}</h3>
                      <span className="text-xs text-[var(--text-muted)]">{course.credits} 学分</span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-1">{course.college} · {course.description}</p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="flex items-center gap-1 font-bold text-amber-500">
                      <Star className="h-3.5 w-3.5 fill-amber-400" /> {course.avgRating}
                    </span>
                    <button
                      onClick={() => openReviews(course)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--ink)] hover:text-[var(--paper)] transition cursor-pointer"
                    >
                      评课 ({course.reviewCount})
                    </button>
                  </div>
                </div>

                <div className="flex gap-4 text-[11px] text-[var(--text-muted)]">
                  <span>给分友好度：<strong className="text-emerald-600">{course.avgGrading}/5</strong></span>
                  <span>任务工作量：<strong>{course.avgWorkload}/5</strong></span>
                </div>

                <div className="space-y-1.5">
                  {course.sections.map((sec: any) => (
                    <div key={sec.id} className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold">{sec.teacher}</span> · 周{DAY_NAMES[sec.dayOfWeek]} 第{sec.startSlot}-{sec.endSlot}节（{sec.weeksText}）· {sec.buildingName} {sec.roomCode}
                        <span className="ml-2 text-[var(--text-muted)]">({sec.enrolledCount}/{sec.capacity}人)</span>
                      </div>
                      <button
                        onClick={() => toggleEnroll(sec.id, sec.enrolled)}
                        className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                          sec.enrolled ? 'bg-red-500/15 text-red-600 hover:bg-red-500/25' : 'hust-btn-primary'
                        }`}
                      >
                        {sec.enrolled ? '已选 / 退课' : '+ 加入课表'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* 评课抽屉面板 */}
          <div className="lg:col-span-5">
            <div className="hust-card p-6 sticky top-20 space-y-4">
              {!reviewCourse ? (
                <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                  点击左侧任意课程的「评课」按钮，查看华科选课社区真实评价与给分攻略。
                </div>
              ) : (
                <>
                  <div>
                    <div className="text-xs text-[var(--hust-blue)] font-mono font-bold">{reviewCourse.code}</div>
                    <h3 className="serif text-[26px] leading-snug">{reviewCourse.name} · 评课社区</h3>
                  </div>

                  <form onSubmit={submitReview} className="space-y-2.5 bg-[var(--surface-subtle)] p-3.5 rounded-xl">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <label>综合(1-5)<input type="number" min={1} max={5} className="hust-input w-full mt-1" value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })} /></label>
                      <label>给分(1-5)<input type="number" min={1} max={5} className="hust-input w-full mt-1" value={reviewForm.grading} onChange={(e) => setReviewForm({ ...reviewForm, grading: Number(e.target.value) })} /></label>
                      <label>任务量(1-5)<input type="number" min={1} max={5} className="hust-input w-full mt-1" value={reviewForm.workload} onChange={(e) => setReviewForm({ ...reviewForm, workload: Number(e.target.value) })} /></label>
                    </div>
                    <textarea
                      rows={3}
                      className="hust-input w-full"
                      placeholder="分享听课体验、考核方式、避坑提示（如是否涉及东九↔西十二赶课）..."
                      value={reviewForm.comment}
                      onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                      required
                    />
                    <div className="flex items-center justify-between">
                      <label className="text-xs flex items-center gap-1.5">
                        <input type="checkbox" checked={reviewForm.anonymous} onChange={(e) => setReviewForm({ ...reviewForm, anonymous: e.target.checked })} />
                        匿名发表
                      </label>
                      <button type="submit" className="hust-btn-primary px-4 py-1.5 text-xs cursor-pointer">发布评课</button>
                    </div>
                  </form>

                  <div className="space-y-2.5 max-h-96 overflow-y-auto">
                    {reviews.map((r) => (
                      <div key={r.id} className="rounded-xl border border-[var(--border-color)] p-3 text-xs space-y-1.5">
                        <div className="flex justify-between items-center">
                          <span className="font-bold">{r.author_display} · {r.semester}</span>
                          <span className="text-amber-500 font-bold">★ {r.rating} / 给分 {r.grading}</span>
                        </div>
                        <p className="leading-relaxed text-[var(--text-main)]">{r.comment}</p>
                        <button
                          onClick={async () => {
                            await api.post(`/api/academic/reviews/${r.id}/like`);
                            await openReviews(reviewCourse);
                          }}
                          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--hust-blue)] flex items-center gap-1 cursor-pointer"
                        >
                          <ThumbsUp className="h-3 w-3" /> 有帮助 ({r.likes})
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. 统一时间流引擎（借鉴 Celechron / learnX） */}
      {subTab === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 hust-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="serif text-[22px] leading-snug">统一时间流（自动聚合 DDL + 研讨室预约 + 社团活动）</h3>
              <button onClick={downloadIcs} className="text-xs text-[var(--hust-blue)] font-semibold hover:underline cursor-pointer">
                下载 .ics 导入手机日历
              </button>
            </div>
            <div className="space-y-2.5">
              {timeline.map((item) => (
                <div key={`${item.source}-${item.id}`} className={`rounded-xl border border-[var(--border-color)] p-3.5 flex items-center justify-between gap-3 ${item.completed ? 'opacity-60' : ''}`}>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        item.source === 'deadline' ? 'bg-amber-500/15 text-amber-600' : item.source === 'booking' ? 'bg-emerald-500/15 text-emerald-600' : 'bg-blue-500/15 text-blue-600'
                      }`}>
                        {item.source === 'deadline' ? '学业 DDL' : item.source === 'booking' ? '研讨室预约' : '校园活动'}
                      </span>
                      <span className={`text-sm font-bold ${item.completed ? 'line-through' : ''}`}>{item.title}</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      时间：{String(item.startAt).replace('T', ' ').slice(0, 16)} · 地点：{item.location}
                    </div>
                  </div>
                  {item.source === 'deadline' && (
                    <button
                      onClick={async () => {
                        await api.patch(`/api/academic/deadlines/${item.id}/toggle`);
                        await loadAll();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-semibold hover:bg-emerald-500/20 cursor-pointer"
                    >
                      {item.completed ? '已完成' : '标记完成'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={createDdl} className="lg:col-span-4 hust-card p-6 space-y-3 h-fit">
            <h3 className="font-medium text-[15px] flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-[var(--hust-blue)]" /> 新增作业 / 考试 DDL
            </h3>
            <input className="hust-input w-full" placeholder="任务标题（如：软工实验三提交）" value={ddlForm.title} onChange={(e) => setDdlForm({ ...ddlForm, title: e.target.value })} required />
            <div className="grid grid-cols-2 gap-2">
              <input className="hust-input w-full" placeholder="课程代码" value={ddlForm.courseCode} onChange={(e) => setDdlForm({ ...ddlForm, courseCode: e.target.value })} />
              <select className="hust-input w-full" value={ddlForm.priority} onChange={(e) => setDdlForm({ ...ddlForm, priority: e.target.value })}>
                <option value="high">高优先级</option>
                <option value="medium">中优先级</option>
                <option value="low">低优先级</option>
              </select>
            </div>
            <input type="datetime-local" className="hust-input w-full" value={ddlForm.dueAt} onChange={(e) => setDdlForm({ ...ddlForm, dueAt: e.target.value })} required />
            <input className="hust-input w-full" placeholder="提交方式或地点" value={ddlForm.location} onChange={(e) => setDdlForm({ ...ddlForm, location: e.target.value })} />
            <button type="submit" className="hust-btn-primary w-full py-2 text-sm cursor-pointer">写入统一时间流</button>
          </form>
        </div>
      )}

      {/* 4. GPA 成绩分析 */}
      {subTab === 'gpa' && gpaData && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="hust-card p-6">
              <div className="text-xs text-[var(--text-muted)]">华中大 4.0 加权 GPA</div>
              <div className="text-4xl hust-num text-[var(--hust-blue)] mt-1">{gpaData.summary.gpa}</div>
            </div>
            <div className="hust-card p-6">
              <div className="text-xs text-[var(--text-muted)]">加权平均分</div>
              <div className="text-4xl hust-num text-emerald-600 mt-1">{gpaData.summary.weightedAvgScore}</div>
            </div>
            <div className="hust-card p-6">
              <div className="text-xs text-[var(--text-muted)]">已统计总学分</div>
              <div className="text-4xl hust-num text-amber-500 mt-1">{gpaData.summary.totalCredits}</div>
            </div>
          </div>

          <div className="hust-card p-6">
            <h3 className="font-medium text-[15px] mb-4">各学期 GPA 趋势</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-end h-44">
              {gpaData.summary.semesterTrend.map((st: any) => (
                <div key={st.semester} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-xs font-bold text-[var(--hust-blue)]">{st.gpa}</span>
                  <div
                    className="w-12 rounded-t-xl hust-bar transition-all"
                    style={{ height: `${Math.max(20, (st.gpa / 4.0) * 110)}px` }}
                  />
                  <span className="text-xs font-medium">{st.semester}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="hust-card p-6 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-[var(--text-muted)] border-b border-[var(--border-color)]">
                <tr>
                  <th className="py-2">学期</th>
                  <th>课程代码</th>
                  <th>课程名称</th>
                  <th>学分</th>
                  <th>成绩</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {gpaData.grades.map((g: any) => (
                  <tr key={g.id}>
                    <td className="py-2.5 text-xs">{g.semester}</td>
                    <td className="font-mono text-xs">{g.courseCode}</td>
                    <td className="font-semibold">{g.courseName}</td>
                    <td>{g.credits}</td>
                    <td className="font-bold text-emerald-600">{g.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 课表适配器导入弹窗 */}
      {importOpen && (
        <div className="fixed inset-0 z-50 hust-scrim flex items-center justify-center p-4">
          <div className="hust-card w-full max-w-lg p-6 space-y-4">
            <h3 className="serif text-[22px] leading-snug">可插拔教务课表适配器（Adapter / Strategy Pattern）</h3>
            <p className="text-xs text-[var(--text-muted)]">
              支持通过不同策略适配器批量导入外部课表，自动关联华科教学楼节点并参与冲突/跨区预警。
            </p>
            <div className="flex gap-2">
              {(['hust_text', 'json', 'ics'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setImportFormat(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    importFormat === f ? 'hust-active' : 'bg-[var(--surface-subtle)]'
                  }`}
                >
                  {f === 'hust_text' ? '华科文本行' : f.toUpperCase()}
                </button>
              ))}
            </div>
            <textarea rows={5} className="hust-input w-full font-mono text-xs" value={importPayload} onChange={(e) => setImportPayload(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button onClick={() => setImportOpen(false)} className="px-4 py-2 rounded-xl text-xs bg-[var(--surface-subtle)] cursor-pointer">取消</button>
              <button onClick={handleImport} className="hust-btn-primary px-4 py-2 text-xs cursor-pointer">执行解析并导入</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
