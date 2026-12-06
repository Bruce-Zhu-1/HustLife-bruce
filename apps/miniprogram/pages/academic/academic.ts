declare const Page: any;
import { ensureMiniLogin, request } from '../../utils/api';

Page({
  data: { slots: [] as any[], totalCredits: 0, gpa: '0.000', timeline: [] as any[] },

  async onShow() {
    await ensureMiniLogin('student');
    const [tt, tl, gp] = await Promise.all([
      request<any>('/api/academic/timetable'),
      request<any>('/api/academic/timeline'),
      request<any>('/api/academic/grades'),
    ]);
    this.setData({
      slots: tt.slots || [],
      totalCredits: tt.totalCredits || 0,
      timeline: tl.items || [],
      gpa: gp.summary?.gpa || '0.000',
    });
  },
});
