import React, { useEffect, useState, useCallback } from 'react';
import { Building2, Bus, CreditCard, Heart, Shirt, Utensils, Zap } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';

export const LifeView: React.FC = () => {
  const { notify } = useAuth();
  const [canteens, setCanteens] = useState<any[]>([]);
  const [classrooms, setClassrooms] = useState<any[]>([]);
  const [slotFilter, setSlotFilter] = useState<number>(3);
  const [cardData, setCardData] = useState<any>(null);
  const [dormData, setDormData] = useState<any>(null);
  const [shuttles, setShuttles] = useState<any[]>([]);
  const [laundry, setLaundry] = useState<any[]>([]);

  const load = useCallback(async () => {
    const [ct, cr, cd, dm, sh, ld] = await Promise.all([
      api.get<{ canteens: any[] }>('/api/life/canteens'),
      api.get<{ classrooms: any[] }>(`/api/life/classrooms?slot=${slotFilter}`),
      api.get('/api/life/card'),
      api.get('/api/life/dorm'),
      api.get<{ shuttles: any[] }>('/api/life/shuttles'),
      api.get<{ machines: any[] }>('/api/life/laundry'),
    ]);
    setCanteens(ct.canteens);
    setClassrooms(cr.classrooms);
    setCardData(cd);
    setDormData(dm);
    setShuttles(sh.shuttles);
    setLaundry(ld.machines);
  }, [slotFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const topupCard = async (amount: number) => {
    await api.post('/api/life/card/topup', { amount });
    notify(`校园卡模拟充值 ¥${amount} 成功！`, 'success');
    await load();
  };

  const rechargeDorm = async (amount: number) => {
    const res = await api.post<any>('/api/life/dorm/recharge', { amount });
    notify(`宿舍购电成功：已增加 ${res.kwhAdded} 度电`, 'success');
    await load();
  };

  return (
    <div className="space-y-6">
      {/* 1. 华科“美食帝国”食堂与菜谱（借鉴 TUM eat-api + Cornell Eatery + DanXi） */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="serif text-[28px] flex items-center gap-2.5">
            <Utensils className="h-5 w-5 text-[var(--hust-forest)]" strokeWidth={1.7} /> 今天吃什么
          </h2>
          <span className="text-[12.5px] text-[var(--text-muted)]">百景园 · 韵苑 · 东一 · 西一</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {canteens.map((ct) => (
            <div key={ct.id} className="hust-card p-6 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="serif text-[22px] leading-snug">{ct.name}</h3>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-semibold">{ct.status}</span>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">{ct.zone} · 营业 {ct.openHours} · 评分 ★ {ct.rating}</div>
                </div>
                <div className="text-right">
                  <div className={`text-sm font-semibold ${ct.crowdLevel > 75 ? 'text-red-500' : 'text-emerald-600'}`}>
                    拥挤度 {ct.crowdLevel}%
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">{ct.crowdLevel > 75 ? '高峰排队' : '就餐舒适'}</div>
                </div>
              </div>

              <div className="space-y-2">
                {ct.menus.map((m: any) => (
                  <div key={m.id} className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="font-semibold">{m.dishName} <span className="text-[var(--text-muted)] font-normal">({m.stallName})</span></div>
                      <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{m.mealPeriod} · {m.tags.join(' / ')}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-bold text-rose-600">¥{m.price}</span>
                      <button
                        onClick={async () => {
                          await api.post(`/api/life/menus/${m.id}/like`);
                          await load();
                        }}
                        className="flex items-center gap-1 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        <Heart className="h-3.5 w-3.5" /> {m.likes}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. 校园卡、宿舍电费、校内小白 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 校园卡 */}
        <div className="hust-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-[15px] flex items-center gap-1.5">
              <CreditCard className="h-4 w-4 text-[var(--hust-blue)]" /> 华科一卡通
            </h3>
            <div className="flex gap-1.5">
              {[50, 100].map((v) => (
                <button key={v} onClick={() => topupCard(v)} className="px-2.5 py-1 rounded-lg hust-active text-xs font-semibold cursor-pointer">
                  +¥{v}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl hust-gradient p-4 text-white">
            <div className="text-[11px] opacity-80">电子校园卡 · {cardData?.card?.card_no}</div>
            <div className="text-3xl hust-num mt-1">¥{Number(cardData?.card?.balance ?? 0).toFixed(2)}</div>
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {(cardData?.transactions ?? []).slice(0, 6).map((t: any) => (
              <div key={t.id} className="flex justify-between text-xs py-1 border-b border-[var(--border-color)]/60">
                <span className="truncate">{t.merchant}</span>
                <span className={`font-mono font-bold ${t.amount > 0 ? 'text-emerald-600' : ''}`}>
                  {t.amount > 0 ? `+${t.amount}` : t.amount}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 宿舍水电与洗衣房 */}
        <div className="hust-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-[15px] flex items-center gap-1.5">
              <Zap className="h-4 w-4 text-amber-500" /> 宿舍水电与洗衣房
            </h3>
            <button onClick={() => rechargeDorm(50)} className="px-2.5 py-1 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition text-xs font-medium cursor-pointer">
              购电 ¥50
            </button>
          </div>
          <div className="rounded-xl bg-[var(--surface-subtle)] p-3.5 grid grid-cols-2 gap-2 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">{dormData?.dorm?.dorm_building} {dormData?.dorm?.room_no}室</div>
              <div className="text-2xl hust-num text-amber-500 mt-0.5">{dormData?.dorm?.electricity_kwh} 度</div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">预计剩余可用</div>
              <div className="text-2xl hust-num text-emerald-600 mt-0.5">{dormData?.estimatedDays} 天</div>
            </div>
          </div>
          <div className="text-xs font-semibold flex items-center gap-1.5 pt-1">
            <Shirt className="h-3.5 w-3.5 text-sky-500" /> 宿舍洗衣机实时状态
          </div>
          <div className="space-y-1.5">
            {laundry.map((m) => (
              <div key={m.id} className="flex justify-between items-center text-xs bg-[var(--surface-subtle)] px-3 py-1.5 rounded-lg">
                <span>{m.building} · {m.machine_no}</span>
                <span className={`font-bold ${m.status === '空闲' ? 'text-emerald-600' : 'text-amber-500'}`}>
                  {m.status === '空闲' ? '立即可用' : `剩 ${m.remaining_minutes} 分钟`}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 校内小白校车 */}
        <div className="hust-card p-6 space-y-3">
          <h3 className="font-medium text-[15px] flex items-center gap-1.5">
            <Bus className="h-4 w-4 text-sky-500" /> 校内小白 / 班车实时时刻
          </h3>
          <div className="space-y-2.5">
            {shuttles.map((s) => (
              <div key={s.id} className="rounded-xl bg-[var(--surface-subtle)] p-3 text-xs space-y-1">
                <div className="flex justify-between items-center font-bold">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 text-sky-600 dark:text-sky-400">{s.nextInMin} 分钟后</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{s.stops.join(' → ')}</div>
                <div className="text-[10px] text-[var(--text-muted)]">首末班 {s.firstBus}-{s.lastBus} · 约每 {s.intervalMinutes} 分钟 · {s.fare}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. 教学楼空教室查询 */}
      <section className="hust-card p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium text-[15px] flex items-center gap-1.5">
            <Building2 className="h-4 w-4 text-[var(--hust-blue)]" /> 实时空教室速查（东九 · 西十二 · 东十二 · 南一楼）
          </h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-[var(--text-muted)]">筛选空闲节次：</span>
            {[1, 3, 5, 7, 9, 11].map((s) => (
              <button
                key={s}
                onClick={() => setSlotFilter(s)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                  slotFilter === s ? 'hust-active' : 'bg-[var(--surface-subtle)]'
                }`}
              >
                第{s}-{s + 1}节
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {classrooms.map((rm) => (
            <div key={rm.id} className="rounded-xl border border-[var(--border-color)] p-3.5 flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">{rm.buildingName} {rm.roomCode}</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">
                  座位数 {rm.seats} · {rm.hasAc ? '有空调' : '无空调'} · {rm.hasOutlets ? '电源插座充足' : '少量插座'}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 text-xs font-bold">空闲</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
