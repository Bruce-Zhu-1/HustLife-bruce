import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type { Permission, UserRole } from '@hustlife/shared';
import { api, WS_BASE } from '../lib/api';

export interface AuthUser {
  id: string;
  studentId: string;
  name: string;
  email: string;
  role: UserRole;
  college: string;
  major: string;
  dormArea: string;
  avatarColor: string;
  permissions: Permission[];
}

export interface ToastItem {
  id: string;
  text: string;
  type: 'info' | 'success' | 'error';
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  wsConnected: boolean;
  onlineCount: number;
  unreadCount: number;
  lastWsEvent: { type: string; data?: unknown } | null;
  loginWithPassword: (studentId: string, password: string) => Promise<void>;
  registerAccount: (payload: Record<string, unknown>) => Promise<void>;
  switchRoleSso: (role: UserRole) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  notify: (text: string, type?: ToastItem['type']) => void;
  toasts: ToastItem[];
  darkMode: boolean;
  toggleDarkMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('hustlife_token'));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastWsEvent, setLastWsEvent] = useState<{ type: string; data?: unknown } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [darkMode, setDarkMode] = useState<boolean>(() => localStorage.getItem('hustlife_dark') === '1');
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('hustlife_dark', darkMode ? '1' : '0');
  }, [darkMode]);

  const notify = useCallback((text: string, type: ToastItem['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const applySession = useCallback((u: AuthUser, accessToken: string) => {
    api.setToken(accessToken);
    localStorage.setItem('hustlife_token', accessToken);
    setToken(accessToken);
    setUser(u);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    api.setToken(token);
    try {
      const res = await api.get<{ user: AuthUser; unreadNotifications: number }>('/api/auth/me');
      setUser(res.user);
      setUnreadCount(res.unreadNotifications ?? 0);
    } catch {
      api.setToken(null);
      localStorage.removeItem('hustlife_token');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  // 建立 WebSocket 实时连接（私信 + 通知）
  useEffect(() => {
    if (!token || !user) return;
    if (import.meta.env.VITE_CLOUD_POLLING === '1') {
      const poll = window.setInterval(async () => {
        if (document.hidden) return;
        try {
          const result = await api.get<{ unreadNotifications: number }>('/api/auth/me');
          setUnreadCount(result.unreadNotifications);
        } catch { /* Retry on the next poll. */ }
      }, 30_000);
      return () => window.clearInterval(poll);
    }
    let alive = true;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${WS_BASE}?token=${encodeURIComponent(token)}`);
      wsRef.current = ws;
      ws.onopen = () => {
        if (alive) setWsConnected(true);
      };
      ws.onmessage = (ev) => {
        if (!alive) return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'CONNECTED') {
            setOnlineCount(msg.onlineCount ?? 1);
          } else if (msg.type === 'CHAT_MESSAGE' || msg.type === 'NOTIFICATION' || msg.type === 'BOOKING_RELEASED') {
            setLastWsEvent(msg);
            if (msg.type === 'NOTIFICATION') {
              setUnreadCount((c) => c + 1);
              notify(msg.data?.title || '收到一条新校园通知', 'info');
            }
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (alive) setWsConnected(false);
      };
    } catch {
      setWsConnected(false);
    }
    return () => {
      alive = false;
      ws?.close();
    };
  }, [token, user, notify]);

  const loginWithPassword = async (studentId: string, password: string) => {
    const res = await api.post<{ user: AuthUser; accessToken: string }>('/api/auth/login', { studentId, password });
    applySession(res.user, res.accessToken);
    notify(`欢迎回到 HustLife，${res.user.name}！`, 'success');
  };

  const registerAccount = async (payload: Record<string, unknown>) => {
    const res = await api.post<{ user: AuthUser; accessToken: string }>('/api/auth/register', payload);
    applySession(res.user, res.accessToken);
    notify(`华中大账号注册成功，欢迎 ${res.user.name}！`, 'success');
  };

  const switchRoleSso = async (role: UserRole) => {
    const res = await api.post<{ user: AuthUser; accessToken: string }>('/api/auth/mock-sso', { role });
    applySession(res.user, res.accessToken);
    notify(`已切换华科统一身份：${res.user.name}（${res.user.role}）`, 'success');
  };

  const logout = () => {
    api.setToken(null);
    localStorage.removeItem('hustlife_token');
    setToken(null);
    setUser(null);
    wsRef.current?.close();
    notify('已安全退出登录', 'info');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        wsConnected,
        onlineCount,
        unreadCount,
        lastWsEvent,
        loginWithPassword,
        registerAccount,
        switchRoleSso,
        logout,
        refreshMe,
        notify,
        toasts,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
