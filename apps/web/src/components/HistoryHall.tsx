import React, { useId } from 'react';

/**
 * 华中科技大学校史馆（校园中轴线，2012 年由建校初的老机械厂厂房改建）立面线稿。
 * 造型取自正立面：青瓦坡顶的红砖长厂房 + 象征“跨越”的红色格构钢架门廊，
 * 门廊中央两块竖匾。以建筑立面图的方式绘制：细墨线 + 极淡的色块，适合作为背景底纹。
 */
type Tone = 'day' | 'dusk';

const PALETTE: Record<Tone, { ink: string; steel: string; brick: string; roof: string; glass: string; tree: string }> = {
  day: { ink: '#3b3530', steel: '#b8473b', brick: '#c98a74', roof: '#8d8781', glass: '#9fb4bc', tree: '#9fbb98' },
  dusk: { ink: '#e9e1d6', steel: '#d0675a', brick: '#8a5a4c', roof: '#6b6662', glass: '#e8c287', tree: '#4f6656' },
};

const GROUND = 560;
const EAVE = 400;
const CX = 800;

/** 格构柱：两根立杆 + 稀疏横档 */
function column(x: number, top: number, w = 22, step = 34) {
  let d = `M${x} ${top}V${GROUND}M${x + w} ${top}V${GROUND}M${x} ${top}H${x + w}`;
  for (let y = top + step; y < GROUND - 8; y += step) d += `M${x} ${y}H${x + w}`;
  return d;
}

/** 格构梁：上弦连柱顶，下弦竖直下移 h，华伦式斜腹杆（V 字交替）；山墙两坡的下弦恰好在屋脊交汇 */
function truss(x1: number, y1: number, x2: number, y2: number, h = 16, panels?: number) {
  const n = panels ?? Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 30));
  const f = (v: number) => v.toFixed(1);
  const at = (t: number, low: boolean) => `${f(x1 + (x2 - x1) * t)} ${f(y1 + (y2 - y1) * t + (low ? h : 0))}`;
  let d = `M${at(0, false)}L${at(1, false)}M${at(0, true)}L${at(1, true)}`;
  for (let i = 0; i < n; i++) {
    const low = i % 2 === 1;
    d += `M${at(i / n, low)}L${at((i + 1) / n, !low)}`;
  }
  return d;
}

// 门廊左右对称的格构柱：[距中轴的距离, 柱顶高度]，越靠中轴越高，形成向屋脊汇聚的“跨越”
const SIDE_COLUMNS: Array<[number, number]> = [
  [60, 262],
  [200, 300],
  [340, 338],
  [480, 368],
];

const WINDOWS = Array.from({ length: 14 }, (_, i) => 196 + i * 88).filter((x) => Math.abs(x + 26 - CX) > 90);

export const HistoryHall: React.FC<{ className?: string; tone?: Tone }> = ({ className, tone = 'day' }) => {
  const c = PALETTE[tone];
  const fade = `hh-fade-${useId().replace(/:/g, '')}`;

  const leftCols = SIDE_COLUMNS.map(([dx, top]) => [CX - dx - 22, top] as const);
  const rightCols = SIDE_COLUMNS.map(([dx, top]) => [CX + dx, top] as const);

  return (
    <svg className={className} viewBox="60 -290 1480 1040" preserveAspectRatio="xMidYMid slice" role="img" aria-label="华中科技大学校史馆红砖立面与格构钢架门廊插画">
      <defs>
        <linearGradient id={fade + '-sky'} x2="0" y2="1">
          <stop stopColor="#f3e6c9" /><stop offset="1" stopColor="#e7dcc0" />
        </linearGradient>
        <pattern id={fade + '-brick'} width="28" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 0H28M0 6H28M7 0V6M21 6V12" fill="none" stroke="#f4d7b0" strokeWidth="1.25" />
        </pattern>
        <pattern id={fade + '-roof'} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M8 0L3 10" fill="none" stroke="#f1daba" strokeWidth="1.4" />
        </pattern>
        <pattern id={fade + '-screen'} width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".9" fill="#523e24" opacity=".27" />
        </pattern>
        <g id={fade + '-tree'}>
          <path d="M0 0q6-78-6-155l8-1Q17-67 14 0z" fill="#554e39"/>
          <path d="M6-60l-32-49M6-84l29-46" fill="none" stroke="#554e39" strokeWidth="4"/>
          <path d="M-18-81q-37 5-47-17-22-2-20-25-17-17 1-33-6-23 21-31 2-28 31-31 15-24 40-13 26-15 42 7 33-1 36 24 28 5 22 31 18 14 3 34 4 26-24 29-3 25-32 21-12 15-29 4z" fill="currentColor"/>
          <path d="M-73-154q18 3 24-10 16 3 27-12m16-24q15 5 29-4m-54 85q20 3 33-8m17-22q21 6 38-7" fill="none" stroke="#eedbb0" strokeOpacity=".48" strokeWidth="3" strokeLinecap="round"/>
        </g>
        <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.tree} stopOpacity="0" />
          <stop offset="1" stopColor={c.tree} stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <rect x="0" y="-400" width="1600" height="1250" fill={`url(#${fade}-sky)`} />
      <circle cx="1170" cy="-54" r="99" fill="#ce7952" />
      <g fill="none" stroke="#7f806b" strokeWidth="3" strokeLinecap="round">
        <path d="M904-84q16-6 27 4 6-13 23-14m38 49q11-5 18 1 5-9 16-10" />
      </g>
      <path d="M0 277Q192 193 312 214T576 184Q724 87 872 135T1126 92Q1252 28 1360 76T1600 60V560H0Z" fill="#b7bea0" />
      <path d="M0 320q170-80 320-51t298-27q164-69 321-39t282-9q179-69 379-74v440H0z" fill="#8eaa90" />
      <g color="#789781">
        {[22, 151, 290, 452, 625, 782, 970, 1120, 1310, 1460, 1618].map((x, i) =>
          <use key={x} href={`#${fade}-tree`} transform={`translate(${x} ${470 + (i % 3) * 13}) scale(${0.8 + (i % 4) * 0.15})`} />)}
      </g>
      <path d="M0 535Q440 502 800 535T1600 519V850H0Z" fill="#879b75" />
      <path d="M731 550h136l460 248H184Z" fill="#d9c49f" />
      <path d="M694 590h245m-305 32h375m-481 54h581" fill="none" stroke="#ab977b" strokeWidth="3" />

      {/* 背后的树林：一条柔和的轮廓线 */}
      <path
        d="M90 400C110 330 170 300 230 318C260 262 340 246 390 282C430 236 520 238 556 286C600 252 660 262 684 300L916 300C944 250 1016 236 1060 280C1100 232 1190 236 1222 290C1270 254 1350 264 1376 318C1430 296 1494 330 1510 400Z"
        fill={`url(#${fade})`}
      />

      {/* 屋顶：青瓦低坡，几道瓦垄线 */}
      <path d={`M140 ${EAVE}L196 346H1404L1460 ${EAVE}Z`} fill="#526861" stroke={c.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M140 400L196 346H1404L1460 400Z" fill={`url(#${fade}-roof)`} />
      <path d="M174 368H1426M156 384H1444" stroke={c.ink} strokeWidth="0.7" opacity="0.4" />

      {/* 红砖墙体 */}
      <rect x="160" y={EAVE} width="1280" height={GROUND - EAVE} fill="#ba795e" stroke={c.ink} strokeWidth="2" />
      <rect x="160" y={EAVE} width="1280" height={GROUND - EAVE} fill={`url(#${fade}-brick)`} />
      <path d="M160 400h1280v12H160zM720 421h160v139H720z" fill="#515b50"/>
      <path d={`M160 ${EAVE + 8}H1440`} stroke={c.ink} strokeWidth="0.7" opacity="0.5" />

      {/* 高窗与落地窗 */}
      <g stroke="#e4c8a3" strokeWidth="3" fill="#435a55">
        {WINDOWS.map((x) => (
          <g key={x}>
            <rect x={x} y="424" width="52" height="26" />
            <rect x={x} y="476" width="52" height={GROUND - 476} />
            <path d={`M${x + 26} 476V${GROUND}M${x} 508H${x + 52}`} fill="none" />
          </g>
        ))}
      </g>

      {/* 格构钢架门廊 */}
      <g stroke="#943e30" strokeWidth="4.4" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {[...leftCols, ...rightCols].map(([x, top]) => (
          <path key={x} d={column(x, top)} />
        ))}

        {/* 两侧斜梁逐级抬升，汇向中央 */}
        {leftCols.slice(0, -1).map(([x, top], i) => {
          const [nx, ntop] = leftCols[i + 1];
          return <path key={`l${x}`} d={truss(nx + 22, ntop, x, top)} />;
        })}
        {rightCols.slice(0, -1).map(([x, top], i) => {
          const [nx, ntop] = rightCols[i + 1];
          return <path key={`r${x}`} d={truss(x + 22, top, nx, ntop)} />;
        })}

        {/* 中央山墙桁架 */}
        <path d={truss(CX - 96, 262, CX, 150, 18, 6)} />
        <path d={truss(CX, 150, CX + 96, 262, 18, 6)} />
      </g>

      {/* 中央竖匾：校史陈列馆 / 華中科技大學 */}
      {[
        { x: CX - 32, chars: '校史陈列馆' },
        { x: CX + 4, chars: '華中科技大學' },
      ].map(({ x, chars }) => (
        <g key={x}>
          <rect x={x} y="298" width="28" height={chars.length * 30 + 12} rx="2" fill={c.ink} fillOpacity="0.72" />
          {[...chars].map((ch, i) => (
            <text
              key={i}
              x={x + 14}
              y={298 + 28 + i * 30}
              textAnchor="middle"
              fontSize="19"
              fill={tone === 'day' ? '#f4ecd6' : '#2a2622'}
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              {ch}
            </text>
          ))}
        </g>
      ))}

      {/* 地坪与绿篱 */}
      <path d={`M40 ${GROUND}H1560`} stroke={c.ink} strokeWidth="1.2" />
      <g fill={c.tree} fillOpacity="0.5">
        <rect x="190" y={GROUND - 18} width="170" height="18" rx="9" />
        <rect x="1240" y={GROUND - 18} width="170" height="18" rx="9" />
      </g>
      <g color="#3f6754">
        <use href={`#${fade}-tree`} transform="translate(122 598) scale(1.27)" />
        <use href={`#${fade}-tree`} transform="translate(1468 598) scale(1.17)" />
      </g>
      <g color="#2f5549">
        <use href={`#${fade}-tree`} transform="translate(32 648) scale(1.56)" />
        <use href={`#${fade}-tree`} transform="translate(1555 650) scale(1.46)" />
      </g>
      <path d="M0 716q155-93 311-42t233 36q-112 16-194 62H0zm1600-67q-148-13-268 39l-113 66h381z" fill="#54765c" />
      <rect x="0" y="-400" width="1600" height="1250" fill={`url(#${fade}-screen)`} pointerEvents="none" />
    </svg>
  );
};
