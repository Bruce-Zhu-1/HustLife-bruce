/**
 * 显式业务状态机迁移守卫（State Pattern / Transition Table）
 * 统一防止非法脏状态跃迁
 */

export type BookingStatus = 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED' | 'AUTO_RELEASED';
export type ClubAppStatus = 'SUBMITTED' | 'INTERVIEWING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export type MarketItemStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'CLOSED';
export type ErrandStatus = 'OPEN' | 'ACCEPTED' | 'IN_DELIVERY' | 'COMPLETED' | 'CANCELLED';

export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  CONFIRMED: ['CHECKED_IN', 'CANCELLED', 'AUTO_RELEASED'],
  CHECKED_IN: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  AUTO_RELEASED: [],
};

export const CLUB_APP_TRANSITIONS: Record<ClubAppStatus, readonly ClubAppStatus[]> = {
  SUBMITTED: ['INTERVIEWING', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
  INTERVIEWING: ['APPROVED', 'REJECTED', 'WITHDRAWN'],
  APPROVED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export const MARKET_ITEM_TRANSITIONS: Record<MarketItemStatus, readonly MarketItemStatus[]> = {
  AVAILABLE: ['RESERVED', 'SOLD', 'CLOSED'],
  RESERVED: ['AVAILABLE', 'SOLD', 'CLOSED'],
  SOLD: [],
  CLOSED: ['AVAILABLE'],
};

export const ERRAND_TRANSITIONS: Record<ErrandStatus, readonly ErrandStatus[]> = {
  OPEN: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['IN_DELIVERY', 'OPEN', 'CANCELLED'],
  IN_DELIVERY: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition<S extends string>(
  table: Record<S, readonly S[]>,
  from: S,
  to: S
): boolean {
  return table[from]?.includes(to) ?? false;
}

export function assertValidTransition<S extends string>(
  table: Record<S, readonly S[]>,
  from: S,
  to: S,
  entityName: string
): void {
  if (!canTransition(table, from, to)) {
    throw new Error(`非法状态迁移：${entityName} 无法从 [${from}] 变更为 [${to}]`);
  }
}
