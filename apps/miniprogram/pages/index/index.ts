declare const Page: any;
declare const wx: any;
import { ensureMiniLogin, request } from '../../utils/api';

Page({
  data: {
    userName: '华科学子',
    todaySlots: [] as any[],
    rushWarnings: [] as any[],
    canteens: [] as any[],
    shuttles: [] as any[],
    cardBalance: '0.00',
    dormName: '韵苑公寓',
    dormKwh: '0',
  },

  async onShow() {
    try {
      await ensureMiniLogin('student');
      const user = wx.getStorageSync('hustlife_user');
      const dash = await request<any>('/api/dashboard');
      this.setData({
        userName: user?.name || '同学',
        todaySlots: dash.cards?.today_schedule?.data?.todaySlots || [],
        rushWarnings: dash.cards?.today_schedule?.data?.rushWarnings || [],
        canteens: dash.cards?.canteens?.data || [],
        shuttles: (dash.cards?.shuttle?.data || []).slice(0, 3),
        cardBalance: Number(dash.cards?.campus_card?.data?.card?.balance || 0).toFixed(2),
        dormName: dash.cards?.campus_card?.data?.dorm?.dorm_building || '韵苑23栋',
        dormKwh: dash.cards?.campus_card?.data?.dorm?.electricity_kwh || 0,
      });
    } catch (err: any) {
      wx.showToast({ title: err.message || '请启动后端 3001', icon: 'none' });
    }
  },
});
