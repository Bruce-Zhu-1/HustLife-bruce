export type DomainEventType =
  | 'TIMELINE_CHANGED'
  | 'BOOKING_AUTO_RELEASED'
  | 'NOTIFICATION_CREATED'
  | 'CHAT_MESSAGE_SENT'
  | 'TREEHOLE_FLAGGED'
  | 'CLUB_APPLICATION_UPDATED';

export interface DomainEvent<T = Record<string, unknown>> {
  type: DomainEventType;
  userId?: string;
  payload: T;
  timestamp: string;
}

type EventHandler = (event: DomainEvent) => void;

/**
 * 内部领域事件总线（Observer / Pub-Sub 模式）
 * 用于解耦 9 大业务域间的联动（例如：预约/活动报名 -> 时间流与实时通知）
 */
class DomainEventBus {
  private listeners = new Map<DomainEventType, Set<EventHandler>>();
  private history: DomainEvent[] = [];

  on(type: DomainEventType, handler: EventHandler): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(handler);
    this.listeners.set(type, set);
    return () => set.delete(handler);
  }

  emit<T = Record<string, unknown>>(type: DomainEventType, payload: T, userId?: string) {
    const event: DomainEvent<T> = {
      type,
      userId,
      payload,
      timestamp: new Date().toISOString(),
    };
    this.history.unshift(event as DomainEvent);
    if (this.history.length > 100) this.history.pop();

    for (const handler of this.listeners.get(type) ?? []) {
      try {
        handler(event as DomainEvent);
      } catch (err) {
        console.error(`[EventBus] handler error for ${type}:`, err);
      }
    }
  }

  recentEvents(limit = 20): DomainEvent[] {
    return this.history.slice(0, limit);
  }
}

export const eventBus = new DomainEventBus();
