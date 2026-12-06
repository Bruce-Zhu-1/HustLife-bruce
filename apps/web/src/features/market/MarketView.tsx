import React, { useEffect, useState, useCallback } from 'react';
import { Bike, MessageSquare, PackageSearch, Plus, Search, ShoppingBag, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';

export const MarketView: React.FC<{
  onStartChat: (peer: { id: string; name: string; contextType: string; contextId: string }) => void;
}> = ({ onStartChat }) => {
  const { user, notify } = useAuth();
  const [subTab, setSubTab] = useState<'items' | 'lostfound' | 'errands'>('items');
  const [items, setItems] = useState<any[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [lostFound, setLostFound] = useState<any[]>([]);
  const [errands, setErrands] = useState<any[]>([]);
  const [smartMatches, setSmartMatches] = useState<any[]>([]);

  const [itemForm, setItemForm] = useState({
    title: '',
    description: '',
    price: 35,
    category: '教材资料',
    campusZone: '韵苑',
    condition: '九成新',
  });
  const [lfForm, setLfForm] = useState({
    type: 'lost',
    title: '',
    description: '',
    location: '东九教学楼',
    contactHint: '站内私信',
    itemCategory: '校园卡',
  });
  const [errandForm, setErrandForm] = useState({
    title: '',
    description: '',
    pickupLocation: '韵苑菜鸟驿站',
    dropoffLocation: '东五楼门口',
    reward: 6,
    deadlineAt: '2026-12-02T20:00',
  });

  const loadItems = useCallback(async () => {
    const res = await api.get<{ items: any[] }>(`/api/market/items?q=${encodeURIComponent(searchQ)}`);
    setItems(res.items);
  }, [searchQ]);

  const loadOthers = useCallback(async () => {
    const [lf, er] = await Promise.all([
      api.get<{ posts: any[] }>('/api/market/lost-found'),
      api.get<{ tasks: any[] }>('/api/market/errands'),
    ]);
    setLostFound(lf.posts);
    setErrands(er.tasks);
  }, []);

  useEffect(() => {
    const t = setTimeout(loadItems, 120);
    return () => clearTimeout(t);
  }, [loadItems]);

  useEffect(() => {
    loadOthers();
  }, [loadOthers]);

  const publishItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/market/items', itemForm);
      setItemForm({ ...itemForm, title: '', description: '' });
      notify('闲置物品已发布！', 'success');
      await loadItems();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发布失败', 'error');
    }
  };

  const updateItemStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/api/market/items/${id}/status`, { status });
      notify(`交易状态已更新为 ${status}`, 'success');
      await loadItems();
    } catch (err) {
      notify(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const publishLostFound = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<any>('/api/market/lost-found', lfForm);
      setLfForm({ ...lfForm, title: '', description: '' });
      setSmartMatches(res.smartMatches ?? []);
      notify(res.smartMatches?.length > 0 ? `发布成功！系统自动为你匹配到 ${res.smartMatches.length} 条相关线索！` : '失物招领信息已发布', 'success');
      await loadOthers();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发布失败', 'error');
    }
  };

  const publishErrand = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/market/errands', errandForm);
      setErrandForm({ ...errandForm, title: '', description: '' });
      notify('校园跑腿任务已发布至大厅！', 'success');
      await loadOthers();
    } catch (err) {
      notify(err instanceof Error ? err.message : '发布失败', 'error');
    }
  };

  const updateErrandStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/api/market/errands/${id}/status`, { status });
      notify(`跑腿任务状态机流转：${status}`, 'success');
      await loadOthers();
    } catch (err) {
      notify(err instanceof Error ? err.message : '状态更新失败', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="hust-tabs">
        {[
          { id: 'items', label: '二手', icon: ShoppingBag },
          { id: 'lostfound', label: '失物招领', icon: PackageSearch },
          { id: 'errands', label: '跑腿', icon: Bike },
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

      {/* 1. 二手市场 */}
      {subTab === 'items' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            <div className="hust-card p-3.5 space-y-2">
              <div className="relative">
                <Search className="h-4 w-4 absolute left-3 top-3 text-[var(--text-muted)]" />
                <input
                  className="hust-input w-full pl-9"
                  placeholder="BM25 + 华科同义词语义搜索（试试输入：微积分 / 单车 / 考研 / 降噪）..."
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="text-[var(--text-muted)]">语义热搜体验：</span>
                {['微积分', '单车', '考研', '降噪', '机械键盘'].map((kw) => (
                  <button key={kw} onClick={() => setSearchQ(kw)} className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--ink)] hover:text-[var(--paper)] cursor-pointer">
                    {kw}
                  </button>
                ))}
                {searchQ && <button onClick={() => setSearchQ('')} className="text-rose-500 underline ml-1 cursor-pointer">清空</button>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {items.map((item) => (
                <div key={item.id} className="hust-card p-4 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] font-semibold">{item.category} · {item.campusZone}</span>
                      <span className={`font-bold ${item.status === 'AVAILABLE' ? 'text-emerald-600' : 'text-amber-600'}`}>{item.status}</span>
                    </div>
                    <h3 className="font-medium text-[15px] leading-snug">{item.title}</h3>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-3">{item.description}</p>
                    {item.matchedBy?.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.matchedBy.map((tag: string) => (
                          <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center gap-0.5">
                            <Sparkles className="h-2.5 w-2.5" /> {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
                    <div>
                      <span className="text-2xl hust-num text-rose-600">¥{item.price}</span>
                      {item.originalPrice && <span className="text-xs line-through text-[var(--text-muted)] ml-1.5">¥{item.originalPrice}</span>}
                      <div className="text-[10px] text-[var(--text-muted)]">卖家：{item.sellerName} · {item.condition}</div>
                    </div>
                    <div className="flex gap-1.5">
                      {item.sellerId !== user?.id && (
                        <button
                          onClick={() => onStartChat({ id: item.sellerId, name: item.sellerName, contextType: 'market', contextId: item.id })}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--ink)] hover:text-[var(--paper)] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> 私信
                        </button>
                      )}
                      {item.status === 'AVAILABLE' && (
                        <button onClick={() => updateItemStatus(item.id, 'RESERVED')} className="hust-btn-primary px-3 py-1.5 text-xs cursor-pointer">
                          预订
                        </button>
                      )}
                      {item.status === 'RESERVED' && (
                        <button onClick={() => updateItemStatus(item.id, 'SOLD')} className="px-3 py-1.5 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition text-xs font-medium cursor-pointer">
                          确认成交
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={publishItem} className="lg:col-span-4 hust-card p-6 space-y-3 h-fit sticky top-20">
            <h3 className="font-medium text-[15px] flex items-center gap-1.5"><Plus className="h-4 w-4 text-[var(--hust-blue)]" /> 发布校园闲置</h3>
            <input className="hust-input w-full" placeholder="标题（如：华科高数辅导书 / 山地车）" value={itemForm.title} onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })} required />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" className="hust-input w-full" placeholder="价格 ¥" value={itemForm.price} onChange={(e) => setItemForm({ ...itemForm, price: Number(e.target.value) })} required />
              <select className="hust-input w-full" value={itemForm.campusZone} onChange={(e) => setItemForm({ ...itemForm, campusZone: e.target.value })}>
                <option value="韵苑">韵苑</option>
                <option value="沁苑">沁苑</option>
                <option value="紫菘">紫菘</option>
                <option value="西区">西区</option>
                <option value="东九/主区">东九/主区</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select className="hust-input w-full" value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}>
                {['教材资料', '数码电子', '代步骑行', '生活日用', '运动健身', '其他'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select className="hust-input w-full" value={itemForm.condition} onChange={(e) => setItemForm({ ...itemForm, condition: e.target.value })}>
                {['全新', '九五新', '九成新', '八成新'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <textarea rows={3} className="hust-input w-full" placeholder="详细成色、交接地点说明..." value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} required />
            <button type="submit" className="hust-btn-primary w-full py-2 text-sm cursor-pointer">发布闲置物品</button>
          </form>
        </div>
      )}

      {/* 2. 失物招领 */}
      {subTab === 'lostfound' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-3">
            {smartMatches.length > 0 && (
              <div className="rounded-2xl bg-emerald-600/[0.06] border border-emerald-600/20 p-4 text-xs space-y-1.5">
                <div className="font-bold text-emerald-700 dark:text-emerald-300">语义引擎为您找到以下可能匹配的失物/招领线索：</div>
                {smartMatches.map((m) => (
                  <div key={m.id}>• [{m.type === 'found' ? '拾物招领' : '寻物启事'}] {m.title}（{m.location} · {m.contact_hint}）</div>
                ))}
              </div>
            )}
            {lostFound.map((p) => (
              <div key={p.id} className="hust-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`px-2 py-0.5 rounded-full font-bold ${p.type === 'lost' ? 'bg-red-500/15 text-red-600' : 'bg-emerald-500/15 text-emerald-600'}`}>
                      {p.type === 'lost' ? '寻物启事' : '拾物招领'}
                    </span>
                    <span className="font-bold text-sm">{p.title}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{p.description}</p>
                  <div className="text-[11px] text-[var(--text-muted)]">地点：{p.location} · 联系：{p.contact_hint} · 状态：{p.status}</div>
                </div>
                {p.status === 'OPEN' && (
                  <button
                    onClick={async () => { await api.patch(`/api/market/lost-found/${p.id}/resolve`); await loadOthers(); notify('已标记为归还/找到', 'success'); }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--surface-subtle)] text-xs font-semibold hover:bg-emerald-500/20 cursor-pointer"
                  >
                    标记已寻回
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={publishLostFound} className="lg:col-span-4 hust-card p-6 space-y-3 h-fit">
            <h3 className="font-medium text-[15px]">发布寻物 / 招领（自动智能线索匹配）</h3>
            <div className="grid grid-cols-2 gap-2">
              <select className="hust-input w-full" value={lfForm.type} onChange={(e) => setLfForm({ ...lfForm, type: e.target.value })}>
                <option value="lost">我丢东西了</option>
                <option value="found">我捡到东西</option>
              </select>
              <select className="hust-input w-full" value={lfForm.itemCategory} onChange={(e) => setLfForm({ ...lfForm, itemCategory: e.target.value })}>
                {['校园卡', '电子设备', '钥匙/雨伞', '书籍证件', '其他'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <input className="hust-input w-full" placeholder="物品简述（如：东九丢失蓝色校园卡）" value={lfForm.title} onChange={(e) => setLfForm({ ...lfForm, title: e.target.value })} required />
            <input className="hust-input w-full" placeholder="丢失/拾取地点" value={lfForm.location} onChange={(e) => setLfForm({ ...lfForm, location: e.target.value })} required />
            <input className="hust-input w-full" placeholder="联系方式或暂存点" value={lfForm.contactHint} onChange={(e) => setLfForm({ ...lfForm, contactHint: e.target.value })} required />
            <textarea rows={3} className="hust-input w-full" placeholder="特征描述..." value={lfForm.description} onChange={(e) => setLfForm({ ...lfForm, description: e.target.value })} required />
            <button type="submit" className="hust-btn-primary w-full py-2 text-sm cursor-pointer">发布并检索匹配线索</button>
          </form>
        </div>
      )}

      {/* 3. 校园跑腿大厅 */}
      {subTab === 'errands' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-3">
            {errands.map((task) => (
              <div key={task.id} className="hust-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-600">{task.status}</span>
                    <span className="font-bold text-sm">{task.title}</span>
                    <span className="text-sm font-semibold text-rose-600">赏金 ¥{task.reward}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{task.description}</p>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    取：{task.pickup_location} → 送：{task.dropoff_location} · 发单人：{task.requester_name}
                    {task.runner_name && ` · 接单侠：${task.runner_name}`}
                  </div>
                </div>

                <div className="flex gap-1.5">
                  {task.status === 'OPEN' && (
                    <button onClick={() => updateErrandStatus(task.id, 'ACCEPTED')} className="hust-btn-primary px-3 py-1.5 text-xs cursor-pointer">
                      立即接单
                    </button>
                  )}
                  {task.status === 'ACCEPTED' && (
                    <button onClick={() => updateErrandStatus(task.id, 'IN_DELIVERY')} className="px-3 py-1.5 rounded-full bg-sky-600/10 text-sky-700 dark:text-sky-300 hover:bg-sky-600/[0.16] transition text-xs font-medium cursor-pointer">
                      已取件配送中
                    </button>
                  )}
                  {task.status === 'IN_DELIVERY' && (
                    <button onClick={() => updateErrandStatus(task.id, 'COMPLETED')} className="px-3 py-1.5 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition text-xs font-medium cursor-pointer">
                      确认送达完成
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={publishErrand} className="lg:col-span-4 hust-card p-6 space-y-3 h-fit">
            <h3 className="font-medium text-[15px]">发布校园跑腿互助</h3>
            <input className="hust-input w-full" placeholder="任务标题（如：韵苑代取快递）" value={errandForm.title} onChange={(e) => setErrandForm({ ...errandForm, title: e.target.value })} required />
            <input className="hust-input w-full" placeholder="取件/购买地点" value={errandForm.pickupLocation} onChange={(e) => setErrandForm({ ...errandForm, pickupLocation: e.target.value })} required />
            <input className="hust-input w-full" placeholder="送达地点" value={errandForm.dropoffLocation} onChange={(e) => setErrandForm({ ...errandForm, dropoffLocation: e.target.value })} required />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={1} max={100} className="hust-input w-full" value={errandForm.reward} onChange={(e) => setErrandForm({ ...errandForm, reward: Number(e.target.value) })} />
              <input type="datetime-local" className="hust-input w-full text-xs" value={errandForm.deadlineAt} onChange={(e) => setErrandForm({ ...errandForm, deadlineAt: e.target.value })} />
            </div>
            <textarea rows={3} className="hust-input w-full" placeholder="物品大小、备注说明..." value={errandForm.description} onChange={(e) => setErrandForm({ ...errandForm, description: e.target.value })} required />
            <button type="submit" className="hust-btn-primary w-full py-2 text-sm cursor-pointer">发布悬赏任务</button>
          </form>
        </div>
      )}
    </div>
  );
};
