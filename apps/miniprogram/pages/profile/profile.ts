declare const Page: any;
declare const wx: any;
import { ensureMiniLogin, request, setToken } from '../../utils/api';

Page({
  data: { user: {} as any, events: [] as any[] },

  async onShow() {
    await ensureMiniLogin('student');
    await this.load();
  },

  async load() {
    const [me, ev] = await Promise.all([
      request<any>('/api/auth/me'),
      request<any>('/api/clubs/events'),
    ]);
    this.setData({ user: me.user, events: ev.events || [] });
  },

  async switchRole(e: any) {
    const role = e.currentTarget.dataset.role;
    const res = await request<any>('/api/auth/mock-sso', 'POST', { role });
    setToken(res.accessToken);
    wx.setStorageSync('hustlife_user', res.user);
    wx.showToast({ title: `已切为 ${res.user.name}`, icon: 'success' });
    await this.load();
  },
});
