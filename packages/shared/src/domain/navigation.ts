export type NavStrategy = 'fastest' | 'sheltered' | 'accessible';

export interface CampusMapNode {
  id: string;
  name: string;
  shortName: string;
  aliases: string[];
  category: 'academic' | 'canteen' | 'dorm' | 'library' | 'landmark' | 'shuttle' | 'sports';
  zone: '西区' | '主区' | '东区' | '韵苑' | '沁苑' | '紫菘';
  x: number; // SVG 坐标系 0..1000
  y: number; // SVG 坐标系 0..600
  description: string;
  openHours: string;
  tags: string[];
}

export interface CampusMapEdge {
  id: string;
  fromId: string;
  toId: string;
  distanceMeters: number;
  sheltered: boolean;   // 是否有梧桐林荫/连廊遮雨
  steepSlope: boolean;  // 是否经过陡坡（如著名“绝望坡”！）
  roadName: string;
}

export interface CampusRouteResult {
  from: CampusMapNode;
  to: CampusMapNode;
  strategy: NavStrategy;
  totalDistanceMeters: number;
  walkMinutes: number;
  bikeMinutes: number;
  pathNodes: CampusMapNode[];
  steps: Array<{
    fromName: string;
    toName: string;
    roadName: string;
    distanceMeters: number;
    note?: string;
  }>;
  tips: string[];
}

/**
 * 策略模式：按导航偏好计算边权
 */
function edgeWeight(edge: CampusMapEdge, strategy: NavStrategy): number {
  let w = edge.distanceMeters;
  if (strategy === 'sheltered') {
    // 避雨/遮阳林荫优先：无遮挡路段加权惩罚
    if (!edge.sheltered) w *= 1.45;
  } else if (strategy === 'accessible') {
    // 无障碍/省力平缓路线：大幅惩罚陡坡（自动绕开“绝望坡”！）
    if (edge.steepSlope) w *= 2.8;
  }
  return w;
}

/**
 * Dijkstra 校园最短路径规划引擎（借鉴 TUM NavigaTUM，零外部地图 API 依赖）
 */
export function findShortestCampusPath(
  nodes: CampusMapNode[],
  edges: CampusMapEdge[],
  fromId: string,
  toId: string,
  strategy: NavStrategy = 'fastest'
): CampusRouteResult | null {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const start = nodeMap.get(fromId);
  const end = nodeMap.get(toId);
  if (!start || !end) return null;

  if (fromId === toId) {
    return {
      from: start,
      to: end,
      strategy,
      totalDistanceMeters: 0,
      walkMinutes: 0,
      bikeMinutes: 0,
      pathNodes: [start],
      steps: [],
      tips: ['起点与终点相同，您已在目标位置附近。'],
    };
  }

  // 构建无向邻接表
  const adj = new Map<string, Array<{ nextId: string; edge: CampusMapEdge }>>();
  for (const n of nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.fromId)?.push({ nextId: e.toId, edge: e });
    adj.get(e.toId)?.push({ nextId: e.fromId, edge: e });
  }

  const dist = new Map<string, number>();
  const prevNode = new Map<string, string>();
  const prevEdge = new Map<string, CampusMapEdge>();
  const visited = new Set<string>();

  for (const n of nodes) dist.set(n.id, Infinity);
  dist.set(fromId, 0);

  while (visited.size < nodes.length) {
    let currId: string | null = null;
    let best = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < best) {
        best = d;
        currId = id;
      }
    }
    if (currId === null || best === Infinity) break;
    if (currId === toId) break;
    visited.add(currId);

    for (const { nextId, edge } of adj.get(currId) ?? []) {
      if (visited.has(nextId)) continue;
      const alt = best + edgeWeight(edge, strategy);
      if (alt < (dist.get(nextId) ?? Infinity)) {
        dist.set(nextId, alt);
        prevNode.set(nextId, currId);
        prevEdge.set(nextId, edge);
      }
    }
  }

  if (!prevNode.has(toId)) return null;

  const pathIds: string[] = [];
  const usedEdges: CampusMapEdge[] = [];
  let cur: string | undefined = toId;
  while (cur) {
    pathIds.unshift(cur);
    const e = prevEdge.get(cur);
    if (e) usedEdges.unshift(e);
    cur = prevNode.get(cur);
  }

  const pathNodes = pathIds.map((id) => nodeMap.get(id)!);
  let totalDistanceMeters = 0;
  let hasSteepSlope = false;
  let shelteredCount = 0;

  const steps = usedEdges.map((edge, idx) => {
    totalDistanceMeters += edge.distanceMeters;
    if (edge.steepSlope) hasSteepSlope = true;
    if (edge.sheltered) shelteredCount++;
    const fromN = pathNodes[idx];
    const toN = pathNodes[idx + 1];
    const notes: string[] = [];
    if (edge.steepSlope) notes.push('含爬坡路段（注意体力/控速）');
    if (edge.sheltered) notes.push('梧桐林荫/遮雨友好');
    return {
      fromName: fromN.name,
      toName: toN.name,
      roadName: edge.roadName,
      distanceMeters: edge.distanceMeters,
      note: notes.join(' · ') || undefined,
    };
  });

  const walkMinutes = Math.max(1, Math.ceil(totalDistanceMeters / 78));
  const bikeMinutes = Math.max(1, Math.ceil(totalDistanceMeters / 230));
  const tips: string[] = [];
  if (hasSteepSlope) {
    tips.push('路线途径著名“绝望坡”附近坡道，骑行或携带重物可切换「无障碍/平缓优先」模式。');
  }
  if (totalDistanceMeters >= 1300) {
    tips.push('跨区距离超过 1.3km，推荐在就近校车站搭乘“校内小白”或骑共享单车。');
  }
  if (shelteredCount === usedEdges.length && usedEdges.length > 0) {
    tips.push('全程覆盖森林大学梧桐林荫道，夏日遮阳极佳。');
  }

  return {
    from: start,
    to: end,
    strategy,
    totalDistanceMeters,
    walkMinutes,
    bikeMinutes,
    pathNodes,
    steps,
    tips,
  };
}
