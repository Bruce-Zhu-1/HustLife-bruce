import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  DoorOpen,
  Utensils,
  Map as MapIcon,
  MessageCircleHeart,
  ShoppingBag,
  Users,
  Bell,
  MessageSquare,
  Moon,
  Sun,
  LogOut,
  ShieldCheck,
  BookOpenText,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { ROLE_LABELS, type UserRole } from '@hustlife/shared';
import { useAuth } from '../store/AuthContext';
import { HustEmblem } from './HustEmblem';
import { api } from '../lib/api';
import { tone } from '../lib/tone';

export type NavKey =
  | 'dashboard'
  | 'academic'
  | 'booking'
  | 'life'
  | 'map'
  | 'community'
  | 'market'
  | 'clubs';

type NavItem = {
  key: NavKey;
  label: string;
  en: string;
  title: string;
  intro: string;
  group: '日常' | '喻园';
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
};

/* 每个页面的标题沿用 craft 的“两段式”文案：一句名字，一句温和的说明 */
const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: '今日', en: 'Today', title: '今日', intro: '', group: '日常', icon: LayoutDashboard },
  { key: 'academic', label: '学业', en: 'Studies', title: '课表、评课与成绩', intro: '一周的课、每一个截止日期和四年的成绩，都安放在这一页。', group: '日常', icon: CalendarDays },
  { key: 'booking', label: '自习', en: 'Spaces', title: '找一间安静的屋子', intro: '主图、老图、启明与东九研讨室，按小时预约，到场签到。', group: '日常', icon: DoorOpen },
  { key: 'life', label: '生活', en: 'Living', title: '吃饭、坐车、交电费', intro: '百景园的菜单、校内小白的班次、宿舍的电量，一眼看完。', group: '日常', icon: Utensils },
  { key: 'map', label: '地图', en: 'Campus', title: '在喻园里走路', intro: '从南大门到韵苑，避开绝望坡，也可以沿着梧桐林荫走。', group: '喻园', icon: MapIcon },
  { key: 'community', label: '树洞', en: 'Treehole', title: '说点心里话', intro: '匿名的树洞，和一份认真的课程小组互评。', group: '喻园', icon: MessageCircleHeart },
  { key: 'market', label: '集市', en: 'Market', title: '旧物、失物与跑腿', intro: '把用不上的东西交给下一个需要它的人。', group: '喻园', icon: ShoppingBag },
  { key: 'clubs', label: '社团', en: 'Clubs', title: '社团与活动', intro: '联创、冰岩、Dian 与森林音乐社，招新和活动都在这里。', group: '喻园', icon: Users },
];

export const Layout: React.FC<{
  active: NavKey;
  onNavigate: (key: NavKey) => void;
  onOpenChat: () => void;
  children: React.ReactNode;
}> = ({ active, onNavigate, onOpenChat, children }) => {
  const { user, wsConnected, onlineCount, unreadCount, switchRoleSso, logout, darkMode, toggleDarkMode, refreshMe, toasts } = useAuth();
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; body: string; read: number; created_at: string }>>([]);
  const notifRef = useRef<HTMLDivElement>(null);
  const current = NAV_ITEMS.find((i) => i.key === active)!;

  useEffect(() => {
    if (!notifOpen) return;
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [notifOpen]);

  const toggleNotif = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) {
      try {
        const res = await api.get<{ notifications: typeof notifications }>('/api/auth/notifications');
        setNotifications(res.notifications);
      } catch {
        // ignore
      }
    }
  };

  const markAllRead = async () => {
    await api.post('/api/auth/notifications/all/read');
    setNotifications((prev) => prev.map((n) => ({ ...n, read: 1 })));
    await refreshMe();
  };

  const go = (key: NavKey) => {
    onNavigate(key);
    setMoreOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen">
      {/* ───────── 左侧栏：纸面上的一列目录 ───────── */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[248px] flex-col px-4 py-5 z-30">
        <button onClick={() => go('dashboard')} className="flex items-center gap-3 px-2 cursor-pointer text-left">
          <HustEmblem size={34} />
          <div className="leading-none">
            <div className="serif text-[22px] tracking-tight">HustLife</div>
            <div className="text-[11px] text-[var(--text-muted)] mt-1 tracking-wide">华中大 · 校脉</div>
          </div>
        </button>

        <nav className="mt-9 flex-1 overflow-y-auto space-y-7">
          {(['日常', '喻园'] as const).map((group) => (
            <div key={group}>
              <div className="eyebrow px-3 mb-2">{group}</div>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                  const Icon = item.icon;
                  const isActive = active === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => go(item.key)}
                      data-active={isActive}
                      className={`group w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-[14px] transition-all duration-300 cursor-pointer ${
                        isActive
                          ? 'bg-[var(--surface-card)] text-[var(--text-main)] font-medium shadow-[var(--card-shadow)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon className={`h-[17px] w-[17px] shrink-0 transition-colors ${isActive ? 'text-[var(--text-main)]' : ''}`} strokeWidth={1.7} />
                      <span className="flex-1">{item.label}</span>
                      <span className={`text-[10.5px] tracking-wide transition-opacity ${isActive ? 'opacity-60' : 'opacity-0 group-hover:opacity-50'}`}>
                        {item.en}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* 底部：状态与本人 */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-3 text-[11.5px] text-[var(--text-muted)]">
            <span className="flex items-center gap-2">
              <span className="relative flex h-1.5 w-1.5">
                {wsConnected && <span className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-60" />}
                <span className={`relative h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-amber-400'}`} />
              </span>
              {wsConnected ? `${onlineCount} 人在线` : import.meta.env.VITE_CLOUD_POLLING === '1' ? '云端模式' : '本地模式'}
            </span>
            <a href="/docs" target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[var(--text-main)] transition-colors">
              <BookOpenText className="h-3 w-3" /> API
            </a>
          </div>
          {user && (
            <div className="hust-card p-2.5 flex items-center gap-2.5 rounded-2xl">
              <div
                className="h-9 w-9 rounded-full flex items-center justify-center text-white text-sm serif shrink-0"
                style={{ backgroundColor: tone(user.avatarColor) }}
              >
                {user.name.slice(0, 1)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium truncate">{user.name}</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">{user.major}</div>
              </div>
              <button onClick={logout} title="退出登录" className="hust-icon-btn h-8 w-8 text-[var(--text-muted)] hover:text-red-600 cursor-pointer">
                <LogOut className="h-[15px] w-[15px]" strokeWidth={1.7} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ───────── 主区域 ───────── */}
      <div className="lg:pl-[248px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 px-4 lg:px-10 pt-3">
          <div className="glass rounded-full flex items-center justify-between gap-3 pl-3 pr-2 py-1.5 max-w-[1240px] mx-auto">
            <div className="flex items-center gap-2.5 min-w-0 text-[13px]">
              <div className="lg:hidden">
                <HustEmblem size={28} />
              </div>
              <span className="hidden sm:inline text-[var(--text-muted)]">HustLife</span>
              <span className="hidden sm:inline text-[var(--text-muted)] opacity-50">/</span>
              <span className="font-medium truncate">{current.label}</span>
            </div>

            <div className="flex items-center gap-1">
              {user && (
                <label className="hidden md:flex items-center gap-1.5 hust-chip mr-1 cursor-pointer" title="一键切换 RBAC 角色（演示）">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--hust-forest)]" strokeWidth={1.8} />
                  <select
                    value={user.role}
                    onChange={(e) => switchRoleSso(e.target.value as UserRole)}
                    className="bg-transparent text-[12px] font-medium text-[var(--text-main)] outline-none cursor-pointer"
                  >
                    {(['student', 'club_lead', 'advisor', 'admin'] as UserRole[]).map((r) => (
                      <option key={r} value={r} className="text-slate-900">
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <button onClick={onOpenChat} className="hust-icon-btn cursor-pointer" title="私信">
                <MessageSquare className="h-[17px] w-[17px]" strokeWidth={1.7} />
              </button>

              <div className="relative" ref={notifRef}>
                <button onClick={toggleNotif} className="hust-icon-btn relative cursor-pointer" title="通知">
                  <Bell className="h-[17px] w-[17px]" strokeWidth={1.7} />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[9.5px] font-medium flex items-center justify-center ring-2 ring-[var(--surface-card)]">
                      {unreadCount}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="glass absolute right-0 mt-3 w-[340px] rounded-3xl p-2 z-40 animate-rise">
                    <div className="flex items-center justify-between px-3 pt-2 pb-3">
                      <span className="serif text-xl">通知</span>
                      <button onClick={markAllRead} className="text-[12px] text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer">
                        全部标为已读
                      </button>
                    </div>
                    <div className="max-h-80 overflow-y-auto space-y-1">
                      {notifications.length === 0 && (
                        <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">一切安好，暂时没有新消息。</div>
                      )}
                      {notifications.map((n) => (
                        <div key={n.id} className={`rounded-2xl px-3 py-2.5 bg-[var(--surface-card)]/70 ${n.read ? 'opacity-55' : ''}`}>
                          <div className="flex items-center gap-2 text-[13px] font-medium">
                            {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-[var(--hust-blue)] shrink-0" />}
                            {n.title}
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] mt-0.5 leading-relaxed">{n.body}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button onClick={toggleDarkMode} className="hust-icon-btn cursor-pointer" title="切换深浅色">
                {darkMode ? <Sun className="h-[17px] w-[17px]" strokeWidth={1.7} /> : <Moon className="h-[17px] w-[17px]" strokeWidth={1.7} />}
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-10 pt-8 lg:pt-12 pb-32 lg:pb-20 w-full max-w-[1240px] mx-auto">
          {active !== 'dashboard' && (
            <div key={active} className="mb-9 lg:mb-11 animate-rise">
              <div className="eyebrow">{current.en} · {current.label}</div>
              <h1 className="display text-[38px] sm:text-[48px] mt-3">{current.title}</h1>
              <p className="mt-3 text-[15px] text-[var(--text-muted)] max-w-xl leading-relaxed">{current.intro}</p>
            </div>
          )}
          <div key={`page-${active}`} className="animate-rise">
            {children}
          </div>
        </main>
      </div>

      {/* ───────── 移动端：悬浮玻璃胶囊导航 ───────── */}
      <nav className="lg:hidden fixed bottom-4 inset-x-4 z-30 glass rounded-full grid grid-cols-5 p-1.5">
        {[...NAV_ITEMS.slice(0, 4)].map((item) => {
          const Icon = item.icon;
          const isActive = active === item.key;
          return (
            <button
              key={item.key}
              onClick={() => go(item.key)}
              className={`flex flex-col items-center gap-0.5 py-1.5 rounded-full transition ${
                isActive ? 'bg-[var(--surface-card)] text-[var(--text-main)] shadow-[var(--card-shadow)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
              <span className="text-[10.5px]">{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className={`flex flex-col items-center gap-0.5 py-1.5 rounded-full transition ${
            NAV_ITEMS.slice(4).some((i) => i.key === active) ? 'bg-[var(--surface-card)] text-[var(--text-main)] shadow-[var(--card-shadow)]' : 'text-[var(--text-muted)]'
          }`}
        >
          <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.7} />
          <span className="text-[10.5px]">更多</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-40 hust-scrim flex items-end" onClick={() => setMoreOpen(false)}>
          <div className="w-full bg-[var(--surface-bg)] rounded-t-[28px] p-5 pb-8 animate-rise" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <span className="serif text-2xl">喻园</span>
              <button onClick={() => setMoreOpen(false)} className="hust-icon-btn cursor-pointer">
                <X className="h-5 w-5" strokeWidth={1.7} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.slice(4).map((item) => {
                const Icon = item.icon;
                return (
                  <button key={item.key} onClick={() => go(item.key)} className="hust-card p-4 text-left cursor-pointer">
                    <Icon className="h-5 w-5 text-[var(--text-muted)]" strokeWidth={1.6} />
                    <div className="mt-3 text-[15px] font-medium">{item.label}</div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">{item.en}</div>
                  </button>
                );
              })}
            </div>
            {user && (
              <button onClick={logout} className="mt-4 w-full text-[13px] text-[var(--text-muted)] py-2 cursor-pointer">
                退出登录
              </button>
            )}
          </div>
        </div>
      )}

      {/* 全局 Toast：纸片 + 色点 */}
      <div className="fixed bottom-24 lg:bottom-6 right-4 lg:right-6 z-50 space-y-2 max-w-sm">
        {toasts.map((t) => (
          <div key={t.id} className="glass rounded-2xl pl-3.5 pr-4 py-3 text-[13px] flex items-start gap-2.5 animate-rise">
            <span
              className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                t.type === 'error' ? 'bg-red-600' : t.type === 'success' ? 'bg-emerald-600' : 'bg-[var(--hust-blue)]'
              }`}
            />
            <span className="leading-relaxed">{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
