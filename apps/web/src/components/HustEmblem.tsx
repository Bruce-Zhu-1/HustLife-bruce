import React from 'react';

/**
 * HustLife 徽标 · 「一山一门」
 * 墨色圆角方印：上半是喻家山的单笔山脊线，下方是南大门的两柱一楣，银杏金点出“1037”的那盏灯。
 * 只用两种颜色，小尺寸下依旧清晰——像一枚盖在纸上的印章。
 */
export const HustEmblem: React.FC<{ size?: number; className?: string; inverted?: boolean }> = ({ size = 36, className = '', inverted = false }) => {
  const bg = inverted ? '#fcf9f7' : 'var(--ink, #1d1b18)';
  const fg = inverted ? '#1d1b18' : 'var(--paper, #fcf9f7)';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-label="HustLife 华中大校脉徽标">
      <rect width="64" height="64" rx="18" fill={bg} />
      <path d="M11 33 C 18 24, 23 22, 29 28 C 33 20, 40 16, 53 31" fill="none" stroke={fg} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      <rect x="19" y="37" width="26" height="3.4" rx="1.7" fill={fg} />
      <rect x="21.5" y="40" width="3.6" height="13" rx="1.4" fill={fg} />
      <rect x="38.9" y="40" width="3.6" height="13" rx="1.4" fill={fg} />
      <circle cx="44" cy="17" r="3.4" fill="#d2aa55" />
    </svg>
  );
};
