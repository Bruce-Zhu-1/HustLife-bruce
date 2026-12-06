declare const Page: any;
import { ensureMiniLogin, request } from '../../utils/api';

Page({
  data: {
    strategy: 'accessible' as 'fastest' | 'accessible',
    strategyLabel: '避开绝望坡',
    route: null as any,
    rooms: [] as any[],
    classrooms: [] as any[],
  },

  async onShow() {
    await ensureMiniLogin('student');
    await this.loadData();
  },

  async loadData() {
    const [rt, rm, cr] = await Promise.all([
      request<any>(`/api/map/route?from=east-9&to=yunyuan-canteen&strategy=${this.data.strategy}`),
      request<any>('/api/booking/rooms'),
      request<any>('/api/life/classrooms?slot=3'),
    ]);
    this.setData({ route: rt.route, rooms: rm.rooms || [], classrooms: cr.classrooms || [] });
  },

  async toggleStrategy() {
    const next = this.data.strategy === 'accessible' ? 'fastest' : 'accessible';
    this.setData({
      strategy: next,
      strategyLabel: next === 'accessible' ? '避开绝望坡' : '最短路径',
    });
    await this.loadData();
  },
});
