declare const Page: any;
import { ensureMiniLogin, request } from '../../utils/api';

Page({
  data: { posts: [] as any[], items: [] as any[] },

  async onShow() {
    await ensureMiniLogin('student');
    const [th, mk] = await Promise.all([
      request<any>('/api/community/treehole'),
      request<any>('/api/market/items'),
    ]);
    this.setData({ posts: th.posts || [], items: mk.items || [] });
  },
});
