import React, { useId } from 'react';

/**
 * 喻家山远景插画（矢量，无外部图片）
 * 参照 craft.do 首页的山景背景与云层：五层由远及近的山脊，越远越淡越偏蓝，
 * 近处是“森林大学”的梧桐绿，天空是纸色到雾蓝的渐变，一轮银杏色的日头。
 */
export const Landscape: React.FC<{ className?: string; tone?: 'dawn' | 'dusk' }> = ({ className = '', tone = 'dawn' }) => {
  const id = useId().replace(/:/g, '');
  const sky = tone === 'dawn' ? ['#f3ede4', '#dfe7e8'] : ['#2a3a4a', '#3b4f57'];
  const ridges =
    tone === 'dawn'
      ? ['#c9d6dc', '#a9bfc6', '#8aa8a6', '#6b9078', '#4f7a5c']
      : ['#4b6170', '#435a63', '#3c5353', '#344b43', '#2c4236'];

  return (
    <svg viewBox="0 0 1440 560" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={sky[0]} />
          <stop offset="100%" stopColor={sky[1]} />
        </linearGradient>
        <radialGradient id={`sun-${id}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#f1d79c" stopOpacity="0.95" />
          <stop offset="60%" stopColor="#ecc77c" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ecc77c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`fade-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity="0" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0.18" />
        </linearGradient>
        <filter id={`soft-${id}`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>

      <rect width="1440" height="560" fill={`url(#sky-${id})`} />
      <circle cx="1060" cy="190" r="150" fill={`url(#sun-${id})`} />
      <circle cx="1060" cy="190" r="34" fill="#efd398" opacity={tone === 'dawn' ? 0.85 : 0.55} />

      {/* 云 */}
      <g fill="#ffffff" opacity={tone === 'dawn' ? 0.7 : 0.12} filter={`url(#soft-${id})`}>
        <ellipse cx="260" cy="150" rx="190" ry="26" />
        <ellipse cx="380" cy="128" rx="120" ry="20" />
        <ellipse cx="1220" cy="96" rx="160" ry="22" />
        <ellipse cx="760" cy="210" rx="240" ry="18" />
      </g>

      {/* 山脊，由远及近 */}
      <path d="M0 330 C 120 290 220 300 330 270 C 440 240 520 285 640 262 C 760 238 850 196 980 230 C 1100 262 1200 236 1310 250 C 1380 258 1420 270 1440 276 L1440 560 L0 560 Z" fill={ridges[0]} />
      <path d="M0 370 C 140 330 250 352 360 318 C 470 284 560 300 690 320 C 820 340 900 292 1030 288 C 1160 284 1250 320 1440 300 L1440 560 L0 560 Z" fill={ridges[1]} />
      <path d="M0 420 C 160 380 260 396 400 372 C 540 348 640 386 780 380 C 920 374 1010 344 1150 352 C 1280 360 1360 380 1440 372 L1440 560 L0 560 Z" fill={ridges[2]} />
      <path d="M0 470 C 140 440 280 452 420 436 C 560 420 700 452 860 444 C 1020 436 1140 418 1280 430 C 1360 437 1410 446 1440 450 L1440 560 L0 560 Z" fill={ridges[3]} />
      <path d="M0 520 C 180 498 320 506 500 494 C 680 482 820 506 1000 500 C 1180 494 1300 486 1440 494 L1440 560 L0 560 Z" fill={ridges[4]} />

      {/* 近景的一排梧桐，像钢笔画的小点 */}
      <g fill={ridges[4]}>
        {Array.from({ length: 22 }).map((_, i) => {
          const x = 40 + i * 66 + (i % 3) * 9;
          const h = 22 + ((i * 7) % 5) * 5;
          return <ellipse key={i} cx={x} cy={500 - h / 2} rx={11 + (i % 4)} ry={h / 2} />;
        })}
      </g>
      <rect width="1440" height="560" fill={`url(#fade-${id})`} />
    </svg>
  );
};
