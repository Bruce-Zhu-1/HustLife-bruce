import type { DbAdapter } from '../../infra/db/client.js';

// Integer billionths of a yuan. Flash CNY tariff checked 2026-12-06:
// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
export const LIMIT = 5_000_000_000;
const PEAK_INPUT = 2_000;
const PEAK_OUTPUT = 8_000;
export const MAX_OUTPUT = 640;

export function used(db: DbAdapter): number {
  return db.queryOne<{ used_nano: number }>('SELECT used_nano FROM assistant_budget WHERE id = 1')!.used_nano;
}

export function reservationCost(inputBytes: number) {
  // UTF-8 byte count bounds ordinary byte-pair text tokens. Include headroom for chat framing.
  return (inputBytes + 1024) * PEAK_INPUT + MAX_OUTPUT * PEAK_OUTPUT;
}

export function reserve(db: DbAdapter, inputBytes: number) {
  const amount = reservationCost(inputBytes);
  const result = db.run('UPDATE assistant_budget SET used_nano = used_nano + ? WHERE id = 1 AND used_nano <= ?', [amount, LIMIT - amount]);
  return result.changes === 1 ? amount : 0;
}

function peak(time: number) {
  const beijing = new Date(time + 8 * 3600_000);
  const h = beijing.getUTCHours();
  return beijing.getUTCDay() % 6 !== 0 && ((h >= 9 && h < 12) || (h >= 14 && h < 18));
}

export function billedUpperBound(usage: unknown, start: number, end: number): number | undefined {
  if (!usage || typeof usage !== 'object') return;
  const { prompt_tokens: input, completion_tokens: output, prompt_cache_hit_tokens: hit = 0 } = usage as Record<string, number>;
  if (![input, output, hit].every(n => Number.isSafeInteger(n) && n >= 0) || hit > input) return;
  // Calendar holidays may be cheaper. At time boundaries charge the higher estimate.
  const factor = peak(start) || peak(end) || end - start > 60_000 ? 1 : 0.5;
  return ((input - hit) * PEAK_INPUT + hit * 40 + output * PEAK_OUTPUT) * factor;
}
