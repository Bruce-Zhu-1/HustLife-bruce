/**
 * 把后端种子数据里的高饱和颜色（课程色块、头像色）映射成「纸·墨·山」色板里的低饱和自然色。
 * 前端只负责呈现，不改动数据库里的原始色值。
 */
const TONES: Record<string, string> = {
  '#004C97': '#2f5b86', // 华科蓝 → 墨蓝
  '#0284C7': '#427e8a', // 天蓝 → 湖青
  '#0F766E': '#3f7a6e', // 青绿 → 松石
  '#1E7E5A': '#3f8850', // 森林绿 → 梧桐绿
  '#4338CA': '#4b68c3', // 靛蓝 → 远山蓝
  '#7C2D12': '#8a4a2c', // 赭红 → 陶土
  '#7C3AED': '#6b5fb0', // 紫 → 暮紫
  '#B45309': '#b25620', // 琥珀 → 橙赭
  '#B91C1C': '#bb433a', // 红 → 朱砂
  '#D97706': '#987e1b', // 橙 → 银杏金
};

export function tone(hex: string | undefined | null): string {
  if (!hex) return '#2f5b86';
  return TONES[hex.toUpperCase()] ?? hex;
}

/** 生成带透明度的同色，用于淡色底 */
export function tint(hex: string | undefined | null, alpha: number): string {
  return `color-mix(in oklab, ${tone(hex)} ${Math.round(alpha * 100)}%, transparent)`;
}
