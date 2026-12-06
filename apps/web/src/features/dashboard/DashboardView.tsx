import React, { useEffect, useState, useCallback } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bus,
  CalendarClock,
  Check,
  CreditCard,
  DoorOpen,
  Eye,
  EyeOff,
  Flame,
  Heart,
  MessageCircle,
  ShoppingBag,
  SlidersHorizontal,
  Utensils,
} from 'lucide-react';
import { api, cachedGet } from '../../lib/api';
import { tone } from '../../lib/tone';
import { useAuth } from '../../store/AuthContext';
import type { NavKey } from '../../components/Layout';
import { Landscape } from '../../components/Landscape';

interface CardPref {
  cardId: string;
  visible: boolean;
  order: number;
}

type IconType = React.ComponentType<{ className?: string; strokeWidth?: number }>;

const CARD_META: Record<string, { title: string; en: string; nav: NavKey; icon: IconType; accent: string }> = {
  today_schedule: { title: '今天的课', en: 'Classes', nav: 'academic', icon: CalendarClock, accent: '#2f5b86' },
  deadlines: { title: '临近的截止日期', en: 'Deadlines', nav: 'academic', icon: AlertTriangle, accent: '#b25620' },
  canteens: { title: '食堂此刻', en: 'Canteens', nav: 'life', icon: Utensils, accent: '#3f8850' },
  shuttle: { title: '校内小白', en: 'Shuttle', nav: 'life', icon: Bus, accent: '#427e8a' },
  campus_card: { title: '校园卡与电费', en: 'Wallet', nav: 'life', icon: CreditCard, accent: '#6b5fb0' },
  study_booking: { title: '我的研讨室', en: 'Rooms', nav: 'booking', icon: DoorOpen, accent: '#3f7a6e' },
  treehole_hot: { title: '树洞里在聊', en: 'Treehole', nav: 'community', icon: Flame, accent: '#a5506a' },
  market_picks: { title: '集市新到', en: 'Market', nav: 'market', icon: ShoppingBag, accent: '#987e1b' },
};

function greeting(d: Date) {
  const h = d.getHours();
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 13) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function crowdTone(level: number) {
  if (level > 75) return { color: '#bb433a', label: '排队中' };
  if (level > 55) return { color: '#b88a2c', label: '略忙' };
  return { color: '#3f8850', label: '舒适' };
}

export const DashboardView: React.FC<{ onNavigate: (key: NavKey) => void }> = ({ onNavigate }) => {
  const { user, notify, darkMode } = useAuth();
  const [data, setData] = useState<any>(null);
  const [prefs, setPrefs] = useState<CardPref[]>([]);
  const [customizing, setCustomizing] = useState(false);
  const [offlineBanner, setOfflineBanner] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await cachedGet<any>('/api/dashboard', `dashboard_${user?.id}`);
      setData(res.data);
      setOfflineBanner(res.fromCache);
      setPrefs([...(res.data.cardPrefs ?? [])].sort((a: CardPref, b: CardPref) => a.order - b.order));
    } catch (err) {
      notify(err instanceof Error ? err.message : '加载工作台失败', 'error');
    }
  }, [user?.id, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const savePrefs = async (next: CardPref[]) => {
    const normalized = next.map((c, idx) => ({ ...c, order: idx }));
    setPrefs(normalized);
    try {
      await api.put('/api/dashboard/prefs', { cards: normalized });
      notify('首页布局已保存', 'success');
    } catch {
      notify('保存布局失败', 'error');
    }
  };

  const toggleCard = (cardId: string) => {
    savePrefs(prefs.map((p) => (p.cardId === cardId ? { ...p, visible: !p.visible } : p)));
  };

  const moveCard = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= prefs.length) return;
    const copy = [...prefs];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    savePrefs(copy);
  };

  if (!data) {
    return (
      <div className="py-32 text-center">
        <div className="serif text-2xl text-[var(--text-muted)] animate-pulse">正在铺开今天…</div>
      </div>
    );
  }

  const now = new Date();
  const dateLine = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
  const schedule = data.cards?.today_schedule?.data;
  const rushWarnings = schedule?.rushWarnings ?? [];
  const deadlines: any[] = data.cards?.deadlines?.data ?? [];
  const wallet = data.cards?.campus_card?.data;
  const nextShuttle = (data.cards?.shuttle?.data ?? [])[0];
  const classCount = schedule?.showingFallbackMonday ? 0 : (schedule?.todaySlots ?? []).length;
  const displayName = user?.name ?? '';

  const glance = [
    { label: '今天的课', value: classCount, unit: '节', nav: 'academic' as NavKey },
    { label: '截止日期', value: deadlines.length, unit: '项', nav: 'academic' as NavKey },
    { label: '校园卡', value: wallet ? `¥${Number(wallet.card?.balance ?? 0).toFixed(0)}` : '—', unit: '', nav: 'life' as NavKey },
    { label: '下一班小白', value: nextShuttle ? nextShuttle.nextInMin : '—', unit: nextShuttle ? '分钟' : '', nav: 'life' as NavKey },
  ];

  return (
    <div className="space-y-10">
      {/* ───────── 问候：一页杂志的开头 ───────── */}
      <section className="flex flex-col md:flex-row md:items-end md:justify-between gap-6">
        <div>
          <div className="eyebrow">{dateLine} · {user?.college}</div>
          <h1 className="display text-[44px] sm:text-[60px] mt-3">
            {greeting(now)}，<span className="text-[var(--text-muted)]">{displayName}</span>。
          </h1>
          <p className="mt-3 text-[15.5px] text-[var(--text-muted)] max-w-lg leading-relaxed">
            {classCount > 0 ? `今天有 ${classCount} 节课` : '今天没有排课'}
            {deadlines.length > 0 ? `，${deadlines.length} 件事在等一个截止日期` : ''}。慢慢来，一件一件做。
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button onClick={() => setCustomizing((v) => !v)} className="hust-btn-ghost px-4 py-2.5 text-[13px] cursor-pointer">
            {customizing ? <Check className="h-4 w-4" strokeWidth={1.8} /> : <SlidersHorizontal className="h-4 w-4" strokeWidth={1.8} />}
            {customizing ? '完成' : '编排'}
          </button>
          <button onClick={() => onNavigate('map')} className="hust-btn-primary px-5 py-2.5 text-[13px] cursor-pointer">
            打开地图 <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* ───────── 山景横幅 + 四个一眼可见的数字 ───────── */}
      <section className="relative rounded-3xl overflow-hidden shadow-[var(--card-shadow)]">
        <Landscape className="absolute inset-0 h-full w-full" tone={darkMode ? 'dusk' : 'dawn'} />
        <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-2.5 p-3 sm:p-4 pt-28 sm:pt-40">
          {glance.map((g) => (
            <button
              key={g.label}
              onClick={() => onNavigate(g.nav)}
              className="glass rounded-2xl px-4 py-3.5 text-left cursor-pointer transition-transform duration-300 hover:-translate-y-0.5"
            >
              <div className="text-[12px] text-[var(--text-muted)]">{g.label}</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="hust-num text-[30px]">{g.value}</span>
                {g.unit && <span className="text-[12px] text-[var(--text-muted)]">{g.unit}</span>}
              </div>
            </button>
          ))}
        </div>
      </section>

      {offlineBanner && (
        <div className="hust-chip">当前显示的是本地缓存的最近一次快照（离线模式）。</div>
      )}

      {/* 华科特色：跨区奔袭提醒 */}
      {rushWarnings.length > 0 && (
        <section className="hust-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <span className="h-10 w-10 rounded-full flex items-center justify-center shrink-0 bg-red-600/10 text-red-600">
            <AlertTriangle className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="serif text-[20px]">课间来得及吗？</div>
            {rushWarnings.map((w: any, i: number) => (
              <p key={i} className="mt-1 text-[13.5px] text-[var(--text-muted)] leading-relaxed">{w.message}</p>
            ))}
          </div>
          <button onClick={() => onNavigate('map')} className="hust-btn-ghost px-4 py-2 text-[13px] shrink-0 cursor-pointer">
            规划路线 <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      )}

      {/* 卡片编排 */}
      {customizing && (
        <section className="hust-card p-5 animate-rise">
          <div className="flex items-baseline justify-between mb-4">
            <div className="serif text-[22px]">编排你的首页</div>
            <div className="text-[12px] text-[var(--text-muted)]">显示、隐藏与排序会立刻保存</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {prefs.map((p, idx) => {
              const meta = CARD_META[p.cardId];
              return (
                <div
                  key={p.cardId}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13px] bg-[var(--surface-subtle)] transition-opacity ${p.visible ? '' : 'opacity-45'}`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: meta?.accent }} />
                    {meta?.title ?? p.cardId}
                  </span>
                  <div className="flex items-center text-[var(--text-muted)]">
                    <button onClick={() => moveCard(idx, -1)} className="p-1 rounded-md hover:text-[var(--text-main)] cursor-pointer" title="上移">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => moveCard(idx, 1)} className="p-1 rounded-md hover:text-[var(--text-main)] cursor-pointer" title="下移">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => toggleCard(p.cardId)} className="p-1 rounded-md hover:text-[var(--text-main)] cursor-pointer" title="显示 / 隐藏">
                      {p.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ───────── 卡片：错落的纸片 ───────── */}
      <section className="columns-1 md:columns-2 xl:columns-3 gap-5 [&>*]:mb-5 stagger">
        {prefs
          .filter((p) => p.visible)
          .map((p) => {
            const meta = CARD_META[p.cardId];
            if (!meta) return null;
            const Icon = meta.icon;
            const payload = data.cards?.[p.cardId]?.data;

            return (
              <article key={p.cardId} className="hust-card hust-card-lift p-6 break-inside-avoid group">
                <header className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-8 w-8 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: `color-mix(in oklab, ${meta.accent} 12%, transparent)`, color: meta.accent }}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.8} />
                    </span>
                    <div className="leading-tight">
                      <h3 className="text-[14.5px] font-medium">{meta.title}</h3>
                      <div className="text-[11px] text-[var(--text-muted)] tracking-wide">{meta.en}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => onNavigate(meta.nav)}
                    className="hust-icon-btn h-8 w-8 text-[var(--text-muted)] opacity-60 group-hover:opacity-100 cursor-pointer"
                    title="查看详情"
                  >
                    <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </header>

                {/* 1. 今日课表 */}
                {p.cardId === 'today_schedule' && payload && (
                  <div>
                    {payload.showingFallbackMonday && (
                      <div className="text-[12px] text-[var(--text-muted)] mb-3">今天没有课，先看看周一：</div>
                    )}
                    <ol className="relative space-y-4 pl-4 before:absolute before:left-[3px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-[var(--border-color)]">
                      {(payload.todaySlots ?? []).slice(0, 4).map((s: any) => (
                        <li key={s.id} className="relative">
                          <span className="absolute -left-4 top-1.5 h-[7px] w-[7px] rounded-full ring-2 ring-[var(--surface-card)]" style={{ backgroundColor: tone(s.color) }} />
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="text-[14px] font-medium truncate">{s.courseName}</div>
                            <span className="text-[11.5px] font-mono text-[var(--text-muted)] shrink-0">{s.startSlot}–{s.endSlot} 节</span>
                          </div>
                          <div className="text-[12.5px] text-[var(--text-muted)] mt-0.5">
                            {s.buildingName} {s.roomCode} · {s.teacher}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {/* 2. DDL */}
                {p.cardId === 'deadlines' && (
                  <div className="hust-divide">
                    {(payload ?? []).length === 0 && <Empty text="没有迫在眉睫的事，好好休息。" />}
                    {(payload ?? []).map((d: any) => (
                      <div key={d.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[14px] truncate">{d.title}</div>
                          <div className="text-[12px] text-[var(--text-muted)] font-mono mt-0.5">{String(d.due_at).replace('T', ' ').slice(5, 16)}</div>
                        </div>
                        {d.priority === 'high' && <span className="hust-chip !text-red-600 shrink-0">紧急</span>}
                      </div>
                    ))}
                  </div>
                )}

                {/* 3. 食堂拥挤度 */}
                {p.cardId === 'canteens' && (
                  <div className="space-y-3.5">
                    {(payload ?? []).map((c: any) => {
                      const t = crowdTone(c.crowdLevel);
                      return (
                        <div key={c.id}>
                          <div className="flex justify-between items-baseline text-[13.5px]">
                            <span>
                              {c.name} <span className="text-[12px] text-[var(--text-muted)]">{c.zone}</span>
                            </span>
                            <span className="text-[12px]" style={{ color: t.color }}>
                              {t.label} · {c.crowdLevel}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${c.crowdLevel}%`, backgroundColor: t.color }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 4. 校内小白 */}
                {p.cardId === 'shuttle' && (
                  <div className="hust-divide">
                    {(payload ?? []).slice(0, 3).map((s: any) => (
                      <div key={s.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[14px] truncate">{s.name}</div>
                          <div className="text-[12px] text-[var(--text-muted)] truncate mt-0.5">{s.stops.join(' → ')}</div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="hust-num text-[24px]">{s.nextInMin}</span>
                          <span className="text-[11px] text-[var(--text-muted)] ml-0.5">分</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 5. 校园卡与宿舍电费 */}
                {p.cardId === 'campus_card' && payload && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
                      <div className="text-[12px] text-[var(--text-muted)]">校园卡余额</div>
                      <div className="hust-num text-[32px] mt-1">¥{Number(payload.card?.balance ?? 0).toFixed(2)}</div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono mt-1">No. {payload.card?.card_no}</div>
                    </div>
                    <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
                      <div className="text-[12px] text-[var(--text-muted)]">{payload.dorm?.dorm_building} 电量</div>
                      <div className="hust-num text-[32px] mt-1">
                        {payload.dorm?.electricity_kwh ?? 0}
                        <span className="text-[14px] text-[var(--text-muted)] ml-1">度</span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">{payload.dorm?.room_no} 室</div>
                    </div>
                  </div>
                )}

                {/* 6. 研讨室预约 */}
                {p.cardId === 'study_booking' && (
                  <div className="hust-divide">
                    {(payload ?? []).length === 0 ? (
                      <Empty text="还没有预约。主图研讨室这周还有空位。" />
                    ) : (
                      payload.map((b: any) => (
                        <div key={b.id} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex justify-between items-center">
                            <span className="text-[14px]">{b.room_name}</span>
                            <span className="font-mono text-[12px] tracking-widest px-2 py-0.5 rounded-md bg-[var(--surface-subtle)]">{b.check_in_code}</span>
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">
                            {b.booking_date} · {b.start_slot}:00–{b.end_slot}:00 · {b.purpose}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* 7. 树洞热帖 */}
                {p.cardId === 'treehole_hot' && (
                  <div className="hust-divide">
                    {(payload ?? []).slice(0, 3).map((post: any) => (
                      <div key={post.id} className="py-3 first:pt-0 last:pb-0">
                        <p className="serif text-[16.5px] leading-snug line-clamp-2">“{post.content}”</p>
                        <div className="flex items-center gap-3 mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                          <span className="font-mono">#{post.id}</span>
                          <span>{post.tag}</span>
                          <span className="flex items-center gap-1 ml-auto"><Heart className="h-3 w-3" /> {post.likes}</span>
                          <span className="flex items-center gap-1"><MessageCircle className="h-3 w-3" /> {post.comment_count}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 8. 二手精选 */}
                {p.cardId === 'market_picks' && (
                  <div className="hust-divide">
                    {(payload ?? []).slice(0, 3).map((m: any) => (
                      <div key={m.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[14px] truncate">{m.title}</div>
                          <div className="text-[12px] text-[var(--text-muted)] mt-0.5">{m.campus_zone} · {m.condition}</div>
                        </div>
                        <span className="hust-num text-[22px] shrink-0">¥{m.price}</span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
      </section>
    </div>
  );
};

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="py-6 text-center serif text-[15px] text-[var(--text-muted)]">{text}</div>
);
