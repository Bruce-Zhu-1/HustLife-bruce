import React, { useEffect, useState, useCallback } from 'react';
import { Compass, Footprints, Navigation, Search, ShieldAlert, Trees, Bike } from 'lucide-react';
import type { CampusMapEdge, CampusMapNode, CampusRouteResult, NavStrategy } from '@hustlife/shared';
import { api } from '../../lib/api';
import { useAuth } from '../../store/AuthContext';

const CATEGORY_COLORS: Record<string, string> = {
  academic: '#2f5b86',
  canteen: '#b88a2c',
  dorm: '#6b5fb0',
  library: '#3f7a6e',
  landmark: '#3f8850',
  sports: '#a5506a',
  shuttle: '#427e8a',
};

const CATEGORY_LABELS: Record<string, string> = {
  academic: '教学楼',
  canteen: '食堂',
  dorm: '宿舍',
  library: '图书馆',
  landmark: '地标/绿地',
  sports: '体育场馆',
};

export const MapView: React.FC = () => {
  const { notify } = useAuth();
  const [nodes, setNodes] = useState<CampusMapNode[]>([]);
  const [edges, setEdges] = useState<CampusMapEdge[]>([]);
  const [fromId, setFromId] = useState('east-9');
  const [toId, setToId] = useState('yunyuan-canteen');
  const [strategy, setStrategy] = useState<NavStrategy>('fastest');
  const [route, setRoute] = useState<CampusRouteResult | null>(null);
  const [selectedNode, setSelectedNode] = useState<CampusMapNode | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<Array<{ node: CampusMapNode; score: number }>>([]);

  useEffect(() => {
    api.get<{ nodes: CampusMapNode[]; edges: CampusMapEdge[] }>('/api/map/graph').then((res) => {
      setNodes(res.nodes);
      setEdges(res.edges);
      const d9 = res.nodes.find((n) => n.id === 'east-9');
      if (d9) setSelectedNode(d9);
    });
  }, []);

  const calcRoute = useCallback(async () => {
    if (!fromId || !toId) return;
    try {
      const res = await api.get<{ route: CampusRouteResult }>(
        `/api/map/route?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}&strategy=${strategy}`
      );
      setRoute(res.route);
    } catch (err) {
      notify(err instanceof Error ? err.message : '路径计算失败', 'error');
    }
  }, [fromId, toId, strategy, notify]);

  useEffect(() => {
    if (nodes.length > 0) calcRoute();
  }, [nodes.length, calcRoute]);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!searchQ.trim()) {
        setSearchResults([]);
        return;
      }
      const res = await api.get<{ results: Array<{ node: CampusMapNode; score: number }> }>(
        `/api/map/search?q=${encodeURIComponent(searchQ)}`
      );
      setSearchResults(res.results.slice(0, 6));
    }, 120);
    return () => clearTimeout(t);
  }, [searchQ]);

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const pathNodeIds = new Set(route?.pathNodes.map((n) => n.id) ?? []);

  const isEdgeOnPath = (e: CampusMapEdge) => {
    if (!route) return false;
    for (let i = 0; i < route.pathNodes.length - 1; i++) {
      const a = route.pathNodes[i].id;
      const b = route.pathNodes[i + 1].id;
      if ((e.fromId === a && e.toId === b) || (e.fromId === b && e.toId === a)) return true;
    }
    return false;
  };

  return (
    <div className="space-y-4">
      {/* 顶部搜索与导航控制条 */}
      <div className="hust-card p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
        <div className="lg:col-span-4 relative">
          <Search className="h-4 w-4 absolute left-3 top-3 text-[var(--text-muted)]" />
          <input
            className="hust-input w-full pl-9"
            placeholder="容错搜索地标（如 x12 / d9 / bjy / 绝望坡 / 醉晚亭）"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
          />
          {searchResults.length > 0 && (
            <div className="hust-card absolute left-0 right-0 mt-1.5 p-1.5 z-30 shadow-xl space-y-1">
              {searchResults.map(({ node, score }) => (
                <button
                  key={node.id}
                  onClick={() => {
                    setSelectedNode(node);
                    setToId(node.id);
                    setSearchQ('');
                    setSearchResults([]);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--surface-subtle)] flex items-center justify-between text-xs cursor-pointer"
                >
                  <div>
                    <span className="font-bold">{node.name}</span>
                    <span className="ml-2 text-[var(--text-muted)]">{node.zone}</span>
                  </div>
                  <span className="font-mono text-[10px] text-emerald-600">匹配 {score}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 flex items-center gap-2">
          <select className="hust-input flex-1 text-xs" value={fromId} onChange={(e) => setFromId(e.target.value)}>
            {nodes.map((n) => <option key={n.id} value={n.id}>起：{n.name}</option>)}
          </select>
          <span className="text-xs font-bold text-[var(--text-muted)]">→</span>
          <select className="hust-input flex-1 text-xs" value={toId} onChange={(e) => setToId(e.target.value)}>
            {nodes.map((n) => <option key={n.id} value={n.id}>终：{n.name}</option>)}
          </select>
        </div>

        <div className="lg:col-span-3 flex gap-1.5">
          {[
            { id: 'fastest', label: '最短路' },
            { id: 'sheltered', label: '梧桐林荫' },
            { id: 'accessible', label: '避绝望坡' },
          ].map((s) => (
            <button
              key={s.id}
              onClick={() => setStrategy(s.id as NavStrategy)}
              className={`flex-1 py-2 rounded-xl text-xs font-semibold cursor-pointer transition ${
                strategy === s.id ? 'hust-active' : 'bg-[var(--surface-subtle)] hover:bg-[var(--hust-blue)]/15'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* 快捷华科经典路线演示按钮 */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-[var(--text-muted)] font-semibold">华科经典路线一键演示：</span>
        <button
          onClick={() => { setFromId('east-9'); setToId('yunyuan-canteen'); setStrategy('accessible'); }}
          className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/25 cursor-pointer"
        >
          东九 → 韵苑（智能绕开绝望坡）
        </button>
        <button
          onClick={() => { setFromId('east-9'); setToId('west-12'); setStrategy('fastest'); }}
          className="px-3 py-1 rounded-full bg-red-500/15 text-red-600 font-semibold hover:bg-red-500/25 cursor-pointer"
        >
          东九 → 西十二（经典跨区奔袭）
        </button>
        <button
          onClick={() => { setFromId('south-gate'); setToId('baijing'); setStrategy('sheltered'); }}
          className="px-3 py-1 rounded-full bg-blue-500/15 text-blue-600 font-semibold hover:bg-blue-500/25 cursor-pointer"
        >
          南大门 → 百景园（林荫干饭线）
        </button>
      </div>

      {/* 地图主画布 + 导航详情 */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 hust-card p-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Compass className="h-4 w-4 text-[var(--hust-forest)]" />
              华中科技大学主校区矢量交互图（离线 Dijkstra 引擎 · 点击节点可查看/切换起终点）
            </div>
            <div className="flex flex-wrap gap-2 text-[10px]">
              {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                <span key={k} className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[k] }} />
                  {v}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)] overflow-hidden bg-[var(--surface-subtle)] [background-image:radial-gradient(rgb(3_3_2/0.06)_1px,transparent_1px)] [background-size:18px_18px]">
            <svg viewBox="0 0 1000 580" className="w-full h-auto block select-none">
              {/* 喻家山北麓等高线装饰（华科地理特色） */}
              <path d="M 30 90 Q 250 18 480 65 T 970 55 L 1000 0 L 0 0 Z" fill="rgba(63, 136, 80, 0.12)" />
              <text x="485" y="34" textAnchor="middle" fill="rgba(63, 122, 85, 0.75)" fontSize="15" letterSpacing="2" style={{ fontFamily: 'var(--font-serif)' }}>
                喻 家 山 · 北麓
              </text>

              {/* 醉晚亭湖泊 & 青年园绿地 */}
              <ellipse cx="400" cy="215" rx="46" ry="24" fill="rgba(66, 126, 138, 0.16)" stroke="rgba(66, 126, 138, 0.3)" strokeWidth="1.5" />
              <ellipse cx="315" cy="435" rx="52" ry="32" fill="rgba(63, 136, 80, 0.13)" stroke="rgba(63, 136, 80, 0.3)" strokeWidth="1.5" />

              {/* 片区水印 */}
              <text x="150" y="545" fill="rgba(100,116,139,0.45)" fontSize="12.5" fontWeight="500" letterSpacing="2">西区教学/生活片区</text>
              <text x="425" y="562" fill="rgba(47,91,134,0.55)" fontSize="12.5" fontWeight="500" letterSpacing="2">珞喻路 1037 号 · 南大门主轴</text>
              <text x="800" y="555" fill="rgba(100,116,139,0.45)" fontSize="12.5" fontWeight="500" letterSpacing="2">东区 / 韵苑片区</text>

              {/* 校园路网边 */}
              {edges.map((e) => {
                const a = nodeMap.get(e.fromId);
                const b = nodeMap.get(e.toId);
                if (!a || !b) return null;
                const active = isEdgeOnPath(e);
                return (
                  <g key={e.id}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={active ? '#c06a33' : e.steepSlope ? 'rgba(187, 67, 58, 0.45)' : 'rgba(122, 113, 102, 0.3)'}
                      strokeWidth={active ? 5.5 : e.steepSlope ? 2.5 : 2}
                      strokeDasharray={e.steepSlope && !active ? '6 4' : undefined}
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}

              {/* 校园建筑节点 */}
              {nodes.map((n) => {
                const onPath = pathNodeIds.has(n.id);
                const isStart = n.id === fromId;
                const isEnd = n.id === toId;
                const isSel = selectedNode?.id === n.id;
                const fill = CATEGORY_COLORS[n.category] ?? '#2f5b86';

                return (
                  <g
                    key={n.id}
                    transform={`translate(${n.x}, ${n.y})`}
                    onClick={() => setSelectedNode(n)}
                    style={{ cursor: 'pointer' }}
                  >
                    {(isStart || isEnd || isSel) && (
                      <circle r={isStart || isEnd ? 18 : 15} fill="none" stroke={isStart ? '#3f8850' : isEnd ? '#bb433a' : '#4b68c3'} strokeWidth="2.5" opacity="0.85" />
                    )}
                    <circle
                      r={onPath ? 10 : 8}
                      fill={isStart ? '#3f8850' : isEnd ? '#bb433a' : fill}
                      stroke="#ffffff"
                      strokeWidth="2.2"
                    />
                    <rect
                      x={-n.shortName.length * 6.5 - 6}
                      y={12}
                      width={n.shortName.length * 13 + 12}
                      height={18}
                      rx={6}
                      fill="rgba(29, 27, 24, 0.82)"
                    />
                    <text y={25} textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="500">
                      {n.shortName}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* 右侧路线与建筑信息 */}
        <div className="xl:col-span-4 space-y-4">
          {route && (
            <div className="hust-card p-6 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-[15px] flex items-center gap-1.5">
                  <Navigation className="h-4 w-4 text-[var(--hust-blue)]" /> 路线导航方案
                </h3>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 font-bold">
                  {route.totalDistanceMeters} 米
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3 flex items-center gap-2">
                  <Footprints className="h-4.5 w-4.5 text-emerald-600" />
                  <div>
                    <div className="text-[var(--text-muted)]">步行预计</div>
                    <div className="font-semibold text-sm">{route.walkMinutes} 分钟</div>
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-subtle)] p-3 flex items-center gap-2">
                  <Bike className="h-4.5 w-4.5 text-[var(--hust-blue)]" />
                  <div>
                    <div className="text-[var(--text-muted)]">骑行预计</div>
                    <div className="font-semibold text-sm">{route.bikeMinutes} 分钟</div>
                  </div>
                </div>
              </div>

              {route.tips.map((tip, i) => (
                <div key={i} className="rounded-xl bg-amber-600/[0.06] border border-amber-600/20 p-2.5 text-xs flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{tip}</span>
                </div>
              ))}

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {route.steps.map((st, idx) => (
                  <div key={idx} className="rounded-xl bg-[var(--surface-subtle)] p-2.5 text-xs">
                    <div className="font-semibold">
                      {idx + 1}. {st.fromName} → {st.toName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      沿「{st.roadName}」行进 {st.distanceMeters}m {st.note ? `· ${st.note}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedNode && (
            <div className="hust-card p-6 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-[15px] flex items-center gap-1.5">
                  <Trees className="h-4 w-4 text-[var(--hust-forest)]" /> {selectedNode.name}
                </h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)]">{selectedNode.zone}</span>
              </div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">{selectedNode.description}</p>
              <div className="text-xs">开放时间：<strong>{selectedNode.openHours}</strong></div>
              <div className="flex flex-wrap gap-1.5">
                {selectedNode.tags.map((t) => (
                  <span key={t} className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--hust-blue)]/10 text-[var(--hust-blue)]">
                    #{t}
                  </span>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setFromId(selectedNode.id)} className="flex-1 py-1.5 rounded-full bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/[0.16] transition text-xs font-medium cursor-pointer">
                  设为起点
                </button>
                <button onClick={() => setToId(selectedNode.id)} className="flex-1 py-1.5 rounded-full bg-rose-600/10 text-rose-700 dark:text-rose-300 hover:bg-rose-600/[0.16] transition text-xs font-medium cursor-pointer">
                  设为终点
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
