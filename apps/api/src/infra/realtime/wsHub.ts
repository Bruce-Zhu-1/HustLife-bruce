import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyAccessToken } from '../../middleware/security.js';
import { eventBus } from '../eventBus.js';

interface ClientMeta {
  ws: WebSocket;
  userId: string;
  userName: string;
}

/**
 * 实时通信中心（WebSocket Hub）
 * 支持：二手/跑腿一对一私信实时推送、预约/活动通知即时送达、在线人数统计
 */
class RealtimeHub {
  private clients = new Set<ClientMeta>();
  private wss: WebSocketServer | null = null;

  attach(server: Server) {
    if (this.wss) return;
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url ?? '/ws', 'http://localhost');
      const token = url.searchParams.get('token');
      const payload = token ? verifyAccessToken(token) : null;
      const meta: ClientMeta = {
        ws,
        userId: payload?.sub ?? 'guest',
        userName: payload?.name ?? '访客',
      };
      this.clients.add(meta);

      ws.send(
        JSON.stringify({
          type: 'CONNECTED',
          onlineCount: this.clients.size,
          userId: meta.userId,
        })
      );

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'PING') {
            ws.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
          }
        } catch {
          // ignore malformed frames
        }
      });

      ws.on('close', () => {
        this.clients.delete(meta);
      });
    });

    // 订阅内部领域事件，自动通过 WS 广播给对应在线用户
    eventBus.on('CHAT_MESSAGE_SENT', (ev) => {
      const data = ev.payload as { receiverId?: string; senderId?: string };
      if (data.receiverId) this.sendToUser(data.receiverId, { type: 'CHAT_MESSAGE', data: ev.payload });
      if (data.senderId) this.sendToUser(data.senderId, { type: 'CHAT_MESSAGE', data: ev.payload });
    });

    eventBus.on('NOTIFICATION_CREATED', (ev) => {
      if (ev.userId) {
        this.sendToUser(ev.userId, { type: 'NOTIFICATION', data: ev.payload });
      }
    });

    eventBus.on('BOOKING_AUTO_RELEASED', (ev) => {
      if (ev.userId) {
        this.sendToUser(ev.userId, { type: 'BOOKING_RELEASED', data: ev.payload });
      }
    });
  }

  sendToUser(userId: string, packet: unknown) {
    const str = JSON.stringify(packet);
    for (const c of this.clients) {
      if (c.userId === userId && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(str);
      }
    }
  }

  broadcast(packet: unknown) {
    const str = JSON.stringify(packet);
    for (const c of this.clients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(str);
      }
    }
  }

  getOnlineCount(): number {
    return this.clients.size;
  }
}

export const realtimeHub = new RealtimeHub();
