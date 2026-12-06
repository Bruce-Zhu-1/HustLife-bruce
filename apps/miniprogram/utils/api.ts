declare const wx: any;

/**
 * 微信小程序统一后端请求层（与 Web/桌面端共享同一套 @hustlife/api 接口契约）
 * 本地调试指向 http://localhost:3001；上线 Vercel 后替换为你的 HTTPS 域名即可
 */
export const API_BASE = 'http://localhost:3001';

export function getToken(): string {
  return wx.getStorageSync('hustlife_token') || '';
}

export function setToken(token: string) {
  wx.setStorageSync('hustlife_token', token);
}

export function request<T = any>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  data?: Record<string, any>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const token = getToken();
    wx.request({
      url: `${API_BASE}${path}`,
      method,
      data,
      header: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      success(res: any) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data as T);
        } else {
          reject(new Error(res.data?.error || `HTTP ${res.statusCode}`));
        }
      },
      fail(err: any) {
        reject(new Error(err?.errMsg || '网络请求失败，请确认 HustLife 后端已在 3001 端口启动'));
      },
    });
  });
}

export async function ensureMiniLogin(role: 'student' | 'club_lead' | 'advisor' | 'admin' = 'student') {
  if (getToken()) return;
  const res = await request<{ accessToken: string; user: any }>('/api/auth/mock-sso', 'POST', { role });
  setToken(res.accessToken);
  wx.setStorageSync('hustlife_user', res.user);
}
