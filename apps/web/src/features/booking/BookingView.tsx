import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, CheckCircle, Clock, DoorOpen, RefreshCw, Users, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';

const HOURS = Array.from({ length: 14 }, (_, i) => i + 8); // 08..21

export const BookingView: React.FC = () => {
  const { notify } = useAuth();
  const [date, setDate] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [rooms, setRooms] = useState<any[]>([]);
  const [myBookings, setMyBookings] = useState<any[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<string>('');
  const [startSlot, setStartSlot] = useState(14);
  const [endSlot, setEndSlot] = useState(16);
  const [purpose, setPurpose] = useState('软件工程课程设计小组研讨');
  const [attendees, setAttendees] = useState(4);
  const [checkInInputs, setCheckInInputs] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [rRes, mRes] = await Promise.all([
        api.get<{ rooms: any[] }>(`/api/booking/rooms?date=${date}`),
        api.get<{ bookings: any[] }>('/api/booking/mine'),
      ]);
      setRooms(rRes.rooms);
      setMyBookings(mRes.bookings);
      if (!selectedRoom && rRes.rooms.length > 0) setSelectedRoom(rRes.rooms[0].id);
    } catch (err) {
      notify(err instanceof Error ? err.message : '加载预约数据失败', 'error');
    }
  }, [date, selectedRoom, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<any>('/api/booking', {
        roomId: selectedRoom,
        bookingDate: date,
        startSlot,
        endSlot,
        purpose,
        attendeesCount: attendees,
      });
      notify(`预约成功！核销签到码：${res.booking.checkInCode}（已写入统一时间流）`, 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '预约冲突或失败', 'error');
    }
  };

  const handleCheckIn = async (id: string) => {
    const code = checkInInputs[id] ?? '';
    try {
      await api.post(`/api/booking/${id}/checkin`, { checkInCode: code });
      notify('核销签到成功！状态机已流转至 CHECKED_IN', 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '签到失败', 'error');
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await api.post(`/api/booking/${id}/cancel`);
      notify('预约已取消并释放时段库存', 'info');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : '取消失败', 'error');
    }
  };

  const sweepExpired = async () => {
    const res = await api.post<{ releasedCount: number }>('/api/booking/sweep-expired');
    notify(`定时调度器扫描完成：自动释放 ${res.releasedCount} 条超时未签到预约`, 'info');
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="hust-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Calendar className="h-5 w-5 text-[var(--hust-blue)]" />
          <div>
            <div className="text-sm font-bold">图书馆主馆 / 老图 / 启明学院研讨室防冲突预约</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" className="hust-input text-xs" value={date} onChange={(e) => setDate(e.target.value)} />
          <button onClick={sweepExpired} className="hust-btn-ghost px-3.5 py-2 text-xs cursor-pointer">
            <RefreshCw className="h-3.5 w-3.5" /> 扫描超时释放
          </button>
        </div>
      </div>

      {/* 时段占用矩阵 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 space-y-3">
          {rooms.map((rm) => (
            <div
              key={rm.id}
              onClick={() => setSelectedRoom(rm.id)}
              className={`hust-card p-4 cursor-pointer transition ${
                selectedRoom === rm.id ? 'ring-2 ring-[var(--hust-blue)]' : 'hover:border-[var(--hust-blue)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <DoorOpen className="h-4.5 w-4.5 text-[var(--hust-forest)]" />
                  <span className="font-bold text-sm">{rm.name}</span>
                  <span className="text-xs text-[var(--text-muted)]">{rm.buildingName} {rm.floor}</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] flex items-center gap-1">
                    <Users className="h-3 w-3" /> 限 {rm.capacity} 人
                  </span>
                  {rm.equipment.map((eq: string) => (
                    <span key={eq} className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--hust-blue)]/10 text-[var(--hust-blue)]">
                      {eq}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-7 sm:grid-cols-14 gap-1">
                {HOURS.map((h) => {
                  const busy = rm.occupiedHours.includes(h);
                  const chosen = selectedRoom === rm.id && h >= startSlot && h < endSlot;
                  return (
                    <button
                      type="button"
                      key={h}
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedRoom(rm.id);
                        setStartSlot(h);
                        setEndSlot(Math.min(22, h + 2));
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-mono font-semibold transition ${
                        busy
                          ? 'bg-red-500/20 text-red-500 cursor-not-allowed line-through'
                          : chosen
                          ? 'hust-active'
                          : 'bg-emerald-600/[0.06] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer'
                      }`}
                    >
                      {h}:00
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* 右侧预约提交与我的预约 */}
        <div className="xl:col-span-4 space-y-4">
          <form onSubmit={handleBook} className="hust-card p-6 space-y-3">
            <h3 className="font-medium text-[15px]">提交防冲突预约</h3>
            <div className="text-xs text-[var(--text-muted)]">
              当前房间：<strong className="text-[var(--text-main)]">{rooms.find((r) => r.id === selectedRoom)?.name}</strong>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs">
                开始时间
                <select className="hust-input w-full mt-1" value={startSlot} onChange={(e) => setStartSlot(Number(e.target.value))}>
                  {HOURS.map((h) => <option key={h} value={h}>{h}:00</option>)}
                </select>
              </label>
              <label className="text-xs">
                结束时间（限1-4h）
                <select className="hust-input w-full mt-1" value={endSlot} onChange={(e) => setEndSlot(Number(e.target.value))}>
                  {HOURS.map((h) => <option key={h + 1} value={h + 1}>{h + 1}:00</option>)}
                </select>
              </label>
            </div>
            <label className="block text-xs">
              使用人数
              <input type="number" min={1} max={12} className="hust-input w-full mt-1" value={attendees} onChange={(e) => setAttendees(Number(e.target.value))} />
            </label>
            <label className="block text-xs">
              研讨主题 / 用途
              <input className="hust-input w-full mt-1" value={purpose} onChange={(e) => setPurpose(e.target.value)} required />
            </label>
            <button type="submit" className="hust-btn-primary w-full py-2.5 text-sm cursor-pointer">
              立即锁定预约时段
            </button>
          </form>

          <div className="hust-card p-6 space-y-3">
            <h3 className="font-medium text-[15px] flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[var(--hust-blue)]" /> 我的预约与核销状态机
            </h3>
            <div className="space-y-2.5">
              {myBookings.map((b) => (
                <div key={b.id} className="rounded-xl bg-[var(--surface-subtle)] p-3 text-xs space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold">{b.room_name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      b.status === 'CHECKED_IN'
                        ? 'bg-emerald-500/20 text-emerald-600'
                        : b.status === 'CONFIRMED'
                        ? 'bg-blue-500/20 text-blue-600'
                        : 'bg-slate-500/20 text-slate-500'
                    }`}>
                      {b.status}
                    </span>
                  </div>
                  <div className="text-[var(--text-muted)]">
                    {b.booking_date} {b.start_slot}:00-{b.end_slot}:00 · 核销码：<code className="font-bold text-[var(--hust-blue)]">{b.check_in_code}</code>
                  </div>
                  {b.status === 'CONFIRMED' && (
                    <div className="flex gap-1.5">
                      <input
                        className="hust-input flex-1 py-1 text-xs"
                        placeholder="输入核销码签到"
                        value={checkInInputs[b.id] ?? ''}
                        onChange={(e) => setCheckInInputs({ ...checkInInputs, [b.id]: e.target.value })}
                      />
                      <button onClick={() => handleCheckIn(b.id)} className="px-2.5 py-1 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition font-medium flex items-center gap-1 cursor-pointer">
                        <CheckCircle className="h-3.5 w-3.5" /> 签到
                      </button>
                      <button onClick={() => handleCancel(b.id)} className="px-2 py-1 rounded-lg bg-red-500/15 text-red-600 cursor-pointer" title="取消预约">
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
